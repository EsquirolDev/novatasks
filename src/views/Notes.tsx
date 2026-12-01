import { useMemo, useState } from 'react';
import { LIMITS, type Note } from '../../shared/types';
import { api } from '../api';
import { Icon } from '../components/Icon';
import { LoadError } from '../components/LoadError';
import { NoteItem } from '../components/NoteItem';
import { useLoad } from '../hooks';
import { dayKey, dayLabel } from '../time';

export function Notes({ version }: { version: number }) {
  const [q, setQ] = useState('');
  const query = q.trim();
  // Espera a que dejes de teclear; una respuesta vieja nunca pisa a una nueva.
  const { data: notes, error, reload } = useLoad(() => api.notes(query), [query, version], 150);
  const refresh = () => void reload();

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
      <header className="min-w-0 lg:col-span-4">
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
              maxLength={LIMITS.title}
              dir="auto"
              enterKeyHint="search"
              className="nv-input"
            />
          </div>
          {notes && notes.length > 0 && (
            <p className="nv-meta mt-3">
              {notes.length === 1 ? '1 idea' : `${notes.length} ideas`}
              {query ? (notes.length === 1 ? ' coincide' : ' coinciden') : ''}
            </p>
          )}
        </div>
      </header>

      <section aria-label="Ideas" className="min-w-0 lg:col-span-8">
        {notes && error && (
          <p className="nv-alert mb-4" role="alert">
            No se pudo actualizar. {error} Lo que ves puede estar desfasado.
          </p>
        )}
        {notes === null && error ? (
          <LoadError what="el aparcamiento" message={error} onRetry={reload} />
        ) : notes === null ? (
          <div className="space-y-3" aria-busy="true" aria-label="Cargando ideas">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="nv-skeleton h-14" />
            ))}
          </div>
        ) : notes.length === 0 ? (
          <div className="rounded-[var(--radius-panel)] bg-sunken px-6 py-10 sm:px-8">
            <p className="nv-item-title">{query ? 'Nada coincide.' : 'Aparcamiento vacío.'}</p>
            <p className="mt-1 text-ink-muted">
              {query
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
                    <NoteItem key={n.id} note={n} onChange={refresh} />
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
