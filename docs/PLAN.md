# Plan del proyecto

## Objetivo

Tener una "Plaud propia" funcionando en uso real en 3–4 semanas y publicarla como proyecto open source cuando el flujo principal sea estable.

**Métrica de éxito del MVP:** grabo una reunión de 1 hora y, como mucho 5 minutos después de que el audio llegue a OpenNotetaker, tengo transcripción con hablantes, resumen, tareas, plazos e infografía, por menos de 0,50 €.

## Decisiones tomadas

| Tema            | Decisión                                                                                     | Motivo                                                                                                                     |
| --------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Transcripción   | Mistral Voxtral Mini Transcribe (`voxtral-mini-latest`)                                      | Separa hablantes, marcas de tiempo, empresa de la UE, ~0,17 €/h; el cupo mensual incluido de Mistral cubre el uso personal |
| Análisis y chat | Anthropic Claude: `claude-sonnet-5-5` para analizar, `claude-opus-5-5` opcional para el chat | Calidad del JSON estructurado y del razonamiento sobre transcripciones largas                                              |
| Servidor        | Hetzner CX23 ya existente (2 vCPU, 4 GB, 40 GB), en un stack aislado                         | Ya pagado; OpenNotetaker no ejecuta modelos en local                                                                       |
| Audio           | Google Drive (2 TB de Google AI Pro)                                                         | Espacio de sobra; el usuario reproduce o abre desde Drive                                                                  |
| Datos           | Postgres en el VPS + `pg_dump` cada noche a Drive                                            | Registro completo de chats y análisis, recuperable                                                                         |
| Frontend        | Next.js PWA en el mismo VPS                                                                  | Un único `docker compose`; instalable en el iPhone                                                                         |
| Licencia        | AGPL-3.0                                                                                     | Uso libre; quien lo ofrezca como SaaS modificado tiene que publicar sus cambios                                            |
| Nombre          | "OpenNotetaker"                                                                              | Se entiende solo ("AI notetaker" es como se llama la categoría), sirve como SEO y no usa la marca Plaud                    |

## Fases

### Fase 0 — Base del repo (1–2 días)

- Monorepo con pnpm: `apps/web`, `apps/worker`, `packages/*`.
- Biome, TypeScript estricto, Vitest, CI en GitHub Actions.
- Postgres + Drizzle: esquema inicial (ver ARCHITECTURE) y primera migración.
- Docker Compose de desarrollo (db) y de producción (web, worker, db).
- Validación del entorno con Zod (`packages/config`).

**Hecho cuando:** `pnpm dev` levanta la web con login de Google y el worker conecta a la cola.

### Fase 1 — MVP del pipeline con subida manual (4–6 días)

- Ingesta: subida desde la web (arrastrar y soltar) + `POST /api/ingest` con token, para el Atajo de iOS.
- ffmpeg: normalizar audio y trocearlo si supera el límite del proveedor (**VERIFICAR** el límite de duración y tamaño de Voxtral).
- Adaptador de Mistral: transcripción con separación de hablantes y marcas de tiempo, con glosario del usuario como sesgo de contexto si la API lo permite (**VERIFICAR**).
- Adaptador de Anthropic: análisis estructurado con el esquema de `docs/PROMPTS.md`.
- Estadísticas calculadas en local sin LLM: tiempo de habla por hablante, turnos, duración.
- UI: lista de grabaciones con estado en vivo; ficha con reproductor y transcripción sincronizada, resumen, tareas, plazos, personas e infografía.
- Registro de costes por grabación.
- Error 402 o cuota agotada → estado `quota_blocked` y reintento automático cuando se reinicia la cuota.

**Hecho cuando:** subo un audio de 1 hora desde el Atajo de iOS y en menos de 5 minutos tengo la ficha completa.

### Fase 2 — Importación automática desde Plaud (2–3 días)

- **Primero, VERIFICAR:** API oficial de desarrolladores de Plaud (OAuth en `platform.plaud.ai`): ¿permite listar grabaciones y descargar el audio original con el plan gratuito, sin transcribirlas antes? ¿Qué condiciones de uso tiene?
- `RecordingSource` de Plaud: consulta configurable (cada 5 minutos por defecto), cursor persistente e idempotencia por `external_id`.
- Opción desactivada por defecto: borrar el audio de la nube de Plaud una vez archivado en Drive.
- Plan B si la API no sirve: el Atajo de iOS (compartir desde la app de Plaud) queda como vía oficial.

**Hecho cuando:** grabo con el Plaud, sincronizo con la app y el informe aparece en OpenNotetaker sin tocar nada.

### Fase 3 — Chat y búsqueda (3–4 días)

- Chat por grabación: contexto = transcripción + análisis + perfil de contexto del usuario; respuestas en streaming.
- Chat global: búsqueda de texto completo en Postgres → las 5–10 grabaciones más relevantes → resúmenes y fragmentos al LLM, con citas a grabación y minuto.
- Historial de chats guardado y con buscador.
- Caché de prompts de Anthropic para el contexto fijo.

**Hecho cuando:** pregunto "¿qué le prometí a X en octubre?" y responde citando la reunión y el minuto.

### Fase 4 — Integraciones y notificaciones (3–4 días)

- Almacenamiento en Google Drive (`drive.file`): carpeta `OpenNotetaker/AAAA-MM-DD – Título/` con el audio, un `.md` (transcripción, resumen y chats) y un PNG de la infografía.
- Google Calendar: botón "Añadir a Calendar" en cada plazo; nunca se crean eventos automáticamente.
- Web Push (PWA en iOS 16.4+ instalada en la pantalla de inicio) y Telegram opcional.
- Copias de seguridad: `pg_dump` cada noche → Drive, con rotación de 14 diarias y 8 semanales.
- Perfil de contexto: "quién soy, mis clientes, glosario"; se usa en el análisis y como sesgo de transcripción.

### Fase 5 — Lanzamiento open source (3–5 días)

- README y docs en inglés (manteniendo `README.es.md`), capturas y GIF de demo.
- Instalador: `curl … | bash` opcional, que genera el `.env` y las claves.
- Imágenes publicadas en GHCR (amd64 y arm64) con versión semántica.
- Plantillas de issues y PRs, `CODE_OF_CONDUCT.md`, etiqueta "good first issue".
- Revisión de seguridad (CSP, cabeceras, límites de peticiones, dependencias).
- Publicación: GitHub, Hacker News ("Show HN"), r/selfhosted, comunidades de Plaud y LinkedIn.

### Más adelante (sin fecha)

- Proveedor local de transcripción (faster-whisper o Voxtral Realtime con pesos abiertos) para uso 100 % offline.
- Proveedores alternativos: Groq, AssemblyAI, LLMs compatibles con la API de OpenAI y modelos locales vía Ollama.
- Multiusuario con espacios de trabajo.
- pgvector para búsqueda semántica.
- Plantillas de análisis por tipo de reunión (comercial, entrevista, clase, consulta jurídica).
- Exportar a Notion u Obsidian.
- Edición comercial (vertical abogados en Avialo): hoja de encargo, plazos procesales, modo de secreto profesional. Va en un repositorio aparte que consume el núcleo AGPL.

## Riesgos

| Riesgo                                                        | Impacto                    | Mitigación                                                                                      |
| ------------------------------------------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------- |
| La API de Plaud no permite bajar el audio en el plan gratuito | Sin importación automática | Atajo de iOS como vía principal; `RecordingSource` desacoplada                                  |
| Plaud cambia la API o sus condiciones                         | Se rompe la importación    | Fuente aislada en un adaptador, alerta cuando falla, plan B manual                              |
| Límite de duración o tamaño de Voxtral                        | Fallan los audios largos   | Troceo con ffmpeg y fusión de segmentos; consistencia de hablantes entre trozos (**VERIFICAR**) |
| Coste fuera de control por un bucle                           | Gasto                      | Idempotencia, tope de gasto en el proveedor, registro de costes y alerta diaria                 |
| Grabar sin consentimiento                                     | Legal (RGPD)               | Avisos en la UI y `PRIVACY.md`; plantillas de aviso de grabación                                |
| Recursos compartidos con otra app del VPS                     | Degradación                | Límites de memoria y CPU en el compose, sin procesamiento pesado local                          |

## Costes estimados (uso personal, ~10 h de audio al mes)

| Concepto                                 | Coste                                                      |
| ---------------------------------------- | ---------------------------------------------------------- |
| VPS (ya pagado)                          | 0 € adicional                                              |
| Mistral Voxtral (~0,17 €/h)              | ~1,7 €, cubierto por el cupo mensual incluido de la cuenta |
| Claude: análisis (~0,05–0,15 €/h) y chat | ~1–3 €                                                     |
| Google Drive                             | incluido en Google AI Pro                                  |
| **Total**                                | **~1–3 €/mes**                                             |
