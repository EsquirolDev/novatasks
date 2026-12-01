import Database from 'better-sqlite3';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const DB_PATH = process.env.DB_PATH ?? resolve(here, '../data/novatasks.db');

mkdirSync(dirname(DB_PATH), { recursive: true });

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(readFileSync(resolve(here, 'schema.sql'), 'utf8'));

/** Día local 'YYYY-MM-DD' según TZ (por defecto Europe/Madrid). */
export function today(): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: process.env.TZ || 'Europe/Madrid',
  }).format(new Date());
}

export const nowIso = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
