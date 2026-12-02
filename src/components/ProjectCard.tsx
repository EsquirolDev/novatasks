import { useState, type FormEvent } from 'react';
import { LIMITS, type Project } from '../../shared/types';
import { api } from '../api';
import { useAction } from '../hooks';
import { ago } from '../time';
import { Icon } from './Icon';

export function ProjectCard({ project, onChange }: { project: Project; onChange: () => void }) {
  const { run, busy, error } = useAction();
  const [confirming, setConfirming] = useState(false);

  async function pause() {
    if (await run(() => api.updateProject(project.id, { status: 'paused' }), 'No se pudo pausar el proyecto.')) onChange();
  }

  async function complete() {
    if (await run(() => api.updateProject(project.id, { status: 'done' }), 'No se pudo completar el proyecto.')) onChange();
  }

  return (
    <article className="py-6 first:pt-4 last:pb-0">
      <header className="flex items-center justify-between gap-3">
        <h3 className="nv-item-title nv-user min-w-0" dir="auto">
          {project.title}
        </h3>
        {!confirming && (
          <div className="-my-3 -mr-3 flex flex-none items-center">
            <button
              type="button"
              onClick={complete}
              disabled={busy}
              className="nv-btn nv-btn-ghost nv-btn-sm"
              aria-label={`Completar «${project.title}»`}
              title="Lo das por terminado: deja libre su hueco y pasa a «Completados»"
            >
              <Icon name="check" size={14} />
              Completar
            </button>
            <button
              type="button"
              onClick={pause}
              disabled={busy}
              className="nv-btn nv-btn-ghost nv-btn-sm"
              aria-label={`Pausar «${project.title}»`}
              title="Deja libre su hueco. Lo retomas cuando quieras desde «En pausa», con su punto de guardado"
            >
              <Icon name="pause" size={14} />
              Pausar
            </button>
            <button
              type="button"
              onClick={() => setConfirming(true)}
              disabled={busy}
              className="nv-btn nv-btn-ghost nv-btn-icon"
              aria-label={`Eliminar «${project.title}»`}
              title="Eliminar"
            >
              <Icon name="trash" size={15} />
            </button>
          </div>
        )}
      </header>
      {confirming && <ConfirmDelete project={project} onCancel={() => setConfirming(false)} onDeleted={onChange} />}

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
export function EmptySlot({ slot, paused, onCreated }: { slot: number; paused: Project[]; onCreated: () => void }) {
  const [title, setTitle] = useState('');
  const { run, busy, error } = useAction();
  const id = `slot-${slot}`;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const value = title.trim();
    if (!value) return;
    // Si ya existe en pausa con ese nombre, se retoma en vez de duplicarlo (con su punto de guardado).
    const existing = paused.find((p) => p.title.trim().toLocaleLowerCase('es') === value.toLocaleLowerCase('es'));
    const activate = existing
      ? () => api.updateProject(existing.id, { status: 'active' })
      : () => api.createProject(value);
    // Si otra pestaña ocupó el hueco, el 409 lo explica y al recargar desaparece.
    if (await run(activate, 'No se pudo activar el proyecto.')) {
      setTitle('');
      onCreated();
    }
  }

  return (
    <form onSubmit={submit} className="py-6 first:pt-4 last:pb-0" aria-busy={busy || undefined}>
      <p className="nv-item-title text-ink-muted">Hueco libre</p>
      <p className="mt-1 text-ink-subtle">
        Dos proyectos a la vez como mucho. Escribe uno nuevo{paused.length > 0 ? ' o retoma uno en pausa' : ''} para ocupar este
        hueco.
      </p>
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

/** Cuántos se ven antes de «Ver todos»: la lista no debe empujar el panel. */
const PAUSED_VISIBLE = 4;

/** Proyectos en pausa: nada se pierde; se retoman con su punto de guardado intacto. */
export function PausedProjects({ projects, canResume, onChange }: { projects: Project[]; canResume: boolean; onChange: () => void }) {
  const [all, setAll] = useState(false);
  if (projects.length === 0) return null;
  const visible = all ? projects : projects.slice(0, PAUSED_VISIBLE);
  const hidden = projects.length - visible.length;

  return (
    <section aria-labelledby="paused-h" className="mt-8 border-t border-line-strong pt-6">
      <div className="flex items-baseline justify-between gap-4">
        <h3 id="paused-h" className="nv-label text-ink">
          En pausa
        </h3>
        <p className="nv-meta">{projects.length}</p>
      </div>
      {!canResume && (
        <p id="paused-full" className="nv-meta mt-1">
          Para retomar uno, pausa antes un proyecto activo.
        </p>
      )}
      <ul className="mt-2 divide-y divide-line">
        {visible.map((p) => (
          <PausedRow key={p.id} project={p} canResume={canResume} onChange={onChange} />
        ))}
      </ul>
      {(hidden > 0 || all) && projects.length > PAUSED_VISIBLE && (
        <button type="button" onClick={() => setAll(!all)} className="nv-btn nv-btn-ghost nv-btn-sm -ml-3 mt-1" aria-expanded={all}>
          {all ? 'Ver menos' : hidden === 1 ? 'Ver 1 más' : `Ver ${hidden} más`}
        </button>
      )}
    </section>
  );
}

function PausedRow({ project, canResume, onChange }: { project: Project; canResume: boolean; onChange: () => void }) {
  const { run, busy, error } = useAction();
  const [confirming, setConfirming] = useState(false);

  async function resume() {
    await run(() => api.updateProject(project.id, { status: 'active' }), 'No se pudo retomar el proyecto.');
    onChange();
  }

  async function complete() {
    if (await run(() => api.updateProject(project.id, { status: 'done' }), 'No se pudo completar el proyecto.')) onChange();
  }

  return (
    <li className="py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p dir="auto" className="nv-user leading-6 font-semibold text-ink">
            {project.title}
          </p>
          <p dir="auto" className="nv-user line-clamp-2 text-sm leading-5 text-ink-muted">
            {project.save_point ? `Lo dejaste en: ${project.save_point}` : `Pausado ${ago(project.updated_at)}`}
          </p>
        </div>
        {!confirming && (
          <div className="-mr-3 flex flex-none items-center">
            <button
              type="button"
              onClick={resume}
              disabled={!canResume || busy}
              aria-describedby={canResume ? undefined : 'paused-full'}
              aria-label={`Retomar «${project.title}»`}
              title={canResume ? 'Vuelve a activos con su punto de guardado' : 'Pausa antes un proyecto activo'}
              className="nv-btn nv-btn-ghost nv-btn-sm"
            >
              <Icon name="play" size={13} />
              {busy ? 'Retomando…' : 'Retomar'}
            </button>
            <button
              type="button"
              onClick={complete}
              disabled={busy}
              aria-label={`Completar «${project.title}»`}
              title="Completar"
              className="nv-btn nv-btn-ghost nv-btn-icon"
            >
              <Icon name="check" size={15} />
            </button>
            <button
              type="button"
              onClick={() => setConfirming(true)}
              disabled={busy}
              aria-label={`Eliminar «${project.title}»`}
              title="Eliminar"
              className="nv-btn nv-btn-ghost nv-btn-icon"
            >
              <Icon name="trash" size={15} />
            </button>
          </div>
        )}
      </div>
      {confirming && <ConfirmDelete project={project} onCancel={() => setConfirming(false)} onDeleted={onChange} />}
      {error && (
        <p className="nv-alert mt-1" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

/** Proyectos terminados: plegados por defecto para no robar foco; se pueden reabrir o eliminar. */
export function DoneProjects({ projects, onChange }: { projects: Project[]; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  if (projects.length === 0) return null;

  return (
    <section aria-labelledby="done-h" className="mt-8 border-t border-line-strong pt-6">
      <div className="flex items-baseline justify-between gap-4">
        <h3 id="done-h" className="nv-label text-ink">
          Completados
        </h3>
        <button type="button" onClick={() => setOpen(!open)} className="nv-btn nv-btn-ghost nv-btn-sm -mr-3" aria-expanded={open}>
          {open ? 'Ocultar' : `Ver ${projects.length}`}
        </button>
      </div>
      {open && (
        <ul className="mt-2 divide-y divide-line">
          {projects.map((p) => (
            <DoneRow key={p.id} project={p} onChange={onChange} />
          ))}
        </ul>
      )}
    </section>
  );
}

function DoneRow({ project, onChange }: { project: Project; onChange: () => void }) {
  const { run, busy, error } = useAction();
  const [confirming, setConfirming] = useState(false);

  async function reopen() {
    if (await run(() => api.updateProject(project.id, { status: 'paused' }), 'No se pudo reabrir el proyecto.')) onChange();
  }

  return (
    <li className="py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p dir="auto" className="nv-user leading-6 font-semibold text-ink-muted line-through decoration-ink-subtle">
            {project.title}
          </p>
          <p className="nv-meta">Completado {ago(project.updated_at)}</p>
        </div>
        {!confirming && (
          <div className="-mr-3 flex flex-none items-center">
            <button
              type="button"
              onClick={reopen}
              disabled={busy}
              aria-label={`Reabrir «${project.title}»`}
              title="Vuelve a «En pausa» con su punto de guardado"
              className="nv-btn nv-btn-ghost nv-btn-sm"
            >
              <Icon name="refresh" size={13} />
              {busy ? 'Reabriendo…' : 'Reabrir'}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(true)}
              disabled={busy}
              aria-label={`Eliminar «${project.title}»`}
              title="Eliminar"
              className="nv-btn nv-btn-ghost nv-btn-icon"
            >
              <Icon name="trash" size={15} />
            </button>
          </div>
        )}
      </div>
      {confirming && <ConfirmDelete project={project} onCancel={() => setConfirming(false)} onDeleted={onChange} />}
      {error && (
        <p className="nv-alert mt-1" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

/** Confirmación en línea antes de borrar: el proyecto y su historial se pierden; tareas e ideas no. */
function ConfirmDelete({ project, onCancel, onDeleted }: { project: Project; onCancel: () => void; onDeleted: () => void }) {
  const { run, busy, error } = useAction();

  async function remove() {
    if (await run(() => api.deleteProject(project.id), 'No se pudo eliminar el proyecto.')) onDeleted();
  }

  return (
    <div className="mt-3" role="alert">
      <p className="text-sm text-ink-muted">
        ¿Eliminar «{project.title}» y su historial? No se puede deshacer. Sus tareas e ideas se quedan, sin proyecto.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" onClick={remove} disabled={busy} className="nv-btn nv-btn-danger nv-btn-sm">
          {busy ? 'Eliminando…' : 'Eliminar proyecto'}
        </button>
        <button type="button" onClick={onCancel} className="nv-btn nv-btn-ghost nv-btn-sm" autoFocus>
          Cancelar
        </button>
      </div>
      {error && (
        <p className="nv-alert mt-2" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
