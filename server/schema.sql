-- NovaTasks · esquema v1 (SQLite)
-- Fechas en ISO 8601 (UTC) salvo focus_date, que es el día local 'YYYY-MM-DD'.

-- ─── Proyectos ────────────────────────────────────────────────────────────
-- Regla 2: máximo 2 proyectos activos (lo garantizan los triggers de abajo).
-- Regla 3: cada proyecto guarda su "punto de guardado" y su micro-paso de 2 min.
CREATE TABLE IF NOT EXISTS projects (
  id          INTEGER PRIMARY KEY,
  title       TEXT    NOT NULL,
  status      TEXT    NOT NULL DEFAULT 'paused'
                      CHECK (status IN ('active', 'paused', 'done')),
  save_point  TEXT,                 -- "¿Dónde lo dejé?"
  next_step   TEXT,                 -- micro-paso de 2 minutos para retomarlo
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TRIGGER IF NOT EXISTS projects_max_active_insert
BEFORE INSERT ON projects
WHEN NEW.status = 'active'
 AND (SELECT COUNT(*) FROM projects WHERE status = 'active') >= 2
BEGIN
  SELECT RAISE(ABORT, 'MAX_ACTIVE_PROJECTS');
END;

CREATE TRIGGER IF NOT EXISTS projects_max_active_update
BEFORE UPDATE OF status ON projects
WHEN NEW.status = 'active' AND OLD.status <> 'active'
 AND (SELECT COUNT(*) FROM projects WHERE status = 'active') >= 2
BEGIN
  SELECT RAISE(ABORT, 'MAX_ACTIVE_PROJECTS');
END;

-- Historial de puntos de guardado: da contexto a Nova y nunca se pierde nada.
CREATE TABLE IF NOT EXISTS project_log (
  id          INTEGER PRIMARY KEY,
  project_id  INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  save_point  TEXT    NOT NULL,
  next_step   TEXT,
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX IF NOT EXISTS project_log_project ON project_log(project_id, created_at);

-- ─── Tareas ───────────────────────────────────────────────────────────────
-- Regla 4 (cero culpa): no hay fecha límite ni estado "atrasada". Una tarea
-- está en el foco de un día concreto (focus_date + focus_rank 1..5). Si no se
-- hace, al día siguiente Nova simplemente vuelve a proponer.
-- 'dropped' = soltarla conscientemente, sin penalización.
CREATE TABLE IF NOT EXISTS tasks (
  id            INTEGER PRIMARY KEY,
  title         TEXT    NOT NULL,
  project_id    INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  status        TEXT    NOT NULL DEFAULT 'open'
                        CHECK (status IN ('open', 'done', 'dropped')),
  focus_date    TEXT,               -- 'YYYY-MM-DD' (día local) o NULL
  focus_rank    INTEGER CHECK (focus_rank BETWEEN 1 AND 5),  -- 1 = la más importante
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  completed_at  TEXT,
  CHECK ((focus_date IS NULL) = (focus_rank IS NULL))
);
-- Un hueco por rango y día ⇒ como mucho 5 tareas en el foco de cada día.
CREATE UNIQUE INDEX IF NOT EXISTS tasks_focus_slot
  ON tasks(focus_date, focus_rank) WHERE focus_date IS NOT NULL;
CREATE INDEX IF NOT EXISTS tasks_status ON tasks(status);

-- ─── Notas / Aparcamiento de ideas ────────────────────────────────────────
-- Infinitas. Fuera del panel "Hoy" para no robar foco.
CREATE TABLE IF NOT EXISTS notes (
  id          INTEGER PRIMARY KEY,
  title       TEXT,                 -- título corto (lo propone Nova)
  content     TEXT    NOT NULL,
  project_id  INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX IF NOT EXISTS notes_created ON notes(created_at);

-- ─── Bandeja de entrada (capturas en bruto) ───────────────────────────────
-- Todo lo que llega (web, Discord, voz del ESP) se guarda primero aquí tal
-- cual. Si la clasificación falla, la captura no se pierde.
CREATE TABLE IF NOT EXISTS inbox (
  id            INTEGER PRIMARY KEY,
  raw_text      TEXT    NOT NULL,
  source        TEXT    NOT NULL DEFAULT 'web'
                        CHECK (source IN ('web', 'discord', 'voice', 'api')),
  kind          TEXT    CHECK (kind IN ('task', 'note', 'project_update')),  -- NULL = sin clasificar
  target_id     INTEGER,            -- id de la tarea / nota / proyecto resultante
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  processed_at  TEXT
);

-- ─── Correos del formulario del portafolio ────────────────────────────────
-- Los rellena server/mail.ts leyendo Gmail por IMAP: un hilo por mensaje del
-- formulario. Está pendiente si la otra persona escribió después de tu última
-- respuesta (y no lo descartaste con «No hace falta contestar»).
CREATE TABLE IF NOT EXISTS contact_mails (
  id            INTEGER PRIMARY KEY,
  thread_id     TEXT    NOT NULL UNIQUE,  -- X-GM-THRID de Gmail
  name          TEXT    NOT NULL,
  email         TEXT    NOT NULL,
  company       TEXT,
  message       TEXT    NOT NULL,
  received_at   TEXT    NOT NULL,         -- llegada del formulario
  last_in_at    TEXT    NOT NULL,         -- último mensaje de la otra persona
  replied_at    TEXT,                     -- tu última respuesta enviada desde Gmail
  dismissed_at  TEXT,                     -- «No hace falta contestar»
  deleted_at    TEXT,                     -- eliminado en NovaTasks (Gmail no se toca); no vuelve a salir
  synced_at     TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS contact_mails_received ON contact_mails(received_at);

PRAGMA user_version = 1;
