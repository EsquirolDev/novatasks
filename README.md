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

## Estructura

```
server/
  schema.sql   esquema SQLite (las reglas duras viven aquí)
  db.ts        conexión + "hoy" en la zona horaria local
  repo.ts      acceso a datos
  nova.ts      clasificación de capturas + briefing (Claude, con reglas simples de respaldo)
  routes.ts    API REST
  index.ts     Fastify (+ sirve dist/ en producción)
shared/
  types.ts     tipos compartidos API ↔ web
src/
  components/  NovaInput, ProjectCard
  views/       Today (Hoy), Notes (Aparcamiento)
data/          novatasks.db (ignorada por git)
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

| Método         | Ruta                     | Descripción                                                     |
| -------------- | ------------------------ | --------------------------------------------------------------- |
| POST           | `/api/inbox`             | `{ text, source? }` → Nova crea tarea, nota o punto de guardado |
| GET            | `/api/today`             | proyectos activos + foco de hoy                                 |
| GET            | `/api/daily-briefing`    | JSON; `?format=text` devuelve el mensaje para Discord           |
| GET/POST/PATCH | `/api/projects[/:id]`    | proyectos (`?status=active`)                                    |
| GET/POST/PATCH | `/api/tasks[/:id]`       | tareas (`focus: true` al crear la mete en el foco)              |
| POST/DELETE    | `/api/tasks/:id/focus`   | meter / sacar del foco de hoy                                   |
| GET/POST       | `/api/notes`             | notas (`?q=` para buscar)                                       |

## Nova (LLM)

Con `ANTHROPIC_API_KEY` en el `.env`, Nova usa Claude (`claude-opus-5-5`, esfuerzo bajo; se cambia con
`NOVA_MODEL`) para dos cosas:

- **Clasificar capturas** en tarea, nota (con título corto) o punto de guardado de un proyecto activo (con su
  micro-paso si lo mencionas). Ante la duda, nota: no roba foco.
- **Escribir el briefing** de la mañana a partir del foco de hoy y de los proyectos activos, sin culpa.

Los atajos `tarea: …` y `<proyecto activo>: …` siguen funcionando y no llaman al LLM. Sin clave, o si Claude no
responde en 20 s, Nova vuelve a las reglas simples (todo lo demás → nota) y a la plantilla del briefing.
