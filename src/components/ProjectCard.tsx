import { useState, type FormEvent } from 'react';
import type { Project } from '../../shared/types';
import { ApiFailure, api } from '../api';
import { ago } from '../time';
import { Icon } from './Icon';

export function ProjectCard({ project, slot, onChange }: { project: Project; slot: number; onChange: () => void }) {
  const [busy, setBusy] = useState(false);

  async function pause() {
    setBusy(true);
    try {
      await api.updateProject(project.id, { status: 'paused' });
      onChange();
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="nv-card flex flex-col gap-5 p-5 hover:border-line-strong sm:p-6">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="nv-data text-ink-subtle">0{slot}</p>
          <h3 className="mt-2 font-display text-[21px] leading-7 font-semibold tracking-[-0.01em] text-ink">
            {project.title}
          </h3>
        </div>
        <button
          type="button"
          onClick={pause}
          disabled={busy}
          className="nv-btn nv-btn-ghost nv-btn-sm -mt-1 -mr-2"
          aria-label={`Pausar ${project.title}`}
        >
          <Icon name="pause" size={14} />
          Pausar
        </button>
      </header>

      <div>
        <p className="nv-eyebrow text-[11px] text-ink-subtle">¿Dónde lo dejé?</p>
        <p className={`mt-1.5 text-[15px] leading-6 ${project.save_point ? 'text-ink' : 'text-ink-subtle'}`}>
          {project.save_point ?? 'Aún sin punto de guardado. Escribe «' + project.title.toLowerCase() + ': …» arriba.'}
        </p>
      </div>

      {project.next_step && (
        <div className="rounded-sm border-l-2 border-nova bg-nova-soft px-4 py-3">
          <p className="nv-data flex items-center gap-2 text-nova-ink">
            Micro-paso <span className="text-ink-subtle">·</span> 2 min
          </p>
          <p className="mt-1 text-[15px] leading-6 text-ink">{project.next_step}</p>
        </div>
      )}

      <p className="nv-data mt-auto border-t border-line pt-4 font-normal text-ink-subtle">
        guardado {ago(project.updated_at)}
      </p>
    </article>
  );
}

/** Hueco libre: permite activar un proyecto nuevo mientras haya sitio (máx. 2). */
export function EmptySlot({ slot, onCreated }: { slot: number; onCreated: () => void }) {
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const id = `slot-${slot}`;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await api.createProject(title.trim());
      setTitle('');
      setError(null);
      onCreated();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.body.message : 'No se pudo activar. Vuelve a probar.');
    }
  }

  return (
    <form
      onSubmit={submit}
      className="flex min-h-48 flex-col justify-between gap-6 rounded-md border border-dashed border-line-strong/60 p-5 transition-colors duration-[var(--duration-fast)] focus-within:border-nova hover:border-line-strong sm:p-6"
    >
      <div>
        <p className="nv-data text-ink-subtle">0{slot}</p>
        <label htmlFor={id} className="mt-2 block font-display text-[21px] leading-7 font-semibold tracking-[-0.01em] text-ink-muted">
          Hueco libre
        </label>
        <p className="mt-1.5 text-sm text-ink-subtle">Dos proyectos a la vez como mucho. Este está libre.</p>
      </div>
      <div className="flex items-center gap-2 border-b border-line pb-2 focus-within:border-nova">
        <Icon name="plus" className="text-ink-subtle" />
        <input
          id={id}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Activar un proyecto"
          className="h-8 min-w-0 flex-1 bg-transparent text-[15px] text-ink placeholder:text-ink-subtle focus:outline-none"
        />
        {title.trim() && <kbd className="nv-kbd">↵</kbd>}
      </div>
      {error && (
        <p className="nv-data -mt-3 flex gap-2 text-danger" role="alert">
          [!] <span className="font-sans font-normal">{error}</span>
        </p>
      )}
    </form>
  );
}
