// Nova: clasificación de capturas y briefing matutino.
// De momento usa reglas simples (sin LLM). El siguiente paso es sustituir
// `classify` y `briefingText` por llamadas al LLM con salida estructurada,
// manteniendo estas mismas firmas.
import type { CaptureResult, DailyBriefing, InboxSource } from '../shared/types';
import { today } from './db';
import * as repo from './repo';

type Classification =
  | { kind: 'task'; title: string }
  | { kind: 'note'; content: string }
  | { kind: 'project_update'; project_id: number; save_point: string };

/**
 * Reglas provisionales:
 *  - "tarea: ..." / "todo: ..."           → tarea
 *  - "<proyecto activo>: ..."              → punto de guardado de ese proyecto
 *  - cualquier otra cosa                    → nota (lo más seguro: no roba foco)
 */
export function classify(text: string): Classification {
  const m = text.match(/^\s*([^:]{1,60}):\s*(.+)$/s);
  if (m) {
    const [, prefix, rest] = m;
    const key = prefix.trim().toLowerCase();
    if (key === 'tarea' || key === 'todo') return { kind: 'task', title: rest.trim() };
    const project = repo.listProjects('active').find((p) => p.title.toLowerCase() === key);
    if (project) return { kind: 'project_update', project_id: project.id, save_point: rest.trim() };
  }
  return { kind: 'note', content: text.trim() };
}

export function capture(text: string, source: InboxSource = 'web'): CaptureResult {
  const inboxId = repo.createInbox(text, source);
  const c = classify(text);
  let result: CaptureResult;
  switch (c.kind) {
    case 'task':
      result = { kind: 'task', item: repo.createTask({ title: c.title }) };
      break;
    case 'project_update':
      result = { kind: 'project_update', item: repo.updateProject(c.project_id, { save_point: c.save_point }) };
      break;
    case 'note':
      result = { kind: 'note', item: repo.createNote({ content: c.content }) };
      break;
  }
  repo.markInboxProcessed(inboxId, result.kind, result.item.id);
  return result;
}

export function dailyBriefing(date = today()): DailyBriefing {
  const projects = repo.listProjects('active').map(({ id, title, save_point, next_step }) => ({
    id,
    title,
    save_point,
    next_step,
  }));
  const focus = repo
    .getFocus(date)
    .filter((t) => t.status === 'open')
    .map(({ id, title }) => ({ id, title }));
  const top_task = focus[0] ?? null;

  return { date, top_task, projects, focus, text: briefingText(top_task, projects) };
}

// Tono: cero culpa. Nunca menciona lo que no se hizo ayer.
function briefingText(
  top: DailyBriefing['top_task'],
  projects: DailyBriefing['projects'],
): string {
  const lines = ['☀️ **Buenos días.** Esto es lo que propone Nova para hoy:', ''];

  if (top) {
    lines.push(`🎯 **Lo más importante:** ${top.title}`);
  } else if (projects[0]?.next_step) {
    lines.push(`🎯 **Para arrancar:** ${projects[0].next_step} (${projects[0].title})`);
  } else {
    lines.push('🎯 Hoy no hay nada marcado. Elige una sola cosa y empieza por ahí.');
  }

  if (projects.length) {
    lines.push('', '📌 **Proyectos activos**');
    for (const p of projects) {
      lines.push(`• **${p.title}** — lo dejaste en: ${p.save_point ?? '(sin punto de guardado)'}`);
      if (p.next_step) lines.push(`  ⏱️ Micro-paso de 2 min: ${p.next_step}`);
    }
  }
  return lines.join('\n');
}
