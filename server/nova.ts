// Nova: clasificación de capturas y briefing matutino.
// Con ANTHROPIC_API_KEY en el .env, Nova usa Claude; sin clave, o si la
// llamada falla, vuelve a las reglas simples de siempre. Nunca se pierde una
// captura: el texto en bruto ya está en `inbox` antes de clasificarlo.
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import type { CaptureResult, DailyBriefing, InboxSource, Project } from '../shared/types';
import { today } from './db';
import * as repo from './repo';

type Classification =
  | { kind: 'task'; title: string }
  | { kind: 'note'; content: string; title?: string | null }
  | { kind: 'project_update'; project_id: number; save_point: string; next_step?: string | null };

const MODEL = process.env.NOVA_MODEL || 'claude-opus-5-5';

const hasCredentials = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

let client: Anthropic | null = null;
function llm(): Anthropic | null {
  if (!hasCredentials()) return null;
  // Timeout corto y un solo reintento: la barra de Nova no puede quedarse colgada.
  client ??= new Anthropic({ timeout: 20_000, maxRetries: 1 });
  return client;
}

// ─── Clasificación ─────────────────────────────────────────────────────────

/**
 * Atajos explícitos (no llaman al LLM):
 *  - "tarea: ..." / "todo: ..."  → tarea
 *  - "<proyecto activo>: ..."     → punto de guardado de ese proyecto
 */
function classifyByPrefix(text: string, projects: Project[]): Classification | null {
  const m = text.match(/^\s*([^:]{1,60}):\s*(.+)$/s);
  if (!m) return null;
  const [, prefix, rest] = m;
  const key = prefix.trim().toLowerCase();
  if (key === 'tarea' || key === 'todo') return { kind: 'task', title: rest.trim() };
  const project = projects.find((p) => p.title.toLowerCase() === key);
  if (project) return { kind: 'project_update', project_id: project.id, save_point: rest.trim() };
  return null;
}

const CaptureSchema = z.object({
  kind: z.enum(['task', 'note', 'project_update']),
  // task: la acción, corta y en infinitivo. note: un título de 2 a 6 palabras.
  // project_update: dónde lo dejó, en sus palabras.
  title: z.string(),
  // Solo para project_update: id de uno de los proyectos activos.
  project_id: z.number().int().nullable(),
  // Solo para project_update, y solo si lo dijo: el siguiente paso de 2 minutos.
  next_step: z.string().nullable(),
});

const CLASSIFY_SYSTEM = `Eres Nova, la asistente de NovaTasks, una app personal contra la procrastinación. \
La persona escribe en una sola barra lo que se le pasa por la cabeza y tú decides dónde va. Todo en castellano.

Tipos:
- "task": algo concreto que tiene que hacer ella misma ("llamar al dentista", "mañana enviar la factura"). \
"title" = la acción, corta, empezando por un verbo en infinitivo, sin fechas de relleno ni "tengo que".
- "project_update": cuenta dónde ha dejado uno de sus proyectos activos o qué ha avanzado en él \
("he terminado el login de X, falta el registro"). Solo si encaja claramente con un proyecto de la lista. \
"title" = dónde lo dejó, en primera persona y fiel a sus palabras. "next_step" = el siguiente paso pequeño, \
solo si lo menciona; si no, null.
- "note": todo lo demás: ideas, reflexiones, cosas para algún día, enlaces, dudas. \
"title" = un título de 2 a 6 palabras.

Ante la duda entre tarea y nota, elige nota: una nota no roba foco y una tarea sí. \
"project_id" y "next_step" son null salvo en "project_update".`;

async function classifyWithLlm(text: string, projects: Project[]): Promise<Classification | null> {
  const api = llm();
  if (!api) return null;

  const list = projects.length
    ? projects.map((p) => `- id ${p.id}: ${p.title}${p.save_point ? ` (lo dejó en: ${p.save_point})` : ''}`).join('\n')
    : '(ninguno)';

  const res = await api.messages.parse({
    model: MODEL,
    max_tokens: 2000,
    output_config: { effort: 'low', format: zodOutputFormat(CaptureSchema) },
    system: CLASSIFY_SYSTEM,
    messages: [{ role: 'user', content: `Proyectos activos:\n${list}\n\nLo que ha escrito:\n${text}` }],
  });
  if (res.stop_reason === 'refusal' || !res.parsed_output) return null;

  const out = res.parsed_output;
  const title = out.title.trim();
  if (out.kind === 'task' && title) return { kind: 'task', title };
  if (out.kind === 'project_update' && title && projects.some((p) => p.id === out.project_id)) {
    return { kind: 'project_update', project_id: out.project_id!, save_point: title, next_step: out.next_step?.trim() || null };
  }
  // Nota (o una respuesta que no encaja): se guarda el texto tal cual.
  return { kind: 'note', content: text.trim(), title: out.kind === 'note' && title ? title : null };
}

export async function classify(text: string): Promise<Classification> {
  const projects = repo.listProjects('active');
  const byPrefix = classifyByPrefix(text, projects);
  if (byPrefix) return byPrefix;
  try {
    const c = await classifyWithLlm(text, projects);
    if (c) return c;
  } catch (err) {
    console.warn('[nova] el LLM no respondió; uso las reglas simples:', err instanceof Error ? err.message : err);
  }
  return { kind: 'note', content: text.trim() };
}

export async function capture(text: string, source: InboxSource = 'web'): Promise<CaptureResult> {
  const inboxId = repo.createInbox(text, source);
  const c = await classify(text);
  let result: CaptureResult;
  switch (c.kind) {
    case 'task':
      result = { kind: 'task', item: repo.createTask({ title: c.title }) };
      break;
    case 'project_update':
      result = {
        kind: 'project_update',
        item: repo.updateProject(c.project_id, {
          save_point: c.save_point,
          ...(c.next_step ? { next_step: c.next_step } : {}),
        }),
      };
      break;
    case 'note':
      result = { kind: 'note', item: repo.createNote({ content: c.content, title: c.title ?? null }) };
      break;
  }
  repo.markInboxProcessed(inboxId, result.kind, result.item.id);
  return result;
}

// ─── Briefing matutino ─────────────────────────────────────────────────────

export async function dailyBriefing(date = today()): Promise<DailyBriefing> {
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

  let text = briefingTemplate(top_task, projects);
  try {
    text = (await briefingWithLlm(date, top_task, focus, projects)) ?? text;
  } catch (err) {
    console.warn('[nova] briefing sin LLM:', err instanceof Error ? err.message : err);
  }
  return { date, top_task, projects, focus, text };
}

const BRIEFING_SYSTEM = `Eres Nova, la asistente de NovaTasks, una app personal contra la procrastinación. \
Escribes el mensaje de buenos días que se publica en Discord. En castellano, cercano y breve (máximo 8 líneas), \
con formato de Discord (**negrita**, viñetas •) y como mucho 3 emojis.

Reglas:
- Cero culpa: nunca menciones lo que no se hizo ayer, retrasos ni "pendientes".
- Una sola cosa primero: destaca lo más importante de hoy; si no hay foco, propone arrancar por el \
micro-paso de 2 minutos de un proyecto activo; si tampoco hay, invita a elegir una sola cosa.
- Para cada proyecto activo, recuerda en una línea dónde lo dejó y, si existe, su micro-paso.
- No inventes tareas, proyectos ni datos que no estén en lo que te paso.
Devuelve solo el mensaje, sin comentarios.`;

async function briefingWithLlm(
  date: string,
  top: DailyBriefing['top_task'],
  focus: DailyBriefing['focus'],
  projects: DailyBriefing['projects'],
): Promise<string | null> {
  const api = llm();
  if (!api) return null;

  const data = JSON.stringify({ fecha: date, lo_mas_importante: top?.title ?? null, foco_de_hoy: focus.map((t) => t.title), proyectos_activos: projects.map(({ title, save_point, next_step }) => ({ title, lo_dejo_en: save_point, micro_paso: next_step })) }, null, 2);

  const res = await api.messages.create({
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: 'low' },
    system: BRIEFING_SYSTEM,
    messages: [{ role: 'user', content: data }],
  });
  if (res.stop_reason === 'refusal') return null;
  const text = res.content
    .flatMap((b) => (b.type === 'text' ? [b.text] : []))
    .join('')
    .trim();
  return text || null;
}

// Plantilla sin LLM. Tono: cero culpa; nunca menciona lo que no se hizo ayer.
function briefingTemplate(top: DailyBriefing['top_task'], projects: DailyBriefing['projects']): string {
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
