import { useEffect, useMemo, useState } from 'react';
import type { Note } from '../../shared/types';
import { api } from '../api';
import { Icon } from '../components/Icon';
import { NoteItem } from '../components/NoteItem';
import { dayKey, dayLabel } from '../time';

export function Notes({ version }: { version: number }) {
  const [q, setQ] = useState('');
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [tick, setTick] = useState(0);
  const reload = () => setTick((t) => t + 1);

  useEffect(() => {
    const t = setTimeout(() => api.notes(q).then(setNotes), 150);
    return () => clearTimeout(t);
  }, [q, version, tick]);

  // Agrupadas por día, de lo más reciente a lo más antiguo.
  const groups = useMemo(() => {
    const map = new Map<string, Note[]>();
    for (const n of notes ?? []) {
      const k = dayKey(n.created_at);
      map.set(k, [...(map.get(k) ?? []), n]);
    }
    return [...map];
  }, [notes]);

  return (
    <div className="grid gap-12 lg:grid-cols-12 lg:gap-x-16">
      <header className="lg:col-span-4">
        <div className="lg:sticky lg:top-24">
          <h1 className="nv-page-title">Ideas aparcadas</h1>
          <p className="nv-lead mt-3">Aquí esperan para que no te distraigan. Nada caduca y nada se pierde.</p>

          <div className="nv-field mt-8">
            <Icon name="search" className="flex-none text-ink-subtle" />
            <label htmlFor="notes-q" className="sr-only">
              Buscar en el aparcamiento
            </label>
            <input
              id="notes-q"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar en el aparcamiento"
              className="nv-input"
            />
          </div>
          {notes && notes.length > 0 && (
            <p className="nv-meta mt-3">
              {notes.length} {notes.length === 1 ? 'idea' : 'ideas'}
              {q ? ' coinciden' : ''}
            </p>
          )}
        </div>
      </header>

      <section aria-label="Ideas" className="lg:col-span-8">
        {notes === null ? (
          <div className="space-y-3" aria-busy="true" aria-label="Cargando ideas">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="nv-skeleton h-14" />
            ))}
          </div>
        ) : notes.length === 0 ? (
          <div className="rounded-[var(--radius-panel)] bg-sunken px-6 py-10 sm:px-8">
            <p className="nv-item-title">{q ? 'Nada coincide.' : 'Aparcamiento vacío.'}</p>
            <p className="mt-1 text-ink-muted">
              {q
                ? 'Prueba con otra palabra o borra la búsqueda.'
                : 'Escribe cualquier idea en la barra de Nova y aparecerá aquí.'}
            </p>
          </div>
        ) : (
          <div className="space-y-12">
            {groups.map(([key, items]) => (
              <div key={key}>
                <h2 className="flex items-baseline justify-between gap-4 border-b border-line-strong pb-3">
                  <span className="nv-section-title">{dayLabel(key)}</span>
                  <span className="nv-meta font-sans">{items.length}</span>
                </h2>
                <ul className="divide-y divide-line">
                  {items.map((n) => (
                    <NoteItem key={n.id} note={n} onChange={reload} />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
