import type { FastifyInstance } from 'fastify';
import type { InboxSource, ProjectStatus, TaskStatus, TodayResponse } from '../shared/types';
import { today } from './db';
import * as nova from './nova';
import * as repo from './repo';

type Id = { Params: { id: string } };

export async function routes(app: FastifyInstance) {
  app.get('/api/health', async () => ({ ok: true }));

  // Panel "Hoy"
  app.get('/api/today', async (): Promise<TodayResponse> => {
    const date = today();
    return { date, projects: repo.listProjects('active'), focus: repo.getFocus(date) };
  });

  // Barra "Hablar con Nova" (también la usarán Hermes y el ESP)
  app.post<{ Body: { text: string; source?: InboxSource } }>('/api/inbox', async (req, reply) => {
    const text = req.body?.text?.trim();
    if (!text) return reply.code(400).send({ error: 'EMPTY', message: 'Escribe algo' });
    return nova.capture(text, req.body.source);
  });

  // Briefing matutino para Hermes: ?format=text devuelve texto plano
  app.get<{ Querystring: { format?: 'json' | 'text' } }>('/api/daily-briefing', async (req, reply) => {
    const briefing = await nova.dailyBriefing();
    if (req.query.format === 'text') return reply.type('text/plain; charset=utf-8').send(briefing.text);
    return briefing;
  });

  // Proyectos
  app.get<{ Querystring: { status?: ProjectStatus } }>('/api/projects', async (req) =>
    repo.listProjects(req.query.status),
  );
  app.post<{ Body: Parameters<typeof repo.createProject>[0] }>('/api/projects', async (req, reply) => {
    if (!req.body?.title?.trim()) return reply.code(400).send({ error: 'EMPTY', message: 'Falta el título' });
    return reply.code(201).send(repo.createProject(req.body));
  });
  app.patch<Id & { Body: Parameters<typeof repo.updateProject>[1] }>('/api/projects/:id', async (req) =>
    repo.updateProject(Number(req.params.id), req.body ?? {}),
  );

  // Tareas
  app.get<{ Querystring: { status?: TaskStatus } }>('/api/tasks', async (req) => repo.listTasks(req.query.status));
  app.post<{ Body: { title: string; project_id?: number | null; focus?: boolean } }>(
    '/api/tasks',
    async (req, reply) => {
      if (!req.body?.title?.trim()) return reply.code(400).send({ error: 'EMPTY', message: 'Falta el título' });
      const task = req.body.focus ? repo.createFocusTask(req.body, today()) : repo.createTask(req.body);
      return reply.code(201).send(task);
    },
  );
  app.patch<Id & { Body: Parameters<typeof repo.updateTask>[1] }>('/api/tasks/:id', async (req) =>
    repo.updateTask(Number(req.params.id), req.body ?? {}),
  );
  app.post<Id>('/api/tasks/:id/focus', async (req) => repo.addToFocus(Number(req.params.id), today()));
  app.delete<Id>('/api/tasks/:id/focus', async (req) => repo.removeFromFocus(Number(req.params.id)));

  // Notas / Aparcamiento de ideas
  app.get<{ Querystring: { q?: string } }>('/api/notes', async (req) => repo.listNotes(req.query.q));
  app.post<{ Body: { content: string; title?: string } }>('/api/notes', async (req, reply) => {
    if (!req.body?.content?.trim()) return reply.code(400).send({ error: 'EMPTY', message: 'Nota vacía' });
    return reply.code(201).send(repo.createNote(req.body));
  });
}
