import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { MAX_ACTIVE_PROJECTS, MAX_FOCUS_TASKS, type Task, type TodayResponse } from '../../shared/types';
import { ApiFailure, api } from '../api';
import { Icon } from '../components/Icon';
import { EmptySlot, ProjectCard } from '../components/ProjectCard';
import { longDay } from '../time';

export function Today({ version }: { version: number }) {
  const [data, setData] = useState<TodayResponse | null>(null);
  const load = useCallback(() => api.today().then(setData), []);

  useEffect(() => {
    load();
  }, [load, version]);

  if (!data) return <TodaySkeleton />;

  const focus = data.focus.filter((t) => t.status !== 'dropped');
  const top = focus.find((t) => t.status === 'open') ?? null;
  const doneCount = focus.filter((t) => t.status === 'done').length;
  const freeSlots = MAX_ACTIVE_PROJECTS - data.projects.length;

  return (
    <div className="grid gap-16 lg:grid-cols-12 lg:gap-x-16">
      <div className="space-y-14 lg:col-span-7">
        <TopTask task={top} date={data.date} total={focus.length} done={doneCount} onChange={load} />

        <section aria-labelledby="focus-h">
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2 id="focus-h" className="nv-section-title">
              Foco de hoy
            </h2>
            <p className="nv-meta">
              {doneCount > 0 ? `Hechas: ${doneCount} de ${focus.length}` : `${focus.length} de ${MAX_FOCUS_TASKS}`}
            </p>
          </div>
          <Sheet focus={focus} top={top} onChange={load} />
          {focus.length >= MAX_FOCUS_TASKS && (
            <p className="nv-meta mt-3">Foco lleno. Para meter otra, saca una con «Hoy no».</p>
          )}
        </section>
      </div>

      <section aria-labelledby="projects-h" className="self-start rounded-[var(--radius-panel)] bg-sunken p-6 sm:p-8 lg:col-span-5">
        <div className="mb-2 flex items-baseline justify-between gap-4">
          <h2 id="projects-h" className="nv-section-title">
            Proyectos activos
          </h2>
          <p className="nv-meta">
            {data.projects.length} de {MAX_ACTIVE_PROJECTS}
          </p>
        </div>
        <div className="divide-y divide-line">
          {data.projects.map((p) => (
            <ProjectCard key={p.id} project={p} onChange={load} />
          ))}
          {Array.from({ length: freeSlots }, (_, i) => (
            <EmptySlot key={`slot-${i}`} slot={data.projects.length + i + 1} onCreated={load} />
          ))}
        </div>
      </section>
    </div>
  );
}

/** Cinco renglones, como una hoja de agenda: los que sobran se quedan en blanco. */
function Sheet({ focus, top, onChange }: { focus: Task[]; top: Task | null; onChange: () => void }) {
  const free = MAX_FOCUS_TASKS - focus.length;
  return (
    <ol className="nv-sheet">
      {focus.map((t, i) => (
        <FocusItem key={t.id} n={i + 1} task={t} current={t === top} onChange={onChange} />
      ))}
      {free > 0 && <AddFocus n={focus.length + 1} left={free} onAdded={onChange} />}
      {Array.from({ length: Math.max(0, free - 1) }, (_, i) => (
        <li key={`blank-${i}`} aria-hidden>
          <span className="nv-sheet-n">{focus.length + i + 2}</span>
        </li>
      ))}
    </ol>
  );
}

/** Lo más importante de hoy, en grande: un solo fuego por vista. */
function TopTask({
  task,
  date,
  total,
  done,
  onChange,
}: {
  task: Task | null;
  date: string;
  total: number;
  done: number;
  onChange: () => void;
}) {
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      await fn();
      onChange();
    } finally {
      setBusy(false);
    }
  }

  let title: string;
  let lede: string;
  if (task) {
    title = task.title;
    lede = 'Lo más importante de hoy. Lo demás puede esperar a que termines esto.';
  } else if (total > 0) {
    title = 'Hoy ya está.';
    lede = `Has cerrado ${done} de ${total}. Lo que quede, mañana, sin culpa.`;
  } else {
    title = 'Elige una sola cosa.';
    lede = 'Escríbela en el primer renglón del foco o pásala desde «Tareas».';
  }

  const day = longDay(date);

  return (
    <section aria-labelledby="top-h">
      <time dateTime={date} className="nv-label block text-ink-muted">
        {day.charAt(0).toUpperCase() + day.slice(1)}
      </time>
      <h1 id="top-h" key={task?.id ?? title} className="nv-display nv-flash mt-4">
        {title}
      </h1>
      <p className="nv-lead mt-4">{lede}</p>
      {task && (
        <div className="mt-8 flex flex-wrap gap-3 max-sm:flex-col">
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => api.updateTask(task.id, { status: 'done' }))}
            className="nv-btn nv-btn-primary"
          >
            <Icon name="check" size={18} />
            Marcar como hecha
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => api.unfocus(task.id))}
            className="nv-btn nv-btn-secondary"
          >
            Hoy no
          </button>
        </div>
      )}
    </section>
  );
}

function FocusItem({ n, task, current, onChange }: { n: number; task: Task; current: boolean; onChange: () => void }) {
  const done = task.status === 'done';
  const id = `task-${task.id}`;

  async function toggle() {
    await api.updateTask(task.id, { status: done ? 'open' : 'done' });
    onChange();
  }
  async function letGo() {
    await api.unfocus(task.id);
    onChange();
  }

  return (
    <li className="group">
      <span className="nv-sheet-n">{n}</span>
      <input id={id} type="checkbox" checked={done} onChange={toggle} className="nv-check" />
      <label
        htmlFor={id}
        className={`min-w-0 flex-1 cursor-pointer py-3 leading-6 transition-colors duration-[var(--dur-micro)] ${
          done ? 'text-ink-subtle line-through decoration-line-strong' : current ? 'font-semibold text-ink' : 'text-ink'
        }`}
      >
        {task.title}
      </label>
      {current && <span className="nv-meta font-semibold text-nova-ink">Ahora</span>}
      {!done && (
        <button
          type="button"
          onClick={letGo}
          className="nv-btn nv-btn-ghost nv-btn-sm opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
          aria-label={`Sacar «${task.title}» del foco de hoy`}
        >
          Hoy no
        </button>
      )}
    </li>
  );
}

function AddFocus({ n, left, onAdded }: { n: number; left: number; onAdded: () => void }) {
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await api.createTask(title.trim(), true);
      setTitle('');
      setError(null);
      onAdded();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.body.message : 'No se pudo añadir. Vuelve a probar.');
    }
  }

  return (
    <li className="nv-sheet-add flex-wrap">
      <span className="nv-sheet-n" aria-hidden>
        {n}
      </span>
      <form onSubmit={submit} className="nv-field nv-field-line min-w-0 flex-1">
        <Icon name="plus" size={18} className="flex-none text-ink-subtle" />
        <label htmlFor="add-focus" className="sr-only">
          Añadir al foco de hoy
        </label>
        <input
          id="add-focus"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={left === 1 ? 'Añadir al foco: queda un renglón' : `Añadir al foco: quedan ${left} renglones`}
          autoComplete="off"
          className="nv-input"
        />
        {title.trim() && <kbd className="nv-kbd">↵</kbd>}
      </form>
      {error && (
        <p className="nv-alert w-full pb-3 pl-9" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

function TodaySkeleton() {
  return (
    <div className="grid gap-16 lg:grid-cols-12 lg:gap-x-16" aria-busy="true" aria-label="Cargando el día">
      <div className="lg:col-span-7">
        <div className="nv-skeleton h-5 w-48" />
        <div className="nv-skeleton mt-5 h-14 w-4/5" />
        <div className="nv-skeleton mt-5 h-5 w-3/5" />
        <div className="mt-16 space-y-3">
          {Array.from({ length: MAX_FOCUS_TASKS }, (_, i) => (
            <div key={i} className="nv-skeleton h-10" />
          ))}
        </div>
      </div>
      <div className="nv-skeleton min-h-80 lg:col-span-5" />
    </div>
  );
}
