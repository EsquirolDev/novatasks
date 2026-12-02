import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { LIMITS, type User } from '../../shared/types';
import { api, errorText } from '../api';
import { Icon } from '../components/Icon';

/**
 * Entrar. Lo primero que ve quien no tiene sesión abierta. No hay registro desde la web:
 * las cuentas se crean en el servidor (npm run create-user).
 */
export function Auth({
  expired,
  onAuthenticated,
  header,
}: {
  expired: boolean;
  onAuthenticated: (user: User) => void;
  header: ReactNode;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = useRef<HTMLInputElement>(null);
  const ids = useId();

  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) first.current?.focus({ preventScroll: true });
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.login(email.trim(), password);
      onAuthenticated(res.user);
    } catch (err) {
      setError(errorText(err, 'No se pudo entrar.'));
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      {header}
      <main className="mx-auto flex w-full max-w-[26rem] flex-1 flex-col justify-center px-4 py-10 sm:py-16">
        <h1 className="nv-page-title">Entra en NovaTasks</h1>
        <p className="nv-lead mt-3">Retoma donde lo dejaste.</p>
        {expired && (
          <p className="nv-label mt-4 rounded-[var(--radius-control)] bg-sunken px-4 py-3" role="status">
            Tu sesión se ha cerrado. Vuelve a entrar: no se ha perdido nada.
          </p>
        )}

        <form onSubmit={submit} className="mt-8 flex flex-col gap-5" noValidate>
          <Field label="Correo" htmlFor={`${ids}-email`}>
            <input
              id={`${ids}-email`}
              ref={first}
              className="nv-textfield"
              type="email"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={LIMITS.email}
              required
            />
          </Field>
          <Field label="Contraseña" htmlFor={`${ids}-password`}>
            <div className="nv-field pr-1">
              <input
                id={`${ids}-password`}
                className="nv-input"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                maxLength={LIMITS.passwordMax}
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
            disabled={busy || !email.trim() || !password}
          >
            {busy ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
      </main>
    </div>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="nv-label">
        {label}
      </label>
      {children}
    </div>
  );
}
