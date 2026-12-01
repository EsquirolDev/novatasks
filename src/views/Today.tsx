import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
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

  if (!data) return <div className="min-h-[60vh]" aria-busy="true" />;

  const focus = data.focus.filter((t) => t.status !== 'dropped');
  const top = focus.find((t) => t.status === 'open') ?? null;
  const doneCount = focus.filter((t) => t.status === 'done').length;
  const freeSlots = MAX_ACTIVE_PROJECTS - data.projects.length;

  // Sin nada en el foco, la cabecera va pegada al resto: no hay nada que destacar.
  const empty = focus.length === 0;

  return (
    <div className={empty ? 'space-y-8 sm:space-y-10' : 'space-y-16 sm:space-y-20'}>
      <TopTask task={top} date={data.date} total={focus.length} done={doneCount} onChange={load} />

      <div className="grid gap-16 lg:grid-cols-12 lg:gap-12">
        <section aria-labelledby="focus-h" className="nv-enter nv-enter-2 lg:col-span-7">
          <SectionHead id="focus-h" title="Foco de hoy" meter={<Meter total={MAX_FOCUS_TASKS} items={focus} />} />
          {focus.length > 0 && (
            <ol className="divide-y divide-line border-b border-line">
              {focus.map((t) => (
                <FocusItem key={t.id} task={t} current={t === top} onChange={load} />
              ))}
            </ol>
          )}
          {focus.length < MAX_FOCUS_TASKS ? (
            <AddFocus left={MAX_FOCUS_TASKS - focus.length} onAdded={load} />
          ) : (
            <p className="mt-4 text-sm text-ink-subtle">Foco lleno. Para meter otra, saca una con «Hoy no».</p>
          )}
        </section>

        <section aria-labelledby="projects-h" className="nv-enter nv-enter-3 lg:col-span-5">
          <SectionHead
            id="projects-h"
            title="Proyectos activos"
            meter={<Meter total={MAX_ACTIVE_PROJECTS} used={data.projects.length} />}
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
            {data.projects.map((p, i) => (
              <ProjectCard key={p.id} slot={i + 1} project={p} onChange={load} />
            ))}
            {Array.from({ length: freeSlots }, (_, i) => (
              <EmptySlot key={`slot-${i}`} slot={data.projects.length + i + 1} onCreated={load} />
            ))}
          </div>
        </section>
      </div>
    </div>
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
  let lede: string | null;
  if (task) {
    title = task.title;
    lede = 'Lo demás puede esperar a que termines esto.';
  } else if (total > 0) {
    title = 'Hoy ya está.';
    lede = `Has cerrado ${done} de ${total}. Lo que quede, mañana, sin culpa.`;
  } else {
    title = 'Elige una sola cosa.';
    lede = null;
  }

  return (
    <section aria-labelledby="top-h" className="nv-enter">
      <p className="nv-eyebrow">
        <span className="nv-square" />
        {task ? 'Lo más importante' : 'Hoy'}
        <span className="text-ink-subtle">· {longDay(date)}</span>
      </p>
      <h1
        id="top-h"
        key={task?.id ?? title}
        className="nv-flash mt-5 max-w-[22ch] font-display text-[40px] leading-[44px] font-bold tracking-[-0.03em] text-balance text-ink sm:text-[56px] sm:leading-[58px] lg:text-[64px] lg:leading-[64px]"
      >
        {title}
      </h1>
      {lede && <p className="mt-5 max-w-[56ch] text-lg leading-7 text-ink-muted">{lede}</p>}
      {task && (
        <div className="mt-8 flex flex-wrap gap-3 max-sm:flex-col">
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => api.updateTask(task.id, { status: 'done' }))}
            className="nv-btn nv-btn-primary h-11 px-5 text-[15px]"
          >
            <Icon name="check" size={18} />
            Marcar como hecha
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => api.unfocus(task.id))}
            className="nv-btn nv-btn-ghost h-11 border-line px-5 text-[15px]"
          >
            Hoy no
          </button>
        </div>
      )}
    </section>
  );
}

function FocusItem({ task, current, onChange }: { task: Task; current: boolean; onChange: () => void }) {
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
    <li className="group flex min-h-14 items-center gap-4 py-2">
      <span className="nv-data w-5 text-ink-subtle">0{task.focus_rank}</span>
      <input id={id} type="checkbox" checked={done} onChange={toggle} className="nv-check" />
      <label
        htmlFor={id}
        className={`flex-1 cursor-pointer py-1 text-[15px] leading-6 transition-colors duration-[var(--duration-fast)] ${
          done ? 'text-ink-subtle line-through decoration-line-strong' : 'text-ink'
        }`}
      >
        {task.title}
      </label>
      {current && <span className="nv-data text-nova">Ahora</span>}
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

function AddFocus({ left, onAdded }: { left: number; onAdded: () => void }) {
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
    <form onSubmit={submit} className="mt-2">
      <div className="flex min-h-14 items-center gap-4">
        <span className="w-5" aria-hidden />
        <Icon name="plus" size={20} className="text-ink-subtle" />
        <label htmlFor="add-focus" className="sr-only">
          Añadir al foco de hoy
        </label>
        <input
          id="add-focus"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={`Añadir al foco · quedan ${left}`}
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

function SectionHead({ id, title, meter }: { id: string; title: string; meter: ReactNode }) {
  return (
    <div className="mb-2 flex items-end justify-between gap-4 border-b border-line pb-4">
      <h2 id={id} className="font-display text-[28px] leading-[34px] font-semibold tracking-[-0.015em] text-ink">
        {title}
      </h2>
      {meter}
    </div>
  );
}

/** Cupo en cuadrados Nova: hecho = naranja, ocupado = lleno, libre = contorno. */
function Meter({ total, items, used }: { total: number; items?: Task[]; used?: number }) {
  const states = Array.from({ length: total }, (_, i) => {
    if (items) {
      const t = items[i];
      return t ? (t.status === 'done' ? 'done' : 'used') : 'free';
    }
    return i < (used ?? 0) ? 'used' : 'free';
  });
  const taken = items ? items.length : (used ?? 0);
  return (
    <div className="flex items-center gap-3 pb-1.5" aria-label={`${taken} de ${total} ocupados`} role="img">
      <span className="flex gap-1" aria-hidden>
        {states.map((s, i) => (
          <span
            key={i}
            className={`size-2 rounded-[1px] ${
              s === 'done' ? 'bg-nova' : s === 'used' ? 'bg-ink-muted' : 'border border-line-strong'
            }`}
          />
        ))}
      </span>
      <span className="nv-data text-ink-subtle" aria-hidden>
        {taken}/{total}
      </span>
    </div>
  );
}
