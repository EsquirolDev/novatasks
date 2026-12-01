import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

try {
  process.loadEnvFile();
} catch {
  /* sin .env: valores por defecto */
}

const { DomainError, listProjects } = await import('./repo');
const { routes } = await import('./routes');

const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'info' } });

app.setErrorHandler((err, _req, reply) => {
  if (err instanceof DomainError) {
    return reply.code(err.status).send({
      error: err.code,
      message: err.message,
      ...(err.code === 'MAX_ACTIVE_PROJECTS' && { active: listProjects('active') }),
    });
  }
  app.log.error(err);
  return reply.code(500).send({ error: 'INTERNAL', message: 'Algo ha fallado' });
});

await app.register(routes);

// En producción, la misma API sirve la web compilada (un solo proceso).
const dist = resolve(dirname(fileURLToPath(import.meta.url)), '../dist');
if (existsSync(dist)) {
  await app.register(fastifyStatic, { root: dist });
  app.setNotFoundHandler((req, reply) =>
    req.url.startsWith('/api/') ? reply.code(404).send({ error: 'NOT_FOUND', message: 'No existe' }) : reply.sendFile('index.html'),
  );
}

await app.listen({ port: Number(process.env.PORT ?? 3001), host: process.env.HOST ?? '0.0.0.0' });
