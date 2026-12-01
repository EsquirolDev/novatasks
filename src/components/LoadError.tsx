import { useState } from 'react';
import { Icon } from './Icon';

/** Lo que se ve cuando una vista no ha podido cargar: qué ha pasado y cómo reintentarlo. */
export function LoadError({ what, message, onRetry }: { what: string; message: string; onRetry: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);

  async function retry() {
    setBusy(true);
    try {
      await onRetry();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-[var(--radius-panel)] bg-sunken px-6 py-10 sm:px-8" role="alert">
      <p className="nv-item-title">No se pudo cargar {what}.</p>
      <p className="mt-1 max-w-[52ch] text-ink-muted">
        {message} Lo que ya tenías guardado no se ha perdido.
      </p>
      <button type="button" onClick={retry} disabled={busy} className="nv-btn nv-btn-secondary mt-6">
        <Icon name="refresh" size={16} className={busy ? 'nv-spin' : undefined} />
        {busy ? 'Reintentando…' : 'Reintentar'}
      </button>
    </div>
  );
}
