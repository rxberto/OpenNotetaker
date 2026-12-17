# Arquitectura

## Componentes

```
┌──────────────────── VPS (docker compose "opennotetaker") ────────────────────┐
│                                                                              │
│  ┌─────────────┐     ┌─────────────┐     ┌──────────────┐                    │
│  │  web        │◄───►│  postgres   │◄───►│  worker      │──► Mistral (STT)   │
│  │  Next.js    │     │  + pg-boss  │     │  pipeline    │──► Anthropic (LLM) │
│  │  PWA + API  │     └─────────────┘     │  + poller    │──► Google Drive    │
│  └──────▲──────┘                         └──────▲───────┘──► Plaud API       │
│         │                                       │                            │
│  ┌──────┴──────┐                         ┌──────┴───────┐                    │
│  │ proxy (TLS) │                         │  backup      │──► Drive/Backups   │
│  └──────▲──────┘                         └──────────────┘                    │
└─────────┼────────────────────────────────────────────────────────────────────┘
          │ HTTPS
   iPhone (PWA, Atajo de iOS) · navegador
```

- **web:** UI, autenticación, API REST interna, endpoint de ingesta, chat en streaming y Web Push.
- **worker:** consume la cola de pg-boss, ejecuta los pasos del pipeline y el poller de fuentes (Plaud). Al arrancar aplica las migraciones de Drizzle (`packages/db/drizzle`), así que basta con `docker compose up -d`.
- **postgres:** datos de la aplicación y cola de trabajos.
- **copias de seguridad:** dentro del worker (cola `system.backup`, programada con `BACKUP_CRON`), no en un contenedor aparte. Ver «Copias de seguridad».
- **proxy:** el que ya tenga el VPS (Nginx, Caddy o Traefik) o el Caddy incluido como perfil opcional (fase 5).

## Pipeline

```
discovered ─► downloading ─► stored ─► transcribing ─► transcribed ─► analyzing ─► done
     │             │            │            │                            │
     └─────────────┴────────────┴──── failed (retryable / fatal) ─────────┘
                                          quota_blocked (402) ──► reintento al reiniciarse la cuota
```

| Paso (job)   | Entrada                         | Salida                                        | Idempotencia                                                  |
| ------------ | ------------------------------- | --------------------------------------------- | ------------------------------------------------------------- |
| `ingest`     | fuente + `external_id` o subida | fila `recordings` (`stored` si es subida)     | único (`source`, `external_id`) o hash SHA-256 del archivo    |
| `download`   | grabación                       | audio en almacenamiento temporal              | se omite si `audio_sha256` ya existe                          |
| `normalize`  | audio original                  | mono 16 kHz MP3 32 kbps; trozos si hace falta | determinista (dentro de `transcribe`, en `/tmp`)              |
| `transcribe` | audio normalizado               | fila `transcripts`                            | se omite si ya existe para (`recording`, `provider`, `model`) |
| `stats`      | segmentos                       | `speaker_stats` en `analyses`                 | puro, sin coste (dentro de `analyze`)                         |
| `analyze`    | transcripción + contexto        | fila `analyses` (versión de prompt)           | se omite si existe para (`recording`, `prompt_version`)       |
| `archive`    | grabación `done` (opcional)     | audio + `.md` + PDF en Drive del usuario      | clave `appProperties` por archivo; hash igual → no se sube    |
| `notify`     | grabación lista                 | push                                          | `notified_at`                                                 |

Reintentos: backoff exponencial, máximo 5 para errores `retryable`. Los de tipo `quota` se reprograman al primer día del mes siguiente o cuando el usuario pulsa "reintentar".

**Implementación (fase 1):** dos colas de pg-boss, `pipeline.transcribe` (normaliza, trocea, transcribe y guarda la transcripción) y `pipeline.analyze` (estadísticas locales + análisis con el LLM), cada una con `singletonKey = recordingId:paso`. Los jobs que agotan sus reintentos van a la cola _dead letter_ `pipeline.failed`, que marca la grabación como `failed`. El coste se apunta en `usage_ledger` en la misma transacción que el resultado, así que un reintento nunca cobra dos veces. La subida (`POST /api/recordings` con sesión o `POST /api/ingest` con token) la hace la web en streaming: hash SHA-256, límite de tamaño, ffprobe y deduplicación antes de encolar. La app web sube **por partes** (`POST /api/uploads` → `PUT /api/uploads/:id/parts/:n` en trozos de 8 MiB → `POST /api/uploads/:id/complete`) para que los audios grandes atraviesen proxies que limitan el tamaño de la petición (p. ej. Vercel delante): cada trozo debe tener la longitud exacta y se puede reenviar (reintento idempotente), las partes se guardan en `tmp/chunks/<usuario>/<id>` del almacenamiento, se unen calculando el SHA-256 y siguen el mismo camino que una subida normal; las subidas sin terminar se borran a las 24 h.

**Almacenamiento:** el audio se guarda en local, en un volumen Docker (`audio:/data`) que comparten web y worker, con la ruta `<userId>/<recordingId>/original.<ext>`. Drive es una **copia opcional** (ver «Google Drive»), no el almacenamiento principal: así la reproducción nunca depende del token de Google. S3 queda para más adelante.

**Transcripción intercambiable:** `TRANSCRIPTION_PROVIDER=mistral` (Voxtral, trozos de 20 min) o `elevenlabs` (Scribe `scribe_v3`: marcas por palabra que agrupamos en segmentos, hasta 15 h por archivo sin trocear). Ambos devuelven el mismo `TranscriptionResult` normalizado.

**Proveedores de ejemplo:** con `AI_PROVIDERS=fixtures`, el worker usa proveedores sin red que devuelven una reunión de ejemplo (`packages/prompts/src/fixtures.ts`). Sirven para desarrollo, el e2e de CI (`scripts/e2e-smoke.mjs`) y las capturas del README.

### Audios largos

- Si el audio supera lo que el proveedor acepta en una petición (Voxtral: 20 min por su ventana de contexto; Scribe: 45 min, porque la petición es síncrona y el `fetch` de Node deja de esperar a los 300 s; medido: 38 min tardan ~120 s), se trocea con **60 s de solapamiento**, se transcribe en paralelo (máximo 2 a la vez) y se fusiona (`mergeChunkSegments`): el solape se corta por la mitad (ni texto duplicado ni perdido) y cada hablante del trozo siguiente toma la etiqueta del hablante del anterior con el que más tiempo comparte en el solape (es el mismo audio transcrito dos veces). Quien no habla en el solape queda con sufijo (`S1-2`) y Claude lo unifica en el análisis (`speaker_map`).
- **Trozos pagados** (`transcript_chunks`): cada trozo se guarda con su fila de `usage_ledger` en cuanto el proveedor responde, así que un reintento nunca paga dos veces el mismo audio y el tope de gasto lo ve al momento. Se borran al guardar la transcripción completa (que ya no apunta gasto).
- Cada petición tiene un tiempo máximo (Voxtral 10 min, Scribe 5 min): una conexión colgada es un error reintentable, nunca un trabajo atascado.
- **Intentos pagados** (`stt_attempts`): cada petición se apunta _antes_ de enviarse con su precio de lista y se cierra al volver: `ok`, `rejected` (el proveedor respondió con error o la conexión ni se abrió: no cobra) o `lost` (tiempo agotado, conexión cortada a medias, respuesta ilegible o worker parado: **puede haber cobrado**). Con 2 intentos `lost` o sin cerrar en 12 h para el mismo trozo y proveedor, no se vuelve a pagar: error `fatal` (en híbrido, pasa al otro proveedor, que tiene su propio límite). Los `lost` cuentan como posible gasto en el tope mensual y en `/usage`.
- **Una transcripción a la vez por grabación** (`stt_locks`): en la política `standard` de pg-boss el `singletonKey` no deduplica, así que el paso toma un bloqueo con caducidad (2 h, como el job). Un segundo job de la misma grabación se salta (o, si es manual, se reintenta más tarde).
- **Al arrancar** (`recover.ts`): hay un único worker, así que nada puede estar en marcha: se sueltan los bloqueos, los intentos `started` pasan a `lost` y los jobs `active` de las colas del pipeline se dan por fallidos para que pg-boss los reintente ya (antes esperaban 2 h). Al pararse, el worker espera hasta 5 min a que acabe la petición en curso (`stop_grace_period: 6m` en Compose).

### Transcripción híbrida (opcional)

`ai_settings.transcription_mode = "hybrid"` (Ajustes → Proveedores; solo con las claves de Mistral **y** ElevenLabs, si falta una se comporta como `single`). Orquestado en `apps/worker/src/pipeline/stt-orchestrator.ts`, con las reglas puras en `route.ts`:

1. **Por duración:** lo que cabe en una petición del principal va al principal; si no, al proveedor que lo acepta entero (`route = long_audio`), para que no haya cambios de hablante entre trozos.
2. **Respaldo:** si el principal falla por clave rechazada, falta de saldo u otro 4xx (`fatal`/`quota`), se usa el otro en el mismo job (`failover`), tras volver a comprobar el tope de gasto, y se avisa a los admins (un aviso por proveedor y día). Los errores transitorios (5xx, red) se reintentan con backoff; desde el tercer intento se empieza por el proveedor contrario al que tocaría (también en audios largos) (`retryCount` de pg-boss).
3. **Calidad:** si la transcripción tiene defectos objetivos (`packages/audio/src/quality.ts`: acaba antes del 80 % del audio, la misma frase 5 veces seguidas o menos de 20 palabras/min, en audios de más de 2 min), se repite una vez con el otro y se queda la mejor (`quality`). «Acaba antes» y «pocas palabras» se miden contra la voz real (`silencedetect` de ffmpeg, local y gratis, solo cuando hace falta): una grabadora que siguió grabando una sala vacía no paga una segunda transcripción del silencio.

**Volver a transcribir con el otro proveedor** (menú «…» de la grabación, solo si tiene clave): job `pipeline.transcribe` con `{recordingId, provider}`, ruta `manual`. Avisa del coste antes de cobrar, con la misma tabla de precios que usan los adaptadores (`packages/providers/src/transcription/pricing.ts`, incluido el +0,05 $/h de los keyterms de ElevenLabs si hay glosario). Si ya existía la transcripción de ese proveedor no se paga otra vez: solo se marca como la más reciente. En los dos casos se borra el análisis para rehacerlo sobre el texto nuevo (las tareas marcadas siguen marcadas) y se reinician los nombres de hablante, porque el otro proveedor puede numerar las voces de otra forma.

`transcripts.route` guarda el porqué y la grabación lo muestra («Transcrita con ElevenLabs Scribe · respaldo…»). En modo `single` nunca se llama al segundo proveedor.

- Transcripciones de más de 60k tokens: primero un resumen por trozo y después un análisis de los resúmenes.

## Modelo de datos (Drizzle / Postgres)

```
users            id, email (único), name, timezone, created_at
user_settings    user_id, context_profile (texto: quién soy, clientes, glosario),
                 glossary (text[]), analysis_language, auto_calendar (bool, false),
                 delete_from_source_after_archive (bool, false)
integrations     id, user_id, provider (google|plaud), encrypted_tokens,
                 scopes, status, last_sync_at, cursor
ingest_tokens    id, user_id, token_hash, label, last_used_at, revoked_at

recordings       id, user_id, source (plaud|upload|api), external_id, title,
                 recorded_at, duration_s, language, status, error_kind, error_msg,
                 audio_sha256, audio_mime, audio_bytes, storage (drive|local|s3),
                 audio_ref, awaiting_generate, created_at, updated_at
                 UNIQUE(user_id, source, external_id)
transcripts      id, recording_id, provider, model, language, text,
                 segments jsonb [{start, end, speaker, text}], search tsvector,
                 created_at
analyses         id, recording_id, model, prompt_version, data jsonb (AnalysisV1),
                 speaker_stats jsonb, created_at
action_items     id, recording_id, text, owner, due_date, status (open|done),
                 calendar_event_id
speakers         id, recording_id, label (S1, S2…), display_name, person_id?
people           id, user_id, name, aliases text[], notes   (agenda propia, opcional)

chats            id, user_id, recording_id (null = global), title, created_at
messages         id, chat_id, role, content, citations jsonb, model,
                 input_tokens, output_tokens, cost_eur, created_at

usage_ledger     id, user_id, recording_id?, provider, kind (stt|llm|storage),
                 units, unit, cost_eur, created_at
push_subscriptions id, user_id, endpoint, keys jsonb, created_at
```

Índices: `recordings(user_id, recorded_at desc)`, GIN sobre `transcripts.search`, GIN sobre `analyses.data`.

## Interfaces de proveedor

```ts
interface TranscriptionProvider {
  id: string; // "mistral", "groq", "local-whisper"
  maxDurationS?: number; // para decidir si se trocea
  transcribe(
    input: AudioInput,
    opts: {
      language?: string;
      diarize: boolean;
      glossary?: string[];
    },
  ): Promise<{ segments: Segment[]; language: string; durationS: number; usage: Usage }>;
}

interface LlmProvider {
  id: string; // "anthropic", "openai-compatible"
  generateStructured<T>(
    schema: ZodSchema<T>,
    messages: Msg[],
    opts: LlmOpts,
  ): Promise<{ data: T; usage: Usage }>;
  chat(messages: Msg[], opts: LlmOpts): AsyncIterable<ChatChunk>;
}

interface StorageProvider {
  id: "drive" | "local" | "s3";
  put(path: string, data: Readable, mime: string): Promise<{ ref: string }>;
  getPlaybackUrl(ref: string): Promise<string>; // Drive: proxy autenticado vía /api/audio/:id
  delete(ref: string): Promise<void>;
}

interface RecordingSource {
  id: "plaud" | "upload" | "api";
  listNew(cursor?: string): Promise<{ items: SourceItem[]; cursor: string }>;
  download(externalId: string): Promise<Readable>;
  deleteRemote?(externalId: string): Promise<void>;
}
```

## Interfaz

- shadcn/ui (estilo `base-nova`, primitivas de Base UI, iconos lucide) sobre Tailwind v4. Los componentes generados viven en `apps/web/src/components/ui` (se añaden con `pnpm dlx shadcn@<versión> add …`; Biome no los lintea).
- Tema claro y oscuro que siguen automáticamente al sistema (`prefers-color-scheme`), tokens en `globals.css`.
- Patrón de la app: barra lateral plegable al estilo de ChatGPT (nueva grabación, navegación, recientes y usuario abajo) y área central con saludo, un _composer_ redondeado y tarjetas de sugerencia. En móvil, la barra lateral es un panel deslizante.
- Todos los textos van en `apps/web/messages/es.json` (next-intl).

## Importación desde Plaud

- **Acceso:** servidor MCP oficial de Plaud (`https://mcp.plaud.ai/mcp`). OAuth 2.1 + PKCE S256 contra `https://mcp.plaud.ai` (metadatos en `/.well-known/oauth-authorization-server`), con registro dinámico: cada instancia se registra una vez por URL de retorno (`app_secrets.oauth_client:plaud`, sellado). Los tokens van sellados en `integrations` (contexto `integration:plaud:<userId>`) y se renuevan solos 5 min antes de caducar.
- **Adaptador** (`packages/providers/src/sources/plaud`): cliente MCP mínimo (Streamable HTTP, JSON o SSE) que llama a `list_files` (por fechas) y `get_file` (URL temporal del audio). El nombre del argumento de `get_file` se lee del `inputSchema` que declara el servidor.
- **Worker:** `sources.poll` programado cada `PLAUD_POLL_MINUTES` (y «Sincronizar ahora», un job por usuario como mucho). Cada grabación nueva entra como `discovered` (índice único usuario+fuente+external_id: nunca se duplica) y encola `pipeline.download`: `downloading → stored` con límite de tamaño, hash y ffprobe; luego el pipeline normal y el push «Grabación de Plaud lista». Si el mismo audio ya se había subido a mano, se adopta esa grabación en vez de procesarla (y pagarla) dos veces.
- **Cursor:** el inicio de la grabación más reciente vista; cada consulta relee desde el día anterior (el índice único absorbe el solape). Al conectar se elige desde dónde: solo lo nuevo (por defecto, sin gasto sorpresa), 7 o 30 días.
- **Procesar automáticamente** (Ajustes → Plaud, `user_settings.auto_process_plaud`, activado por defecto). Desactivado, cada grabación nueva entra con `awaiting_generate = true`: se descarga (se puede escuchar) y se queda en `stored` sin transcribir, analizar ni gastar nada. La ficha muestra «Generar» con el coste aproximado de la transcripción; al pulsarlo se limpia la marca y se encola `pipeline.transcribe` (si el audio aún se estaba descargando, la descarga ve la marca limpia y sigue sola). El ajuste se aplica al descubrirla, así que cambiarlo no toca las que ya esperan. El paso de transcripción también se niega mientras la marca siga puesta, para que ningún reintento cobre por su cuenta. En las listas salen aparte, «Por generar», sin contar como «procesando».
- **Errores:** sesión caducada → integración en `reauth` + push «Reconecta tu Plaud»; fallo temporal → `error` y se reintenta en la siguiente vuelta. «Reintentar» una grabación cuya descarga falló vuelve a descargarla.
- **Modo fixtures:** un Plaud de ejemplo (una grabación con audio generado por ffmpeg) para dev, e2e y capturas.

## Reproducción del audio

- **Un solo `<audio>` para toda la app** (`components/player/global-player.tsx`, en el layout): la reproducción continúa al navegar; un mini‑reproductor lo muestra fuera de la página de la grabación (píldora arriba en móvil, tarjeta abajo a la derecha en escritorio). Pulsar play en otra grabación la sustituye; abrir una cita `?t=` solo toma el reproductor si no está sonando otra cosa.
- **Media Session API:** título, fecha e icono en la pantalla de bloqueo / centro de control; play, pausa, ±15 s y arrastrar la barra desde el sistema, auriculares o el coche.
- **Segundo plano:** Android y escritorio siguen sonando con la pantalla bloqueada. En iOS, las apps web instaladas tienen limitaciones conocidas de WebKit (el audio puede pausarse al bloquear o no reanudarse); se usa la vía soportada (Media Session) y se revisará en cada versión de iOS. **VERIFICAR** en un iPhone real.
- Se recuerda la posición de cada grabación y la velocidad (almacenamiento local del navegador, solo comodidad).

- `/api/audio/:id` comprueba la sesión y sirve el audio en streaming con soporte de `Range`, para poder saltar a cualquier minuto. La web nunca expone enlaces públicos.

## Google Drive

- **Conexión** (Ajustes → Google Drive), separada del login: OAuth con PKCE, `access_type=offline`, `prompt=consent` y solo `drive.file` (la app ve únicamente lo que ella crea). Callback en `/api/integrations/google/callback`; si el consentimiento granular vuelve sin el scope, se rechaza. Tokens sellados en `integrations` (contexto `integration:google:<userId>`); el worker los renueva 5 min antes de caducar y, ante `invalid_grant`, pasa la integración a `reauth` con un push «Reconecta Google Drive».
- **Cliente** (`packages/providers/src/storage/google`): Drive v3 sobre `fetch`, sin SDK. Cada carpeta y archivo lleva `appProperties.ontKey`, y se busca por esa clave, nunca por nombre: reintentar actualiza el mismo archivo y, si el hash (`ontSha`) no cambia, ni siquiera se sube. Subidas reanudables por trozos de 8 MiB (memoria acotada), con la URL de sesión fijada a `www.googleapis.com`. `DriveStorageProvider` implementa `StorageProvider` (rutas → carpetas; `delete` = papelera). `FakeDrive` simula la API para los tests y el modo fixtures (persistido en `STORAGE_DIR/fixture-drive`).
- **Archivo** (`apps/worker/src/drive/archive.ts`, cola `drive.archive`): tras cada análisis se encola; el job comprueba `user_settings.archive_to_drive` (desactivado por defecto) y sube `OpenNotetaker/AAAA-MM-DD – Título/` con `audio.<ext>`, `<título>.md` y `<título>.pdf`. La fecha va en la zona del usuario y, si cambia el título, se renombra la carpeta. Sus fallos nunca cambian el estado de la grabación (sin dead letter; 5 reintentos solo si son de red, 429 o 5xx). Se guarda `recordings.archived_at`. «Archivar también las anteriores» encola las terminadas sin archivar. Cuando un archivo cambia (se quitó un tramo, se rehízo el análisis, se corrigió el texto) se **sustituye**: el antiguo va a la papelera de Drive y se crea uno nuevo, para que el historial de versiones del archivo no guarde el contenido anterior. Recortar o separar recalcula `audio_sha256`, así que el audio de Drive se actualiza; una grabación separada se archiva en su propia carpeta.
- **Borrar una grabación** en la app manda su carpeta de Drive a la papelera (cola `drive.unarchive`, aunque el archivado esté desactivado ahora; si Drive no está conectado no hace nada). La papelera de Drive se puede recuperar durante 30 días; nunca se purga.
- **Informe compartido** (`packages/report`): datos del PDF, el `.md` (front matter + resumen, tareas, plazos, decisiones, compromisos, preguntas y transcripción, sin HTML) y el render con `@react-pdf/renderer`. Lo usan la ruta `/api/recordings/:id/pdf` y el worker.

## Google Calendar

- Misma integración `google` que Drive, con permisos **incrementales**: «Conectar Google Calendar» vuelve a pedir los scopes que ya había más `calendar.app.created`, y se guardan en `integrations.scopes`. Desconectar un servicio quita su scope del registro; si no queda ninguno, se borran los tokens y se revoca el permiso.
- **Solo con confirmación:** el menú de cada tarea o plazo abre un diálogo y únicamente «Añadir» llama a la acción `confirmAddToGoogleCalendar(uid)`. El servidor reconstruye el evento a partir de los datos del usuario (`resolveCalendarItem`: la tarea o el plazo tienen que ser suyos), nunca de lo que manda el navegador. Límite de 30 por minuto.
- `packages/providers/src/calendar`: cliente de Calendar v3 sobre `fetch`. Crea el calendario secundario «OpenNotetaker» (su id va en `user_settings.google_calendar_id` y se recrea si el usuario lo borra) y eventos de día completo, que no ocupan el día. El ID del evento es el SHA-256 hex de `userId:uid`, válido como base32hex: un segundo «Añadir» da 409 y se convierte en una actualización del mismo evento. `calendar_links` guarda qué se ha añadido, para el estado «En tu Google Calendar». `FakeCalendar` para los tests y el modo fixtures.

## Copias de seguridad

- `apps/worker/src/backup`: `pg_dump --format=custom` (credenciales por variables `PG*`, nunca en los argumentos) → `encryptBackupStream` (`packages/core/src/backup-crypto.ts`) → archivo temporal → `rename` a `/backups/opennotetaker-AAAA-MM-DD.dump.enc` (0600, volumen solo del worker).
- **Formato:** `ONTBK1` | id de clave (8 B, HMAC) | sal (16) | IV (12) | cifrado… | tag GCM (16). La clave sale de HKDF-SHA256(`BACKUP_ENCRYPTION_KEY` o `APP_ENCRYPTION_KEY`, sal, "opennotetaker:backup:v1").
- **Rotación** (`rotation.ts`, función pura con tests): 14 más recientes + la más reciente de cada una de las 8 últimas semanas ISO. Solo toca archivos con nuestro patrón de nombre.
- **Drive:** si un administrador activa `user_settings.backup_to_drive` (el worker comprueba otra vez que sea admin), se sube con `DriveStorageProvider` a `OpenNotetaker/Copias de seguridad/` y lo caducado va a la papelera.
- Cada ejecución queda en `backup_runs` (nombre, bytes, estado, si fue a Drive). Si falla, push a los administradores.
- **CLI** (`src/backup/cli.ts`): `backup`, `decrypt`, `restore [--target] --yes`. La restauración solo usa el texto descifrado si el tag verifica y ejecuta `pg_restore --single-transaction`.

## Infografía

- Desde `analysis.v2.4` el LLM devuelve `visual` (JSON) dentro del análisis: etiqueta, título, subtítulo y de 3 a 6 bloques de una lista cerrada (`cards`, `steps`, `bullets`, `quote`, `status`, `figures`), cada uno con tono (6 colores suaves), icono (lista cerrada), ancho (`full`/`wide`/`narrow`) y hasta 8 elementos con la misma forma. La forma única mantiene pequeño el esquema (los structured outputs lo compilan en una gramática). La web lo dibuja como un póster de bloques tintados (en móvil, pasos y tabla de estados pasan a lista) y el PDF añade una página «Infografía». El reparto en filas (`layoutSpans`, en `packages/prompts`) es el mismo en web y PDF. Debajo siguen la línea de temas y el tiempo de habla (calculado en local). Al compartir, `visual` solo va si se marca la infografía.
- Los análisis anteriores conservan el `InfographicSpec` breve (titular, cifras, destacados y siguientes pasos), que sigue usándose en la portada del PDF.
- La web lo dibuja con componentes React y gráficos propios. Para exportarlo a PNG se renderiza la misma vista en el servidor (Playwright headless en el worker, solo en el paso `export`; **VERIFICAR** el consumo de memoria en un VPS de 4 GB, y si no cabe, usar `satori`).
- Nunca se inyecta HTML del modelo.

## Chat

- **Por grabación** (`POST /api/recordings/:id/chat`, prompt `chat.recording.v1`): sistema (instrucciones + perfil de contexto + análisis + transcripción con marcas `[mm:ss S1]`, en caché) + últimos 20 mensajes. Respuesta en streaming de texto plano; las citas `[mm:ss]` se vuelven botones que saltan al minuto.
- **«Preguntar sobre esto»:** al seleccionar texto del resumen o la transcripción aparece una burbuja; la pregunta viaja con la cita (máx. 1.500 caracteres) y el mensaje se guarda como «Sobre este fragmento…».
- **Límites:** 20 preguntas/min por usuario, 4.000 caracteres por pregunta, respeta el tope mensual de gasto (402) y cada respuesta apunta su coste en `usage_ledger`. Nunca se registra el contenido.
- **Global** (`POST /api/chat`, prompt `chat.global.v1`; `recordingIds` opcional para preguntar solo a las grabaciones elegidas, guardado en `chats.scope`): índice de las 20 últimas grabaciones (resumen + tareas abiertas) + `websearch_to_tsquery('spanish')` sobre `transcripts.search` (columna generada, siempre al día) → las 4 mejores → fragmentos de ±2 min alrededor de cada coincidencia (máx. 6.000 caracteres por grabación). Cada grabación lleva una referencia `R1…`; el modelo cita `[R2 12:31]` y la UI lo convierte en un enlace a `/recordings/:id?t=751`, que abre la transcripción en ese minuto. Las fuentes viajan en la cabecera `X-Sources` y se guardan en `messages.citations`.
- Todo se guarda en `chats` y `messages`.

## Calendario

- **Por plazo o tarea:** «Añadir al calendario» → evento prerrellenado de Google Calendar (`calendar.google.com/calendar/render?action=TEMPLATE`, el usuario lo guarda) o `.ics` generado en el navegador. Sin OAuth ni permisos de Calendar.
- **Suscripción:** `GET /api/calendar/<token>.ics` (RFC 5545, eventos de día completo, `UID` estables para que las apps actualicen en vez de duplicar, `REFRESH-INTERVAL` 6 h). Incluye tareas abiertas con fecha y plazos del análisis (si coinciden en fecha con una tarea de la misma grabación, una sola vez). Solo título, fecha y enlace: nunca la transcripción.
- **Token:** `cal_…` aleatorio, solo se guarda su SHA-256 (`user_settings.calendar_feed_hash`), se muestra una vez, se puede regenerar o desactivar (auditado). Límite de 60 peticiones/hora por token.

## Informe y capítulos

- **Informe** (`analysis.v2.3`, ampliado en `v2.4`; campo `report`): la conversación entera por temas, para quien no estuvo. Desde `v2.4` empieza con un `overview` de 2–4 frases y es más detallado: de 3 a 10 secciones ("Tema — matiz"), cada una con una entrada opcional y de 3 a 8 puntos (1–3 frases: quién dijo qué, cifras, matices y lo que quedó sin decidir) con etiqueta corta en negrita ("Pago:", "Plazo:"), texto con **énfasis** y el minuto donde se dijo (enlazado al audio). Sale en la misma llamada al LLM, sin coste extra de llamadas. En la web es la pestaña "Informe": índice fijo a la derecha que sigue la lectura (desplegable en móvil) y, al final, las tareas abiertas agrupadas por persona (@Nombre) con casillas. También va en el PDF ("Informe completo") y en la exportación a Markdown. Los análisis anteriores muestran un botón para actualizar el análisis.
- **Capítulos de la transcripción:** son los `topics` del análisis (tramos consecutivos con nombre corto). Índice a la derecha (fila de chips en móvil) que marca el capítulo que suena, separadores en el texto y salto al minuto al pulsarlo.

## Destacados y quitar un tramo

- **Destacar** (botón en el reproductor): guarda el segundo que suena y hace una llamada pequeña al LLM (`highlight.v1`, `packages/prompts/src/highlight.ts`) con la transcripción de los 4 minutos anteriores y 20 s posteriores. El modelo busca hacia atrás dónde empieza esa idea y dónde acaba, y la resume; el servidor recorta el tramo a esa ventana (`clampHighlight`). Se guarda en `highlights` (solo del dueño), se apunta el gasto en `usage_ledger`, respeta el tope mensual y tiene límite de 10 por minuto y 60 por grabación. Aparecen al principio del Resumen y marcados en la transcripción.
- **Editar grabación** (menú «…»), un solo job `pipeline.trim` con `remove` (tramos) y `extract` (uno a una grabación nueva):
  - **Quitar tramo** y **Recortar** (principio y/o final a la vez): la web valida (`validSpans`: ≥ 1 s, sin solaparse, nunca todo) y el worker toma el mismo bloqueo por grabación que la transcripción, rehace el audio con ffmpeg quedándose solo con lo que sigue (`keepAudio` + `keptRanges`, AAC .m4a) y, en una transacción, actualiza la transcripción (`cutSpans`: lo que toca un tramo desaparece, lo posterior se adelanta), borra otras transcripciones, trozos, análisis y chat, adelanta o borra destacados y fotos (las explicaciones de fotos cercanas que podían citar el tramo se escriben de nuevo) y deja la grabación en `transcribed` para rehacer el análisis una sola vez. El audio antiguo se borra tras confirmar; si algo falla antes, no cambia nada.
  - **Separar**: el tramo pasa a una grabación nueva del mismo usuario (su audio, las frases que lo tocan movidas a 0, sus fotos y destacados, `route = split`, fecha = la original + el inicio del tramo) y se analiza aparte. Por defecto se mueve (también se quita de la original en el mismo job); si no, se copia.
- **Corregir texto** (pestaña Transcripción): cada frase se puede corregir a mano (`editSegment`, auditado; el audio no cambia). «Rehacer análisis» borra el análisis y lo vuelve a generar con el texto corregido (una llamada al LLM).

## Fotos en la línea de tiempo

- Botón «Foto» en el reproductor: la app reduce la foto en el navegador (lado mayor 2048 px, JPEG 0,85, ≈ 0,5 MB: cabe por cualquier proxy y el navegador ya aplica la rotación) y propone el minuto según la hora de la foto si cae dentro de la grabación, o la posición del reproductor.
- `POST /api/recordings/:id/photos`: dueño, grabación terminada, límite de 30/min y 100 por grabación, 8 MB máx. El tipo sale de los bytes (solo JPEG y PNG) y se quitan todos los metadatos antes de guardar (`lib/image-safe.ts`: bloques APP1–APP15 y comentarios del JPEG, guardando la orientación como número; en PNG solo los bloques de dibujo). Se guarda en la carpeta de la grabación (`photos/<id>.jpg`) y se sirve por `GET /api/recordings/:id/photos/:photoId` (dueño, `nosniff`, `private`).
- El worker (`photo.describe`) explica la foto con una llamada de visión pequeña junto a lo que se decía en ±2 min, sin identificar a personas por su aspecto; gasto en `usage_ledger` y respeta el tope (si se ha alcanzado, la foto se queda sin explicación). Las fotos salen dentro de la transcripción, tras la intervención en la que se hicieron. Quitar un tramo borra las fotos de ese tramo y adelanta las posteriores.

## Nombres de hablante en lo que se lee

Las etiquetas del proveedor (`S1`, `S2`, `S1-2`) son internas. Desde `analysis.v2.6` el prompt prohíbe escribirlas en el texto (usa el nombre o una descripción, «el cliente»), salvo en `speaker_map`, los campos `speaker` y los de una persona (`owner`, `who`, `to_whom`), donde va el nombre si se conoce o la etiqueta. Al mostrar cualquier análisis (también los antiguos) `nameSpeakersInAnalysis` (`packages/report`) cambia cada etiqueta de la grabación por el nombre que enseña la transcripción: el que puso el usuario, si no el sugerido por la IA, si no «Hablante 2». Solo se tocan etiquetas de esa grabación («Galaxy S21» queda igual) y nunca `speaker_map` ni `meetings` (una reunión se reconoce por su contenido al añadirla al calendario). Se aplica en la ficha, la página compartida, el PDF, la nota de Drive, la lista y la búsqueda, la página de Tareas (responsable) y el contexto de los dos chats, para que el modelo responda con nombres.

## Próxima reunión (Calendar)

- `analysis.v2.5` añade `meetings`: reuniones o llamadas futuras acordadas de forma explícita («nos vemos el lunes a las 11»), con fecha ISO solo si es inequívoca y hora si se dijo. El Resumen las muestra y **solo las propone**: el evento se crea únicamente tras confirmarlo en el diálogo (uid `meeting-<grabación>-<n>`, reconstruido en el servidor desde el análisis del usuario). Con hora es un evento con hora (bloquea el hueco, zona `DEFAULT_TIMEZONE`); sin hora, de día completo. Sin permisos nuevos de Google: va al calendario propio «OpenNotetaker». También como .ics o enlace de Google si no hay Calendar conectado.

## Conector para Claude (MCP)

- `POST /api/mcp`: servidor MCP por Streamable HTTP, sin estado y solo JSON (`initialize`, `ping`, `tools/list`, `tools/call`; `GET` responde 405). Herramientas de **solo lectura**: `list_recordings` (con búsqueda en transcripciones), `get_recording` (resumen, decisiones, tareas, reuniones e informe con minutos), `get_transcript` (por tramos, troceada), `list_tasks` y `upcoming_deadlines`. Cada consulta filtra por el dueño del token. Destacados y fotos no se exponen.
- Autenticación con un token personal de ámbito `mcp` (Ajustes → API → Conector para Claude; se muestra una vez y solo se guarda su SHA-256). Los tokens de ámbito `ingest` (subir audio) no sirven aquí y los de `mcp` no sirven para subir. 120 peticiones/min por token, cuerpo de 64 KB máx., y si llega cabecera `Origin` debe ser la de la app. Uso: Claude Code (`claude mcp add --transport http …`) o Claude Desktop con `mcp-remote`. El inicio de sesión OAuth para claude.ai web/móvil queda para más adelante.

## Compartir (como Google Drive)

- Tablas `recording_shares` (una por grabación: `access` restricted/anyone, `parts`, `link_nonce`, `token_hash`), `recording_share_people` (emails) y `recording_share_views` (email o visitante anónimo + fecha). Migraciones `0015_sharing` y `0016_share_expiry` (`expires_at`: caducado = solo el propietario). Ajustes → Compartir lista todo y permite revocar uno o todos; las tarjetas de grabación llevan la etiqueta "Compartido".
- **Enlace** `/s/<token>`: `token = HMAC-SHA256(HKDF(APP_ENCRYPTION_KEY, "opennotetaker:share-link:v1"), link_nonce)`; se busca por `sha256(token)`. Lógica pura y testeada en `apps/web/src/lib/sharing.ts`.
- **Invitados:** el callback `signIn` de Auth.js acepta, además de `ALLOWED_EMAILS`, emails con algo compartido. A esos no se les crea usuario ni `userId`, así que el layout de la app los manda a `/shared` y la API y las acciones les responden 401.
- **Página compartida** (`app/s/[token]`): solo lectura con las pestañas elegidas, sin chat; el audio sale de `/api/s/<token>/audio` (Range, solo si `parts.audio`). Antes de renderizar, `redactForShare` (`lib/share-redact.ts`) recorta el análisis a las partes marcadas: todo lo que reciben los componentes de cliente acaba en el HTML. Una acción registra la visita (deduplicada 30 min; las del propietario no cuentan; anónimos por hash diario sin cookie). Los límites (`RateLimiter`, acotado en memoria) van por visitante. Acciones del propietario en `app/(app)/share-actions.ts`, todas auditadas.

## Clima de la conversación

- Parte del análisis (`analysis.v2.2`, campo `climate`): tramos consecutivos con el tono de lo que se dice (acuerdo, avance, información, dudas, fricción), hasta 10 momentos clave (objeción, preocupación expresada, interés, decisión, acuerdo, pregunta abierta) con quién, qué dijo, cita literal y minuto, y lo que queda pendiente. Sin llamadas extra: sale en la misma respuesta del LLM.
- **Solo texto:** describe lo dicho, nunca emociones ni estados de ánimo (Reglamento de IA de la UE, art. 5.1.f). El prompt lo prohíbe y hay un test que lo vigila. Los análisis anteriores no lo tienen y la pestaña simplemente no lo muestra.

## Reconocer mi voz (opcional)

- **Modelo:** WeSpeaker ResNet34 (`voxceleb_resnet34.onnx`, Apache-2.0, 26,5 MB), descargado al construir la imagen del worker y fijado por SHA-256 (`docker/worker.Dockerfile`). Se ejecuta con `onnxruntime-web` (WASM, un hilo): sin binarios nativos, funciona en Alpine. Las características (fbank log-mel de 80 bandas, estilo Kaldi, con CMN) están en TypeScript puro (`packages/audio/src/fbank.ts`).
- **Alta:** en el diálogo de nombre de hablante, «Este soy yo: recordar mi voz» (consentimiento explícito) → job `voice.enroll` → hasta 60 s de los segmentos más largos de ese hablante → huella de 256 dimensiones sellada en `user_settings.voiceprint` (contexto `voice:<userId>`; la rotación de la clave maestra la vuelve a sellar).
- **Uso:** al terminar cada transcripción, si el dueño tiene huella, se calcula la de cada hablante con ≥ 8 s de habla (hasta 30 s) y se compara por coseno (`matchSelf`): solo se pone el nombre del dueño si un hablante supera 0,6 **y** saca 0,15 de ventaja al siguiente; nunca se pisa un nombre puesto a mano. Calibrado con voz real: misma persona ≈ 0,76–0,94 en bloques de 10 s, otra persona ≈ 0,22–0,34. Coste: 0 € (≈ 1 s de CPU por cada 10 s de audio).
- Nunca se guarda la huella de otras personas; ver `docs/PRIVACY.md`.

## Gastos

- `/usage`: gasto del mes frente al tope (`ai_settings.monthly_budget_eur`), proyección a fin de mes, coste total por hora de audio y solo de transcripción (las horas salen de la duración de cada grabación, no de sumar trozos y reintentos), gasto diario, últimos 6 meses, por proveedor y grabaciones más caras (meses en UTC).
- **Unidades reales en cada paso** (`usage_ledger`): los tokens que Anthropic factura en cada respuesta, valorados con el modelo que la sirvió de verdad (un `fallback` puede contestar con otro), y los segundos que Mistral (`usage.prompt_audio_seconds`) o ElevenLabs facturan, × su tarifa oficial.
- **Gasto real de Claude** (opcional): con una clave de administración de Anthropic (Ajustes → Proveedores, sellada con contexto `billing:anthropic`, solo lectura), el job `system.billing` (cada 4 h, al arrancar y con «Sincronizar ahora») busca la clave de API de OpenNotetaker en la organización por sus 4 últimos caracteres y guarda en `billing_days` lo que Anthropic factura por día **solo de esa clave** (`/v1/organizations/analytics/cost`, importes tras descuentos). Para los días que cubre (`data_refreshed_at`, 4–24 h de retraso) ese dato sustituye a nuestra estimación en `/usage` y en el tope mensual (`monthSpendEur`). Mistral y ElevenLabs no ofrecen su facturación a cuentas normales (la API de Mistral es solo Enterprise).
- **Euros:** el mismo job guarda el tipo de referencia diario del BCE (`fx_rates`); los costes nuevos y el gasto facturado se convierten con él (`USD_TO_EUR` queda como respaldo).
- Los admins ven toda la instancia (el tope es global); el resto, solo su gasto.
- Al llegar al tope, el pipeline marca los pasos como `quota` y el chat responde 402.

## Idiomas

- Interfaz en **español e inglés** (`apps/web/messages/{es,en}.json`, next-intl). El idioma se resuelve por petición en `src/i18n/request.ts`: preferencia guardada (`user_settings.locale`), luego la cookie `ont_locale` (el selector del login), luego `Accept-Language`, y por último español. «Auto» borra la preferencia.
- Un test exige que `en.json` tenga exactamente las mismas claves y argumentos ICU que `es.json`.
- Las fechas, los importes y los tiempos relativos se formatean en el idioma de la interfaz (`intlLocale`: es-ES / en-US). El PDF, el `.md` del archivo en Drive y los avisos push usan el idioma de cada usuario (`reportLabels`, `SYSTEM_MESSAGES`). El idioma de los **análisis** es un ajuste aparte del perfil.

## Seguridad

- Auth.js (v5) con Google; solo entran los emails de `ALLOWED_EMAILS` con email verificado. Sesiones JWT, sin tablas del adaptador de Auth.js: el primer login crea la fila en `users` y `user_settings`. Los tokens de Drive y Plaud van sellados en `integrations`, nunca en texto plano.
- Cabeceras: CSP estricta (sin `unsafe-inline` en scripts), HSTS, `X-Frame-Options: DENY`.
- Cifrado de secretos: AES-256-GCM con `APP_ENCRYPTION_KEY` (32 bytes en base64, o `APP_ENCRYPTION_KEY_FILE` como Docker secret). Las claves de API de Ajustes usan cifrado por sobre (`sealSecret`: clave de datos por proveedor envuelta por la clave maestra, con AAD `provider:<nombre>`), son de solo escritura, solo las gestionan administradores con reautenticación reciente (<10 min) y cada cambio va a `audit_log`. Detalles en `SECURITY.md`.
- Proveedores en tiempo de ejecución: el worker resuelve proveedor, modelo y clave por trabajo (`resolveAiConfig`, caché de 30 s); las variables de entorno tienen prioridad sobre Ajustes. Tope de gasto mensual opcional antes de cada paso.
- Ingesta: token con hash SHA-256, límite de 30 peticiones/hora, tamaño máximo configurable (500 MB por defecto) y comprobación con ffprobe.
- Logs estructurados (pino) sin contenido: el modo `redact` elimina `text`, `content`, `prompt` y `token`.
- Sin reconocimiento de emociones (Reglamento de IA de la UE, art. 5.1.f): nada se infiere de la voz. Las analíticas son dinámica objetiva calculada de tiempos y texto, y el «tono de la conversación» describe lo que se dice (acuerdo, fricción, avance), nunca el estado de ánimo de las personas; el prompt de análisis (`analysis.v2.1`) lo prohíbe expresamente.
