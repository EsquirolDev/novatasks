import { useState, type FormEvent } from 'react';
import { LIMITS, type Task } from '../../shared/types';
import { api } from '../api';
import { Icon } from '../components/Icon';
import { LoadError } from '../components/LoadError';
import { useAction, useLoad } from '../hooks';
import { ago } from '../time';

/** Bandeja de tareas: todo lo abierto que no está en el foco de hoy. Sin fechas, sin «atrasadas». */
export function Tasks({ version }: { version: number }) {
  const { data: tasks, error: loadError, reload } = useLoad(api.pendingTasks, [version]);
  const load = () => void reload();

  return (
    <div className="grid gap-12 lg:grid-cols-12 lg:gap-x-16">
      <header className="min-w-0 lg:col-span-4">
        <div className="lg:sticky lg:top-24">
          <h1 className="nv-page-title">Tareas</h1>
          <p className="nv-lead mt-3">
            Aquí esperan tus tareas, sin fecha ni prisa. Pulsa «Para hoy» solo en lo que vayas a hacer hoy.
          </p>
          <AddTask onAdded={load} />
        </div>
      </header>

      <section aria-labelledby="pending-h" className="min-w-0 lg:col-span-8">
        <div className="mb-3 flex items-baseline justify-between gap-4">
          <h2 id="pending-h" className="nv-section-title">
            Cuando quieras
          </h2>
          {tasks && tasks.length > 0 && (
            <p className="nv-meta whitespace-nowrap">
              {tasks.length} {tasks.length === 1 ? 'pendiente' : 'pendientes'}
            </p>
          )}
        </div>
        {tasks && loadError && (
          <p className="nv-alert mb-4" role="alert">
            No se pudo actualizar. {loadError} Lo que ves puede estar desfasado.
          </p>
        )}
        {tasks === null ? (
          loadError ? (
            <LoadError what="las tareas" message={loadError} onRetry={reload} />
          ) : (
            <div className="space-y-3" aria-busy="true" aria-label="Cargando tareas">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="nv-skeleton h-12" />
              ))}
            </div>
          )
        ) : tasks.length === 0 ? (
          <div className="rounded-[var(--radius-panel)] bg-sunken px-6 py-10 sm:px-8">
            <p className="nv-item-title">Nada pendiente.</p>
            <p className="mt-1 text-ink-muted">
              Añade una en «Añadir tarea», escribe «tarea: …» en la barra de Nova o cuéntaselo sin más y ella decide.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-line border-y border-line-strong">
            {tasks.map((t) => (
              <TaskRow key={t.id} task={t} onChange={load} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function TaskRow({ task, onChange }: { task: Task; onChange: () => void }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(task.title);
  const { run, busy, error } = useAction();
  const id = `pending-${task.id}`;

  async function act(fn: () => Promise<unknown>, action: string) {
    // Si falla, se recarga igualmente: la tarea pudo cambiar en otra pestaña.
    await run(fn, action);
    onChange();
  }

  function save(e: FormEvent) {
    e.preventDefault();
    if (!editing) return; // Enter y blur llegan los dos: solo cuenta el primero.
    const next = title.trim();
    setEditing(false);
    if (next && next !== task.title) act(() => api.updateTask(task.id, { title: next }), 'No se pudo cambiar el título.');
    else setTitle(task.title);
  }

  return (
    <li className="group flex min-h-16 flex-wrap items-start gap-x-4 gap-y-2 py-3" aria-busy={busy || undefined}>
      <input
        id={id}
        type="checkbox"
        checked={false}
        disabled={busy}
        onChange={() => act(() => api.updateTask(task.id, { status: 'done' }), 'No se pudo marcar como hecha.')}
        className={`nv-check ${editing ? 'mt-2.5' : 'mt-0.5'}`}
        aria-label={`Marcar «${task.title}» como hecha`}
      />
      {editing ? (
        <form onSubmit={save} className="min-w-0 flex-1">
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setTitle(task.title);
                setEditing(false);
              }
            }}
            maxLength={LIMITS.title}
            dir="auto"
            enterKeyHint="done"
            aria-label="Título de la tarea"
            aria-describedby={`${id}-hint`}
            className="nv-textfield"
          />
          <p id={`${id}-hint`} className="nv-meta mt-1">
            Enter para guardar, Esc para cancelar
          </p>
        </form>
      ) : (
        <div className="min-w-0 flex-1">
          <p dir="auto" className="nv-user leading-6 text-ink">
            {task.title}
          </p>
          <p className="nv-meta">Anotada {ago(task.created_at)}</p>
        </div>
      )}
      {/* Lo que aparece al pasar el ratón va delante: «Para hoy» queda siempre pegado al borde, bajo el contador */}
      <div className="ml-auto flex items-center gap-1 self-center max-sm:w-full max-sm:justify-end">
        <span className="flex gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
          <button
            type="button"
            disabled={busy}
            onClick={() => setEditing(true)}
            className="nv-btn nv-btn-ghost nv-btn-icon"
            aria-label={`Editar «${task.title}»`}
            title="Editar"
          >
            <Icon name="pencil" size={15} />
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => act(() => api.updateTask(task.id, { status: 'dropped' }), 'No se pudo soltar.')}
            className="nv-btn nv-btn-ghost nv-btn-sm"
            aria-label={`Soltar «${task.title}»: deja de aparecer, sin culpa`}
            title="Deja de aparecer, sin culpa. No cuenta como fallo"
          >
            Soltar
          </button>
        </span>
        <button
          type="button"
          disabled={busy}
          onClick={() => act(() => api.focus(task.id), 'No se pudo pasar a hoy.')}
          className="nv-btn nv-btn-ghost nv-btn-sm -mr-3 text-ink"
          aria-label={`Para hoy: meter «${task.title}» en el foco de hoy`}
        >
          <Icon name="arrowRight" size={14} className="rtl:-scale-x-100" />
          Para hoy
        </button>
      </div>
      {error && (
        <p className="nv-alert w-full pl-9" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

function AddTask({ onAdded }: { onAdded: () => void }) {
  const [title, setTitle] = useState('');
  const { run, busy, error } = useAction();

  async function submit(e: FormEvent) {
    e.preventDefault();
    const value = title.trim();
    if (!value) return;
    if (await run(() => api.createTask(value, false), 'No se pudo añadir la tarea.')) {
      setTitle('');
      onAdded();
    }
  }

  return (
    <form onSubmit={submit} className="mt-8" aria-busy={busy || undefined}>
      <div className="nv-field">
        <Icon name="plus" className="flex-none text-ink-subtle" />
        <label htmlFor="add-task" className="sr-only">
          Añadir tarea
        </label>
        <input
          id="add-task"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={LIMITS.title}
          dir="auto"
          enterKeyHint="done"
          placeholder="Añadir tarea"
          autoComplete="off"
          className="nv-input"
        />
        {title.trim() && <kbd className="nv-kbd">{busy ? '…' : '↵'}</kbd>}
      </div>
      {error && (
        <p className="nv-alert mt-2" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
