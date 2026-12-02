import { useEffect, useState } from 'react';
import type { ContactMail } from '../../shared/types';
import { api } from '../api';
import { Icon } from '../components/Icon';
import { LoadError } from '../components/LoadError';
import { useAction, useLoad } from '../hooks';
import { ago } from '../time';

/**
 * Correos del formulario de portafolio.novaasist.dev: los que esperan respuesta arriba,
 * los resueltos (contestados o descartados) debajo. El servidor revisa Gmail cada 2 min.
 */
export function Mail({ version, onChange }: { version: number; onChange: () => void }) {
  const { data, error, reload } = useLoad(api.mail, [version]);
  const sync = useAction();
  // Cualquier cambio aquí también mueve el número de la pestaña «Correos».
  const refresh = () => {
    void reload();
    onChange();
  };

  // Mientras la pestaña está a la vista, trae lo que haya revisado el servidor.
  useEffect(() => {
    const id = setInterval(() => !document.hidden && reload(), 60_000);
    return () => clearInterval(id);
  }, [reload]);

  async function checkNow() {
    if (await sync.run(api.syncMail, 'No se pudo revisar Gmail.')) refresh();
  }

  const pending = data?.mails.filter((m) => m.state === 'pending') ?? [];
  const rest = data?.mails.filter((m) => m.state !== 'pending') ?? [];

  return (
    <div className="grid gap-12 lg:grid-cols-12 lg:gap-x-16">
      <header className="min-w-0 lg:col-span-4">
        <div className="lg:sticky lg:top-24">
          <h1 className="nv-page-title">Correos del portafolio</h1>
          <p className="nv-lead mt-3">
            Lo que te escriben desde el formulario de la web. Se revisa Gmail cada 2 minutos.
          </p>
          {data?.configured && (
            <>
              <p className={`nv-meta mt-8 ${pending.length ? 'font-semibold text-nova-ink' : ''}`}>
                {pending.length === 0 ? 'Todo contestado' : pending.length === 1 ? '1 sin contestar' : `${pending.length} sin contestar`}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
                <p className="nv-meta" aria-live="polite">
                  {sync.busy ? 'Revisando Gmail…' : data.last_sync ? `Gmail revisado ${ago(data.last_sync)}` : 'Gmail aún sin revisar'}
                </p>
                <button type="button" onClick={checkNow} disabled={sync.busy} className="nv-btn nv-btn-ghost nv-btn-sm -ml-3">
                  <Icon name="refresh" size={16} />
                  Revisar ahora
                </button>
              </div>
            </>
          )}
        </div>
      </header>

      <div className="min-w-0 space-y-12 lg:col-span-8">
        {data && (error || data.error || sync.error) && (
          <p className="nv-alert" role="alert">
            {sync.error ?? data.error ?? `No se pudo actualizar. ${error} Lo que ves puede estar desfasado.`}
          </p>
        )}
        {data === null && error ? (
          <LoadError what="los correos" message={error} onRetry={reload} />
        ) : data === null ? (
          <div className="space-y-3" aria-busy="true" aria-label="Cargando correos">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="nv-skeleton h-24" />
            ))}
          </div>
        ) : !data.configured ? (
          <Empty title="Correos sin activar.">
            Pon <code>GMAIL_USER</code> y <code>GMAIL_APP_PASSWORD</code> en el <code>.env</code> de NovaTasks y reinicia el
            servicio. Solo los ve la cuenta con ese mismo correo.
          </Empty>
        ) : (
          <>
            <section aria-labelledby="mail-pending-h">
              <div className="mb-2 flex items-baseline justify-between gap-4">
                <h2 id="mail-pending-h" className="nv-section-title">
                  Sin contestar
                </h2>
                <p className="nv-meta">{pending.length}</p>
              </div>
              {pending.length > 0 ? (
                <ul className="divide-y divide-line border-t border-line">
                  {pending.map((m) => (
                    <MailRow key={m.id} mail={m} onChange={refresh} />
                  ))}
                </ul>
              ) : (
                <Empty title={data.mails.length ? 'Nadie espera respuesta.' : 'Aún no ha llegado nada.'}>
                  {data.mails.length
                    ? 'Cuando alguien escriba desde el formulario, aparecerá aquí.'
                    : 'Los mensajes del formulario de portafolio.novaasist.dev aparecerán aquí.'}
                </Empty>
              )}
            </section>

            {rest.length > 0 && (
              <section aria-labelledby="mail-done-h">
                <div className="mb-2 flex items-baseline justify-between gap-4">
                  <h2 id="mail-done-h" className="nv-section-title">
                    Resueltos
                  </h2>
                  <p className="nv-meta">{rest.length}</p>
                </div>
                <ul className="divide-y divide-line border-t border-line">
                  {rest.map((m) => (
                    <MailRow key={m.id} mail={m} onChange={refresh} />
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Empty({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[var(--radius-panel)] bg-sunken px-6 py-10 sm:px-8">
      <p className="nv-item-title">{title}</p>
      <p className="mt-1 text-ink-muted">{children}</p>
    </div>
  );
}

function MailRow({ mail, onChange }: { mail: ContactMail; onChange: () => void }) {
  const { run, busy, error } = useAction();
  const [confirming, setConfirming] = useState(false);
  const pending = mail.state === 'pending';
  const who = mail.company ? `${mail.name} · ${mail.company}` : mail.name;

  const when =
    mail.state === 'replied' && mail.replied_at
      ? `Contestado ${ago(mail.replied_at)}`
      : mail.state === 'dismissed'
        ? 'Sin respuesta'
        : mail.replied_at // ya contestaste y te ha vuelto a escribir: no es un mensaje nuevo
          ? `Te ha vuelto a escribir ${ago(mail.last_in_at)}`
          : `Llegó ${ago(mail.received_at)}`;

  async function act(fn: () => Promise<unknown>, action: string) {
    if (await run(fn, action)) onChange();
  }

  return (
    <li className="py-4" aria-busy={busy || undefined}>
      <div className="flex items-baseline justify-between gap-3">
        <p dir="auto" className={`nv-user min-w-0 truncate leading-6 font-semibold ${pending ? 'text-ink' : 'text-ink-muted'}`}>
          {who}
        </p>
        <p className="nv-meta flex-none">{when}</p>
      </div>
      <p className="nv-meta truncate">{mail.email}</p>
      <p
        dir="auto"
        className={`nv-user mt-2 text-sm leading-5 whitespace-pre-line text-ink-muted ${pending ? 'line-clamp-6' : 'line-clamp-2'}`}
      >
        {mail.message}
      </p>

      {confirming ? (
        <div className="mt-3" role="alert">
          <p className="text-sm text-ink-muted">
            ¿Eliminar el correo de {mail.name}? Desaparece de NovaTasks y no vuelve a salir; en Gmail se queda tal cual.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => act(() => api.deleteMail(mail.id), 'No se pudo eliminar el correo.')}
              disabled={busy}
              className="nv-btn nv-btn-danger nv-btn-sm"
            >
              {busy ? 'Eliminando…' : 'Eliminar correo'}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="nv-btn nv-btn-ghost nv-btn-sm" autoFocus>
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 -ml-3 flex flex-wrap items-center gap-1">
          <a
            href={mail.gmail_url}
            target="_blank"
            rel="noopener noreferrer"
            className={`nv-btn nv-btn-sm ${pending ? 'nv-btn-secondary ml-3' : 'nv-btn-ghost'}`}
          >
            {pending ? 'Contestar en Gmail' : 'Ver en Gmail'}
          </a>
          {pending ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => act(() => api.dismissMail(mail.id, true), 'No se pudo descartar.')}
              className="nv-btn nv-btn-ghost nv-btn-sm"
              title="Lo quita de pendientes sin contestar. Si vuelve a escribirte, reaparece"
            >
              No hace falta contestar
            </button>
          ) : (
            mail.state === 'dismissed' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => act(() => api.dismissMail(mail.id, false), 'No se pudo devolver a pendientes.')}
                className="nv-btn nv-btn-ghost nv-btn-sm"
              >
                Volver a pendientes
              </button>
            )
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirming(true)}
            className="nv-btn nv-btn-ghost nv-btn-sm nv-btn-icon ml-auto"
            aria-label={`Eliminar el correo de ${mail.name}`}
            title="Eliminar"
          >
            <Icon name="trash" size={16} />
          </button>
        </div>
      )}
      {error && (
        <p className="nv-alert mt-2" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
