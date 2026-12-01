import { useState, type FormEvent } from 'react';
import type { Project } from '../../shared/types';
import { ApiFailure, api } from '../api';
import { ago } from '../time';
import { Icon } from './Icon';

export function ProjectCard({ project, onChange }: { project: Project; onChange: () => void }) {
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
    <article className="py-6 first:pt-4 last:pb-0">
      <header className="flex items-start justify-between gap-3">
        <h3 className="nv-item-title">{project.title}</h3>
        <button
          type="button"
          onClick={pause}
          disabled={busy}
          className="nv-btn nv-btn-ghost nv-btn-sm -mt-1 -mr-3"
          aria-label={`Pausar ${project.title}`}
        >
          <Icon name="pause" size={14} />
          Pausar
        </button>
      </header>

      <dl className="mt-4 space-y-4">
        <div>
          <dt className="nv-label">¿Dónde lo dejé?</dt>
          <dd className={`mt-1 leading-6 ${project.save_point ? 'text-ink' : 'text-ink-subtle'}`}>
            {project.save_point ?? 'Aún sin punto de guardado. Escribe «' + project.title.toLowerCase() + ': …» en la barra de Nova.'}
          </dd>
        </div>
        {project.next_step && (
          <div>
            <dt className="nv-label">Micro-paso de 2 minutos</dt>
            <dd className="mt-1 flex gap-2 leading-6 font-semibold text-ink">
              <Icon name="arrowRight" size={16} className="mt-1 flex-none text-nova-ink" />
              {project.next_step}
            </dd>
          </div>
        )}
      </dl>

      <p className="nv-meta mt-4">Guardado {ago(project.updated_at)}</p>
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
    <form onSubmit={submit} className="py-6 first:pt-4 last:pb-0">
      <label htmlFor={id} className="nv-item-title block text-ink-muted">
        Hueco libre
      </label>
      <p className="mt-1 text-ink-subtle">Dos proyectos a la vez como mucho. Este está libre.</p>
      <div className="nv-field mt-4">
        <Icon name="plus" className="flex-none text-ink-subtle" />
        <input
          id={id}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Activar un proyecto"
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
