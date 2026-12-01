import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LIMITS, type CaptureResult } from '../../shared/types';
import { api, errorText, isTransient } from '../api';
import { Icon } from './Icon';

function feedbackFor(res: CaptureResult): string {
  switch (res.kind) {
    case 'task':
      return 'Guardado como tarea. La tienes en «Tareas».';
    case 'note':
      return 'Aparcado como idea. La tienes en «Aparcamiento».';
    case 'project_update':
      return `Punto de guardado de «${res.item.title}» actualizado.`;
  }
}

type Feedback = { ok: boolean; text: string; n: number };

export function NovaInput({ onCaptured }: { onCaptured: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const input = useRef<HTMLInputElement>(null);

  // Con ratón, la barra está lista para escribir al abrir. En el móvil no: abriría el teclado
  // y taparía el día antes de que lo veas.
  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) input.current?.focus({ preventScroll: true });
  }, []);

  // «/» desde cualquier sitio lleva a la barra de Nova.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (e.key !== '/' || e.metaKey || e.ctrlKey || t.matches('input, textarea, [contenteditable]')) return;
      e.preventDefault();
      input.current?.focus();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), feedback.ok ? 3000 : 6000);
    return () => clearTimeout(t);
  }, [feedback]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (!value || sending.current) return;
    sending.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.capture(value);
      setFeedback({ ok: true, text: feedbackFor(res), n: Date.now() });
      // Solo se borra si no has seguido escribiendo mientras Nova pensaba.
      setText((current) => (current.trim() === value ? '' : current));
      onCaptured();
    } catch (err) {
      // El texto se queda en la barra: no se pierde nada, basta con volver a pulsar Enter.
      const retry = isTransient(err) ? ' Tu texto sigue aquí: pulsa Enter para reintentar.' : '';
      setFeedback({ ok: false, text: errorText(err, 'No se pudo guardar.', { retryHint: false }) + retry, n: Date.now() });
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <div className="nv-field min-h-14 gap-4 pr-2 pl-4 sm:pl-5">
        <label htmlFor="nova-capture" className="flex-none font-display text-[17px] font-extrabold tracking-[-0.01em] text-nova-ink">
          Nova
        </label>
        <input
          id="nova-capture"
          ref={input}
          autoComplete="off"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Una idea, una tarea o dónde lo dejaste"
          maxLength={LIMITS.text}
          dir="auto"
          enterKeyHint="send"
          aria-describedby="nova-feedback"
          aria-keyshortcuts="/"
          className="nv-input h-12 text-[17px]"
        />
        <kbd className="nv-kbd max-sm:hidden" aria-hidden title="Pulsa / desde cualquier sitio para escribir aquí">
          /
        </kbd>
        <button type="submit" disabled={!text.trim() || busy} className="nv-btn nv-btn-secondary nv-btn-sm" aria-label="Guardar con Nova">
          <Icon name="enter" />
          <span className="max-sm:hidden">{busy ? 'Guardando…' : 'Guardar'}</span>
        </button>
      </div>

      <div id="nova-feedback" className="mt-2 min-h-5 pl-1" aria-live="polite">
        {busy && !feedback && <p className="nv-meta">Nova está decidiendo dónde va…</p>}
        {feedback && (
          <p key={feedback.n} className={`nv-flash ${feedback.ok ? 'nv-ok' : 'nv-alert'}`}>
            {feedback.text}
          </p>
        )}
      </div>
    </form>
  );
}
