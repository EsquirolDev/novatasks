import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { Task } from '../../shared/types';
import { ApiFailure, api } from '../api';
import { Icon } from '../components/Icon';
import { ago } from '../time';

/** Bandeja de tareas: todo lo abierto que no está en el foco de hoy. Sin fechas, sin «atrasadas». */
export function Tasks({ version }: { version: number }) {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api.pendingTasks().then(setTasks), []);

  useEffect(() => {
    load();
  }, [load, version]);

  async function run(fn: () => Promise<unknown>) {
    try {
      await fn();
      setError(null);
    } catch (err) {
      setError(err instanceof ApiFailure ? err.body.message : 'No se pudo guardar. Vuelve a probar.');
    }
    load();
  }

  return (
    <div className="grid gap-12 lg:grid-cols-12 lg:gap-x-16">
      <header className="lg:col-span-4">
        <div className="lg:sticky lg:top-24">
          <h1 className="nv-page-title">Tareas</h1>
          <p className="nv-lead mt-3">
            Lo que le dices a Nova que es una tarea espera aquí, sin fecha. Pasa a «Hoy» solo lo que vayas a hacer hoy.
          </p>
          <AddTask onAdded={load} />
        </div>
      </header>

      <section aria-labelledby="pending-h" className="lg:col-span-8">
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <h2 id="pending-h" className="nv-section-title">
            Cuando quieras
          </h2>
          {tasks && (
            <p className="nv-meta">
              {tasks.length} {tasks.length === 1 ? 'pendiente' : 'pendientes'}
            </p>
          )}
        </div>
        {error && (
          <p className="nv-alert mb-4" role="alert">
            {error}
          </p>
        )}
        {tasks === null ? (
          <div className="space-y-3" aria-busy="true" aria-label="Cargando tareas">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="nv-skeleton h-12" />
            ))}
          </div>
        ) : tasks.length === 0 ? (
          <div className="rounded-[var(--radius-panel)] bg-sunken px-6 py-10 sm:px-8">
            <p className="nv-item-title">Nada pendiente.</p>
            <p className="mt-1 text-ink-muted">Escribe «tarea: …» en la barra de Nova, o cuéntaselo y ella decide.</p>
          </div>
        ) : (
          <ul className="divide-y divide-line border-y border-line-strong">
            {tasks.map((t) => (
              <TaskRow
                key={t.id}
                task={t}
                onFocus={() => run(() => api.focus(t.id))}
                onDone={() => run(() => api.updateTask(t.id, { status: 'done' }))}
                onDrop={() => run(() => api.updateTask(t.id, { status: 'dropped' }))}
                onRename={(title) => run(() => api.updateTask(t.id, { title }))}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function TaskRow({
  task,
  onFocus,
  onDone,
  onDrop,
  onRename,
}: {
  task: Task;
  onFocus: () => void;
  onDone: () => void;
  onDrop: () => void;
  onRename: (title: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(task.title);
  const id = `pending-${task.id}`;

  function save(e: FormEvent) {
    e.preventDefault();
    const next = title.trim();
    setEditing(false);
    if (next && next !== task.title) onRename(next);
    else setTitle(task.title);
  }

  return (
    <li className="group flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <input id={id} type="checkbox" checked={false} onChange={onDone} className="nv-check" aria-label={`Marcar «${task.title}» como hecha`} />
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
            aria-label="Título de la tarea"
            className="nv-textfield"
          />
        </form>
      ) : (
        <div className="min-w-0 flex-1">
          <p className="leading-6 text-ink">{task.title}</p>
          <p className="nv-meta">Anotada {ago(task.created_at)}</p>
        </div>
      )}
      <div className="ml-auto flex items-center gap-1 max-sm:w-full max-sm:pl-8">
        <button type="button" onClick={onFocus} className="nv-btn nv-btn-ghost nv-btn-sm text-ink" aria-label={`Meter «${task.title}» en el foco de hoy`}>
          <Icon name="arrowRight" size={14} />
          A hoy
        </button>
        <span className="flex gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
          <button type="button" onClick={() => setEditing(true)} className="nv-btn nv-btn-ghost nv-btn-icon" aria-label={`Editar «${task.title}»`} title="Editar">
            <Icon name="pencil" size={15} />
          </button>
          <button type="button" onClick={onDrop} className="nv-btn nv-btn-ghost nv-btn-sm" aria-label={`Soltar «${task.title}» sin culpa`} title="Soltar: deja de aparecer, sin culpa">
            Soltar
          </button>
        </span>
      </div>
    </li>
  );
}

function AddTask({ onAdded }: { onAdded: () => void }) {
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await api.createTask(title.trim(), false);
      setTitle('');
      setError(null);
      onAdded();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.body.message : 'No se pudo añadir. Vuelve a probar.');
    }
  }

  return (
    <form onSubmit={submit} className="mt-8">
      <div className="nv-field">
        <Icon name="plus" className="flex-none text-ink-subtle" />
        <label htmlFor="add-task" className="sr-only">
          Añadir tarea
        </label>
        <input
          id="add-task"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Añadir tarea"
          autoComplete="off"
          className="nv-input"
        />
        {title.trim() && <kbd className="nv-kbd">↵</kbd>}
      </div>
      {error && (
        <p className="nv-alert mt-2" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
