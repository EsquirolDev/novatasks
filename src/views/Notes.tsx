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
    <div className="grid gap-12 lg:grid-cols-12">
      <header className="nv-enter lg:col-span-4">
        <div className="lg:sticky lg:top-28">
          <p className="nv-eyebrow">
            <span className="nv-square" />
            Aparcamiento
            {notes && <span className="text-ink-subtle">· {notes.length} {notes.length === 1 ? 'idea' : 'ideas'}</span>}
          </p>
          <h1 className="mt-5 font-display text-[40px] leading-[44px] font-bold tracking-[-0.03em] text-ink sm:text-[48px] sm:leading-[52px]">
            Ideas aparcadas
          </h1>
          <p className="mt-4 max-w-[40ch] text-lg leading-7 text-ink-muted">
            Aquí esperan para que no te distraigan. Nada caduca y nada se pierde.
          </p>

          <div className="mt-8 flex items-center gap-3 rounded-sm border border-line-strong bg-raised px-3 transition-[border-color,box-shadow] duration-[var(--duration-fast)] focus-within:border-nova focus-within:shadow-[0_0_0_3px_var(--nova-soft)]">
            <Icon name="search" className="text-ink-subtle" />
            <label htmlFor="notes-q" className="sr-only">
              Buscar en el aparcamiento
            </label>
            <input
              id="notes-q"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar en el aparcamiento"
              className="h-10 min-w-0 flex-1 bg-transparent text-[15px] text-ink placeholder:text-ink-subtle focus:outline-none"
            />
          </div>
        </div>
      </header>

      <section aria-label="Ideas" className="nv-enter nv-enter-2 lg:col-span-8">
        {notes === null ? null : notes.length === 0 ? (
          <div className="rounded-md border border-dashed border-line-strong/60 px-6 py-12 text-center">
            <p className="font-display text-[21px] leading-7 font-semibold text-ink">
              {q ? 'Nada coincide.' : 'Aparcamiento vacío.'}
            </p>
            <p className="mt-2 text-[15px] text-ink-muted">
              {q
                ? 'Prueba con otra palabra o borra la búsqueda.'
                : 'Escribe cualquier idea en la barra de Nova y aparecerá aquí.'}
            </p>
          </div>
        ) : (
          <div className="space-y-10">
            {groups.map(([key, items]) => (
              <div key={key}>
                <h2 className="nv-eyebrow mb-2 flex w-full items-center gap-3 border-b border-line pb-3 text-ink-subtle">
                  {dayLabel(key)}
                  <span className="ml-auto">{items.length}</span>
                </h2>
                <ul>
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
