// Correos del formulario de portafolio.novaasist.dev, leídos de Gmail por IMAP.
//
// El servicio de contacto del portafolio envía cada mensaje desde CONTACT_FROM
// (contacto@novaasist.dev, vía Resend) a tu Gmail con «Responder a» = la persona.
// Cada pocos minutos se buscan esos correos en «Todos» y, para cada hilo, se mira
// si lo último que hay es tuyo (contestado) o de la otra persona (pendiente).
// Solo lee: nunca marca, mueve ni borra nada en Gmail.
import type { FastifyBaseLogger } from 'fastify';
import { ImapFlow, type FetchMessageObject, type MessageStructureObject } from 'imapflow';
import type { MailOverview } from '../shared/types';
import { repoFor } from './auth';
import { nowIso, usersDb } from './db';

const GMAIL_USER = process.env.GMAIL_USER?.trim() ?? '';
// Google enseña la contraseña de aplicación en grupos de 4 con espacios: se quitan.
const GMAIL_PASS = (process.env.GMAIL_APP_PASSWORD ?? '').replace(/\s+/g, '');
const CONTACT_FROM = process.env.CONTACT_FROM?.trim() || 'contacto@novaasist.dev';
const SUBJECT = 'Contacto desde el portafolio';
const EVERY_MS = Math.max(1, Number(process.env.MAIL_SYNC_MINUTES ?? 2)) * 60_000;

export const mailConfigured = Boolean(GMAIL_USER && GMAIL_PASS);

/** Cuenta de NovaTasks que ve los correos: MAIL_ACCOUNT o la que tenga el mismo correo que Gmail. */
function ownerId(): number | null {
  const email = process.env.MAIL_ACCOUNT?.trim() || GMAIL_USER;
  const row = usersDb.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: number } | undefined;
  return row?.id ?? null;
}

const status: { last_sync: string | null; error: string | null } = { last_sync: null, error: null };
let running: Promise<void> | null = null;

/** Enlace que abre el hilo en Gmail con la cuenta correcta (aunque tengas varias abiertas). */
export const gmailUrl = (threadId: string) =>
  `https://mail.google.com/mail/?authuser=${encodeURIComponent(GMAIL_USER)}#all/${BigInt(threadId).toString(16)}`;

export function overview(userId: number): MailOverview {
  if (!mailConfigured || ownerId() !== userId) return { configured: false, last_sync: null, error: null, mails: [] };
  return { configured: true, ...status, mails: repoFor(userId).listContactMails(gmailUrl) };
}

/** Revisa Gmail ya. Si ya hay una revisión en marcha, espera a esa en lugar de abrir otra. */
export function syncNow(log?: FastifyBaseLogger): Promise<void> {
  running ??= sync(log).finally(() => (running = null));
  return running;
}

export function startMailSync(log: FastifyBaseLogger) {
  if (!mailConfigured) {
    log.info('[correo] sin GMAIL_USER / GMAIL_APP_PASSWORD: no se revisan los correos del portafolio');
    return;
  }
  void syncNow(log);
  setInterval(() => void syncNow(log), EVERY_MS).unref();
}

// ─── Sincronización ──────────────────────────────────────────────────────────

const iso = (d: Date | string | undefined) => (d ? new Date(d).toISOString().replace(/\.\d{3}Z$/, 'Z') : null);
const same = (a: string | undefined, b: string) => a?.toLowerCase() === b.toLowerCase();

async function sync(log?: FastifyBaseLogger) {
  const userId = ownerId();
  if (userId === null) {
    status.error = `No hay ninguna cuenta de NovaTasks con el correo ${process.env.MAIL_ACCOUNT || GMAIL_USER}. Pon MAIL_ACCOUNT en el .env`;
    log?.warn(`[correo] ${status.error}`);
    return;
  }
  const repo = repoFor(userId);
  const client = new ImapFlow({
    host: 'imap.gmail.com',
    port: 993,
    secure: true,
    auth: { user: GMAIL_USER, pass: GMAIL_PASS },
    logger: false,
    socketTimeout: 60_000,
  });
  client.on('error', (err) => log?.warn(`[correo] IMAP: ${err.message}`)); // sin esto, un corte tira el proceso

  try {
    await client.connect();
    // «Todos» cambia de nombre según el idioma de Gmail: se busca por su uso especial.
    const all = (await client.list()).find((b) => b.specialUse === '\\All');
    if (!all) throw new Error('No encuentro la carpeta «Todos» de Gmail. Activa «Mostrar en IMAP» para ella en los ajustes de Gmail');

    const lock = await client.getMailboxLock(all.path, { readOnly: true });
    try {
      const uids =
        (await client.search({ gmraw: `from:${CONTACT_FROM} subject:"${SUBJECT}"` }, { uid: true })) || [];
      const originals = new Map<string, FetchMessageObject>(); // un hilo → el primer correo del formulario
      if (uids.length) {
        for await (const m of client.fetch(uids, { uid: true, envelope: true, threadId: true, internalDate: true, bodyStructure: true }, { uid: true })) {
          if (!m.threadId || !m.envelope?.subject?.includes(SUBJECT)) continue;
          const prev = originals.get(m.threadId);
          if (!prev || new Date(m.internalDate!) < new Date(prev.internalDate!)) originals.set(m.threadId, m);
        }
      }

      for (const [threadId, first] of originals) {
        // Todos los mensajes del hilo: lo último tuyo frente a lo último de la otra persona.
        const inThread = (await client.search({ threadId }, { uid: true })) || [];
        let lastIn = iso(first.internalDate)!;
        let replied: string | null = null;
        for await (const m of client.fetch(inThread, { uid: true, envelope: true, internalDate: true, flags: true, labels: true }, { uid: true })) {
          if (m.flags?.has('\\Draft') || m.labels?.has('\\Draft')) continue; // borradores: aún no has contestado
          const at = iso(m.internalDate)!;
          // Tuyo: enviado desde Gmail (etiqueta Enviados) o con tu dirección como remitente.
          if (m.labels?.has('\\Sent') || same(m.envelope?.from?.[0]?.address, GMAIL_USER)) {
            if (!replied || at > replied) replied = at;
          } else if (at > lastIn) lastIn = at;
        }

        const body = await readText(client, first);
        const person = first.envelope?.replyTo?.[0];
        repo.upsertContactMail({
          thread_id: threadId,
          name: person?.name || field(body, 'Nombre') || person?.address || 'Sin nombre',
          email: person?.address || field(body, 'Email') || '',
          company: field(body, 'Empresa'),
          message: messageOf(body),
          received_at: iso(first.internalDate)!,
          last_in_at: lastIn,
          replied_at: replied,
          synced_at: nowIso(),
        });
      }
    } finally {
      lock.release();
    }
    status.last_sync = nowIso();
    status.error = null;
  } catch (err) {
    status.error = explain(err);
    log?.warn(`[correo] no se pudo revisar Gmail: ${err instanceof Error ? err.message : err}`);
  } finally {
    await client.logout().catch(() => client.close());
  }
}

/** Texto plano del correo (ya descodificado). */
async function readText(client: ImapFlow, m: FetchMessageObject): Promise<string> {
  const part = findPlain(m.bodyStructure) ?? '1';
  const { content } = await client.download(String(m.uid), part, { uid: true });
  const chunks: Buffer[] = [];
  if (!content) return '';
  for await (const c of content) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString('utf8').replace(/\r\n/g, '\n');
}

function findPlain(node?: MessageStructureObject): string | null {
  if (!node) return null;
  if (node.type === 'text/plain') return node.part ?? '1';
  for (const child of node.childNodes ?? []) {
    const found = findPlain(child);
    if (found) return found;
  }
  return null;
}

/** El mensaje es todo lo que hay antes de la raya «—» que separa los datos de contacto. */
const messageOf = (body: string) => body.split(/\n—\n/)[0].trim().slice(0, 5000) || '(sin texto)';

/** «Empresa: Acme» → «Acme». */
function field(body: string, name: string): string | null {
  const m = body.match(new RegExp(`^${name}: (.+)$`, 'm'));
  return m?.[1].trim() || null;
}

function explain(err: unknown): string {
  const e = err as { authenticationFailed?: boolean; code?: string; message?: string };
  if (e.authenticationFailed) {
    return 'Gmail no acepta el usuario o la contraseña de aplicación. Revisa GMAIL_USER y GMAIL_APP_PASSWORD en el .env';
  }
  if (e.code === 'ENOTFOUND' || e.code === 'ECONNREFUSED' || e.code === 'ETIMEDOUT') return 'No se puede conectar con Gmail ahora mismo';
  return e.message || 'Ha fallado la revisión de Gmail';
}
