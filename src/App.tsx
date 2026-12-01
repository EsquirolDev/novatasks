import { useEffect, useState } from 'react';
import { Icon } from './components/Icon';
import { NovaInput } from './components/NovaInput';
import { Notes } from './views/Notes';
import { Tasks } from './views/Tasks';
import { Today } from './views/Today';

type View = 'today' | 'tasks' | 'notes';
type Theme = 'dark' | 'light';

const NAV: { id: View; label: string }[] = [
  { id: 'today', label: 'Hoy' },
  { id: 'tasks', label: 'Tareas' },
  { id: 'notes', label: 'Aparcamiento' },
];

export default function App() {
  const [view, setView] = useState<View>('today');
  // Se incrementa tras cada captura para que la vista activa recargue.
  const [version, setVersion] = useState(0);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-10 border-b border-line bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1120px] items-center gap-4 px-4 sm:gap-6 sm:px-8 lg:px-12">
          <Wordmark />
          <nav aria-label="Vistas" className="flex gap-1">
            {NAV.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => setView(n.id)}
                aria-current={view === n.id ? 'page' : undefined}
                className="nv-tab"
              >
                {n.label}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 sm:gap-4">
            <Status />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1120px] flex-1 px-4 pt-8 pb-16 sm:px-8 sm:pt-12 lg:px-12">
        <NovaInput onCaptured={() => setVersion((v) => v + 1)} />
        <main className="mt-5 sm:mt-6">
          {view === 'today' ? (
            <Today key="today" version={version} />
          ) : view === 'tasks' ? (
            <Tasks key="tasks" version={version} />
          ) : (
            <Notes key="notes" version={version} />
          )}
        </main>
      </div>
    </div>
  );
}

function Wordmark() {
  return (
    // Mismo título que NovaHub: cuadrado Nova de 8px + nombre en display 800.
    <a href="/" className="nv-focusable flex flex-none items-center gap-2.5 rounded-xs" aria-label="NovaTasks, inicio">
      <span className="size-2 flex-none rounded-[1px] bg-nova" aria-hidden />
      <span className="font-display text-[17px] leading-none font-extrabold tracking-[-0.01em] text-ink max-[440px]:hidden">
        NovaTasks
      </span>
    </a>
  );
}

/** Punto + palabra en mono: la API está viva o no. */
function Status() {
  const [online, setOnline] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    const ping = () =>
      fetch('/api/health')
        .then((r) => alive && setOnline(r.ok))
        .catch(() => alive && setOnline(false));
    ping();
    const id = setInterval(ping, 30_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  if (online === null) return null;
  return (
    <span
      className={`nv-data flex items-center gap-2 ${online ? 'text-signal' : 'text-danger'}`}
      role="status"
      title={online ? 'La API de NovaTasks responde' : 'La API no responde: revisa el servicio novatasks'}
    >
      <span className={`nv-dot ${online ? 'nv-dot-live' : ''}`} />
      <span className="max-sm:sr-only">{online ? 'en línea' : 'sin conexión'}</span>
    </span>
  );
}

function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme as Theme) ?? 'dark');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0e0f11' : '#f6f6f3');
    try {
      localStorage.setItem('nova-theme', theme);
    } catch {
      /* sin almacenamiento: el tema dura la sesión */
    }
  }, [theme]);

  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      className="nv-btn nv-btn-ghost nv-btn-icon"
      aria-label={next === 'light' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
      title={next === 'light' ? 'Tema claro' : 'Tema oscuro'}
    >
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
    </button>
  );
}
