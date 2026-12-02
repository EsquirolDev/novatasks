import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZodError } from 'zod';

try {
  process.loadEnvFile();
} catch {
  /* sin .env: valores por defecto */
}

const { DomainError } = await import('./repo');
const { routes } = await import('./routes');
const { startMailSync } = await import('./mail');

const app = Fastify({
  logger: { level: process.env.LOG_LEVEL ?? 'info' },
  bodyLimit: 256 * 1024,
  // Tailscale serve hace de proxy desde 127.0.0.1: así req.ip es la IP real (límite de intentos).
  trustProxy: '127.0.0.1',
});

app.setErrorHandler((err, req, reply) => {
  if (err instanceof DomainError) {
    return reply.code(err.status).send({
      error: err.code,
      message: err.message,
      ...(err.code === 'MAX_ACTIVE_PROJECTS' && req.repo && { active: req.repo.listProjects('active') }),
    });
  }
  // Entrada no válida: el primer problema, en castellano.
  if (err instanceof ZodError) {
    return reply.code(400).send({ error: 'INVALID', message: err.issues[0]?.message ?? 'Datos no válidos' });
  }
  // Errores de Fastify con código 4xx (JSON roto, cuerpo enorme…): no son fallos del servidor.
  const status = (err as { statusCode?: number }).statusCode ?? 500;
  if (status >= 400 && status < 500) {
    const message =
      status === 413 ? 'Es demasiado largo para guardarlo de una vez' : 'El servidor no ha entendido la petición';
    return reply.code(status).send({ error: 'BAD_REQUEST', message });
  }
  app.log.error(err);
  return reply.code(500).send({ error: 'INTERNAL', message: 'Ha fallado algo en el servidor' });
});

await app.register(routes);

// En producción, la misma API sirve la web compilada (un solo proceso).
const dist = resolve(dirname(fileURLToPath(import.meta.url)), '../dist');

// Cabeceras de seguridad en todas las respuestas. La CSP solo deja cargar lo de esta misma web;
// el script en línea de index.html (tema antes de pintar) se permite por su hash.
const inlineScripts = existsSync(resolve(dist, 'index.html'))
  ? [...readFileSync(resolve(dist, 'index.html'), 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
      (m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`,
    )
  : [];
const CSP = [
  "default-src 'self'",
  `script-src 'self' ${inlineScripts.join(' ')}`.trim(),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');
app.addHook('onSend', async (_req, reply) => {
  reply.header('content-security-policy', CSP);
  reply.header('x-content-type-options', 'nosniff');
  reply.header('x-frame-options', 'DENY');
  reply.header('referrer-policy', 'same-origin');
  reply.header('cross-origin-opener-policy', 'same-origin');
  reply.header('permissions-policy', 'camera=(), geolocation=(), microphone=()');
  if (process.env.NODE_ENV === 'production') reply.header('strict-transport-security', 'max-age=31536000');
});
if (existsSync(dist)) {
  await app.register(fastifyStatic, {
    root: dist,
    // dist/ trae .br y .gz al lado de cada archivo de texto (ver vite.config.ts).
    preCompressed: true,
    cacheControl: false,
    setHeaders(reply, path) {
      // assets/ lleva hash en el nombre: no cambia nunca. Las fuentes cambian muy rara vez.
      // index.html siempre se revalida, para que un despliegue se vea al recargar.
      const cache = path.includes('/assets/')
        ? 'public, max-age=31536000, immutable'
        : path.includes('/fonts/')
          ? 'public, max-age=2592000'
          : 'no-cache';
      reply.header('cache-control', cache);
    },
  });
  app.setNotFoundHandler((req, reply) =>
    req.url.startsWith('/api/') ? reply.code(404).send({ error: 'NOT_FOUND', message: 'No existe' }) : reply.sendFile('index.html'),
  );
}

await app.listen({ port: Number(process.env.PORT ?? 3001), host: process.env.HOST ?? '0.0.0.0' });
startMailSync(app.log);
