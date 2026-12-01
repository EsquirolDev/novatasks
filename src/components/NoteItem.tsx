import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LIMITS, type Note, type NovaChatMessage } from '../../shared/types';
import { api, errorText } from '../api';
import { useAction } from '../hooks';
import { Icon } from './Icon';

const hour = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });

type Mode = 'view' | 'edit' | 'confirm-delete' | 'nova';

export function NoteItem({ note, onChange }: { note: Note; onChange: () => void }) {
  const [mode, setMode] = useState<Mode>('view');
  const { run, busy, error } = useAction();

  async function remove() {
    if (await run(() => api.deleteNote(note.id), 'No se pudo eliminar la idea.')) onChange();
    else setMode('view');
  }

  return (
    <li className="group py-4">
      <div className="flex gap-x-5 gap-y-1 max-sm:flex-wrap">
        <time dateTime={note.created_at} className="nv-meta w-11 shrink-0 pt-0.5 max-sm:w-full">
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
              {note.title && (
                <p dir="auto" className="nv-user leading-6 font-semibold text-ink">
                  {note.title}
                </p>
              )}
              <p dir="auto" className={`nv-user max-w-[65ch] leading-6 whitespace-pre-wrap ${note.title ? 'text-ink-muted' : 'text-ink'}`}>
                {note.content}
              </p>
            </>
          )}

          {mode === 'confirm-delete' && (
            <div className="mt-3 flex flex-wrap items-center gap-2" role="alert">
              <span className="text-sm text-ink-muted">¿Eliminar esta idea? No se puede deshacer.</span>
              <button type="button" onClick={remove} disabled={busy} className="nv-btn nv-btn-danger nv-btn-sm">
                {busy ? 'Eliminando…' : 'Eliminar idea'}
              </button>
              <button type="button" onClick={() => setMode('view')} className="nv-btn nv-btn-ghost nv-btn-sm" autoFocus>
                Cancelar
              </button>
            </div>
          )}

          {mode === 'nova' && <NovaChat note={note} onClose={() => setMode('view')} onCreated={onChange} />}

          {error && (
            <p className="nv-alert mt-2" role="alert">
              {error}
            </p>
          )}
        </div>

        {mode === 'view' && (
          <div className="flex shrink-0 items-start gap-1 max-sm:w-full max-sm:justify-end opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
            <button
              type="button"
              onClick={() => setMode('nova')}
              className="nv-btn nv-btn-ghost nv-btn-sm text-ink"
              aria-label="Convertir en tarea con Nova"
              title="Nova te propone una tarea a partir de esta idea"
            >
              <Icon name="arrowRight" size={14} className="rtl:-scale-x-100" />
              <span>Convertir en tarea</span>
            </button>
            <button type="button" onClick={() => setMode('edit')} className="nv-btn nv-btn-ghost nv-btn-icon" aria-label="Editar idea" title="Editar">
              <Icon name="pencil" size={15} />
            </button>
            <button type="button" onClick={() => setMode('confirm-delete')} className="nv-btn nv-btn-ghost nv-btn-icon -mr-2 pointer-coarse:-mr-3.5" aria-label="Eliminar idea" title="Eliminar">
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
  const { run, busy, error, setError } = useAction();

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!content.trim()) return setError('La idea no puede quedar vacía.');
    const patch = { title: title.trim() || null, content: content.trim() };
    if (await run(() => api.updateNote(note.id, patch), 'No se pudo guardar la idea.')) onSaved();
  }

  return (
    <form onSubmit={save} onKeyDown={(e) => e.key === 'Escape' && onCancel()} className="space-y-2">
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Título (opcional)"
        maxLength={LIMITS.title}
        dir="auto"
        aria-label="Título de la idea"
        className="nv-textfield font-semibold"
      />
      <textarea
        autoFocus
        value={content}
        onChange={(e) => setContent(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save(e);
        }}
        rows={Math.min(8, Math.max(3, content.split('\n').length + 1))}
        maxLength={LIMITS.text}
        dir="auto"
        aria-label="Contenido de la idea"
        aria-describedby={`note-${note.id}-hint`}
        className="nv-textarea"
      />
      <p id={`note-${note.id}-hint`} className="nv-meta">
        Ctrl + Enter para guardar, Esc para cancelar
      </p>
      {error && (
        <p className="nv-alert" role="alert">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="nv-btn nv-btn-primary nv-btn-sm">
          <Icon name="check" size={14} />
          {busy ? 'Guardando…' : 'Guardar'}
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
  const creating = useAction();
  const started = useRef(false);
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  async function ask(history: NovaChatMessage[]) {
    setThinking(true);
    setError(null);
    try {
      const res = await api.novaChat(note.id, history);
      if (!alive.current) return; // cerraste la conversación mientras pensaba
      setMessages([...history, { role: 'nova', text: res.reply }]);
      if (res.task_title) setTitle(res.task_title.slice(0, LIMITS.title));
    } catch (err) {
      if (alive.current) setError(errorText(err, 'Nova no ha podido responder.', { retryHint: false }));
    } finally {
      if (alive.current) setThinking(false);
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
    const value = title.trim();
    if (!value) return;
    const ok = await creating.run(
      () => api.noteToTask(note.id, { title: value, focus, keep_note: keepNote }),
      'No se pudo crear la tarea.',
    );
    if (ok && alive.current) {
      setCreated(focus ? 'Tarea creada y en el foco de hoy.' : 'Tarea creada. La tienes en «Tareas».');
    }
  }

  // Deja leer la confirmación y luego recarga la lista (sin dispararse si ya se cerró).
  const onCreatedRef = useRef(onCreated);
  onCreatedRef.current = onCreated;
  useEffect(() => {
    if (!created) return;
    const t = setTimeout(() => onCreatedRef.current(), 1200);
    return () => clearTimeout(t);
  }, [created]);

  if (created) {
    return (
      <p className="nv-flash nv-ok mt-3" role="status">
        {created}
      </p>
    );
  }

  return (
    <div className="mt-4 rounded-[var(--radius-panel)] bg-sunken p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between">
        <p className="nv-label text-ink">Convertir en tarea con Nova</p>
        <button type="button" onClick={onClose} className="nv-btn nv-btn-ghost nv-btn-icon -my-1 -mr-2" aria-label="Cerrar conversación">
          <Icon name="x" size={15} />
        </button>
      </div>

      <ol className="space-y-2.5" aria-live="polite">
        {messages.map((m, i) => (
          <li key={i} className={`flex ${m.role === 'user' ? 'justify-end' : ''}`}>
            {m.role === 'user' ? (
              <p dir="auto" className="nv-user max-w-[85%] rounded-[var(--radius-control)] bg-raised px-3 py-2 leading-6 whitespace-pre-line text-ink">
                {m.text}
              </p>
            ) : (
              <p className="nv-user max-w-[85%] leading-6 text-ink">
                <span className="mr-2 font-display font-extrabold text-nova-ink">Nova</span>
                {m.text}
              </p>
            )}
          </li>
        ))}
        {thinking && (
          <li className="nv-meta" role="status">
            Nova está pensando…
          </li>
        )}
      </ol>

      {title || messages.length > 0 ? (
        <div className="mt-4 border-t border-line pt-4">
          <label htmlFor={`task-title-${note.id}`} className="nv-label">
            Tarea propuesta
          </label>
          <input
            id={`task-title-${note.id}`}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Escríbela tú o pídesela a Nova abajo"
            maxLength={LIMITS.title}
            dir="auto"
            className="nv-textfield mt-1.5"
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!title.trim() || creating.busy}
              onClick={() => create(false)}
              className="nv-btn nv-btn-primary nv-btn-sm"
            >
              <Icon name="check" size={14} />
              {creating.busy ? 'Creando…' : 'Crear tarea'}
            </button>
            <button
              type="button"
              disabled={!title.trim() || creating.busy}
              onClick={() => create(true)}
              className="nv-btn nv-btn-secondary nv-btn-sm"
            >
              Crear para hoy
            </button>
            <label className="ml-auto flex cursor-pointer items-center gap-2 text-sm text-ink-muted">
              <input type="checkbox" checked={keepNote} onChange={(e) => setKeepNote(e.target.checked)} className="nv-check" />
              Conservar la idea en el aparcamiento
            </label>
          </div>
        </div>
      ) : null}

      <form onSubmit={send} className="mt-4 flex items-center gap-2 border-t border-line pt-4">
        <label htmlFor={`nova-chat-${note.id}`} className="sr-only">
          Responder a Nova
        </label>
        <input
          id={`nova-chat-${note.id}`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          disabled={thinking}
          placeholder="Afínala con Nova: «más pequeña», «es para el trabajo»…"
          maxLength={LIMITS.title * 5}
          dir="auto"
          enterKeyHint="send"
          autoComplete="off"
          className="nv-textfield min-w-0 flex-1"
        />
        <button type="submit" disabled={!draft.trim() || thinking} className="nv-btn nv-btn-secondary" aria-label="Enviar a Nova">
          <Icon name="enter" />
        </button>
      </form>

      {(error ?? creating.error) && (
        <p className="nv-alert mt-2" role="alert">
          {error ?? creating.error}
          {error && !thinking && (
            <>
              {' '}
              <button
                type="button"
                onClick={() => ask(messages)}
                className="font-semibold underline underline-offset-2"
              >
                Volver a preguntar
              </button>
            </>
          )}
        </p>
      )}
    </div>
  );
}
