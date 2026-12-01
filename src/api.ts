import type { ApiError, CaptureResult, DailyBriefing, Note, NovaChatMessage, NovaChatReply, Project, Task, TodayResponse } from '../shared/types';

/** Todo fallo de la API llega como ApiFailure con un mensaje en castellano listo para mostrar. */
export class ApiFailure extends Error {
  constructor(public body: ApiError, public status = 0) {
    super(body.message);
  }
}

// Lo normal tarda milisegundos; Nova (Claude) puede tardar hasta 30 s y luego cae a las reglas simples.
const TIMEOUT_MS = 15_000;
const NOVA_TIMEOUT_MS = 45_000;

const STATUS_MESSAGE: Record<number, string> = {
  404: 'Ya no existe: puede que la hayas cambiado en otra pestaña.',
  413: 'Es demasiado largo para guardarlo de una vez.',
  429: 'Demasiadas peticiones seguidas. Espera un momento.',
  502: 'El servidor de NovaTasks no responde.',
  503: 'El servidor de NovaTasks no responde.',
  504: 'El servidor de NovaTasks tarda demasiado.',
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
      message: timeout
        ? 'El servidor tarda demasiado en responder.'
        : navigator.onLine
          ? 'No llego al servidor de NovaTasks.'
          : 'Sin conexión a internet.',
    });
  }
  if (res.status === 204) return undefined as T;

  // Un proxy caído devuelve HTML, no JSON: se trata como error del servidor.
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok || data === null) {
    const api = data as Partial<ApiError> | null;
    throw new ApiFailure(
      {
        ...api,
        error: api?.error ?? `HTTP_${res.status}`,
        message: api?.message ?? STATUS_MESSAGE[res.status] ?? 'Algo ha fallado en el servidor.',
      },
      res.status,
    );
  }
  return data as T;
}

/** Mensaje para mostrar a partir de cualquier error. */
export function errorText(err: unknown, fallback = 'Algo ha fallado.'): string {
  const msg = err instanceof ApiFailure ? err.message : fallback;
  return /[.!?…]$/.test(msg) ? msg : `${msg}.`;
}

export const api = {
  today: () => request<TodayResponse>('GET', '/today'),
  capture: (text: string) => request<CaptureResult>('POST', '/inbox', { text, source: 'web' }, NOVA_TIMEOUT_MS),
  briefing: () => request<DailyBriefing>('GET', '/daily-briefing', undefined, NOVA_TIMEOUT_MS),

  createProject: (title: string, status: Project['status'] = 'active') =>
    request<Project>('POST', '/projects', { title, status }),
  updateProject: (id: number, patch: Partial<Project>) => request<Project>('PATCH', `/projects/${id}`, patch),

  createTask: (title: string, focus = true) => request<Task>('POST', '/tasks', { title, focus }),
  updateTask: (id: number, patch: Partial<Task>) => request<Task>('PATCH', `/tasks/${id}`, patch),
  unfocus: (id: number) => request<Task>('DELETE', `/tasks/${id}/focus`),
  focus: (id: number) => request<Task>('POST', `/tasks/${id}/focus`),
  pendingTasks: () => request<Task[]>('GET', '/tasks/pending'),

  notes: (q = '') => request<Note[]>('GET', `/notes?q=${encodeURIComponent(q)}`),
  updateNote: (id: number, patch: { title?: string | null; content?: string }) =>
    request<Note>('PATCH', `/notes/${id}`, patch),
  deleteNote: (id: number) => request<void>('DELETE', `/notes/${id}`),
  novaChat: (id: number, messages: NovaChatMessage[]) =>
    request<NovaChatReply>('POST', `/notes/${id}/nova`, { messages }, NOVA_TIMEOUT_MS),
  noteToTask: (id: number, input: { title: string; focus: boolean; keep_note: boolean }) =>
    request<Task>('POST', `/notes/${id}/to-task`, input),
};
