# Plan del proyecto

## Objetivo

Tener una "Plaud propia" funcionando en uso real en 3–4 semanas y publicarla como proyecto open source cuando el flujo principal sea estable.

**Métrica de éxito del MVP:** grabo una reunión de 1 hora y, como mucho 5 minutos después de que el audio llegue a OpenNotetaker, tengo transcripción con hablantes, resumen, tareas, plazos e infografía, por menos de 0,50 €.

## Decisiones tomadas

| Tema                        | Decisión                                                                                                                                                                                                            | Motivo                                                                                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Transcripción               | Mistral **Voxtral Small Transcribe 3** (`voxtral-small-transcribe-3`, configurable con `MISTRAL_TRANSCRIBE_MODEL`). Decidido el 28-11-2026 al verificar la API: Voxtral 3 salió el 20-10-2026 (en _public preview_) | Separa hablantes (`diarize`), marcas de tiempo por segmento, glosario (`context_bias`), empresa de la UE. 0,004 $/min (~0,22 €/h); Mini cuesta 0,0035 $/min |
| Transcripción (alternativa) | ElevenLabs **Scribe v3** (`TRANSCRIPTION_PROVIDER=elevenlabs`), añadido el 28-11-2026                                                                                                                               | 0,20 $/h, marcas por palabra, hasta 15 h por archivo; el plan gratuito incluye horas de Scribe (verificar condiciones de uso comercial)                     |
| Análisis y chat             | Anthropic Claude: `claude-sonnet-5-5` para analizar, `claude-opus-5-5` opcional para el chat                                                                                                                        | Calidad del JSON estructurado y del razonamiento sobre transcripciones largas                                                                               |
| Servidor                    | Hetzner CX23 ya existente (2 vCPU, 4 GB, 40 GB), en un stack aislado                                                                                                                                                | Ya pagado; OpenNotetaker no ejecuta modelos en local                                                                                                        |
| Audio                       | Google Drive (2 TB de Google AI Pro)                                                                                                                                                                                | Espacio de sobra; el usuario reproduce o abre desde Drive                                                                                                   |
| Datos                       | Postgres en el VPS + `pg_dump` cada noche a Drive                                                                                                                                                                   | Registro completo de chats y análisis, recuperable                                                                                                          |
| Frontend                    | Next.js PWA en el mismo VPS                                                                                                                                                                                         | Un único `docker compose`; instalable en el iPhone                                                                                                          |
| Licencia                    | AGPL-3.0                                                                                                                                                                                                            | Uso libre; quien lo ofrezca como SaaS modificado tiene que publicar sus cambios                                                                             |
| Nombre                      | "OpenNotetaker"                                                                                                                                                                                                     | Se entiende solo ("AI notetaker" es como se llama la categoría), sirve como SEO y no usa la marca Plaud                                                     |

## Fases

### Fase 0 — Base del repo (1–2 días)

- Monorepo con pnpm: `apps/web`, `apps/worker`, `packages/*`.
- Biome, TypeScript estricto, Vitest, CI en GitHub Actions.
- Postgres + Drizzle: esquema inicial (ver ARCHITECTURE) y primera migración.
- Docker Compose de desarrollo (db) y de producción (web, worker, db).
- Validación del entorno con Zod (`packages/config`).

**Hecho cuando:** `pnpm dev` levanta la web con login de Google y el worker conecta a la cola.

### Fase 1 — MVP del pipeline con subida manual (4–6 días) · 🧪 construida, pendiente de validar con claves reales

- Ingesta: subida desde la web (arrastrar y soltar) + `POST /api/ingest` con token, para el Atajo de iOS.
- ffmpeg: normalizar audio y trocearlo si supera el límite del proveedor. _Verificado:_ Voxtral no publica un límite de duración ni de tamaño; el límite real es la ventana de contexto (32K o 65K tokens según la página, unos 22 tokens/s de audio). Se trocea en partes de 20 minutos con 5 s de solapamiento.
- Adaptador de Mistral: transcripción con separación de hablantes y marcas de tiempo, con el glosario del usuario como `context_bias`. _Verificado:_ `diarize=true` exige `timestamp_granularities=segment`; no hay marcas por palabra; el español está soportado.
- Adaptador de Anthropic: análisis estructurado con el esquema de `docs/PROMPTS.md`.
- Estadísticas calculadas en local sin LLM: tiempo de habla por hablante, turnos, duración.
- UI: lista de grabaciones con estado en vivo; ficha con reproductor y transcripción sincronizada, resumen, tareas, plazos, personas e infografía.
- Registro de costes por grabación.
- Error 402 o cuota agotada → estado `quota_blocked` y reintento automático cuando se reinicia la cuota.

**Hecho cuando:** subo un audio de 1 hora desde el Atajo de iOS y en menos de 5 minutos tengo la ficha completa.

### Fase 2 — Importación automática desde Plaud (2–3 días) · ✅ beta

- **Verificado (2026-11-28):** Plaud no publica una API REST para cuentas personales; su servidor MCP oficial (`mcp.plaud.ai`) expone OAuth 2.1 + PKCE con registro dinámico de clientes y las herramientas `list_files` / `get_file` (URL temporal del audio). Es la vía usada. **Pendiente con cuenta real:** que una cuenta gratuita pueda listar y descargar, formato del audio, nombres exactos de campos y condiciones de uso (no publicadas).
- `RecordingSource` de Plaud: consulta configurable (cada 5 minutos por defecto), cursor persistente e idempotencia por `external_id`.
- Opción desactivada por defecto: borrar el audio de la nube de Plaud una vez archivado en Drive.
- «Procesar automáticamente» (activado por defecto, 17-12-2026): desactivado, las grabaciones llegan, se pueden escuchar y esperan a que se pulse «Generar» (sin gasto hasta entonces).
- Plan B si la API no sirve: el Atajo de iOS (compartir desde la app de Plaud) queda como vía oficial.

**Hecho cuando:** grabo con el Plaud, sincronizo con la app y el informe aparece en OpenNotetaker sin tocar nada.

### Fase 3 — Chat y búsqueda (3–4 días) · ✅ construida

- Chat por grabación: contexto = transcripción + análisis + perfil de contexto del usuario; respuestas en streaming.
- Chat global: búsqueda de texto completo en Postgres → las 5–10 grabaciones más relevantes → resúmenes y fragmentos al LLM, con citas a grabación y minuto.
- Historial de chats guardado y con buscador.
- Caché de prompts de Anthropic para el contexto fijo.

**Hecho cuando:** pregunto "¿qué le prometí a X en octubre?" y responde citando la reunión y el minuto.

### Fase 4 — Integraciones y notificaciones · ✅ (2026-11-29)

- Google Drive · ✅: conexión aparte del login (`drive.file`, tokens sellados, «Reconectar» si caduca). Archivo opcional (desactivado por defecto) en `OpenNotetaker/AAAA-MM-DD – Título/` con el audio, un `.md` (resumen, tareas, plazos, decisiones y transcripción) y el PDF. Idempotente y nunca borra. _Sin PNG de la infografía: necesitaría un navegador sin cabeza en el worker; el PDF ya la incluye._
- Calendario · ✅: «Añadir al calendario» en cada plazo y tarea con fecha (evento de Google prerrellenado o `.ics`) y suscripción privada `webcal` revocable. **Google Calendar** conectado (`calendar.app.created`, solo el calendario «OpenNotetaker»): cada evento se añade **solo tras confirmarlo** en un diálogo, y repetirlo lo actualiza.
- Web Push · ✅ (PWA en iOS 16.4+ instalada). _Telegram descartado (2026-11-28): la vía principal es Plaud + push._
- Copias de seguridad · ✅: `pg_dump` cada noche, cifrado (AES-256-GCM, clave HKDF), con rotación de 14 diarias y 8 semanales en un volumen del worker y, opcionalmente, en el Drive del admin (lo caducado va a la papelera). CLI de restauración; el e2e restaura una copia real.
- Perfil de contexto · ✅: «quién soy, mis clientes, glosario»; se usa en el análisis y como sesgo de transcripción.

**Pendiente con cuentas reales (al final):** probar Drive y Calendar con un proyecto de Google publicado y confirmar si `calendar.app.created` es un scope sensible (VERIFICAR en DEPLOY).

### Fase 5 — Lanzamiento open source

- Interfaz en inglés · ✅: `en.json` completo y un test que mantiene las claves en paridad con `es.json`. El idioma sale del navegador o del selector de Ajustes y del login. El PDF, el `.md` y los avisos push salen en el idioma de cada usuario.
- README y docs en inglés · ✅ (se mantiene `README.es.md`), con capturas reales y un **GIF de demo** grabado de la app real (`scripts/demo-gif.mjs`).
- Instalador · ✅ `install.sh`: valida todo, genera el `.env` con secretos (600, de forma atómica, sin sobrescribir), descarga las imágenes y arranca. Lo comprueban shellcheck y una ejecución en seco en el CI.
- Imágenes en GHCR · ✅ (amd64 y arm64, semver, SBOM y atestación de procedencia). El workflow `release.yml` solo publica si pasa el CI completo sobre el tag.
- Comunidad · ✅: plantillas de issues y PRs, `CODE_OF_CONDUCT.md`, Dependabot y la etiqueta «good first issue» (ya existía).
- Revisión de seguridad · ✅: cabeceras y CSP, `pnpm audit` limpio, revisión independiente del código nuevo (0 hallazgos altos o medios; los 5 bajos, corregidos) y actions fijadas por SHA.
- **Pendiente de aprobación del mantenedor:** crear el tag `v0.1.0` (publica las imágenes), activar en GitHub el _private vulnerability reporting_ (lo pide `SECURITY.md`) y Discussions, y publicar los anuncios (Show HN, r/selfhosted, comunidades de Plaud y LinkedIn).

### Más adelante (sin fecha)

- Proveedor local de transcripción (faster-whisper o Voxtral Realtime con pesos abiertos) para uso 100 % offline.
- Proveedores alternativos: Groq, AssemblyAI, LLMs compatibles con la API de OpenAI y modelos locales vía Ollama.
- Multiusuario con espacios de trabajo.
- pgvector para búsqueda semántica.
- Plantillas de análisis por tipo de reunión (comercial, entrevista, clase, consulta jurídica).
- Exportar a Notion u Obsidian.
- Edición comercial (vertical abogados en Avialo): hoja de encargo, plazos procesales, modo de secreto profesional. Va en un repositorio aparte que consume el núcleo AGPL.

## Riesgos

| Riesgo                                                        | Impacto                    | Mitigación                                                                                                                                                                                                               |
| ------------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| La API de Plaud no permite bajar el audio en el plan gratuito | Sin importación automática | Atajo de iOS como vía principal; `RecordingSource` desacoplada                                                                                                                                                           |
| Plaud cambia la API o sus condiciones                         | Se rompe la importación    | Fuente aislada en un adaptador, alerta cuando falla, plan B manual                                                                                                                                                       |
| Límite de contexto de Voxtral                                 | Fallan los audios largos   | Troceo con ffmpeg en partes de 20 min y fusión de segmentos. Las etiquetas de hablante de trozos distintos (S1-2…) las unifica el análisis; más adelante, con las _speaker references_ de Voxtral (hasta 8 clips de voz) |
| Coste fuera de control por un bucle                           | Gasto                      | Idempotencia, tope de gasto en el proveedor, registro de costes y alerta diaria                                                                                                                                          |
| Grabar sin consentimiento                                     | Legal (RGPD)               | Avisos en la UI y `PRIVACY.md`; plantillas de aviso de grabación                                                                                                                                                         |
| Recursos compartidos con otra app del VPS                     | Degradación                | Límites de memoria y CPU en el compose, sin procesamiento pesado local                                                                                                                                                   |

## Costes estimados (uso personal, ~10 h de audio al mes)

| Concepto                                 | Coste                                                               |
| ---------------------------------------- | ------------------------------------------------------------------- |
| VPS (ya pagado)                          | 0 € adicional                                                       |
| Mistral Voxtral Small 3 (~0,22 €/h)      | ~2,2 €, a menudo cubierto por el cupo mensual incluido de la cuenta |
| Claude: análisis (~0,05–0,15 €/h) y chat | ~1–3 €                                                              |
| Google Drive                             | incluido en Google AI Pro                                           |
| **Total**                                | **~1–3 €/mes**                                                      |
