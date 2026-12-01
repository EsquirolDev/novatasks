import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { CaptureResult } from '../../shared/types';
import { api } from '../api';
import { Icon } from './Icon';

const FEEDBACK: Record<CaptureResult['kind'], string> = {
  task: 'Guardado como tarea',
  note: 'Aparcado como idea',
  project_update: 'Punto de guardado actualizado',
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
    <form onSubmit={submit} className="nv-enter">
      <label htmlFor="nova-capture" className="nv-eyebrow mb-3">
        <span className="nv-square" />
        Habla con Nova
      </label>
      <div className="group flex items-center gap-3 rounded-lg border border-line-strong bg-raised py-2 pr-2 pl-4 shadow-[var(--shadow-sm)] transition-[border-color,box-shadow] duration-[var(--duration-fast)] focus-within:border-nova focus-within:shadow-[0_0_0_3px_var(--nova-soft)] sm:pl-5">
        <span className="font-mono text-sm font-medium text-nova-ink select-none" aria-hidden>
          nova&nbsp;›
        </span>
        <input
          id="nova-capture"
          ref={input}
          autoFocus
          autoComplete="off"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Una idea, una tarea o dónde lo dejaste"
          className="h-11 min-w-0 flex-1 bg-transparent text-[17px] text-ink placeholder:text-ink-subtle focus:outline-none"
        />
        <kbd className="nv-kbd max-sm:hidden group-focus-within:hidden">/</kbd>
        <button type="submit" disabled={!text.trim() || busy} className="nv-btn nv-btn-ghost nv-btn-sm" aria-label="Guardar con Nova">
          <Icon name="enter" />
          <span className="max-sm:hidden">Guardar</span>
        </button>
      </div>

      <div className="mt-3 min-h-5 pl-1" aria-live="polite">
        {feedback ? (
          <p key={feedback.n} className={`nv-flash nv-data flex items-center gap-2 ${feedback.ok ? 'text-success' : 'text-danger'}`}>
            <span aria-hidden>{feedback.ok ? '[✓]' : '[!]'}</span>
            <span className="font-sans text-sm font-normal text-ink-muted">{feedback.text}</span>
          </p>
        ) : (
          <p className="nv-data flex flex-wrap gap-x-5 gap-y-1 font-normal text-ink-subtle">
            <span>
              <span className="text-ink-muted">tarea:</span> … → tarea
            </span>
            <span>
              <span className="text-ink-muted">&lt;proyecto&gt;:</span> … → punto de guardado
            </span>
            <span>lo demás → aparcamiento</span>
          </p>
        )}
      </div>
    </form>
  );
}
