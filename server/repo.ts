// Acceso a datos. SQL directo y síncrono: better-sqlite3 es rápido y simple.
// Cada persona tiene su propia base de datos: createRepo(db) da las funciones
// de acceso ligadas a ella (ver auth.ts → repoFor).
import type Database from 'better-sqlite3';
import type { ContactMail, ContactMailState, InboxKind, InboxSource, Note, Project, ProjectStatus, Task, TaskStatus } from '../shared/types';
import { MAX_FOCUS_TASKS } from '../shared/types';
import { nowIso } from './db';

export class DomainError extends Error {
  constructor(public code: string, message: string, public status = 409) {
    super(message);
  }
}

export type Repo = ReturnType<typeof createRepo>;

export function createRepo(db: Database.Database) {
  // ─── Proyectos ─────────────────────────────────────────────────────────────

  function listProjects(status?: ProjectStatus): Project[] {
    return status
      ? (db.prepare('SELECT * FROM projects WHERE status = ? ORDER BY updated_at DESC').all(status) as Project[])
      : (db.prepare('SELECT * FROM projects ORDER BY updated_at DESC').all() as Project[]);
  }

  function getProject(id: number): Project | undefined {
    return db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as Project | undefined;
  }

  function createProject(input: {
    title: string;
    status?: ProjectStatus;
    save_point?: string | null;
    next_step?: string | null;
  }): Project {
    return withActiveLimit(() => {
      const { lastInsertRowid } = db
        .prepare('INSERT INTO projects (title, status, save_point, next_step) VALUES (?, ?, ?, ?)')
        .run(input.title, input.status ?? 'paused', input.save_point ?? null, input.next_step ?? null);
      return getProject(Number(lastInsertRowid))!;
    });
  }

  type ProjectPatch = Partial<Pick<Project, 'title' | 'status' | 'save_point' | 'next_step'>>;

  const updateProject = db.transaction((id: number, patch: ProjectPatch): Project => {
    const current = getProject(id);
    if (!current) throw new DomainError('NOT_FOUND', 'Este proyecto ya no existe', 404);

    const next = { ...current, ...stripUndefined(patch) };
    withActiveLimit(() =>
      db
        .prepare(
          'UPDATE projects SET title = ?, status = ?, save_point = ?, next_step = ?, updated_at = ? WHERE id = ?',
        )
        .run(next.title, next.status, next.save_point, next.next_step, nowIso(), id),
    );

    // Cada nuevo punto de guardado queda en el historial.
    if (patch.save_point && patch.save_point !== current.save_point) {
      db.prepare('INSERT INTO project_log (project_id, save_point, next_step) VALUES (?, ?, ?)').run(
        id,
        patch.save_point,
        next.next_step,
      );
    }
    return getProject(id)!;
  });

  /** Borra el proyecto y su historial. Sus tareas e ideas se quedan, sin proyecto. */
  function deleteProject(id: number): void {
    const { changes } = db.prepare('DELETE FROM projects WHERE id = ?').run(id);
    if (!changes) throw new DomainError('NOT_FOUND', 'Este proyecto ya no existe', 404);
  }

  /** Traduce el RAISE del trigger a un error de dominio con los activos actuales. */
  function withActiveLimit<T>(fn: () => T): T {
    try {
      return fn();
    } catch (err) {
      if (err instanceof Error && err.message.includes('MAX_ACTIVE_PROJECTS')) {
        throw new DomainError(
          'MAX_ACTIVE_PROJECTS',
          'Ya tienes 2 proyectos activos. Pausa uno para dejar sitio a otro',
        );
      }
      throw err;
    }
  }

  // ─── Tareas ────────────────────────────────────────────────────────────────

  function listTasks(status: TaskStatus = 'open'): Task[] {
    return db.prepare('SELECT * FROM tasks WHERE status = ? ORDER BY created_at DESC').all(status) as Task[];
  }

  function getTask(id: number): Task | undefined {
    return db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as Task | undefined;
  }

  function createTask(input: { title: string; project_id?: number | null }): Task {
    const { lastInsertRowid } = db
      .prepare('INSERT INTO tasks (title, project_id) VALUES (?, ?)')
      .run(input.title, input.project_id ?? null);
    return getTask(Number(lastInsertRowid))!;
  }

  function updateTask(id: number, patch: Partial<Pick<Task, 'title' | 'status' | 'project_id'>>): Task {
    const current = getTask(id);
    if (!current) throw new DomainError('NOT_FOUND', 'Esta tarea ya no existe', 404);
    const next = { ...current, ...stripUndefined(patch) };
    if (!next.title?.trim()) throw new DomainError('EMPTY', 'La tarea necesita un título', 400);
    const completedAt =
      next.status === 'done' ? (current.completed_at ?? nowIso()) : null;
    db.prepare('UPDATE tasks SET title = ?, status = ?, project_id = ?, completed_at = ? WHERE id = ?').run(
      next.title,
      next.status,
      next.project_id,
      completedAt,
      id,
    );
    return getTask(id)!;
  }

  /** Tareas abiertas que no están en el foco de hoy: la bandeja de «Tareas». */
  function listPendingTasks(date: string): Task[] {
    return db
      .prepare(
        "SELECT * FROM tasks WHERE status = 'open' AND (focus_date IS NULL OR focus_date <> ?) ORDER BY created_at DESC",
      )
      .all(date) as Task[];
  }

  /** Crea la tarea y la mete en el foco de hoy en un solo paso (o nada). */
  const createFocusTask = db.transaction(
    (input: { title: string; project_id?: number | null }, date: string): Task => addToFocus(createTask(input).id, date),
  );

  function getFocus(date: string): Task[] {
    return db.prepare('SELECT * FROM tasks WHERE focus_date = ? ORDER BY focus_rank').all(date) as Task[];
  }

  /** Mete una tarea en el foco del día, en el primer hueco libre (1..5). */
  const addToFocus = db.transaction((id: number, date: string): Task => {
    const task = getTask(id);
    if (!task) throw new DomainError('NOT_FOUND', 'Esta tarea ya no existe', 404);
    if (task.focus_date === date) return task;

    const used = new Set(getFocus(date).map((t) => t.focus_rank));
    const free = [1, 2, 3, 4, 5].find((r) => !used.has(r));
    if (!free) {
      throw new DomainError('FOCUS_FULL', `El foco de hoy está lleno (${MAX_FOCUS_TASKS} tareas): saca una con «Hoy no» y vuelve a probar`);
    }
    db.prepare('UPDATE tasks SET focus_date = ?, focus_rank = ? WHERE id = ?').run(date, free, id);
    return getTask(id)!;
  });

  function removeFromFocus(id: number): Task {
    if (!getTask(id)) throw new DomainError('NOT_FOUND', 'Esta tarea ya no existe', 404);
    db.prepare('UPDATE tasks SET focus_date = NULL, focus_rank = NULL WHERE id = ?').run(id);
    return getTask(id)!;
  }

  // ─── Notas ─────────────────────────────────────────────────────────────────

  function listNotes(q?: string): Note[] {
    if (!q?.trim()) return db.prepare('SELECT * FROM notes ORDER BY created_at DESC').all() as Note[];
    // % y _ se buscan tal cual, no como comodines.
    const like = `%${q.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    return db
      .prepare("SELECT * FROM notes WHERE content LIKE ? ESCAPE '\\' OR title LIKE ? ESCAPE '\\' ORDER BY created_at DESC")
      .all(like, like) as Note[];
  }

  function createNote(input: { content: string; title?: string | null; project_id?: number | null }): Note {
    const { lastInsertRowid } = db
      .prepare('INSERT INTO notes (title, content, project_id) VALUES (?, ?, ?)')
      .run(input.title ?? null, input.content, input.project_id ?? null);
    return db.prepare('SELECT * FROM notes WHERE id = ?').get(Number(lastInsertRowid)) as Note;
  }

  function getNote(id: number): Note | undefined {
    return db.prepare('SELECT * FROM notes WHERE id = ?').get(id) as Note | undefined;
  }

  function updateNote(id: number, patch: { title?: string | null; content?: string }): Note {
    const current = getNote(id);
    if (!current) throw new DomainError('NOT_FOUND', 'Esta idea ya no existe', 404);
    const next = { ...current, ...stripUndefined(patch) };
    if (!next.content?.trim()) throw new DomainError('EMPTY', 'La idea no puede quedar vacía', 400);
    db.prepare('UPDATE notes SET title = ?, content = ? WHERE id = ?').run(next.title?.trim() || null, next.content.trim(), id);
    return getNote(id)!;
  }

  function deleteNote(id: number): void {
    const { changes } = db.prepare('DELETE FROM notes WHERE id = ?').run(id);
    if (!changes) throw new DomainError('NOT_FOUND', 'Esta idea ya no existe', 404);
  }

  /** Convierte una idea en tarea (opcionalmente en el foco de hoy). Todo o nada. */
  const noteToTask = db.transaction(
    (id: number, input: { title: string; focus: boolean; keep_note: boolean }, date: string): Task => {
      const note = getNote(id);
      if (!note) throw new DomainError('NOT_FOUND', 'Esta idea ya no existe', 404);
      const data = { title: input.title.trim(), project_id: note.project_id };
      const task = input.focus ? createFocusTask(data, date) : createTask(data);
      if (!input.keep_note) deleteNote(id);
      return task;
    },
  );

  // ─── Bandeja de entrada ────────────────────────────────────────────────────

  function createInbox(raw_text: string, source: InboxSource): number {
    return Number(db.prepare('INSERT INTO inbox (raw_text, source) VALUES (?, ?)').run(raw_text, source).lastInsertRowid);
  }

  function markInboxProcessed(id: number, kind: InboxKind, target_id: number) {
    db.prepare('UPDATE inbox SET kind = ?, target_id = ?, processed_at = ? WHERE id = ?').run(kind, target_id, nowIso(), id);
  }

  // ─── Correos del portafolio ────────────────────────────────────────────────

  type MailRow = Omit<ContactMail, 'state' | 'gmail_url'>;

  /** Guarda (o actualiza) el hilo tal como está en Gmail. No toca el descarte manual. */
  function upsertContactMail(m: Omit<MailRow, 'id' | 'dismissed_at' | 'deleted_at'> & { synced_at: string }): void {
    db.prepare(
      `INSERT INTO contact_mails (thread_id, name, email, company, message, received_at, last_in_at, replied_at, synced_at)
       VALUES (@thread_id, @name, @email, @company, @message, @received_at, @last_in_at, @replied_at, @synced_at)
       ON CONFLICT(thread_id) DO UPDATE SET
         name = excluded.name, email = excluded.email, company = excluded.company, message = excluded.message,
         received_at = excluded.received_at, last_in_at = excluded.last_in_at,
         replied_at = excluded.replied_at, synced_at = excluded.synced_at`,
    ).run(m);
  }

  function mailState(m: MailRow): ContactMailState {
    // Si te vuelve a escribir después de contestar o descartar, vuelve a estar pendiente.
    if (m.replied_at && m.replied_at >= m.last_in_at) return 'replied';
    if (m.dismissed_at && m.dismissed_at >= m.last_in_at) return 'dismissed';
    return 'pending';
  }

  function listContactMails(gmailUrl: (threadId: string) => string): ContactMail[] {
    const rows = db
      .prepare('SELECT * FROM contact_mails WHERE deleted_at IS NULL ORDER BY received_at DESC')
      .all() as MailRow[];
    const mails = rows.map((m) => ({ ...m, state: mailState(m), gmail_url: gmailUrl(m.thread_id) }));
    return [...mails.filter((m) => m.state === 'pending'), ...mails.filter((m) => m.state !== 'pending')];
  }

  function dismissContactMail(id: number, dismissed: boolean): void {
    const { changes } = db
      .prepare('UPDATE contact_mails SET dismissed_at = ? WHERE id = ? AND deleted_at IS NULL')
      .run(dismissed ? nowIso() : null, id);
    if (!changes) throw new DomainError('NOT_FOUND', 'Este correo ya no existe', 404);
  }

  /** Lo quita de NovaTasks para siempre (la fila queda marcada para que Gmail no lo vuelva a traer). */
  function deleteContactMail(id: number): void {
    const { changes } = db
      .prepare('UPDATE contact_mails SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL')
      .run(nowIso(), id);
    if (!changes) throw new DomainError('NOT_FOUND', 'Este correo ya no existe', 404);
  }

  return {
    upsertContactMail,
    deleteContactMail,
    listContactMails,
    dismissContactMail,
    listProjects,
    getProject,
    createProject,
    updateProject,
    listTasks,
    getTask,
    createTask,
    updateTask,
    listPendingTasks,
    createFocusTask,
    getFocus,
    addToFocus,
    removeFromFocus,
    listNotes,
    createNote,
    getNote,
    updateNote,
    deleteProject,
    deleteNote,
    noteToTask,
    createInbox,
    markInboxProcessed,
  };
}

function stripUndefined<T extends object>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
}
