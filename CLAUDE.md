# CLAUDE.md — Guía para trabajar en OpenNotetaker

Lee este archivo entero antes de tocar código. Después lee `docs/ARCHITECTURE.md` y la fase activa de `docs/PLAN.md`.

## Qué es OpenNotetaker

Alternativa open source y self-hosted a las suscripciones de grabadoras con IA (tipo Plaud). Ingiere audio, lo transcribe con un proveedor externo (Mistral Voxtral por defecto), lo analiza con un LLM (Claude por defecto) y lo muestra en una PWA con resumen, tareas, plazos, infografía, analíticas y chat.

Principios no negociables:

1. **Self-host primero.** Un `docker compose up -d` debe bastar. Nada de servicios SaaS obligatorios salvo las APIs de IA que el usuario elija.
2. **Proveedores intercambiables.** Transcripción, LLM y almacenamiento van detrás de interfaces. Nunca llames a un SDK de proveedor fuera de su adaptador.
3. **Privacidad por defecto.** Sin telemetría, sin logs de contenido, secretos cifrados en reposo.
4. **Barato.** Ninguna feature puede disparar el coste por hora de audio sin que el usuario lo active.
5. **Idempotente.** Cada paso del pipeline puede reintentarse sin duplicar datos ni costes.

## Stack

- **Lenguaje:** TypeScript estricto en todo el repo (Node 22 LTS).
- **Monorepo:** pnpm workspaces.
- **Web:** Next.js (App Router, última estable), React Server Components, Tailwind, shadcn/ui. PWA (manifest + service worker + Web Push).
- **Worker:** Node + `pg-boss` (cola sobre Postgres, sin Redis).
- **DB:** Postgres 16 + Drizzle ORM + migraciones de Drizzle Kit. Búsqueda con `tsvector` (configuración `spanish`/`simple`); pgvector queda para más adelante.
- **Auth:** Auth.js (Google OAuth) + lista de emails permitidos (`ALLOWED_EMAILS`).
- **Validación:** Zod en todos los bordes (API, env, respuestas de LLM).
- **Audio:** ffmpeg (normalizar a mono 16 kHz, trocear audios largos).
- **Tests:** Vitest (unit) y Playwright (e2e del flujo principal).
- **Lint/format:** Biome.
- **CI:** GitHub Actions → lint, typecheck, tests, build de imágenes multi-arch (amd64 + arm64) a GHCR.

## Estructura

```
opennotetaker/
├── apps/
│   ├── web/                 # Next.js PWA (UI + API routes)
│   └── worker/              # Pipeline: ingest → transcribe → analyze → store
├── packages/
│   ├── db/                  # Esquema Drizzle, migraciones, cliente
│   ├── core/                # Tipos de dominio, máquina de estados, esquemas Zod
│   ├── providers/           # Adaptadores: transcription/, llm/, storage/, sources/
│   ├── prompts/             # Prompts versionados + esquema de análisis
│   └── config/              # Carga y validación de env
├── docker/                  # Dockerfiles, compose, scripts de backup
├── docs/
├── CLAUDE.md
└── .env.example
```

## Comandos

```bash
pnpm install
pnpm db:up            # Postgres de desarrollo (docker-compose.dev.yml, en 127.0.0.1:5432)
pnpm dev               # web + worker en local (leen el .env de la raíz)
pnpm db:generate       # generar migración tras cambiar el esquema
pnpm db:migrate        # aplicar migraciones (en Docker, el worker las aplica al arrancar)
pnpm lint && pnpm typecheck && pnpm test
pnpm e2e               # Playwright
docker compose up -d --build
```

## Convenciones

- **Interfaces de proveedor** (`packages/providers`):
  - `TranscriptionProvider.transcribe(audio, opts) → { segments[], language, durationS, usage }`
  - `LlmProvider.generateStructured(schema, messages, opts) → { data, usage }` y `chat(messages, opts) → stream`
  - `StorageProvider.put/get/getPlaybackUrl/delete`
  - `RecordingSource.listNew(cursor) / download(externalId)`
  - Todo adaptador devuelve `usage` normalizado (`units`, `unit`, `costEur`) para el registro de costes.
- **Pipeline:** cada paso es un job de pg-boss con `singletonKey = recordingId:step`. Antes de ejecutar, comprueba si el resultado ya existe.
- **Errores:** clasifícalos en `retryable` (red, 429, 5xx), `quota` (402 o cuota agotada: estado `quota_blocked`, se reintenta cuando se reinicia la cuota) y `fatal` (audio corrupto, formato no soportado).
- **Salidas del LLM:** siempre JSON validado con Zod. Si no valida, se reintenta una vez con el error de validación; si vuelve a fallar, el paso se marca como `failed`.
- **UI en español** con claves i18n (`next-intl`) desde el día 1; el inglés llega en la fase de lanzamiento.
- **Fechas** en UTC en la DB y se muestran en la zona horaria del usuario (`Europe/Madrid` por defecto).
- **Commits:** Conventional Commits (`feat:`, `fix:`, `docs:`…).

## Reglas de seguridad (obligatorias)

- **Nunca** renderices HTML generado por el LLM. La infografía se pinta con componentes propios a partir de un JSON (`InfographicSpec`). El markdown del LLM pasa por un sanitizador.
- **Nunca** registres en logs transcripciones, prompts, respuestas del LLM ni tokens. Solo IDs, duraciones, estados y costes.
- Los tokens OAuth (Google, Plaud) se guardan cifrados con AES-256-GCM usando `APP_ENCRYPTION_KEY`.
- Postgres nunca se expone fuera de la red de Docker.
- El endpoint de ingesta (`POST /api/ingest`) exige un token por usuario, tiene límite de peticiones y de tamaño, y valida el tipo MIME real con ffprobe.
- Acciones con efectos externos (crear eventos en Calendar, borrar audio de Plaud) requieren confirmación explícita del usuario o un ajuste activado a propósito. Por defecto están desactivadas.

## Definición de "hecho"

Una tarea está terminada cuando:

1. Pasan `lint`, `typecheck` y `test`.
2. Hay tests de la lógica nueva (los adaptadores, con fixtures grabados; nada de llamadas reales a APIs en CI).
3. Las migraciones están generadas y commiteadas.
4. Los docs afectados (`ARCHITECTURE`, `DEPLOY`, `.env.example`) están actualizados.

Al **cerrar cada fase**, además: el README es el escaparate del proyecto y debe ser espectacular. Actualiza `README.md` (inglés) y `README.es.md` (español) a la vez: estado del roadmap, features, capturas reales de la UI en `docs/assets/` (cómo regenerarlas: `docs/assets/README.md`) y sustituye las imágenes "concept" por capturas reales cuando la feature exista. Una imagen conceptual siempre se etiqueta como tal.
5. No hay secretos en el diff.

## Cómo trabajar

- Antes de una feature grande, propón el plan en 5–10 líneas y espera confirmación.
- Avanza por fases (`docs/PLAN.md`). No adelantes features de fases futuras.
- Si una decisión de este archivo choca con la realidad (una API cambió, un límite no existe), para y avisa en lugar de improvisar.
- Los puntos marcados como **VERIFICAR** en los docs son supuestos no confirmados: confírmalos contra la documentación oficial antes de implementarlos.
