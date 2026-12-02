import Database from 'better-sqlite3';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

/** Carpeta de datos: users.db (cuentas) y users/<id>.db (los datos de cada persona). */
export const DATA_DIR = resolve(process.env.DATA_DIR ?? resolve(here, '../data'));
/** Base de datos de antes de las cuentas (un solo usuario). Se la queda la primera cuenta. */
export const LEGACY_DB_PATH = resolve(process.env.DB_PATH ?? resolve(DATA_DIR, 'novatasks.db'));

const SCHEMA = readFileSync(resolve(here, 'schema.sql'), 'utf8');
const USERS_SCHEMA = readFileSync(resolve(here, 'users.sql'), 'utf8');

function open(path: string, schema: string): Database.Database {
  mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(schema);
  return db;
}

/** Cuentas y sesiones. */
export const usersDb = open(resolve(DATA_DIR, 'users.db'), USERS_SCHEMA);

export const userDbPath = (userId: number) => resolve(DATA_DIR, 'users', `${userId}.db`);

/** Datos de una persona: proyectos, tareas, ideas y bandeja (esquema de schema.sql). */
export const openUserDb = (userId: number) => open(userDbPath(userId), SCHEMA);

/** Día local 'YYYY-MM-DD' según TZ (por defecto Europe/Madrid). */
export function today(): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: process.env.TZ || 'Europe/Madrid',
  }).format(new Date());
}

export const nowIso = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
