import type { ApiError, CaptureResult, DailyBriefing, Note, Project, Task, TodayResponse } from '../shared/types';

export class ApiFailure extends Error {
  constructor(public body: ApiError) {
    super(body.message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${url}`, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new ApiFailure(data as ApiError);
  return data as T;
}

export const api = {
  today: () => request<TodayResponse>('GET', '/today'),
  capture: (text: string) => request<CaptureResult>('POST', '/inbox', { text, source: 'web' }),
  briefing: () => request<DailyBriefing>('GET', '/daily-briefing'),

  createProject: (title: string, status: Project['status'] = 'active') =>
    request<Project>('POST', '/projects', { title, status }),
  updateProject: (id: number, patch: Partial<Project>) => request<Project>('PATCH', `/projects/${id}`, patch),

  createTask: (title: string, focus = true) => request<Task>('POST', '/tasks', { title, focus }),
  updateTask: (id: number, patch: Partial<Task>) => request<Task>('PATCH', `/tasks/${id}`, patch),
  unfocus: (id: number) => request<Task>('DELETE', `/tasks/${id}/focus`),

  notes: (q = '') => request<Note[]>('GET', `/notes?q=${encodeURIComponent(q)}`),
};
