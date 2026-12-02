# NovaTasks

Productividad personal anti-procrastinación. Una sola caja de entrada, máximo 2 proyectos activos,
punto de guardado + micro-paso de 2 minutos, y cero culpa por lo no hecho. **Nova** clasifica lo que
escribes y prepara el briefing diario que publica Hermes en Discord a las 8:20.

## Arrancar

```bash
npm install
cp .env.example .env
npm run dev          # API en :3001 + web en :5173 (con proxy /api)
```

Producción (un solo proceso, la API sirve la web compilada):

```bash
npm run build && npm start
```

### Servidor (systemd + Tailscale)

Corre como servicio de usuario en `127.0.0.1:9140` y se publica solo dentro del tailnet:

```bash
cp novatasks.service ~/.config/systemd/user/
systemctl --user daemon-reload && systemctl --user enable --now novatasks
tailscale serve --bg --https=9140 http://127.0.0.1:9140
```

El servicio recompila la web al arrancar, así que para desplegar cambios basta con
`git pull && systemctl --user restart novatasks`.

Requiere Node 20.19+ (por eso `better-sqlite3` está fijado a la v12; la v13 exige Node 22).

## Cuentas

Hay que entrar para usar NovaTasks. Cada cuenta tiene **su propia base de datos**:

- `data/users.db`: cuentas (correo, nombre, contraseña con scrypt y sal propia) y sesiones abiertas.
- `data/users/<id>.db`: proyectos, tareas, ideas y bandeja de esa cuenta, con el esquema de `schema.sql`. Las
  reglas duras (2 proyectos activos, foco de 5) son por persona sin tocar ningún trigger, y una cuenta no puede
  llegar a los datos de otra.

La sesión es una cookie `httpOnly` (`SameSite=Lax`, `Secure` en producción) que dura 30 días desde el último uso;
en `users.db` solo se guarda el SHA-256 del token. Entrar admite 8 intentos por correo cada 15 min (y 30 por IP);
no hay registro desde la web.

**Crear cuentas:** solo desde el servidor, porque Nova usa la suscripción de Claude de este equipo y cualquier
cuenta podría gastarla:

```bash
npm run create-user -- --name "Nombre" --email correo@ejemplo.com
```

Pide la contraseña sin mostrarla.

**Datos de antes de las cuentas:** la primera cuenta que se registra se queda el contenido de
`data/novatasks.db`, que se renombra a `novatasks.db.migrado-a-usuario-<id>` (no se borra).

## Estructura

```
server/
  schema.sql   esquema de los datos de cada cuenta (las reglas duras viven aquí)
  users.sql    esquema de cuentas y sesiones
  db.ts        conexiones + "hoy" en la zona horaria local
  auth.ts      contraseñas, sesiones, límite de intentos y base de datos de cada cuenta
  repo.ts      acceso a datos (createRepo(db), uno por cuenta)
  nova.ts      clasificación de capturas + briefing (Claude vía `claude -p`, con reglas simples de respaldo)
  routes.ts    API REST
  mail.ts      correos del portafolio: lee Gmail por IMAP y guarda qué has contestado
  index.ts     Fastify (+ sirve dist/ en producción)
shared/
  types.ts     tipos compartidos API ↔ web
src/
  components/  NovaInput, ProjectCard, NoteItem
  views/       Auth (entrar / crear cuenta), Today (Hoy), Tasks (Tareas), Notes (Aparcamiento), Mail (Correos)
data/          users.db + users/<id>.db (ignorada por git)
```

## Modelo de datos

| Tabla         | Para qué                                                                         |
| ------------- | -------------------------------------------------------------------------------- |
| `projects`    | `status` active/paused/done, `save_point` (¿dónde lo dejé?), `next_step` (2 min) |
| `project_log` | historial de puntos de guardado                                                  |
| `tasks`       | sin fecha límite; `focus_date` + `focus_rank` (1–5) = foco de un día             |
| `notes`       | aparcamiento de ideas, ilimitado                                                 |
| `inbox`       | toda captura en bruto (web, Discord, voz) antes de clasificarla                  |

Reglas garantizadas por la propia base de datos:

- **Máx. 2 proyectos activos**: triggers que abortan con `MAX_ACTIVE_PROJECTS` (la API responde 409 con los activos).
- **Máx. 5 tareas en el foco de un día**: índice único `(focus_date, focus_rank)` con rango 1–5.
- **Cero culpa**: no existe "atrasada"; una tarea se puede soltar (`dropped`) sin penalización.

## API

Todas las rutas piden sesión (si no, 401 `UNAUTHENTICATED`) salvo `/api/health` y `/api/auth/*`.

| Método         | Ruta                     | Descripción                                                     |
| -------------- | ------------------------ | --------------------------------------------------------------- |
| GET            | `/api/auth/me`           | `{ user }`; `user` es null sin sesión                           |
| POST           | `/api/auth/login`        | `{ email, password }` → abre sesión (cookie `nt_session`)       |
| POST           | `/api/auth/logout`       | cierra la sesión de este navegador                              |
| POST           | `/api/inbox`             | `{ text, source? }` → Nova crea tarea, nota o punto de guardado |
| GET            | `/api/today`             | proyectos activos y en pausa + foco de hoy                      |
| GET            | `/api/daily-briefing`    | JSON; `?format=text` devuelve el mensaje para Discord           |
| GET/POST/PATCH | `/api/projects[/:id]`    | proyectos (`?status=active`)                                    |
| GET/POST/PATCH | `/api/tasks[/:id]`       | tareas (`focus: true` al crear la mete en el foco)              |
| GET            | `/api/tasks/pending`     | tareas abiertas fuera del foco de hoy (vista «Tareas»)          |
| POST/DELETE    | `/api/tasks/:id/focus`   | meter / sacar del foco de hoy                                   |
| GET/POST       | `/api/notes`             | notas (`?q=` para buscar)                                       |
| PATCH/DELETE   | `/api/notes/:id`         | editar / eliminar una idea                                      |
| POST           | `/api/notes/:id/nova`    | `{ messages }` → Nova propone (y afina) una tarea para la idea  |
| POST           | `/api/notes/:id/to-task` | `{ title, focus?, keep_note? }` → convierte la idea en tarea    |
| GET            | `/api/mail`              | correos del portafolio: pendientes, contestados y última revisión |
| POST           | `/api/mail/sync`         | revisa Gmail ahora (como mucho 6 veces por minuto)              |
| PATCH          | `/api/mail/:id`          | `{ dismissed }` → «No hace falta contestar» o volver a pendientes |
| DELETE         | `/api/mail/:id`          | elimina el correo de NovaTasks (no de Gmail); no vuelve a salir |

## Correos del portafolio

El formulario de [portafolio.novaasist.dev](https://portafolio.novaasist.dev/) envía cada mensaje desde
`contacto@novaasist.dev` a Gmail. `server/mail.ts` lee Gmail por IMAP cada 2 minutos (solo lectura: no marca,
mueve ni borra nada), busca esos correos en «Todos» y, para cada hilo, mira si lo último es tuyo
(**contestado**) o de la otra persona (**pendiente**). Si te vuelve a escribir después de contestar, vuelve a
pendientes. Se ven en la pestaña **«Correos»** (con el número de pendientes; solo aparece si tu cuenta tiene
Gmail conectado): arriba los pendientes, con «Contestar en Gmail» (abre el hilo) y «No hace falta contestar»;
debajo, los resueltos. La papelera elimina un correo de NovaTasks para siempre (en Gmail se queda tal cual).

Para activarlo, en el `.env`:

```bash
GMAIL_USER=tu.correo@gmail.com
GMAIL_APP_PASSWORD=abcd efgh ijkl mnop   # https://myaccount.google.com/apppasswords
```

Solo lo ve la cuenta de NovaTasks con ese mismo correo (o la de `MAIL_ACCOUNT`). Se guarda en la tabla
`contact_mails` de su base de datos.

## Nova (LLM)

Nova usa Claude a través del CLI de Claude Code instalado en este equipo (`claude -p`), con la suscripción de
la sesión iniciada: no hace falta clave de la API. Lo llama sin herramientas, sin MCP, sin hooks ni ajustes del
usuario y sin guardar la sesión (`claude-sonnet-5-5`, esfuerzo bajo; se cambia con `NOVA_MODEL`). Lo usa para:

- **Clasificar capturas** en tarea, nota (con título corto) o punto de guardado de un proyecto activo (con su
  micro-paso si lo mencionas). Ante la duda, nota: no roba foco. Tarda unos 3 s.
- **Escribir el briefing** de la mañana a partir del foco de hoy y de los proyectos activos, sin culpa.

Los atajos `tarea: …` y `<proyecto activo>: …` siguen funcionando y no llaman a Claude. Si el CLI no está, no
tiene la sesión iniciada o tarda más de 30 s, Nova vuelve a las reglas simples (todo lo demás → nota) y a la
plantilla del briefing. `NOVA_LLM=off` lo apaga; `CLAUDE_BIN` cambia la ruta del CLI.
