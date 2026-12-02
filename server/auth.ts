// Cuentas, contraseñas y sesiones. Sin dependencias: scrypt y SHA-256 de node:crypto.
//
// - La contraseña se guarda con scrypt y una sal aleatoria por cuenta.
// - Al entrar se crea una sesión: un token aleatorio va en una cookie httpOnly
//   (JavaScript no la puede leer) y en users.db solo se guarda su SHA-256.
// - Cada cuenta tiene su propia base de datos de datos (data/users/<id>.db).
import Database from 'better-sqlite3';
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import { existsSync, mkdirSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';
import type { User } from '../shared/types';
import { LEGACY_DB_PATH, nowIso, openUserDb, userDbPath, usersDb } from './db';
import { createRepo, DomainError, type Repo } from './repo';

// ─── Contraseñas ───────────────────────────────────────────────────────────

const SCRYPT = { N: 2 ** 15, r: 8, p: 1 } as const; // ~32 MB y ~50 ms por intento
const KEY_LEN = 32;

function scrypt(password: string, salt: Buffer, opts: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCb(password.normalize('NFKC'), salt, KEY_LEN, { ...opts, maxmem: 128 * opts.N! * opts.r! * 2 }, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, SCRYPT);
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64url'), key.toString('base64url')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, N, r, p, salt, hash] = stored.split('$');
  if (algo !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64url');
  const key = await scrypt(password, Buffer.from(salt, 'base64url'), { N: Number(N), r: Number(r), p: Number(p) });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

// Si el correo no existe se compara igualmente contra este hash, para que la
// respuesta tarde lo mismo y no delate qué correos tienen cuenta.
const DUMMY_HASH = await hashPassword(randomBytes(16).toString('hex'));

// ─── Cuentas ───────────────────────────────────────────────────────────────

interface UserRow extends User {
  password_hash: string;
}

const toUser = ({ id, email, name, created_at }: UserRow): User => ({ id, email, name, created_at });

const findByEmail = (email: string) =>
  usersDb.prepare('SELECT * FROM users WHERE email = ?').get(email.trim()) as UserRow | undefined;

export const registrationOpen = () => process.env.REGISTRATION !== 'closed';

export async function register(input: { name: string; email: string; password: string }): Promise<User> {
  if (!registrationOpen()) throw new DomainError('REGISTRATION_CLOSED', 'El registro de cuentas nuevas está cerrado', 403);
  const password_hash = await hashPassword(input.password);
  const email = input.email.trim().toLowerCase();

  let user: UserRow;
  try {
    const { lastInsertRowid } = usersDb
      .prepare('INSERT INTO users (email, name, password_hash) VALUES (?, ?, ?)')
      .run(email, input.name.trim(), password_hash);
    user = usersDb.prepare('SELECT * FROM users WHERE id = ?').get(Number(lastInsertRowid)) as UserRow;
  } catch (err) {
    if (err instanceof Error && 'code' in err && err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      throw new DomainError('EMAIL_TAKEN', 'Ya hay una cuenta con este correo. Entra con tu contraseña', 409);
    }
    throw err;
  }

  try {
    await adoptLegacyData(user.id);
  } catch (err) {
    // Sin sus datos la cuenta no sirve: se deshace y se puede volver a intentar.
    usersDb.prepare('DELETE FROM users WHERE id = ?').run(user.id);
    throw err;
  }
  return toUser(user);
}

export async function login(email: string, password: string): Promise<User> {
  const row = findByEmail(email.toLowerCase());
  const ok = await verifyPassword(password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !ok) throw new DomainError('BAD_CREDENTIALS', 'El correo o la contraseña no son correctos', 401);
  usersDb.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(nowIso(), row.id);
  return toUser(row);
}

/**
 * Antes de las cuentas, NovaTasks tenía una sola base de datos (data/novatasks.db).
 * La primera cuenta que se registra se la queda entera, y el fichero viejo se
 * renombra (no se borra) para que no lo herede nadie más.
 */
async function adoptLegacyData(userId: number) {
  const first = (usersDb.prepare('SELECT MIN(id) AS id FROM users').get() as { id: number }).id;
  if (first !== userId || !existsSync(LEGACY_DB_PATH) || existsSync(userDbPath(userId))) return;
  mkdirSync(dirname(userDbPath(userId)), { recursive: true });
  const legacy = new Database(LEGACY_DB_PATH);
  try {
    // backup() copia también lo que aún está en el WAL.
    await legacy.backup(userDbPath(userId));
  } finally {
    legacy.close();
  }
  renameSync(LEGACY_DB_PATH, `${LEGACY_DB_PATH}.migrado-a-usuario-${userId}`);
  console.info(`[auth] los datos de ${LEGACY_DB_PATH} son ahora de la cuenta ${userId}`);
}

// ─── Sesiones ──────────────────────────────────────────────────────────────

export const SESSION_COOKIE = 'nt_session';
const SESSION_DAYS = 30;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const isoIn = (ms: number) => new Date(Date.now() + ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

/** Abre una sesión y devuelve el token para la cookie (solo existe ahí). */
export function createSession(userId: number, userAgent?: string): string {
  const token = randomBytes(32).toString('base64url');
  usersDb
    .prepare('INSERT INTO sessions (token_hash, user_id, expires_at, user_agent) VALUES (?, ?, ?, ?)')
    .run(sha256(token), userId, isoIn(SESSION_MS), userAgent?.slice(0, 300) ?? null);
  return token;
}

/** Cuenta de una sesión vigente, o null. Con uso, la sesión se alarga (30 días desde la última vez). */
export function userForSession(token: string | undefined): User | null {
  if (!token) return null;
  const hash = sha256(token);
  const row = usersDb
    .prepare(
      `SELECT u.*, s.expires_at AS session_expires FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .get(hash, nowIso()) as (UserRow & { session_expires: string }) | undefined;
  if (!row) return null;
  // Se renueva como mucho una vez al día, para no escribir en cada petición.
  if (Date.parse(row.session_expires) - Date.now() < SESSION_MS - 24 * 60 * 60 * 1000) {
    usersDb.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').run(isoIn(SESSION_MS), hash);
  }
  return toUser(row);
}

export function deleteSession(token: string | undefined) {
  if (token) usersDb.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
}

function purgeExpiredSessions() {
  usersDb.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(nowIso());
}
purgeExpiredSessions();
setInterval(purgeExpiredSessions, 6 * 60 * 60 * 1000).unref();

// ─── Cookie ────────────────────────────────────────────────────────────────

// En producción la cookie solo viaja por HTTPS (Tailscale). localhost cuenta como seguro.
const SECURE = process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'off';

export function sessionCookie(token: string): string {
  return [
    `${SESSION_COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_DAYS * 24 * 60 * 60}`,
    ...(SECURE ? ['Secure'] : []),
  ].join('; ');
}

export const clearedCookie = () =>
  [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0', ...(SECURE ? ['Secure'] : [])].join('; ');

export function readCookie(header: string | undefined, name: string): string | undefined {
  for (const part of header?.split(';') ?? []) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return undefined;
}

// ─── Límite de intentos ────────────────────────────────────────────────────

const attempts = new Map<string, { n: number; until: number }>();

/** Cuenta un intento con esta clave; lanza 429 si se pasa de `max` en la ventana. */
export function throttle(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const a = attempts.get(key);
  if (!a || a.until <= now) {
    attempts.set(key, { n: 1, until: now + windowMs });
    return;
  }
  a.n += 1;
  if (a.n > max) {
    const min = Math.ceil((a.until - now) / 60_000);
    throw new DomainError('TOO_MANY_ATTEMPTS', `Demasiados intentos seguidos. Vuelve a probar en ${min} min`, 429);
  }
}

export const resetThrottle = (key: string) => attempts.delete(key);

setInterval(() => {
  const now = Date.now();
  for (const [k, a] of attempts) if (a.until <= now) attempts.delete(k);
}, 10 * 60 * 1000).unref();

// ─── Datos de cada cuenta ──────────────────────────────────────────────────

const repos = new Map<number, Repo>();

/** Acceso a los datos de una cuenta (su base de datos se abre la primera vez y queda abierta). */
export function repoFor(userId: number): Repo {
  let repo = repos.get(userId);
  if (!repo) {
    repo = createRepo(openUserDb(userId));
    repos.set(userId, repo);
  }
  return repo;
}
