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
    <div className="grid gap-12 lg:grid-cols-12">
      <header className="nv-enter lg:col-span-4">
        <div className="lg:sticky lg:top-28">
          <p className="nv-eyebrow">
            <span className="nv-square" />
            Tareas
            {tasks && <span className="text-ink-subtle">· {tasks.length} {tasks.length === 1 ? 'pendiente' : 'pendientes'}</span>}
          </p>
          <h1 className="mt-5 font-display text-[40px] leading-[44px] font-bold tracking-[-0.03em] text-ink sm:text-[48px] sm:leading-[52px]">
            Cuando quieras
          </h1>
          <p className="mt-4 max-w-[40ch] text-lg leading-7 text-ink-muted">
            Lo que le dices a Nova que es una tarea espera aquí. Pasa a «Hoy» solo lo que vayas a hacer hoy.
          </p>
          <AddTask onAdded={load} />
        </div>
      </header>

      <section aria-label="Tareas pendientes" className="nv-enter nv-enter-2 lg:col-span-8">
        {error && (
          <p className="nv-data mb-4 flex gap-2 text-danger" role="alert">
            [!] <span className="font-sans font-normal">{error}</span>
          </p>
        )}
        {tasks === null ? null : tasks.length === 0 ? (
          <div className="rounded-md border border-dashed border-line-strong/60 px-6 py-12 text-center">
            <p className="font-display text-[21px] leading-7 font-semibold text-ink">Nada pendiente.</p>
            <p className="mt-2 text-[15px] text-ink-muted">
              Escribe «tarea: …» en la barra de Nova, o cuéntaselo y ella decide.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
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
    <li className="group flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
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
            className="h-9 w-full rounded-xs border-b border-nova bg-transparent text-[15px] text-ink focus:outline-none"
          />
        </form>
      ) : (
        <div className="min-w-0 flex-1">
          <p className="text-[15px] leading-6 text-ink">{task.title}</p>
          <p className="nv-data font-normal text-ink-subtle">{ago(task.created_at)}</p>
        </div>
      )}
      <div className="ml-auto flex items-center gap-1">
        <button type="button" onClick={onFocus} className="nv-btn nv-btn-ghost nv-btn-sm" aria-label={`Meter «${task.title}» en el foco de hoy`}>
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
      <div className="flex items-center gap-3 rounded-sm border border-line-strong bg-raised px-3 transition-[border-color,box-shadow] duration-[var(--duration-fast)] focus-within:border-nova focus-within:shadow-[0_0_0_3px_var(--nova-soft)]">
        <Icon name="plus" className="text-ink-subtle" />
        <label htmlFor="add-task" className="sr-only">
          Añadir tarea
        </label>
        <input
          id="add-task"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Añadir tarea"
          autoComplete="off"
          className="h-10 min-w-0 flex-1 bg-transparent text-[15px] text-ink placeholder:text-ink-subtle focus:outline-none"
        />
        {title.trim() && <kbd className="nv-kbd">↵</kbd>}
      </div>
      {error && (
        <p className="nv-data mt-2 flex gap-2 text-danger" role="alert">
          [!] <span className="font-sans font-normal">{error}</span>
        </p>
      )}
    </form>
  );
}
