// Nova: clasificación de capturas y briefing matutino.
// Nova usa Claude a través del CLI de Claude Code instalado en este equipo
// (`claude -p`), con la suscripción de la sesión iniciada: no hace falta clave
// de la API. Si el CLI no está, tarda demasiado o falla, Nova vuelve a las
// reglas simples. Nunca se pierde una captura: el texto en bruto ya está en
// `inbox` antes de clasificarlo.
import { execFile } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { LIMITS } from '../shared/types';
import type { CaptureResult, DailyBriefing, InboxSource, NovaChatMessage, NovaChatReply, Project } from '../shared/types';
import { today } from './db';
import { DomainError, type Repo } from './repo';

type Classification =
  | { kind: 'task'; title: string }
  | { kind: 'note'; content: string; title?: string | null }
  | { kind: 'project_update'; project_id: number; save_point: string; next_step?: string | null };

const MODEL = process.env.NOVA_MODEL || 'claude-sonnet-5-5';
const CLAUDE_BIN = process.env.CLAUDE_BIN || join(homedir(), '.local/bin/claude');
const ENABLED = process.env.NOVA_LLM !== 'off';

/**
 * Una sola respuesta de Claude, sin herramientas, sin MCP, sin hooks ni
 * ajustes del usuario y sin guardar la sesión. Se ejecuta en el directorio
 * temporal para que no cargue ningún CLAUDE.md.
 */
function askClaude(opts: { system: string; prompt: string; schema?: object; timeoutMs: number }): Promise<{ result: string; structured_output?: unknown }> {
  const args = [
    '-p', '--output-format', 'json',
    '--model', MODEL, '--effort', 'low',
    '--tools', '', '--setting-sources', '', '--strict-mcp-config',
    '--no-session-persistence', '--disable-slash-commands',
    '--system-prompt', opts.system,
    ...(opts.schema ? ['--json-schema', JSON.stringify(opts.schema)] : []),
  ];
  return new Promise((resolve, reject) => {
    const child = execFile(
      CLAUDE_BIN,
      args,
      { cwd: tmpdir(), timeout: opts.timeoutMs, maxBuffer: 4 * 1024 * 1024, env: { ...process.env, ANTHROPIC_API_KEY: '' } },
      (err, stdout, stderr) => {
        // Sin el comando completo en el error: lleva el prompt dentro.
        if (err) return reject(new Error(err.killed ? `sin respuesta en ${opts.timeoutMs / 1000} s` : stderr.trim().split('\n').pop() || `código ${err.code}`));
        try {
          const out = JSON.parse(stdout);
          if (out.is_error || out.subtype !== 'success') return reject(new Error(String(out.result ?? out.subtype)));
          resolve(out);
        } catch (e) {
          reject(e);
        }
      },
    );
    // El texto va por stdin: así no aparece en la lista de procesos.
    child.stdin?.end(opts.prompt);
  });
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
  if (key === 'tarea' || key === 'todo') {
    // Una «tarea» de varios párrafos es en realidad una idea: se aparca entera.
    const title = rest.trim();
    return title.length <= LIMITS.title ? { kind: 'task', title } : { kind: 'note', content: title };
  }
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

// El CLI no acepta la clave "$schema" que añade zod.
const { $schema: _, ...CAPTURE_JSON_SCHEMA } = z.toJSONSchema(CaptureSchema);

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
  if (!ENABLED) return null;

  const list = projects.length
    ? projects.map((p) => `- id ${p.id}: ${p.title}${p.save_point ? ` (lo dejó en: ${p.save_point})` : ''}`).join('\n')
    : '(ninguno)';

  const res = await askClaude({
    system: CLASSIFY_SYSTEM,
    prompt: `Proyectos activos:\n${list}\n\nLo que ha escrito:\n${text}`,
    schema: CAPTURE_JSON_SCHEMA,
    timeoutMs: 30_000,
  });
  const parsed = CaptureSchema.safeParse(res.structured_output);
  if (!parsed.success) return null;

  const out = parsed.data;
  const title = out.title.trim();
  if (out.kind === 'task' && title && title.length <= LIMITS.title) return { kind: 'task', title };
  if (out.kind === 'project_update' && title && projects.some((p) => p.id === out.project_id)) {
    return { kind: 'project_update', project_id: out.project_id!, save_point: title, next_step: out.next_step?.trim() || null };
  }
  // Nota (o una respuesta que no encaja): se guarda el texto tal cual.
  return { kind: 'note', content: text.trim(), title: out.kind === 'note' && title ? title : null };
}

export async function classify(repo: Repo, text: string): Promise<Classification> {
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

export async function capture(repo: Repo, text: string, source: InboxSource = 'web'): Promise<CaptureResult> {
  const inboxId = repo.createInbox(text, source);
  const c = await classify(repo, text);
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

// ─── Conversar sobre una idea ──────────────────────────────────────────────

const NoteChatSchema = z.object({
  // Lo que Nova le dice a la persona: breve, cercano, como mucho una pregunta.
  reply: z.string(),
  // La tarea que propone ahora mismo, o null si aún no ve una acción concreta.
  task_title: z.string().nullable(),
});
const { $schema: __, ...NOTE_CHAT_JSON_SCHEMA } = z.toJSONSchema(NoteChatSchema);

const NOTE_CHAT_SYSTEM = `Eres Nova, la asistente de NovaTasks, una app personal contra la procrastinación. \
La persona tiene una idea aparcada y quiere convertirla en una tarea concreta. Habláis en castellano.

- Propón siempre la mejor tarea que veas en "task_title": una sola acción concreta y pequeña, que empiece por un \
verbo en infinitivo, de menos de 80 caracteres, sin fechas de relleno ni "tengo que". Si la idea es grande, \
propón el primer paso realista, no el proyecto entero.
- "reply": una o dos frases, cercanas y sin culpa. Explica en pocas palabras por qué propones esa tarea y, solo \
si de verdad hace falta, haz UNA pregunta para afinarla.
- Si la persona te corrige o te da más contexto, ajusta la tarea a lo que dice.
- Si no hay ninguna acción posible (es solo una reflexión), "task_title" = null y dilo con naturalidad.
- No inventes datos que no estén en la idea ni en la conversación.`;

function fallbackTitle(content: string, title: string | null): string {
  const base = (title || content).trim().split('\n')[0];
  return base.length > 80 ? `${base.slice(0, 77)}…` : base;
}

export async function chatAboutNote(repo: Repo, noteId: number, messages: NovaChatMessage[]): Promise<NovaChatReply> {
  const note = repo.getNote(noteId);
  if (!note) throw new DomainError('NOT_FOUND', 'Esta idea ya no existe', 404);

  const fallback: NovaChatReply = {
    reply: 'Ahora mismo no puedo consultar a Claude, así que te propongo la idea tal cual como tarea. Cámbiala a tu gusto.',
    task_title: fallbackTitle(note.content, note.title),
    llm: false,
  };
  if (!ENABLED) return fallback;

  const history = messages
    .slice(-12)
    .map((m) => `${m.role === 'user' ? 'Persona' : 'Nova'}: ${m.text.trim()}`)
    .join('\n');
  const prompt = `Idea aparcada${note.title ? ` («${note.title}»)` : ''}:\n${note.content}\n\n${
    history ? `Conversación hasta ahora:\n${history}\n\nResponde al último mensaje de la persona.` : 'Propón la tarea.'
  }`;

  try {
    const res = await askClaude({ system: NOTE_CHAT_SYSTEM, prompt, schema: NOTE_CHAT_JSON_SCHEMA, timeoutMs: 45_000 });
    const parsed = NoteChatSchema.safeParse(res.structured_output);
    if (!parsed.success || !parsed.data.reply.trim()) return fallback;
    return { reply: parsed.data.reply.trim(), task_title: parsed.data.task_title?.trim() || null, llm: true };
  } catch (err) {
    console.warn('[nova] chat de idea sin LLM:', err instanceof Error ? err.message : err);
    return fallback;
  }
}

// ─── Briefing matutino ─────────────────────────────────────────────────────

export async function dailyBriefing(repo: Repo, date = today()): Promise<DailyBriefing> {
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
  if (!ENABLED) return null;

  const data = JSON.stringify(
    {
      fecha: date,
      lo_mas_importante: top?.title ?? null,
      foco_de_hoy: focus.map((t) => t.title),
      proyectos_activos: projects.map(({ title, save_point, next_step }) => ({ title, lo_dejo_en: save_point, micro_paso: next_step })),
    },
    null,
    2,
  );
  const res = await askClaude({ system: BRIEFING_SYSTEM, prompt: data, timeoutMs: 90_000 });
  return res.result.trim() || null;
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
