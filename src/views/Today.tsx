import { useState, type FormEvent } from 'react';
import { LIMITS, MAX_ACTIVE_PROJECTS, MAX_FOCUS_TASKS, type Task } from '../../shared/types';
import { api } from '../api';
import { Icon } from '../components/Icon';
import { LoadError } from '../components/LoadError';
import { ContactMails } from '../components/ContactMails';
import { DoneProjects, EmptySlot, PausedProjects, ProjectCard } from '../components/ProjectCard';
import { useAction, useLoad } from '../hooks';
import { longDay } from '../time';

/** A partir de aquí la tarea principal baja de tamaño para no ocupar media pantalla. */
const LONG_TITLE = 60;

export function Today({ version }: { version: number }) {
  const { data, error, reload } = useLoad(api.today, [version]);

  if (!data) {
    return error ? <LoadError what="el día" message={error} onRetry={reload} /> : <TodaySkeleton />;
  }

  const load = () => void reload();
  const focus = data.focus.filter((t) => t.status !== 'dropped');
  const top = focus.find((t) => t.status === 'open') ?? null;
  const doneCount = focus.filter((t) => t.status === 'done').length;
  const projects = data.projects.slice(0, MAX_ACTIVE_PROJECTS);
  const freeSlots = Math.max(0, MAX_ACTIVE_PROJECTS - projects.length);

  return (
    <div className="grid gap-16 lg:grid-cols-12 lg:gap-x-16">
      <div className="min-w-0 space-y-14 lg:col-span-7">
        {error && (
          <p className="nv-alert" role="alert">
            No se pudo actualizar. {error} Lo que ves puede estar desfasado.
          </p>
        )}
        <TopTask task={top} date={data.date} total={focus.length} onChange={load} />

        <section aria-labelledby="focus-h">
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2 id="focus-h" className="nv-section-title">
              Foco de hoy
            </h2>
            <p className="nv-meta whitespace-nowrap">
              {doneCount > 0 ? `Hechas: ${doneCount} de ${focus.length}` : `${focus.length} de ${MAX_FOCUS_TASKS} renglones`}
            </p>
          </div>
          <Sheet focus={focus} top={top} onChange={load} />
          {focus.length >= MAX_FOCUS_TASKS && (
            <p className="nv-meta mt-3">Foco lleno. Para meter otra, saca una con «Hoy no».</p>
          )}
        </section>
      </div>

      <div className="min-w-0 space-y-8 self-start lg:col-span-5">
        <section aria-labelledby="projects-h" className="rounded-[var(--radius-panel)] bg-sunken p-5 sm:p-8">
          <div className="mb-2 flex items-baseline justify-between gap-4">
            <h2 id="projects-h" className="nv-section-title">
              Proyectos activos
            </h2>
            <p className="nv-meta whitespace-nowrap">
              {projects.length} de {MAX_ACTIVE_PROJECTS}
            </p>
          </div>
          <div className="divide-y divide-line">
            {projects.map((p) => (
              <ProjectCard key={p.id} project={p} onChange={load} />
            ))}
            {Array.from({ length: freeSlots }, (_, i) => (
              <EmptySlot key={`slot-${i}`} slot={projects.length + i + 1} paused={data.paused ?? []} onCreated={load} />
            ))}
          </div>
          <PausedProjects projects={data.paused ?? []} canResume={freeSlots > 0} onChange={load} />
          <DoneProjects projects={data.done ?? []} onChange={load} />
        </section>
        <ContactMails version={version} />
      </div>
    </div>
  );
}

/** Cinco renglones, como una hoja de agenda: los que sobran se quedan en blanco. */
function Sheet({ focus, top, onChange }: { focus: Task[]; top: Task | null; onChange: () => void }) {
  const free = Math.max(0, MAX_FOCUS_TASKS - focus.length);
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
  onChange,
}: {
  task: Task | null;
  date: string;
  total: number;
  onChange: () => void;
}) {
  const { run, busy, error } = useAction();

  // Tras un fallo también se recarga: puede que la tarea cambiara en otra pestaña.
  async function act(fn: () => Promise<unknown>, action: string) {
    await run(fn, action);
    onChange();
  }

  let title: string;
  let lede: string;
  if (task) {
    title = task.title;
    lede = 'Lo más importante de hoy. Lo demás puede esperar a que termines esto.';
  } else if (total > 0) {
    // Sin ninguna abierta, todas las del foco están hechas.
    title = 'Hoy ya está.';
    lede = `${total === 1 ? 'Has cerrado la tarea del foco.' : `Has cerrado las ${total} tareas del foco.`} Si te apetece más, trae otra desde «Tareas»; si no, descansa sin culpa.`;
  } else {
    title = 'Elige una sola cosa.';
    lede = 'Escríbela en el primer renglón de abajo o tráela desde «Tareas».';
  }

  const day = longDay(date);

  return (
    <section aria-labelledby="top-h">
      <time dateTime={date} className="nv-label block text-ink-muted">
        {day.charAt(0).toUpperCase() + day.slice(1)}
      </time>
      <h1
        id="top-h"
        key={task?.id ?? title}
        dir={task ? 'auto' : undefined}
        className={`nv-display nv-flash mt-4 ${task ? 'nv-user' : ''} ${title.length > LONG_TITLE ? 'nv-display-long' : ''}`}
      >
        {title}
      </h1>
      <p className="nv-lead mt-4">{lede}</p>
      {task && (
        <div className="mt-8 flex flex-wrap gap-3 max-sm:flex-col">
          <button
            type="button"
            disabled={busy}
            onClick={() => act(() => api.updateTask(task.id, { status: 'done' }), 'No se pudo marcar como hecha.')}
            className="nv-btn nv-btn-primary"
          >
            <Icon name="check" size={18} />
            Marcar como hecha
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => act(() => api.unfocus(task.id), 'No se pudo sacar del foco.')}
            className="nv-btn nv-btn-secondary"
            title="La saca del foco de hoy; sigue esperando en «Tareas»"
          >
            Hoy no
          </button>
        </div>
      )}
      {error && (
        <p className="nv-alert mt-3" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function FocusItem({ n, task, current, onChange }: { n: number; task: Task; current: boolean; onChange: () => void }) {
  const done = task.status === 'done';
  const id = `task-${task.id}`;
  const { run, busy, error } = useAction();

  async function act(fn: () => Promise<unknown>, action: string) {
    await run(fn, action);
    onChange();
  }

  return (
    <li className="group flex-wrap max-sm:gap-3" aria-busy={busy || undefined}>
      <span className={`nv-sheet-n ${current ? 'max-sm:font-semibold max-sm:text-nova-ink' : ''}`}>{n}</span>
      <input
        id={id}
        type="checkbox"
        checked={done}
        disabled={busy}
        onChange={() =>
          act(
            () => api.updateTask(task.id, { status: done ? 'open' : 'done' }),
            done ? 'No se pudo desmarcar.' : 'No se pudo marcar como hecha.',
          )
        }
        className="nv-check"
      />
      <label
        htmlFor={id}
        dir="auto"
        className={`nv-user min-w-0 flex-1 cursor-pointer py-3 leading-6 transition-colors duration-[var(--dur-micro)] ${
          done ? 'text-ink-subtle line-through decoration-line-strong' : current ? 'font-semibold text-ink' : 'text-ink'
        }`}
      >
        {task.title}
      </label>
      {!done && (
        <button
          type="button"
          disabled={busy}
          onClick={() => act(() => api.unfocus(task.id), 'No se pudo sacar del foco.')}
          title="La saca del foco de hoy; sigue esperando en «Tareas»"
          className={`nv-btn nv-btn-ghost nv-btn-sm opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 ${current ? 'max-sm:-mr-3' : '-mr-3'}`}
          aria-label={`Hoy no: sacar «${task.title}» del foco`}
        >
          Hoy no
        </button>
      )}
      {/* «Ahora» al final: el botón que aparece al pasar el ratón no le deja un hueco a la derecha */}
      {current && <span className="nv-meta font-semibold text-nova-ink max-sm:sr-only">Ahora</span>}
      {error && (
        <p className="nv-alert w-full pb-3 pl-9 max-sm:pl-8" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

function AddFocus({ n, left, onAdded }: { n: number; left: number; onAdded: () => void }) {
  const [title, setTitle] = useState('');
  const { run, busy, error } = useAction();

  async function submit(e: FormEvent) {
    e.preventDefault();
    const value = title.trim();
    if (!value) return;
    if (await run(() => api.createTask(value, true), 'No se pudo añadir al foco.')) {
      setTitle('');
      onAdded();
    }
  }

  return (
    <li className="nv-sheet-add flex-wrap max-sm:gap-3">
      <span className="nv-sheet-n" aria-hidden>
        {n}
      </span>
      <form onSubmit={submit} className="nv-field nv-field-line min-w-0 flex-1" aria-busy={busy || undefined}>
        <Icon name="plus" size={18} className="flex-none text-ink-subtle" />
        <label htmlFor="add-focus" className="sr-only">
          Añadir al foco de hoy
        </label>
        <input
          id="add-focus"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={LIMITS.title}
          dir="auto"
          placeholder={left === 1 ? 'Añadir al foco: queda un renglón' : `Añadir al foco: quedan ${left} renglones`}
          autoComplete="off"
          enterKeyHint="done"
          className="nv-input"
        />
        {title.trim() && <kbd className="nv-kbd">{busy ? '…' : '↵'}</kbd>}
      </form>
      {error && (
        <p className="nv-alert w-full pb-3 pl-9 max-sm:pl-8" role="alert">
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
