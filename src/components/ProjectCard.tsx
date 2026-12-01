import { useState, type FormEvent } from 'react';
import type { Project } from '../../shared/types';
import { api } from '../api';

export function ProjectCard({ project, onChange }: { project: Project; onChange: () => void }) {
  async function pause() {
    await api.updateProject(project.id, { status: 'paused' });
    onChange();
  }

  return (
    <article className="flex flex-col gap-4 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-medium text-zinc-100">{project.title}</h3>
        <button onClick={pause} className="text-xs text-zinc-600 hover:text-zinc-300">
          Pausar
        </button>
      </div>
      <div>
        <p className="text-xs text-zinc-500">¿Dónde lo dejé?</p>
        <p className="mt-1 text-sm text-zinc-300">{project.save_point ?? 'Aún sin punto de guardado.'}</p>
      </div>
      {project.next_step && (
        <div className="rounded-lg bg-zinc-800/50 px-3 py-2">
          <p className="text-xs text-accent">Micro-paso · 2 min</p>
          <p className="mt-0.5 text-sm text-zinc-200">{project.next_step}</p>
        </div>
      )}
    </article>
  );
}

/** Hueco libre: permite activar un proyecto nuevo mientras haya sitio (máx. 2). */
export function EmptySlot({ onCreated }: { onCreated: () => void }) {
  const [title, setTitle] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    await api.createProject(title.trim());
    setTitle('');
    onCreated();
  }

  return (
    <form
      onSubmit={submit}
      className="flex min-h-36 flex-col justify-center gap-2 rounded-xl border border-dashed border-zinc-800 p-5"
    >
      <p className="text-xs text-zinc-500">Hueco libre</p>
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Activar un proyecto…"
        className="bg-transparent text-sm text-zinc-200 placeholder:text-zinc-600 focus:outline-none"
      />
    </form>
  );
}
