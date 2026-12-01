import { useState } from 'react';
import { NovaInput } from './components/NovaInput';
import { Notes } from './views/Notes';
import { Today } from './views/Today';

type View = 'today' | 'notes';

const NAV: { id: View; label: string }[] = [
  { id: 'today', label: 'Hoy' },
  { id: 'notes', label: 'Aparcamiento' },
];

export default function App() {
  const [view, setView] = useState<View>('today');
  // Se incrementa tras cada captura para que la vista activa recargue.
  const [version, setVersion] = useState(0);

  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col px-5 py-8 sm:px-8">
      <header className="mb-8 flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-medium text-zinc-300">
          <img src="/nova.svg" alt="" className="size-5" />
          NovaTasks
        </div>
        <nav className="flex gap-1 rounded-lg bg-zinc-900 p-1 text-sm">
          {NAV.map((n) => (
            <button
              key={n.id}
              onClick={() => setView(n.id)}
              className={`rounded-md px-3 py-1 transition-colors ${
                view === n.id ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {n.label}
            </button>
          ))}
        </nav>
      </header>

      <NovaInput onCaptured={() => setVersion((v) => v + 1)} />

      <main className="mt-10 flex-1">
        {view === 'today' ? <Today version={version} /> : <Notes version={version} />}
      </main>
    </div>
  );
}
