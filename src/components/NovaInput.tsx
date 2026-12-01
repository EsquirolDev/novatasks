import { useState, type FormEvent } from 'react';
import type { CaptureResult } from '../../shared/types';
import { api } from '../api';

const FEEDBACK: Record<CaptureResult['kind'], string> = {
  task: 'Guardado como tarea',
  note: 'Aparcado como idea',
  project_update: 'Punto de guardado actualizado',
};

export function NovaInput({ onCaptured }: { onCaptured: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      const res = await api.capture(text);
      setFeedback(FEEDBACK[res.kind]);
      setText('');
      onCaptured();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'No se pudo guardar');
    } finally {
      setBusy(false);
      setTimeout(() => setFeedback(null), 2500);
    }
  }

  return (
    <form onSubmit={submit}>
      <div className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 px-4 py-3 focus-within:border-zinc-600">
        <span className="text-accent" aria-hidden>✦</span>
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Habla con Nova… una idea, una tarea o dónde lo dejaste"
          className="flex-1 bg-transparent text-[15px] text-zinc-100 placeholder:text-zinc-600 focus:outline-none"
          aria-label="Hablar con Nova"
        />
        <kbd className="hidden text-xs text-zinc-600 sm:block">↵</kbd>
      </div>
      <p className="mt-2 h-4 pl-1 text-xs text-zinc-500" aria-live="polite">
        {feedback}
      </p>
    </form>
  );
}
