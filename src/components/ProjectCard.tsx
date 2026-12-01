import { useState, type FormEvent } from 'react';
import { LIMITS, type Project } from '../../shared/types';
import { api } from '../api';
import { useAction } from '../hooks';
import { ago } from '../time';
import { Icon } from './Icon';

export function ProjectCard({ project, onChange }: { project: Project; onChange: () => void }) {
  const { run, busy, error } = useAction();

  async function pause() {
    if (await run(() => api.updateProject(project.id, { status: 'paused' }), 'No se pudo pausar el proyecto.')) onChange();
  }

  return (
    <article className="py-6 first:pt-4 last:pb-0">
      <header className="flex items-start justify-between gap-3">
        <h3 className="nv-item-title nv-user min-w-0" dir="auto">
          {project.title}
        </h3>
        <button
          type="button"
          onClick={pause}
          disabled={busy}
          className="nv-btn nv-btn-ghost nv-btn-sm -mt-1 -mr-3"
          aria-label={`Pausar «${project.title}»`}
          title="Deja libre su hueco. Su punto de guardado se conserva"
        >
          <Icon name="pause" size={14} />
          Pausar
        </button>
      </header>

      <dl className="mt-4 space-y-4">
        <div>
          <dt className="nv-label">¿Dónde lo dejé?</dt>
          <dd dir="auto" className={`nv-user mt-1 leading-6 whitespace-pre-line ${project.save_point ? 'text-ink' : 'text-ink-subtle'}`}>
            {project.save_point ?? `Aún sin punto de guardado. Escribe «${project.title.toLowerCase()}: …» en la barra de Nova.`}
          </dd>
        </div>
        {project.next_step && (
          <div>
            <dt className="nv-label">Micro-paso de 2 minutos</dt>
            <dd className="mt-1 flex gap-2 leading-6 font-semibold text-ink">
              <Icon name="arrowRight" size={16} className="mt-1 flex-none text-nova-ink rtl:-scale-x-100" />
              <span dir="auto" className="nv-user min-w-0">
                {project.next_step}
              </span>
            </dd>
          </div>
        )}
      </dl>

      <p className="nv-meta mt-4">Actualizado {ago(project.updated_at)}</p>
      {error && (
        <p className="nv-alert mt-2" role="alert">
          {error}
        </p>
      )}
    </article>
  );
}

/** Hueco libre: permite activar un proyecto nuevo mientras haya sitio (máx. 2). */
export function EmptySlot({ slot, onCreated }: { slot: number; onCreated: () => void }) {
  const [title, setTitle] = useState('');
  const { run, busy, error } = useAction();
  const id = `slot-${slot}`;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const value = title.trim();
    if (!value) return;
    // Si otra pestaña ocupó el hueco, el 409 lo explica y al recargar desaparece.
    if (await run(() => api.createProject(value), 'No se pudo activar el proyecto.')) {
      setTitle('');
      onCreated();
    }
  }

  return (
    <form onSubmit={submit} className="py-6 first:pt-4 last:pb-0" aria-busy={busy || undefined}>
      <p className="nv-item-title text-ink-muted">Hueco libre</p>
      <p className="mt-1 text-ink-subtle">Dos proyectos a la vez como mucho. Escribe uno para ocupar este hueco.</p>
      <div className="nv-field mt-4">
        <label htmlFor={id} className="sr-only">
          Activar un proyecto nuevo
        </label>
        <Icon name="plus" className="flex-none text-ink-subtle" />
        <input
          id={id}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Nombre del proyecto"
          maxLength={LIMITS.title}
          dir="auto"
          enterKeyHint="done"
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
