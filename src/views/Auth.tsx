import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { LIMITS, type User } from '../../shared/types';
import { api, errorText } from '../api';
import { Icon } from '../components/Icon';

type Mode = 'login' | 'register';

/** Entrar o crear cuenta. Lo primero que ve quien no tiene sesión abierta. */
export function Auth({
  registration,
  expired,
  onAuthenticated,
  header,
}: {
  registration: boolean;
  expired: boolean;
  onAuthenticated: (user: User) => void;
  header: ReactNode;
}) {
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = useRef<HTMLInputElement>(null);
  const ids = useId();

  const isRegister = mode === 'register' && registration;

  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) first.current?.focus({ preventScroll: true });
  }, [isRegister]);

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (isRegister && password.length < LIMITS.passwordMin) {
      setError(`La contraseña necesita al menos ${LIMITS.passwordMin} caracteres.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = isRegister
        ? await api.register({ name: name.trim(), email: email.trim(), password })
        : await api.login(email.trim(), password);
      onAuthenticated(res.user);
    } catch (err) {
      setError(errorText(err, isRegister ? 'No se pudo crear la cuenta.' : 'No se pudo entrar.'));
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      {header}
      <main className="mx-auto flex w-full max-w-[26rem] flex-1 flex-col justify-center px-4 py-10 sm:py-16">
        <h1 className="nv-page-title">{isRegister ? 'Crea tu cuenta' : 'Entra en NovaTasks'}</h1>
        <p className="nv-lead mt-3">
          {isRegister ? 'Tu foco, tus proyectos y tus ideas aparcadas, solo para ti.' : 'Retoma donde lo dejaste.'}
        </p>
        {expired && !isRegister && (
          <p className="nv-label mt-4 rounded-[var(--radius-control)] bg-sunken px-4 py-3" role="status">
            Tu sesión se ha cerrado. Vuelve a entrar: no se ha perdido nada.
          </p>
        )}

        <form onSubmit={submit} className="mt-8 flex flex-col gap-5" noValidate>
          {isRegister && (
            <Field label="Nombre" htmlFor={`${ids}-name`}>
              <input
                id={`${ids}-name`}
                ref={first}
                className="nv-textfield"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={LIMITS.name}
                required
              />
            </Field>
          )}
          <Field label="Correo" htmlFor={`${ids}-email`}>
            <input
              id={`${ids}-email`}
              ref={isRegister ? undefined : first}
              className="nv-textfield"
              type="email"
              inputMode="email"
              autoComplete={isRegister ? 'email' : 'username'}
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={LIMITS.email}
              required
            />
          </Field>
          <Field
            label="Contraseña"
            htmlFor={`${ids}-password`}
            hint={isRegister ? `Al menos ${LIMITS.passwordMin} caracteres.` : undefined}
          >
            <div className="nv-field pr-1">
              <input
                id={`${ids}-password`}
                className="nv-input"
                type={showPassword ? 'text' : 'password'}
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                maxLength={LIMITS.passwordMax}
                aria-describedby={isRegister ? `${ids}-password-hint` : undefined}
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="nv-btn nv-btn-ghost nv-btn-icon"
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                aria-pressed={showPassword}
                title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              >
                <Icon name={showPassword ? 'eye-off' : 'eye'} />
              </button>
            </div>
          </Field>

          <div className="min-h-5" aria-live="polite">
            {error && <p className="nv-alert nv-flash">{error}</p>}
          </div>

          <button
            type="submit"
            className="nv-btn nv-btn-primary h-12 w-full text-[16px]"
            disabled={busy || !email.trim() || !password || (isRegister && !name.trim())}
          >
            {busy ? (isRegister ? 'Creando la cuenta…' : 'Entrando…') : isRegister ? 'Crear cuenta' : 'Entrar'}
          </button>
        </form>

        {registration && (
          <p className="mt-8 text-ink-muted">
            {isRegister ? '¿Ya tienes cuenta? ' : '¿Primera vez aquí? '}
            <button
              type="button"
              onClick={() => switchMode(isRegister ? 'login' : 'register')}
              className="nv-focusable rounded-xs font-semibold text-nova-ink underline-offset-4 hover:underline"
            >
              {isRegister ? 'Entra' : 'Crea una cuenta'}
            </button>
          </p>
        )}
      </main>
    </div>
  );
}

function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="nv-label">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${htmlFor}-hint`} className="nv-meta">
          {hint}
        </p>
      )}
    </div>
  );
}
