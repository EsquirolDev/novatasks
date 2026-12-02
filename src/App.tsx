import { useEffect, useState, type ReactNode } from 'react';
import type { User } from '../shared/types';
import { api, errorText, SESSION_LOST } from './api';
import { Icon } from './components/Icon';
import { LoadError } from './components/LoadError';
import { NovaInput } from './components/NovaInput';
import { Auth } from './views/Auth';
import { Mail } from './views/Mail';
import { Notes } from './views/Notes';
import { Tasks } from './views/Tasks';
import { Today } from './views/Today';

type View = 'today' | 'tasks' | 'notes' | 'mail';
type Theme = 'dark' | 'light';

const NAV: { id: View; label: string }[] = [
  { id: 'today', label: 'Hoy' },
  { id: 'tasks', label: 'Tareas' },
  { id: 'notes', label: 'Aparcamiento' },
  { id: 'mail', label: 'Correos' },
];

type Session =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'out'; expired: boolean }
  | { state: 'in'; user: User };

export default function App() {
  const [session, setSession] = useState<Session>({ state: 'loading' });

  async function check() {
    try {
      const me = await api.me();
      setSession(
        me.user ? { state: 'in', user: me.user } : { state: 'out', expired: false },
      );
    } catch (err) {
      setSession({ state: 'error', message: errorText(err) });
    }
  }

  useEffect(() => {
    check();
    // Cualquier 401 de la API (sesión caducada o cerrada en otra pestaña) vuelve a la entrada.
    const onLost = () =>
      setSession((s) => (s.state === 'in' ? { state: 'out', expired: true } : s));
    window.addEventListener(SESSION_LOST, onLost);
    return () => window.removeEventListener(SESSION_LOST, onLost);
  }, []);

  if (session.state === 'loading') return <Header />;
  if (session.state === 'error') {
    return (
      <>
        <Header />
        <main className="mx-auto w-full max-w-[var(--container)] px-4 pt-10 sm:px-8 lg:px-12">
          <LoadError what="NovaTasks" message={session.message} onRetry={check} />
        </main>
      </>
    );
  }
  if (session.state === 'out') {
    return (
      <Auth
        header={<Header />}
        expired={session.expired}
        onAuthenticated={(user) => setSession({ state: 'in', user })}
      />
    );
  }
  return (
    <Workspace
      // Cambiar de cuenta monta la app desde cero: nada de la anterior se queda en pantalla.
      key={session.user.id}
      user={session.user}
      onLogout={() => setSession({ state: 'out', expired: false })}
    />
  );
}

function Header({ children }: { children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-[var(--z-sticky-nav)] border-b border-line bg-surface">
      <div className="mx-auto flex h-14 max-w-[var(--container)] items-stretch gap-4 px-4 sm:gap-8 sm:px-8 lg:px-12">
        <Wordmark />
        {children}
        {!children && (
          <div className="ml-auto flex items-center">
            <ThemeToggle />
          </div>
        )}
      </div>
    </header>
  );
}

function Workspace({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [view, setView] = useState<View>('today');
  // Se incrementa tras cada captura para que la vista activa recargue.
  const [version, setVersion] = useState(0);
  // «Correos» solo aparece si esta cuenta tiene Gmail conectado; el número son los pendientes.
  const [mailVersion, setMailVersion] = useState(0);
  const [mail, setMail] = useState<{ pending: number } | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      api.mail().then(
        (o) => alive && setMail(o.configured ? { pending: o.mails.filter((m) => m.state === 'pending').length } : null),
        () => {}, // sin red: se queda lo último que se supo
      );
    load();
    const id = setInterval(() => !document.hidden && load(), 60_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [version, mailVersion]);

  // Al volver a la pestaña (o tras medianoche con ella abierta) los datos pueden ser viejos:
  // otra pestaña, Discord o la voz pudieron cambiar algo. Recarga si ha pasado un rato.
  useEffect(() => {
    let hiddenAt = 0;
    function onVisibility() {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 60_000) setVersion((v) => v + 1);
    }
    const onOnline = () => setVersion((v) => v + 1);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  return (
    <div className="flex min-h-dvh flex-col">
      <Header>
        <nav aria-label="Vistas" className="nv-nav">
          {NAV.filter((n) => n.id !== 'mail' || mail).map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => setView(n.id)}
              aria-current={view === n.id ? 'page' : undefined}
              className="nv-tab"
            >
              {n.label}
              {n.id === 'mail' && mail && mail.pending > 0 && (
                <span className="nv-meta ml-1.5 font-semibold text-nova-ink" aria-label={`, ${mail.pending} sin contestar`}>
                  {mail.pending}
                </span>
              )}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          <Status />
          <ThemeToggle />
          <Account user={user} onLogout={onLogout} />
        </div>
      </Header>

      <div className="mx-auto w-full max-w-[var(--container)] flex-1 px-4 pt-6 pb-[calc(7rem+env(safe-area-inset-bottom))] sm:px-8 sm:pt-10 sm:pb-24 lg:px-12">
        <NovaInput onCaptured={() => setVersion((v) => v + 1)} />
        <main className="mt-10 sm:mt-14">
          {view === 'today' ? (
            <Today key="today" version={version} />
          ) : view === 'tasks' ? (
            <Tasks key="tasks" version={version} />
          ) : view === 'notes' ? (
            <Notes key="notes" version={version} />
          ) : (
            <Mail key="mail" version={version} onChange={() => setMailVersion((v) => v + 1)} />
          )}
        </main>
      </div>
    </div>
  );
}

/** Quién tiene la sesión abierta y el botón para cerrarla. */
function Account({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await api.logout();
    } catch {
      /* sin red: la cookie caduca sola; en este navegador se sale igualmente */
    }
    onLogout();
  }

  return (
    <div className="flex items-center gap-1 self-center">
      <span className="nv-meta max-w-[14ch] truncate max-md:sr-only" title={user.email}>
        {user.name}
      </span>
      <button
        type="button"
        onClick={logout}
        disabled={busy}
        className="nv-btn nv-btn-ghost nv-btn-icon"
        aria-label={`Salir de la cuenta de ${user.name}`}
        title="Salir"
      >
        <Icon name="log-out" size={18} />
      </button>
    </div>
  );
}

function Wordmark() {
  return (
    // Mismo título que NovaHub: cuadrado Nova de 8px + nombre en display 800.
    <a
      href="/"
      className="nv-focusable flex min-h-11 flex-none items-center gap-2.5 self-center rounded-xs"
      aria-label="NovaTasks, inicio"
    >
      <span className="size-2 flex-none rounded-[1px] bg-nova" aria-hidden />
      <span className="font-display text-[17px] leading-none font-extrabold tracking-[-0.01em] text-ink">
        NovaTasks
      </span>
    </a>
  );
}

/** Una palabra: la API responde o no. */
function Status() {
  const [online, setOnline] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    const ping = () =>
      !document.hidden &&
      fetch('/api/health', {
        signal: AbortSignal.timeout(8000),
        cache: 'no-store',
      })
        .then((r) => alive && setOnline(r.ok))
        .catch(() => alive && setOnline(false));
    const offline = () => setOnline(false);
    ping();
    const id = setInterval(ping, 30_000);
    // El navegador avisa al instante al perder o recuperar la red: no hace falta esperar al siguiente ping.
    // Con la pestaña oculta no se pregunta; al volver, se pregunta al momento.
    const onVisibility = () => ping();
    window.addEventListener('offline', offline);
    window.addEventListener('online', ping);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      alive = false;
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', ping);
    };
  }, []);

  if (online === null) return null;
  return (
    <span
      className={`nv-meta ${online ? 'max-sm:sr-only' : 'font-semibold text-danger'}`}
      role="status"
      title={
        online
          ? 'El servidor de NovaTasks responde'
          : navigator.onLine
            ? 'El servidor de NovaTasks no responde. Revisa el servicio novatasks'
            : 'No tienes conexión a internet'
      }
    >
      {online ? 'En línea' : 'Sin conexión'}
    </span>
  );
}

function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme as Theme) ?? 'light');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const paper = getComputedStyle(document.documentElement).getPropertyValue('--theme-color').trim();
    if (paper) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', paper);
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
      className="nv-btn nv-btn-ghost nv-btn-icon self-center"
      aria-label={next === 'light' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
      title={next === 'light' ? 'Tema claro' : 'Tema oscuro'}
    >
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
    </button>
  );
}
