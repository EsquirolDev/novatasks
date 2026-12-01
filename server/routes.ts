import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { LIMITS, type TodayResponse } from '../shared/types';
import { today } from './db';
import * as nova from './nova';
import * as repo from './repo';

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

const id = (params: unknown) => IdParams.parse(params).id;

export async function routes(app: FastifyInstance) {
  app.get('/api/health', async () => ({ ok: true }));

  // Panel "Hoy"
  app.get('/api/today', async (): Promise<TodayResponse> => {
    const date = today();
    return {
      date,
      projects: repo.listProjects('active'),
      paused: repo.listProjects('paused'),
      focus: repo.getFocus(date),
    };
  });

  // Barra "Hablar con Nova" (también la usarán Hermes y el ESP)
  app.post('/api/inbox', async (req) => {
    const body = Inbox.parse(req.body ?? {});
    return nova.capture(body.text, body.source);
  });

  // Briefing matutino para Hermes: ?format=text devuelve texto plano
  app.get<{ Querystring: { format?: string } }>('/api/daily-briefing', async (req, reply) => {
    const briefing = await nova.dailyBriefing();
    if (req.query.format === 'text') return reply.type('text/plain; charset=utf-8').send(briefing.text);
    return briefing;
  });

  // Proyectos
  app.get('/api/projects', async (req) => repo.listProjects(StatusQuery(ProjectStatus).parse(req.query).status));
  app.post('/api/projects', async (req, reply) =>
    reply.code(201).send(repo.createProject(NewProject.parse(req.body ?? {}))),
  );
  app.patch('/api/projects/:id', async (req) => repo.updateProject(id(req.params), ProjectPatch.parse(req.body ?? {})));

  // Tareas
  app.get('/api/tasks', async (req) => repo.listTasks(StatusQuery(TaskStatus).parse(req.query).status));
  app.post('/api/tasks', async (req, reply) => {
    const body = NewTask.parse(req.body ?? {});
    const task = body.focus ? repo.createFocusTask(body, today()) : repo.createTask(body);
    return reply.code(201).send(task);
  });
  app.get('/api/tasks/pending', async () => repo.listPendingTasks(today()));
  app.patch('/api/tasks/:id', async (req) => repo.updateTask(id(req.params), TaskPatch.parse(req.body ?? {})));
  app.post('/api/tasks/:id/focus', async (req) => repo.addToFocus(id(req.params), today()));
  app.delete('/api/tasks/:id/focus', async (req) => repo.removeFromFocus(id(req.params)));

  // Notas / Aparcamiento de ideas
  app.get('/api/notes', async (req) => repo.listNotes(NotesQuery.parse(req.query).q));
  app.post('/api/notes', async (req, reply) => reply.code(201).send(repo.createNote(NewNote.parse(req.body ?? {}))));
  app.patch('/api/notes/:id', async (req) => repo.updateNote(id(req.params), NotePatch.parse(req.body ?? {})));
  app.delete('/api/notes/:id', async (req, reply) => {
    repo.deleteNote(id(req.params));
    return reply.code(204).send();
  });

  // Conversar con Nova sobre una idea para convertirla en tarea
  app.post('/api/notes/:id/nova', async (req) =>
    nova.chatAboutNote(id(req.params), NovaChat.parse(req.body ?? {}).messages),
  );
  app.post('/api/notes/:id/to-task', async (req, reply) =>
    reply.code(201).send(repo.noteToTask(id(req.params), ToTask.parse(req.body ?? {}), today())),
  );
}
