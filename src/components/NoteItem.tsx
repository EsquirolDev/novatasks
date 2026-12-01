import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Note, NovaChatMessage } from '../../shared/types';
import { ApiFailure, api } from '../api';
import { Icon } from './Icon';

const hour = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });

type Mode = 'view' | 'edit' | 'confirm-delete' | 'nova';

export function NoteItem({ note, onChange }: { note: Note; onChange: () => void }) {
  const [mode, setMode] = useState<Mode>('view');
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    try {
      await api.deleteNote(note.id);
      onChange();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.body.message : 'No se pudo eliminar. Vuelve a probar.');
      setMode('view');
    }
  }

  return (
    <li className="group -mx-3 rounded-sm px-3 py-3.5 transition-colors duration-[var(--duration-fast)] hover:bg-sunken">
      <div className="flex gap-5">
        <time dateTime={note.created_at} className="nv-data w-11 shrink-0 pt-1 font-normal text-ink-subtle">
          {hour.format(new Date(note.created_at))}
        </time>
        <div className="min-w-0 flex-1">
          {mode === 'edit' ? (
            <EditNote
              note={note}
              onCancel={() => setMode('view')}
              onSaved={() => {
                setMode('view');
                onChange();
              }}
            />
          ) : (
            <>
              {note.title && <p className="text-[15px] leading-6 font-semibold text-ink">{note.title}</p>}
              <p className={`text-[15px] leading-6 whitespace-pre-wrap ${note.title ? 'text-ink-muted' : 'text-ink'}`}>
                {note.content}
              </p>
            </>
          )}

          {mode === 'confirm-delete' && (
            <div className="mt-3 flex flex-wrap items-center gap-2" role="alert">
              <span className="text-sm text-ink-muted">¿Eliminar esta idea? No se puede deshacer.</span>
              <button type="button" onClick={remove} className="nv-btn nv-btn-sm border border-danger text-danger">
                Eliminar
              </button>
              <button type="button" onClick={() => setMode('view')} className="nv-btn nv-btn-ghost nv-btn-sm" autoFocus>
                Cancelar
              </button>
            </div>
          )}

          {mode === 'nova' && <NovaChat note={note} onClose={() => setMode('view')} onCreated={onChange} />}

          {error && (
            <p className="nv-data mt-2 flex gap-2 text-danger" role="alert">
              [!] <span className="font-sans font-normal">{error}</span>
            </p>
          )}
        </div>

        {mode === 'view' && (
          <div className="flex shrink-0 items-start gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
            <button
              type="button"
              onClick={() => setMode('nova')}
              className="nv-btn nv-btn-ghost nv-btn-sm text-nova-ink"
              aria-label="Convertir en tarea con Nova"
              title="Hablar con Nova para convertirla en tarea"
            >
              <Icon name="sparkles" size={14} />
              <span className="max-sm:hidden">A tarea</span>
            </button>
            <button type="button" onClick={() => setMode('edit')} className="nv-btn nv-btn-ghost nv-btn-icon" aria-label="Editar idea" title="Editar">
              <Icon name="pencil" size={15} />
            </button>
            <button type="button" onClick={() => setMode('confirm-delete')} className="nv-btn nv-btn-ghost nv-btn-icon" aria-label="Eliminar idea" title="Eliminar">
              <Icon name="trash" size={15} />
            </button>
          </div>
        )}
      </div>
    </li>
  );
}

function EditNote({ note, onCancel, onSaved }: { note: Note; onCancel: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(note.title ?? '');
  const [content, setContent] = useState(note.content);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!content.trim()) return setError('La idea no puede quedar vacía.');
    try {
      await api.updateNote(note.id, { title: title.trim() || null, content: content.trim() });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.body.message : 'No se pudo guardar. Vuelve a probar.');
    }
  }

  const field =
    'w-full rounded-sm border border-line-strong bg-raised px-3 text-[15px] text-ink placeholder:text-ink-subtle focus:border-nova focus:shadow-[0_0_0_3px_var(--nova-soft)] focus:outline-none';

  return (
    <form onSubmit={save} onKeyDown={(e) => e.key === 'Escape' && onCancel()} className="space-y-2">
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Título (opcional)"
        aria-label="Título de la idea"
        className={`${field} h-10 font-semibold`}
      />
      <textarea
        autoFocus
        value={content}
        onChange={(e) => setContent(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save(e);
        }}
        rows={Math.min(8, Math.max(3, content.split('\n').length + 1))}
        aria-label="Contenido de la idea"
        className={`${field} resize-y py-2 leading-6`}
      />
      {error && (
        <p className="nv-data flex gap-2 text-danger" role="alert">
          [!] <span className="font-sans font-normal">{error}</span>
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className="nv-btn nv-btn-primary nv-btn-sm">
          <Icon name="check" size={14} />
          Guardar
        </button>
        <button type="button" onClick={onCancel} className="nv-btn nv-btn-ghost nv-btn-sm">
          Cancelar
        </button>
      </div>
    </form>
  );
}

/** Conversación corta con Nova: propone una tarea a partir de la idea y la afina con lo que le digas. */
function NovaChat({ note, onClose, onCreated }: { note: Note; onClose: () => void; onCreated: () => void }) {
  const [messages, setMessages] = useState<NovaChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [thinking, setThinking] = useState(false);
  const [title, setTitle] = useState('');
  const [keepNote, setKeepNote] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const started = useRef(false);

  async function ask(history: NovaChatMessage[]) {
    setThinking(true);
    setError(null);
    try {
      const res = await api.novaChat(note.id, history);
      setMessages([...history, { role: 'nova', text: res.reply }]);
      if (res.task_title) setTitle(res.task_title);
    } catch (err) {
      setError(err instanceof ApiFailure ? err.body.message : 'Nova no responde. Vuelve a probar.');
    } finally {
      setThinking(false);
    }
  }

  // Al abrir, Nova propone directamente una tarea.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    ask([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function send(e: FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || thinking) return;
    setDraft('');
    const history: NovaChatMessage[] = [...messages, { role: 'user', text }];
    setMessages(history);
    ask(history);
  }

  async function create(focus: boolean) {
    if (!title.trim()) return;
    try {
      await api.noteToTask(note.id, { title: title.trim(), focus, keep_note: keepNote });
      setCreated(focus ? 'Tarea creada y metida en «Hoy».' : 'Tarea creada. La tienes en «Tareas».');
      setTimeout(onCreated, 1200);
    } catch (err) {
      setError(err instanceof ApiFailure ? err.body.message : 'No se pudo crear la tarea. Vuelve a probar.');
    }
  }

  if (created) {
    return (
      <p className="nv-flash nv-data mt-3 flex items-center gap-2 text-success" role="status">
        [✓] <span className="font-sans text-sm font-normal text-ink-muted">{created}</span>
      </p>
    );
  }

  return (
    <div className="mt-4 rounded-md border border-line-strong bg-raised p-4 shadow-[var(--shadow-sm)]">
      <div className="mb-3 flex items-center justify-between">
        <p className="nv-eyebrow text-[11px]">
          <span className="nv-square" />
          Nova · convertir en tarea
        </p>
        <button type="button" onClick={onClose} className="nv-btn nv-btn-ghost nv-btn-icon -my-1 -mr-2" aria-label="Cerrar conversación">
          <Icon name="x" size={15} />
        </button>
      </div>

      <ol className="space-y-2.5" aria-live="polite">
        {messages.map((m, i) => (
          <li key={i} className={`flex ${m.role === 'user' ? 'justify-end' : ''}`}>
            <p
              className={`max-w-[85%] rounded-md px-3 py-2 text-[15px] leading-6 ${
                m.role === 'user' ? 'bg-sunken text-ink' : 'border-l-2 border-nova bg-nova-soft text-ink'
              }`}
            >
              {m.text}
            </p>
          </li>
        ))}
        {thinking && (
          <li className="nv-data flex items-center gap-2 font-normal text-ink-subtle">
            <span className="nv-dot nv-dot-live" /> Nova está pensando…
          </li>
        )}
      </ol>

      {title || messages.length > 0 ? (
        <div className="mt-4 border-t border-line pt-4">
          <label htmlFor={`task-title-${note.id}`} className="nv-eyebrow text-[11px] text-ink-subtle">
            Tarea propuesta
          </label>
          <input
            id={`task-title-${note.id}`}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Escribe la tarea o pídesela a Nova"
            className="mt-1.5 h-10 w-full rounded-sm border border-line-strong bg-surface px-3 text-[15px] text-ink placeholder:text-ink-subtle focus:border-nova focus:outline-none"
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" disabled={!title.trim()} onClick={() => create(false)} className="nv-btn nv-btn-primary nv-btn-sm">
              <Icon name="check" size={14} />
              Crear tarea
            </button>
            <button type="button" disabled={!title.trim()} onClick={() => create(true)} className="nv-btn nv-btn-ghost nv-btn-sm border border-line">
              Crear y meter en Hoy
            </button>
            <label className="ml-auto flex cursor-pointer items-center gap-2 text-sm text-ink-muted">
              <input type="checkbox" checked={keepNote} onChange={(e) => setKeepNote(e.target.checked)} className="nv-check" />
              Mantener la idea aparcada
            </label>
          </div>
        </div>
      ) : null}

      <form onSubmit={send} className="mt-4 flex items-center gap-2 border-t border-line pt-4">
        <span className="font-mono text-sm font-medium text-nova-ink select-none" aria-hidden>
          ›
        </span>
        <label htmlFor={`nova-chat-${note.id}`} className="sr-only">
          Responder a Nova
        </label>
        <input
          id={`nova-chat-${note.id}`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          disabled={thinking}
          placeholder="Afínala con Nova: «más pequeña», «es para el trabajo»…"
          autoComplete="off"
          className="h-9 min-w-0 flex-1 bg-transparent text-[15px] text-ink placeholder:text-ink-subtle focus:outline-none"
        />
        <button type="submit" disabled={!draft.trim() || thinking} className="nv-btn nv-btn-ghost nv-btn-sm" aria-label="Enviar a Nova">
          <Icon name="enter" />
        </button>
      </form>

      {error && (
        <p className="nv-data mt-2 flex gap-2 text-danger" role="alert">
          [!] <span className="font-sans font-normal">{error}</span>
        </p>
      )}
    </div>
  );
}
