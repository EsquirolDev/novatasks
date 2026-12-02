import type { ApiError, AuthResponse, AuthStatus, CaptureResult, DailyBriefing, MailOverview, Note, NovaChatMessage, NovaChatReply, Project, Task, TodayResponse } from '../shared/types';

/** Todo fallo de la API llega como ApiFailure con un mensaje en castellano listo para mostrar. */
export class ApiFailure extends Error {
  constructor(public body: ApiError, public status = 0) {
    super(body.message);
  }
}

// Lo normal tarda milisegundos; Nova (Claude) puede tardar hasta 30 s y luego cae a las reglas simples.
const TIMEOUT_MS = 15_000;
const NOVA_TIMEOUT_MS = 45_000;

const DOWN = 'El servidor de NovaTasks no responde.';
const SLOW = 'El servidor de NovaTasks tarda demasiado en responder.';
const STATUS_MESSAGE: Record<number, string> = {
  404: 'Ya no existe; puede que lo cambiaras en otra pestaña.',
  413: 'Es demasiado largo para guardarlo de una vez.',
  429: 'Demasiadas peticiones seguidas.',
  502: DOWN,
  503: DOWN,
  504: SLOW,
};

async function request<T>(method: string, url: string, body?: unknown, timeoutMs = TIMEOUT_MS): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${url}`, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const timeout = err instanceof DOMException && err.name === 'TimeoutError';
    throw new ApiFailure({
      error: timeout ? 'TIMEOUT' : 'NETWORK',
      message: timeout ? SLOW : navigator.onLine ? DOWN : 'No tienes conexión a internet.',
    });
  }
  if (res.status === 204) return undefined as T;

  // Sesión caducada o cerrada en otra pestaña: la app vuelve a la pantalla de entrada.
  if (res.status === 401 && !url.startsWith('/auth/')) window.dispatchEvent(new Event(SESSION_LOST));

  // Un proxy caído devuelve HTML, no JSON: se trata como error del servidor.
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok || data === null) {
    const api = data as Partial<ApiError> | null;
    throw new ApiFailure(
      {
        ...api,
        error: api?.error ?? `HTTP_${res.status}`,
        message: api?.message ?? STATUS_MESSAGE[res.status] ?? 'Ha fallado algo en el servidor.',
      },
      res.status,
    );
  }
  return data as T;
}

/** Se lanza en `window` cuando la API responde que no hay sesión. */
export const SESSION_LOST = 'novatasks:session-lost';

const sentence = (s: string) => (/[.!?…»]$/.test(s) ? s : `${s}.`);

/** ¿Merece la pena reintentar tal cual? (red, servidor caído o saturado; no un dato rechazado). */
export function isTransient(err: unknown): boolean {
  return !(err instanceof ApiFailure) || err.status === 0 || err.status === 429 || err.status >= 500;
}

/**
 * Mensaje de error completo: qué no se hizo, por qué y qué hacer.
 * «No se pudo pasar a hoy. El foco de hoy está lleno: saca una con «Hoy no» y vuelve a probar.»
 * «No se pudo soltar. El servidor de NovaTasks no responde. Vuelve a probar en un momento.»
 */
export function errorText(err: unknown, action?: string, { retryHint = true } = {}): string {
  const reason = err instanceof ApiFailure ? sentence(err.message) : 'Ha fallado algo inesperado.';
  const retry = action && retryHint && isTransient(err) ? 'Vuelve a probar en un momento.' : '';
  return [action, reason, retry].filter(Boolean).join(' ');
}

export const api = {
  me: () => request<AuthStatus>('GET', '/auth/me'),
  login: (email: string, password: string) => request<AuthResponse>('POST', '/auth/login', { email, password }),
  logout: () => request<void>('POST', '/auth/logout'),

  today: () => request<TodayResponse>('GET', '/today'),
  capture: (text: string) => request<CaptureResult>('POST', '/inbox', { text, source: 'web' }, NOVA_TIMEOUT_MS),
  briefing: () => request<DailyBriefing>('GET', '/daily-briefing', undefined, NOVA_TIMEOUT_MS),

  createProject: (title: string, status: Project['status'] = 'active') =>
    request<Project>('POST', '/projects', { title, status }),
  updateProject: (id: number, patch: Partial<Project>) => request<Project>('PATCH', `/projects/${id}`, patch),
  deleteProject: (id: number) => request<void>('DELETE', `/projects/${id}`),

  createTask: (title: string, focus = true) => request<Task>('POST', '/tasks', { title, focus }),
  updateTask: (id: number, patch: Partial<Task>) => request<Task>('PATCH', `/tasks/${id}`, patch),
  unfocus: (id: number) => request<Task>('DELETE', `/tasks/${id}/focus`),
  focus: (id: number) => request<Task>('POST', `/tasks/${id}/focus`),
  pendingTasks: () => request<Task[]>('GET', '/tasks/pending'),

  mail: () => request<MailOverview>('GET', '/mail'),
  syncMail: () => request<MailOverview>('POST', '/mail/sync', undefined, 90_000),
  deleteMail: (id: number) => request<void>('DELETE', `/mail/${id}`),
  dismissMail: (id: number, dismissed: boolean) => request<MailOverview>('PATCH', `/mail/${id}`, { dismissed }),

  notes: (q = '') => request<Note[]>('GET', `/notes?q=${encodeURIComponent(q)}`),
  updateNote: (id: number, patch: { title?: string | null; content?: string }) =>
    request<Note>('PATCH', `/notes/${id}`, patch),
  deleteNote: (id: number) => request<void>('DELETE', `/notes/${id}`),
  novaChat: (id: number, messages: NovaChatMessage[]) =>
    request<NovaChatReply>('POST', `/notes/${id}/nova`, { messages }, NOVA_TIMEOUT_MS),
  noteToTask: (id: number, input: { title: string; focus: boolean; keep_note: boolean }) =>
    request<Task>('POST', `/notes/${id}/to-task`, input),
};
