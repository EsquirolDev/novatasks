-- NovaTasks · base de datos de cuentas (data/users.db)
-- Solo cuentas y sesiones. Los datos de cada persona (proyectos, tareas, ideas)
-- viven en su propio fichero data/users/<id>.db con el esquema de schema.sql:
-- así las reglas duras (2 proyectos activos, foco de 5) son por persona sin
-- tocar ni un trigger, y un usuario nunca puede leer los datos de otro.

CREATE TABLE IF NOT EXISTS users (
  id             INTEGER PRIMARY KEY,
  email          TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  name           TEXT    NOT NULL,
  password_hash  TEXT    NOT NULL,   -- scrypt$N$r$p$sal$hash (base64url)
  created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  last_login_at  TEXT
);

-- Sesiones abiertas. En la cookie va un token aleatorio; aquí solo su SHA-256,
-- para que una copia de esta base de datos no sirva para entrar en ninguna cuenta.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash  TEXT    PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  expires_at  TEXT    NOT NULL,
  user_agent  TEXT
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires_at);

PRAGMA user_version = 1;
