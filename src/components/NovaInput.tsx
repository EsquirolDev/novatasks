import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { CaptureResult } from '../../shared/types';
import { api } from '../api';
import { Icon } from './Icon';

const FEEDBACK: Record<CaptureResult['kind'], string> = {
  task: 'Guardado como tarea. La tienes en «Tareas».',
  note: 'Aparcado como idea en «Aparcamiento».',
  project_update: 'Punto de guardado actualizado.',
};

type Feedback = { ok: boolean; text: string; n: number };

export function NovaInput({ onCaptured }: { onCaptured: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const input = useRef<HTMLInputElement>(null);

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
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      const res = await api.capture(text);
      setFeedback({ ok: true, text: FEEDBACK[res.kind], n: Date.now() });
      setText('');
      onCaptured();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo guardar';
      setFeedback({ ok: false, text: `${msg}. Revisa la conexión y vuelve a probar.`, n: Date.now() });
    } finally {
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
          autoFocus
          autoComplete="off"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Una idea, una tarea o dónde lo dejaste"
          className="nv-input h-12 text-[17px]"
        />
        <kbd className="nv-kbd max-sm:hidden" aria-label="Atajo: barra">/</kbd>
        <button type="submit" disabled={!text.trim() || busy} className="nv-btn nv-btn-secondary nv-btn-sm" aria-label="Guardar con Nova">
          <Icon name="enter" />
          <span className="max-sm:hidden">{busy ? 'Guardando…' : 'Guardar'}</span>
        </button>
      </div>

      <div className="mt-2 min-h-5 pl-1" aria-live="polite">
        {feedback && (
          <p key={feedback.n} className={`nv-flash ${feedback.ok ? 'nv-ok' : 'nv-alert'}`}>
            {feedback.text}
          </p>
        )}
      </div>
    </form>
  );
}
