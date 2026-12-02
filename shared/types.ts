// Tipos compartidos entre la API (server/) y la web (src/).
// Reflejan 1:1 las tablas de server/schema.sql.

export type ProjectStatus = 'active' | 'paused' | 'done';
export type TaskStatus = 'open' | 'done' | 'dropped';
export type InboxKind = 'task' | 'note' | 'project_update';
export type InboxSource = 'web' | 'discord' | 'voice' | 'api';

export const MAX_ACTIVE_PROJECTS = 2;
export const MAX_FOCUS_TASKS = 5;

// Longitudes máximas: las comprueba la API y las respetan los campos de la web.
export const LIMITS = {
  title: 200, // tareas, proyectos y títulos de ideas
  text: 5000, // capturas y contenido de ideas
  savePoint: 1000, // punto de guardado y micro-paso
  name: 80, // nombre de la cuenta
  email: 254,
  passwordMin: 8,
  passwordMax: 200,
} as const;

// ─── Cuentas ───────────────────────────────────────────────────────────────

export interface User {
  id: number;
  email: string;
  name: string;
  created_at: string;
}

export interface AuthResponse {
  user: User;
}

export interface AuthStatus {
  user: User | null;
}

export interface Project {
  id: number;
  title: string;
  status: ProjectStatus;
  save_point: string | null; // "¿Dónde lo dejé?"
  next_step: string | null; // micro-paso de 2 minutos
  created_at: string;
  updated_at: string;
}

export interface ProjectLogEntry {
  id: number;
  project_id: number;
  save_point: string;
  next_step: string | null;
  created_at: string;
}

export interface Task {
  id: number;
  title: string;
  project_id: number | null;
  status: TaskStatus;
  focus_date: string | null; // 'YYYY-MM-DD'
  focus_rank: number | null; // 1..5
  created_at: string;
  completed_at: string | null;
}

export interface Note {
  id: number;
  title: string | null;
  content: string;
  project_id: number | null;
  created_at: string;
}

export interface InboxItem {
  id: number;
  raw_text: string;
  source: InboxSource;
  kind: InboxKind | null;
  target_id: number | null;
  created_at: string;
  processed_at: string | null;
}

// ─── Correos del portafolio ────────────────────────────────────────────────

/** pending = te toca contestar; replied = tu respuesta es lo último; dismissed = no hace falta. */
export type ContactMailState = 'pending' | 'replied' | 'dismissed';

export interface ContactMail {
  id: number;
  thread_id: string;
  name: string;
  email: string;
  company: string | null;
  message: string;
  received_at: string;
  last_in_at: string;
  replied_at: string | null;
  dismissed_at: string | null;
  deleted_at: string | null;
  state: ContactMailState;
  gmail_url: string; // abre el hilo en Gmail
}

export interface MailOverview {
  configured: boolean; // false = sin GMAIL_USER / GMAIL_APP_PASSWORD (o no es tu cuenta)
  last_sync: string | null; // última revisión de Gmail que fue bien
  error: string | null; // por qué falló la última revisión
  mails: ContactMail[]; // pendientes primero, luego el resto; del más nuevo al más viejo
}

// ─── Respuestas de la API ──────────────────────────────────────────────────

export interface TodayResponse {
  date: string;
  projects: Project[]; // activos (máx. 2)
  paused: Project[]; // en pausa, del más reciente al más antiguo
  done: Project[]; // completados, del más reciente al más antiguo
  focus: Task[]; // foco de hoy ordenado por rango (máx. 5)
}

export type CaptureResult =
  | { kind: 'task'; item: Task }
  | { kind: 'note'; item: Note }
  | { kind: 'project_update'; item: Project };

export interface DailyBriefing {
  date: string;
  top_task: Pick<Task, 'id' | 'title'> | null;
  projects: Pick<Project, 'id' | 'title' | 'save_point' | 'next_step'>[];
  focus: Pick<Task, 'id' | 'title'>[];
  text: string; // mensaje listo para publicar en Discord / leer por voz
}

export interface NovaChatMessage {
  role: 'user' | 'nova';
  text: string;
}

/** Respuesta de Nova al conversar sobre una idea del aparcamiento. */
export interface NovaChatReply {
  reply: string;
  task_title: string | null; // tarea propuesta (null si no ve una tarea clara)
  llm: boolean; // false = respuesta de respaldo, sin Claude
}

export interface ApiError {
  error: string;
  message: string;
  active?: Project[]; // en MAX_ACTIVE_PROJECTS: qué proyectos puedes pausar
}
