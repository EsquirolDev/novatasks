import { useEffect, useState } from 'react';
import type { Note } from '../../shared/types';
import { api } from '../api';

const fmt = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });

export function Notes({ version }: { version: number }) {
  const [q, setQ] = useState('');
  const [notes, setNotes] = useState<Note[]>([]);

  useEffect(() => {
    const t = setTimeout(() => api.notes(q).then(setNotes), 150);
    return () => clearTimeout(t);
  }, [q, version]);

  return (
    <div>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Buscar en el aparcamiento…"
        className="mb-6 w-full border-b border-zinc-800 bg-transparent pb-2 text-sm text-zinc-200 placeholder:text-zinc-600 focus:border-zinc-600 focus:outline-none"
      />
      {notes.length === 0 ? (
        <p className="text-sm text-zinc-500">{q ? 'Nada coincide.' : 'Aquí aparcará Nova tus ideas para que no te distraigan.'}</p>
      ) : (
        <ul className="space-y-1">
          {notes.map((n) => (
            <li key={n.id} className="flex gap-4 rounded-lg px-3 py-2.5 hover:bg-zinc-900/60">
              <time className="w-12 shrink-0 pt-0.5 text-xs text-zinc-600">{fmt.format(new Date(n.created_at))}</time>
              <div className="min-w-0">
                {n.title && <p className="text-sm font-medium text-zinc-200">{n.title}</p>}
                <p className="whitespace-pre-wrap text-sm text-zinc-400">{n.content}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
