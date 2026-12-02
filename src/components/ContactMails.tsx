import { useEffect, useState } from 'react';
import type { ContactMail } from '../../shared/types';
import { api } from '../api';
import { useAction, useLoad } from '../hooks';
import { ago } from '../time';
import { Icon } from './Icon';

/** Cuántos resueltos (contestados o descartados) se ven sin desplegar. */
const DONE_VISIBLE = 3;

/**
 * Correos del formulario de portafolio.novaasist.dev: los que esperan respuesta arriba,
 * los contestados (o descartados) plegados debajo. El servidor revisa Gmail cada 2 min.
 */
export function ContactMails({ version }: { version: number }) {
  const { data, error, reload } = useLoad(api.mail, [version]);
  const sync = useAction();
  const refresh = () => void reload();

  // Mientras la pestaña está a la vista, trae lo que haya revisado el servidor.
  useEffect(() => {
    const id = setInterval(() => !document.hidden && reload(), 60_000);
    return () => clearInterval(id);
  }, [reload]);

  if (!data?.configured) return null;

  const pending = data.mails.filter((m) => m.state === 'pending');
  const rest = data.mails.filter((m) => m.state !== 'pending');

  async function checkNow() {
    if (await sync.run(api.syncMail, 'No se pudo revisar Gmail.')) refresh();
  }

  return (
    <section aria-labelledby="mail-h" className="rounded-[var(--radius-panel)] bg-sunken p-5 sm:p-8">
      <div className="mb-2 flex items-baseline justify-between gap-4">
        <h2 id="mail-h" className="nv-section-title">
          Correos del portafolio
        </h2>
        <p className={`nv-meta whitespace-nowrap ${pending.length ? 'font-semibold text-nova-ink' : ''}`}>
          {pending.length === 0 ? 'Todo contestado' : pending.length === 1 ? '1 sin contestar' : `${pending.length} sin contestar`}
        </p>
      </div>

      {(data.error || error || sync.error) && (
        <p className="nv-alert mt-3" role="alert">
          {sync.error ?? data.error ?? `No se pudo actualizar. ${error}`}
        </p>
      )}

      {pending.length > 0 ? (
        <ul className="divide-y divide-line">
          {pending.map((m) => (
            <MailRow key={m.id} mail={m} onChange={refresh} />
          ))}
        </ul>
      ) : (
        <p className="nv-meta py-3">
          {data.mails.length ? 'Nadie espera respuesta.' : 'Aún no ha llegado ningún mensaje del formulario.'}
        </p>
      )}

      <Answered mails={rest} onChange={refresh} />

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3">
        <p className="nv-meta" aria-live="polite">
          {sync.busy ? 'Revisando Gmail…' : data.last_sync ? `Gmail revisado ${ago(data.last_sync)}` : 'Gmail aún sin revisar'}
        </p>
        <button type="button" onClick={checkNow} disabled={sync.busy} className="nv-btn nv-btn-ghost nv-btn-sm -mr-3">
          <Icon name="refresh" size={16} />
          Revisar ahora
        </button>
      </div>
    </section>
  );
}

function MailRow({ mail, onChange }: { mail: ContactMail; onChange: () => void }) {
  const { run, busy, error } = useAction();
  const pending = mail.state === 'pending';
  const who = mail.company ? `${mail.name} · ${mail.company}` : mail.name;
  // Si ya contestaste y te ha vuelto a escribir, se dice: no es un mensaje nuevo.
  const when = mail.replied_at && pending ? `Te ha vuelto a escribir ${ago(mail.last_in_at)}` : `Llegó ${ago(mail.received_at)}`;

  async function dismiss(dismissed: boolean) {
    if (
      await run(
        () => api.dismissMail(mail.id, dismissed),
        dismissed ? 'No se pudo descartar.' : 'No se pudo devolver a pendientes.',
      )
    )
      onChange();
  }

  return (
    <li className="py-3" aria-busy={busy || undefined}>
      <div className="flex items-baseline justify-between gap-3">
        <p dir="auto" className={`nv-user min-w-0 truncate leading-6 font-semibold ${pending ? 'text-ink' : 'text-ink-muted'}`} title={mail.email}>
          {who}
        </p>
        <p className="nv-meta flex-none">
          {mail.state === 'replied' && mail.replied_at
            ? `Contestado ${ago(mail.replied_at)}`
            : mail.state === 'dismissed'
              ? 'Sin respuesta'
              : when}
        </p>
      </div>
      {pending && (
        <p dir="auto" className="nv-user mt-0.5 line-clamp-3 text-sm leading-5 whitespace-pre-line text-ink-muted">
          {mail.message}
        </p>
      )}
      <div className="mt-2 -ml-3 flex flex-wrap items-center gap-1">
        <a href={mail.gmail_url} target="_blank" rel="noopener noreferrer" className={`nv-btn nv-btn-sm ${pending ? 'nv-btn-secondary ml-3' : 'nv-btn-ghost'}`}>
          {pending ? 'Contestar en Gmail' : 'Ver en Gmail'}
        </a>
        {pending ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => dismiss(true)}
            className="nv-btn nv-btn-ghost nv-btn-sm"
            title="Lo quita de pendientes sin contestar. Si vuelve a escribirte, reaparece"
          >
            No hace falta contestar
          </button>
        ) : (
          mail.state === 'dismissed' && (
            <button type="button" disabled={busy} onClick={() => dismiss(false)} className="nv-btn nv-btn-ghost nv-btn-sm">
              Volver a pendientes
            </button>
          )
        )}
      </div>
      {error && (
        <p className="nv-alert mt-2" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

function Answered({ mails, onChange }: { mails: ContactMail[]; onChange: () => void }) {
  const [all, setAll] = useState(false);
  if (mails.length === 0) return null;
  const visible = all ? mails : mails.slice(0, DONE_VISIBLE);
  const hidden = mails.length - visible.length;

  return (
    <section aria-labelledby="mail-done-h" className="mt-6 border-t border-line-strong pt-6">
      <div className="flex items-baseline justify-between gap-4">
        <h3 id="mail-done-h" className="nv-label text-ink">
          Resueltos
        </h3>
        <p className="nv-meta">{mails.length}</p>
      </div>
      <ul className="mt-2 divide-y divide-line">
        {visible.map((m) => (
          <MailRow key={m.id} mail={m} onChange={onChange} />
        ))}
      </ul>
      {mails.length > DONE_VISIBLE && (
        <button type="button" onClick={() => setAll(!all)} className="nv-btn nv-btn-ghost nv-btn-sm mt-1 -ml-3" aria-expanded={all}>
          {all ? 'Ver menos' : hidden === 1 ? 'Ver 1 más' : `Ver ${hidden} más`}
        </button>
      )}
    </section>
  );
}
