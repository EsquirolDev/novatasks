import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { MAX_ACTIVE_PROJECTS, MAX_FOCUS_TASKS, type Task, type TodayResponse } from '../../shared/types';
import { api } from '../api';
import { EmptySlot, ProjectCard } from '../components/ProjectCard';

export function Today({ version }: { version: number }) {
  const [data, setData] = useState<TodayResponse | null>(null);
  const load = useCallback(() => api.today().then(setData), []);

  useEffect(() => {
    load();
  }, [load, version]);

  if (!data) return null;
  const freeSlots = MAX_ACTIVE_PROJECTS - data.projects.length;

  return (
    <div className="space-y-10">
      <section>
        <SectionTitle>Proyectos activos</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-2">
          {data.projects.map((p) => (
            <ProjectCard key={p.id} project={p} onChange={load} />
          ))}
          {Array.from({ length: freeSlots }, (_, i) => (
            <EmptySlot key={`slot-${i}`} onCreated={load} />
          ))}
        </div>
      </section>

      <section>
        <SectionTitle>
          Foco de hoy <span className="text-zinc-600">· máx. {MAX_FOCUS_TASKS}</span>
        </SectionTitle>
        {data.focus.length === 0 ? (
          <p className="text-sm text-zinc-500">Nada marcado todavía. Elige una sola cosa y empieza por ahí.</p>
        ) : (
          <ul className="divide-y divide-zinc-900">
            {data.focus.map((t, i) => (
              <FocusItem key={t.id} task={t} isTop={i === 0} onChange={load} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function FocusItem({ task, isTop, onChange }: { task: Task; isTop: boolean; onChange: () => void }) {
  const done = task.status === 'done';

  async function toggle() {
    await api.updateTask(task.id, { status: done ? 'open' : 'done' });
    onChange();
  }
  async function letGo() {
    await api.unfocus(task.id);
    onChange();
  }

  return (
    <li className="group flex items-center gap-3 py-2.5">
      <input
        type="checkbox"
        checked={done}
        onChange={toggle}
        className="size-4 accent-[var(--color-accent)]"
        aria-label={`Completar ${task.title}`}
      />
      <span className={`flex-1 text-sm ${done ? 'text-zinc-600 line-through' : 'text-zinc-200'}`}>
        {task.title}
        {isTop && !done && <span className="ml-2 text-xs text-accent">lo más importante</span>}
      </span>
      <button
        onClick={letGo}
        className="text-xs text-zinc-700 opacity-0 transition-opacity group-hover:opacity-100 hover:text-zinc-400"
      >
        Hoy no
      </button>
    </li>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mb-3 text-xs font-medium uppercase tracking-wider text-zinc-500">{children}</h2>;
}
