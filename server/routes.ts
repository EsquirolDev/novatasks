import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { LIMITS, type AuthResponse, type AuthStatus, type TodayResponse, type User } from '../shared/types';
import * as auth from './auth';
import { today } from './db';
import * as mail from './mail';
import * as nova from './nova';
import type { Repo } from './repo';

declare module 'fastify' {
  interface FastifyRequest {
    /** Cuenta con sesión abierta (null en las rutas públicas sin sesión). */
    user: User | null;
    /** Datos de esa cuenta. Solo existe en las rutas protegidas. */
    repo: Repo;
  }
  interface FastifyContextConfig {
    /** Ruta accesible sin sesión. */
    public?: boolean;
  }
}

// ─── Validación de entrada ─────────────────────────────────────────────────
// Todo lo que llega se comprueba aquí: un cuerpo raro responde 400 con un
// mensaje claro en lugar de romper una restricción de SQLite (500).

const text = (max: number, empty: string, long: string) =>
  z.string({ error: empty }).trim().min(1, empty).max(max, long);
const optionalText = (max: number, long: string) =>
  z
    .string()
    .trim()
    .max(max, long)
    .nullish()
    .transform((v) => (v === undefined ? undefined : v || null));

const title = text(LIMITS.title, 'Falta el título', `El título no puede pasar de ${LIMITS.title} caracteres`);
const savePoint = optionalText(LIMITS.savePoint, `El punto de guardado no puede pasar de ${LIMITS.savePoint} caracteres`);

const MailPatch = z.object({ dismissed: z.boolean({ error: 'Falta «dismissed»' }) });

const IdParams = z.object({ id: z.coerce.number({ error: 'Identificador no válido' }).int().positive('Identificador no válido') });

const Inbox = z.object({
  text: text(LIMITS.text, 'Escribe algo', `Demasiado largo: como mucho ${LIMITS.text} caracteres`),
  source: z.enum(['web', 'discord', 'voice', 'api']).optional(),
});
const ProjectStatus = z.enum(['active', 'paused', 'done'], { error: 'Estado de proyecto no válido' });
const NewProject = z.object({
  title,
  status: ProjectStatus.optional(),
  save_point: savePoint,
  next_step: savePoint,
});
const ProjectPatch = z.object({
  title: title.optional(),
  status: ProjectStatus.optional(),
  save_point: savePoint,
  next_step: savePoint,
});
const TaskStatus = z.enum(['open', 'done', 'dropped'], { error: 'Estado de tarea no válido' });
const NewTask = z.object({
  title,
  project_id: z.number().int().positive().nullish(),
  focus: z.boolean().optional(),
});
const TaskPatch = z.object({
  title: title.optional(),
  status: TaskStatus.optional(),
  project_id: z.number().int().positive().nullable().optional(),
});
const noteContent = text(LIMITS.text, 'La idea no puede quedar vacía', `La idea no puede pasar de ${LIMITS.text} caracteres`);
const noteTitle = optionalText(LIMITS.title, `El título no puede pasar de ${LIMITS.title} caracteres`);
const NewNote = z.object({ content: noteContent, title: noteTitle });
const NotePatch = z.object({ content: noteContent.optional(), title: noteTitle });
const NovaChat = z.object({
  messages: z
    .array(z.object({ role: z.enum(['user', 'nova']), text: z.string().max(LIMITS.text) }))
    .max(50)
    .default([]),
});
const ToTask = z.object({ title, focus: z.boolean().default(false), keep_note: z.boolean().default(false) });
const NotesQuery = z.object({ q: z.string().max(LIMITS.title).optional() });
const StatusQuery = <T extends z.ZodType>(status: T) => z.object({ status: status.optional() });

// Cuentas
const email = z
  .string({ error: 'Escribe tu correo' })
  .trim()
  .min(1, 'Escribe tu correo')
  .max(LIMITS.email, 'Ese correo es demasiado largo')
  .pipe(z.email({ error: 'Ese correo no parece válido' }));
const Login = z.object({
  email,
  password: z.string({ error: 'Escribe tu contraseña' }).min(1, 'Escribe tu contraseña').max(LIMITS.passwordMax),
});

const id = (params: unknown) => IdParams.parse(params).id;

const sessionToken = (req: FastifyRequest) => auth.readCookie(req.headers.cookie, auth.SESSION_COOKIE);

function startSession(req: FastifyRequest, reply: FastifyReply, user: User) {
  // Si ya había una sesión en este navegador, se cierra: nunca quedan dos.
  auth.deleteSession(sessionToken(req));
  reply.header('set-cookie', auth.sessionCookie(auth.createSession(user.id, req.headers['user-agent'])));
}

const MIN = 60_000;

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function isCrossSite(req: FastifyRequest): boolean {
  const site = req.headers['sec-fetch-site'];
  if (typeof site === 'string') return site !== 'same-origin' && site !== 'none';
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const host = req.headers['x-forwarded-host'] ?? req.headers.host;
    return new URL(origin).host !== String(host).split(',')[0].trim();
  } catch {
    return true;
  }
}

export async function routes(app: FastifyInstance) {
  app.decorateRequest('user', null);
  app.decorateRequest('repo', null as unknown as Repo);

  // CSRF: lo que cambia datos solo se acepta desde la propia web. SameSite=Lax no basta,
  // porque otro subdominio del mismo dominio (otra web del servidor) cuenta como «el mismo sitio».
  // Los navegadores envían Sec-Fetch-Site; si no, se compara Origin con Host. Hermes o curl no
  // mandan ninguna de las dos y siguen necesitando la cookie de sesión.
  app.addHook('onRequest', async (req, reply) => {
    if (SAFE_METHODS.has(req.method)) return;
    if (isCrossSite(req)) {
      return reply.code(403).send({ error: 'FORBIDDEN', message: 'Esta acción solo se puede hacer desde NovaTasks' });
    }
  });

  // Toda ruta de la API pide sesión salvo las marcadas como públicas.
  app.addHook('onRequest', async (req, reply) => {
    req.user = auth.userForSession(sessionToken(req));
    if (req.user) req.repo = auth.repoFor(req.user.id);
    else if (!req.routeOptions.config.public) {
      return reply.code(401).send({ error: 'UNAUTHENTICATED', message: 'Tu sesión ha caducado. Vuelve a entrar' });
    }
  });

  app.get('/api/health', { config: { public: true } }, async () => ({ ok: true }));

  // ─── Cuentas ─────────────────────────────────────────────────────────────
  // No hay registro desde la web: Nova usa la suscripción de Claude del dueño, así que
  // las cuentas solo se crean en el servidor con `npm run create-user`.
  app.get('/api/auth/me', { config: { public: true } }, async (req): Promise<AuthStatus> => ({ user: req.user }));

  app.post('/api/auth/login', { config: { public: true } }, async (req, reply): Promise<AuthResponse> => {
    const body = Login.parse(req.body ?? {});
    const byEmail = `login:${body.email.toLowerCase()}`;
    auth.throttle(`login-ip:${req.ip}`, 30, 15 * MIN);
    auth.throttle(byEmail, 8, 15 * MIN);
    const user = await auth.login(body.email, body.password);
    auth.resetThrottle(byEmail);
    startSession(req, reply, user);
    return { user };
  });

  app.post('/api/auth/logout', { config: { public: true } }, async (req, reply) => {
    auth.deleteSession(sessionToken(req));
    return reply.header('set-cookie', auth.clearedCookie()).code(204).send();
  });

  // Panel "Hoy"
  app.get('/api/today', async (req): Promise<TodayResponse> => {
    const date = today();
    return {
      date,
      projects: req.repo.listProjects('active'),
      paused: req.repo.listProjects('paused'),
      done: req.repo.listProjects('done'),
      focus: req.repo.getFocus(date),
    };
  });

  // Barra "Hablar con Nova" (también la usarán Hermes y el ESP)
  app.post('/api/inbox', async (req) => {
    const body = Inbox.parse(req.body ?? {});
    return nova.capture(req.repo, body.text, body.source);
  });

  // Briefing matutino para Hermes: ?format=text devuelve texto plano
  app.get<{ Querystring: { format?: string } }>('/api/daily-briefing', async (req, reply) => {
    const briefing = await nova.dailyBriefing(req.repo);
    if (req.query.format === 'text') return reply.type('text/plain; charset=utf-8').send(briefing.text);
    return briefing;
  });

  // Proyectos
  app.get('/api/projects', async (req) => req.repo.listProjects(StatusQuery(ProjectStatus).parse(req.query).status));
  app.post('/api/projects', async (req, reply) =>
    reply.code(201).send(req.repo.createProject(NewProject.parse(req.body ?? {}))),
  );
  app.patch('/api/projects/:id', async (req) => req.repo.updateProject(id(req.params), ProjectPatch.parse(req.body ?? {})));
  app.delete('/api/projects/:id', async (req, reply) => {
    req.repo.deleteProject(id(req.params));
    return reply.code(204).send();
  });

  // Tareas
  app.get('/api/tasks', async (req) => req.repo.listTasks(StatusQuery(TaskStatus).parse(req.query).status));
  app.post('/api/tasks', async (req, reply) => {
    const body = NewTask.parse(req.body ?? {});
    const task = body.focus ? req.repo.createFocusTask(body, today()) : req.repo.createTask(body);
    return reply.code(201).send(task);
  });
  app.get('/api/tasks/pending', async (req) => req.repo.listPendingTasks(today()));
  app.patch('/api/tasks/:id', async (req) => req.repo.updateTask(id(req.params), TaskPatch.parse(req.body ?? {})));
  app.post('/api/tasks/:id/focus', async (req) => req.repo.addToFocus(id(req.params), today()));
  app.delete('/api/tasks/:id/focus', async (req) => req.repo.removeFromFocus(id(req.params)));

  // Notas / Aparcamiento de ideas
  app.get('/api/notes', async (req) => req.repo.listNotes(NotesQuery.parse(req.query).q));
  app.post('/api/notes', async (req, reply) => reply.code(201).send(req.repo.createNote(NewNote.parse(req.body ?? {}))));
  app.patch('/api/notes/:id', async (req) => req.repo.updateNote(id(req.params), NotePatch.parse(req.body ?? {})));
  app.delete('/api/notes/:id', async (req, reply) => {
    req.repo.deleteNote(id(req.params));
    return reply.code(204).send();
  });

  // Correos del formulario del portafolio (leídos de Gmail, ver mail.ts)
  app.get('/api/mail', async (req) => mail.overview(req.user!.id));
  app.post('/api/mail/sync', async (req) => {
    if (mail.overview(req.user!.id).configured) {
      auth.throttle(`mail-sync:${req.user!.id}`, 6, MIN);
      await mail.syncNow(req.log);
    }
    return mail.overview(req.user!.id);
  });
  app.patch('/api/mail/:id', async (req, reply) => {
    if (!mail.overview(req.user!.id).configured) {
      return reply.code(404).send({ error: 'NOT_FOUND', message: 'Los correos del portafolio no están activados' });
    }
    req.repo.dismissContactMail(id(req.params), MailPatch.parse(req.body ?? {}).dismissed);
    return mail.overview(req.user!.id);
  });

  app.delete('/api/mail/:id', async (req, reply) => {
    if (!mail.overview(req.user!.id).configured) {
      return reply.code(404).send({ error: 'NOT_FOUND', message: 'Los correos del portafolio no están activados' });
    }
    req.repo.deleteContactMail(id(req.params));
    return reply.code(204).send();
  });

  // Conversar con Nova sobre una idea para convertirla en tarea
  app.post('/api/notes/:id/nova', async (req) =>
    nova.chatAboutNote(req.repo, id(req.params), NovaChat.parse(req.body ?? {}).messages),
  );
  app.post('/api/notes/:id/to-task', async (req, reply) =>
    reply.code(201).send(req.repo.noteToTask(id(req.params), ToTask.parse(req.body ?? {}), today())),
  );
}
