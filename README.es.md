<div align="center">

[English](README.md) · **Español**

<img src="docs/assets/hero-es.png" alt="OpenNotetaker: tus reuniones, transcritas, resumidas y con buscador, en tu propio servidor" width="100%">

<sub><i>Captura real de la vista de grabación, con la reunión de ejemplo de <code>AI_PROVIDERS=fixtures</code>.</i></sub>

# OpenNotetaker

### El notetaker con IA open source y self-hosted. Sin suscripción.

Convierte cualquier grabación (de un Plaud, de tu móvil o cualquier archivo de audio) en una transcripción con hablantes,<br>
un resumen, tareas, plazos y un chat que responde preguntas sobre **todas** tus reuniones.

[![CI](https://github.com/rxberto/OpenNotetaker/actions/workflows/ci.yml/badge.svg)](https://github.com/rxberto/OpenNotetaker/actions/workflows/ci.yml)
[![Licencia: AGPL-3.0](https://img.shields.io/badge/licencia-AGPL--3.0-blue.svg)](LICENSE)
[![Self-hosted](https://img.shields.io/badge/self--hosted-docker%20compose-2496ED?logo=docker&logoColor=white)](docs/DEPLOY.md)
[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](tsconfig.base.json)
[![PRs bienvenidas](https://img.shields.io/badge/PRs-bienvenidas-brightgreen.svg)](CONTRIBUTING.md)

[**Vídeo**](#-míralo-en-30-segundos) · [**Empezar**](#-empezar-en-5-minutos) · [**Funciones**](#-funciones) · [**Cómo funciona**](#-cómo-funciona) · [**Costes**](#-cuánto-cuesta) · [**Hoja de ruta**](#-hoja-de-ruta) · [**FAQ**](#-preguntas-frecuentes)

</div>

---

> [!TIP]
> **Listo para alojar en tu servidor.** Subes un audio (web, Atajo de iOS o API) y obtienes transcripción con hablantes, informe ejecutivo, tareas, bloques «Para ti», infografía, analíticas de la conversación y un PDF con branding, con aviso push al terminar. Funciona con Claude, Mistral Voxtral y ElevenLabs Scribe. **Conecta tu Plaud una vez y las grabaciones llegan solas** (grabas → nube de Plaud → tu servidor → aviso push). Pregunta a todas tus reuniones, o solo a las que elijas, y lleva todas las tareas en un solo sitio. ⭐ Dale una estrella para seguir el proyecto.

## 🎬 Míralo en 30 segundos

<a href="docs/assets/opennotetaker-tour.mp4"><img src="docs/assets/video-poster.jpg" alt="Mira el recorrido de 30 segundos: grabas con Plaud, se sincroniza solo, transcripción, resumen, preguntas con el minuto exacto, Google Calendar y más" width="100%"></a>

<sub><i>La app real, pantallas reales (0:30). Plaud se sincroniza solo → transcripción con hablantes → resumen y cifras clave → preguntas con el minuto exacto → Google Calendar, solo si lo confirmas → y mucho más.</i></sub>

## 🤔 ¿Por qué OpenNotetaker?

Las grabadoras con IA son un hardware estupendo, pero el software suele traer **una suscripción mensual, límites de minutos y tus conversaciones en servidores ajenos**. OpenNotetaker es la parte del software, open source y funcionando en **tu** servidor:

|                    | Suscripción típica de grabadora con IA        | **OpenNotetaker**                                                                              |
| ------------------ | --------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 💸 Precio          | Cuota mensual o anual, además del dispositivo | **Software gratis.** Solo pagas al proveedor de IA lo que usas (≈ 1–3 €/mes por 10 h de audio) |
| ⏱️ Límites         | Minutos al mes según el plan                  | **Sin límites**, solo el tope de gasto que pongas en tu proveedor                              |
| 🔐 Tus datos       | En la nube del fabricante                     | **Tu Postgres, tu Drive.** Sin telemetría y sin cuentas con nosotros                           |
| 🧠 Modelos de IA   | Los que elija el fabricante                   | **Los que tú quieras.** Mistral Voxtral + Claude por defecto; proveedores intercambiables      |
| 🔎 Búsqueda y chat | Por grabación, si acaso                       | **Sobre todas tus reuniones**, citando el minuto exacto                                        |
| 🧩 Ampliable       | Cerrado                                       | **Open source (AGPL).** Añade proveedores, plantillas e integraciones                          |

## ✨ Funciones

|     | Función                                                                                                                                                                                                                                                                                                                                                                                                                                | Estado    |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| 🎙️  | **Cualquier fuente de audio**: subida web, Atajo de iOS (compartir desde la app de Plaud o Notas de voz), token de API                                                                                                                                                                                                                                                                                                                 | ✅ Fase 1 |
| 📝  | **Transcripción con hablantes y marcas de tiempo** (Mistral Voxtral por defecto, o ElevenLabs Scribe); los audios largos se trocean solos                                                                                                                                                                                                                                                                                              | ✅ Fase 1 |
| 🧠  | **Análisis estructurado**: resumen, decisiones, tareas con responsable y fecha, plazos, compromisos, personas, importes                                                                                                                                                                                                                                                                                                                | ✅ Fase 1 |
| 📊  | **Infografía y analíticas**: tiempo de habla por persona, temas, cifras clave (pintadas desde JSON, nunca HTML del LLM)                                                                                                                                                                                                                                                                                                                | ✅ Fase 1 |
| ✨  | **Bloques «Para ti» que se adaptan a cada conversación**: el email de seguimiento tras una reunión comercial, la valoración del candidato tras una entrevista, preguntas de repaso tras una clase, riesgos, citas clave…                                                                                                                                                                                                               | ✅        |
| 💬  | **Chat con cada grabación**: las respuestas citan el minuto exacto (clic para saltar); selecciona cualquier texto y **«Preguntar sobre esto»** ([captura](docs/assets/screenshots/recording-chat.png))                                                                                                                                                                                                                                 | ✅        |
| 🎧  | **Escucha mientras navegas**: el audio sigue al cambiar de pantalla, mini‑reproductor (píldora en el móvil), controles en la pantalla de bloqueo y en los auriculares, retoma donde lo dejaste, 1×–2×                                                                                                                                                                                                                                  | ✅        |
| 📄  | **PDF con branding de la conversación entera**: resumen, cifras, tareas, plazos, bloques «Para ti», tiempo de habla y transcripción completa ([ver un ejemplo](docs/assets/examples/informe-ejemplo.pdf))                                                                                                                                                                                                                              | ✅        |
| 🎯  | **Se adapta a ti**: estudiante, directivo, ventas, muchas llamadas, profesional con clientes… más tu contexto y tu glosario                                                                                                                                                                                                                                                                                                            | ✅        |
| 🔔  | **Notificaciones push** (PWA instalada, también en iPhone) cuando una grabación está lista                                                                                                                                                                                                                                                                                                                                             | ✅        |
| 🔄  | **Importación automática desde Plaud**: inicias sesión en Plaud una vez (OAuth, sin guardar contraseñas); cada 5 min se traen las grabaciones nuevas, se procesan y te llega el aviso; o, si desactivas el procesado automático, esperan a que pulses «Generar» ([captura](docs/assets/screenshots/plaud-connect.png)). Usa el login oficial de Plaud; probado de punta a punta con un Plaud simulado, falta la prueba con cuenta real | ✅ beta   |
| 💬  | **Chat sobre todas tus reuniones**: cada respuesta enlaza a la grabación y al minuto exacto; pregunta a todas o elige cuáles ([captura](docs/assets/screenshots/chat-global.png))                                                                                                                                                                                                                                                      | ✅        |
| 🔎  | **Búsqueda en todo** (⌘K): sin importar acentos, encuentra variantes de las palabras, resalta los momentos exactos y salta a ese minuto ([captura](docs/assets/screenshots/search.png))                                                                                                                                                                                                                                                | ✅        |
| ✅  | **Tareas y plazos**: todas las tareas de todas las grabaciones, por urgencia y por responsable ([captura](docs/assets/screenshots/tasks.png))                                                                                                                                                                                                                                                                                          | ✅        |
| 📅  | **Plazos en tu calendario**: añade cualquier plazo a Google, Apple u Outlook con un toque, o suscríbete una vez con un enlace privado y revocable y aparecerán solos (sin dar permisos a Google)                                                                                                                                                                                                                                       | ✅        |
| 📁  | **Archivo en Google Drive** (opcional, desactivado por defecto): cada grabación terminada va a `OpenNotetaker/AAAA-MM-DD – Título/` con el audio, una nota en Markdown y el PDF. Solo el permiso `drive.file`; nunca borra nada ([captura](docs/assets/screenshots/drive-archive.png))                                                                                                                                                 | ✅        |
| 🗓️  | **Google Calendar, solo cuando lo confirmas**: un toque en una tarea o plazo, revisas el evento y «Añadir». Va a su propio calendario «OpenNotetaker»; tus otros calendarios ni se tocan ([captura](docs/assets/screenshots/calendar-confirm.png))                                                                                                                                                                                     | ✅        |
| 💾  | **Copias nocturnas cifradas**: `pg_dump` cifrado con AES-256-GCM antes de tocar el disco, 14 diarias + 8 semanales, opcionalmente en tu Drive; restauración con un comando, probada en CI ([captura](docs/assets/screenshots/backups.png))                                                                                                                                                                                             | ✅        |
| 📱  | **PWA instalable** en iPhone y Android, en claro y oscuro según tu sistema                                                                                                                                                                                                                                                                                                                                                             | ✅ Hecho  |
| 🔐  | **Login con Google + lista de emails permitidos**, tokens cifrados, cabeceras estrictas, cero contenido en logs                                                                                                                                                                                                                                                                                                                        | ✅ Hecho  |
| 🛡️  | **Claves de API desde Ajustes, blindadas**: cifrado por sobre, solo escritura, solo admins con sesión reciente, auditoría inalterable, alertas push y CSP estricta ([SECURITY.md](SECURITY.md))                                                                                                                                                                                                                                        | ✅        |
| 💰  | **Registro de costes**: lo que te ha costado cada grabación                                                                                                                                                                                                                                                                                                                                                                            | ✅ Fase 1 |
| 📈  | **Panel de gasto**: tope mensual con marcador, gráficas diarias y mensuales, coste por hora de audio y por proveedor ([captura](docs/assets/screenshots/usage.png))                                                                                                                                                                                                                                                                    | ✅        |

## 📸 Capturas

<img src="docs/assets/demo.gif" alt="Demo: inicio, una grabación, Para ti, una pregunta, tareas y añadir una a Google Calendar con confirmación" width="100%">
<sub>De la grabación a tu calendario: resumen, «Para ti», una pregunta respondida con el minuto exacto y una tarea añadida a Google Calendar tras confirmarla</sub>

**Capturas reales** de la versión actual: la reunión de ejemplo es la que obtienes con `AI_PROVIDERS=fixtures` (sin claves de API). Los modos claro y oscuro siguen a tu sistema.

<img src="docs/assets/screenshots/recording-summary.png" alt="Vista de grabación: reproductor, resumen, puntos clave, decisiones y cifras">
<sub>Vista de grabación: reproductor con marcas de tiempo clicables en todas partes, resumen, puntos clave, decisiones y cifras clave</sub>

<table>
  <tr>
    <td width="50%"><img src="docs/assets/screenshots/recording-infographic.png" alt="Infographic generated from the analysis"></td>
    <td width="50%"><img src="docs/assets/screenshots/recording-tasks.png" alt="Tasks with owners, due dates, deadlines and commitments"></td>
  </tr>
  <tr>
    <td><sub><b>Infografía</b>: titular, cifras clave, lo más importante, siguientes pasos, temas y quién habló (dibujada desde JSON validado)</sub></td>
    <td><sub><b>Tareas</b>: responsable, fecha (vencida / próxima), plazos y quién prometió qué a quién. Márcalas como hechas</sub></td>
  </tr>
  <tr>
    <td><img src="docs/assets/screenshots/recording-insights.png" alt="Para ti: bloques a medida como un email de seguimiento listo para enviar"></td>
    <td><a href="docs/assets/examples/informe-ejemplo.pdf"><img src="docs/assets/screenshots/recording-mobile.png" alt="Grabación en el móvil" width="60%"></a></td>
  </tr>
  <tr>
    <td><sub><b>Para ti</b>: bloques elegidos para esta conversación (aquí: email de seguimiento listo para enviar, lo que pide el cliente, riesgos, citas clave)</sub></td>
    <td><sub><b>Móvil</b>, al estilo ChatGPT. Cada grabación se exporta también a un <a href="docs/assets/examples/informe-ejemplo.pdf">PDF con branding</a></sub></td>
  </tr>
  <tr>
    <td><img src="docs/assets/screenshots/recording-transcript.png" alt="Transcript with speakers and search"></td>
    <td><img src="docs/assets/screenshots/recording-analytics.png" alt="Talk time, turns, topics and sentiment"></td>
  </tr>
  <tr>
    <td><sub><b>Transcripción</b> por hablante y con buscador; pulsa cualquier frase para saltar a ese momento del audio</sub></td>
    <td><sub><b>Analíticas</b>: tiempo de habla e intervenciones por persona (calculado en local), temas y tono</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="64%"><img src="docs/assets/screenshots/home.png" alt="Home: upload composer and your recordings"></td>
    <td width="18%"><img src="docs/assets/screenshots/recording-mobile.png" alt="Recording on mobile"></td>
    <td width="18%"><img src="docs/assets/screenshots/home-mobile.png" alt="Home on mobile, light mode"></td>
  </tr>
  <tr>
    <td><sub>Inicio: suelta un audio en cualquier parte de la página y sigue su progreso en vivo</sub></td>
    <td colspan="2"><sub>Móvil / PWA instalada, en oscuro y en claro</sub></td>
  </tr>
</table>

### 🔌 Integraciones

<table>
  <tr>
    <td width="50%"><img src="docs/assets/screenshots/drive-archive.png" alt="Archivo en Google Drive"></td>
    <td width="50%"><img src="docs/assets/screenshots/calendar-confirm.png" alt="Confirmación antes de añadir una tarea a Google Calendar"></td>
  </tr>
  <tr>
    <td><sub><b>Google Drive</b>: archivo opcional de cada grabación (audio + Markdown + PDF), solo con el permiso <code>drive.file</code></sub></td>
    <td><sub><b>Google Calendar</b>: no se añade nada hasta que lo confirmas, evento a evento</sub></td>
  </tr>
  <tr>
    <td><img src="docs/assets/screenshots/backups.png" alt="Copias nocturnas cifradas"></td>
    <td><img src="docs/assets/screenshots/plaud-connect.png" alt="Conectar Plaud"></td>
  </tr>
  <tr>
    <td><sub><b>Copias de seguridad</b>: cifradas cada noche, con rotación y opcionalmente en tu Drive</sub></td>
    <td><sub><b>Plaud</b>: inicias sesión una vez y las grabaciones llegan solas</sub></td>
  </tr>
</table>

<details>
<summary><b>Pantalla de login</b></summary>
<br>
<img src="docs/assets/screenshots/login.png" alt="Login with Google">
</details>

### 💬 Chat sobre todas tus reuniones

<img src="docs/assets/screenshots/chat-global.png" alt="Chat sobre todas las reuniones con citas al minuto exacto">
<sub><b>Chat sobre todas tus reuniones</b>: cada respuesta enlaza a la grabación y al minuto exacto</sub>

## 🧭 Cómo funciona

```mermaid
flowchart LR
    subgraph IN["🎙️ Entrada de audio"]
        P["Grabadora Plaud<br/>→ nube de Plaud"]
        S["Atajo de iOS<br/>(compartir)"]
        U["Subida web<br/>(arrastrar y soltar)"]
    end

    subgraph SRV["🖥️ Tu servidor · docker compose"]
        W["Worker<br/>cola pg-boss · ffmpeg"]
        DB[("Postgres<br/>transcripciones · análisis · chats")]
        WEB["App web<br/>PWA con Next.js"]
    end

    subgraph AI["🤖 Tus claves de IA"]
        STT["Transcripción<br/>Mistral Voxtral"]
        LLM["Análisis y chat<br/>Claude"]
    end

    ST[("📁 Tu almacenamiento<br/>Drive · disco · S3")]

    P --> W
    S --> WEB
    U --> WEB
    WEB --> DB
    W <--> DB
    W --> STT
    W --> LLM
    W --> ST
    WEB --> YOU(("📱 Tú"))
```

Cada grabación recorre un **pipeline idempotente**: cualquier paso se puede reintentar sin pagar dos veces ni duplicar datos. Si se agota la cuota del proveedor, la grabación espera en `quota_blocked` y continúa sola cuando la cuota se renueva.

```mermaid
stateDiagram-v2
    direction LR
    [*] --> discovered
    discovered --> downloading
    downloading --> stored
    stored --> transcribing
    transcribing --> transcribed
    transcribed --> analyzing
    analyzing --> done
    done --> analyzing: nueva versión del prompt
    transcribing --> quota_blocked: 402 / cuota
    quota_blocked --> transcribing: se renueva la cuota
    analyzing --> failed: error fatal
    failed --> analyzing: reintentar
```

## 💶 ¿Cuánto cuesta?

OpenNotetaker es gratis. Solo pagas a los proveedores de IA que elijas, directamente y a precio de API. Estimación para **~10 horas de audio al mes**:

| Concepto                                                        | Coste                                                                                   |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Servidor                                                        | 0 € extra si ya tienes uno (2 vCPU y 2–4 GB sobran; no ejecuta IA en local por defecto) |
| Transcripción (Mistral Voxtral Small 3, 0,004 $/min ≈ 0,22 €/h) | ≈ 2,20 €, a menudo cubierto por el cupo mensual incluido de Mistral                     |
| Análisis y chat (Claude, ≈ 0,05–0,15 € por hora de audio)       | ≈ 1–3 €                                                                                 |
| **Total**                                                       | **≈ 1–3 € al mes**                                                                      |

Pon un tope de gasto en la consola de cada proveedor y OpenNotetaker nunca te dará un susto. El coste de cada grabación queda registrado en la app.

## 🚀 Empezar en 5 minutos

**Necesitas:** un servidor Linux (o tu ordenador) con Docker, un cliente OAuth de Google para el login y claves de API de [Mistral](https://console.mistral.ai) y [Anthropic](https://console.anthropic.com) (se añaden después en **Ajustes**, cifradas).

**Con un comando** (imágenes publicadas multiarquitectura, amd64 + arm64):

```bash
curl -fsSL https://raw.githubusercontent.com/rxberto/OpenNotetaker/main/install.sh -o install.sh
less install.sh            # es corto: léelo antes
bash install.sh --domain notas.example.com --emails tu@gmail.com
```

Genera el `.env` con secretos aleatorios (nunca sobrescribe el tuyo), descarga las imágenes y arranca.

**O desde el código:**

```bash
git clone https://github.com/rxberto/OpenNotetaker.git opennotetaker && cd opennotetaker
cp .env.example .env        # rellena los secretos (cada variable está explicada dentro)
docker compose up -d --build
```

Abre `http://localhost:3100` (o ponlo detrás de tu proxy inverso) y entra con Google. La base de datos se migra sola en el primer arranque.

> [!TIP]
> **Pruébalo antes de poner claves:** pon `AI_PROVIDERS=fixtures` en `.env`. Cada audio que subas devuelve una reunión de ejemplo, así ves el flujo completo gratis. Cambia a `live` cuando quieras.

📖 **Guía completa:** [docs/DEPLOY.md](docs/DEPLOY.md). Cubre el servidor, Google Cloud, Nginx/Caddy/Traefik, HTTPS, el Atajo de iOS, instalar la PWA, copias de seguridad y actualizaciones.

🖥️ **¿Sin dominio? ¿Compartes el VPS con otra app?** [docs/DEPLOY-VPS.md](docs/DEPLOY-VPS.md) es como lo despliega el autor: un VPS pequeño que ya tiene otra aplicación, Tailscale Funnel para HTTPS sin abrir puertos y una URL gratuita de Vercel delante (región UE). Coste extra: 0 €.

<details>
<summary><b>🔑 Generar los secretos</b></summary>

```bash
openssl rand -base64 32   # APP_ENCRYPTION_KEY (cifra los tokens OAuth en reposo)
openssl rand -base64 32   # AUTH_SECRET
openssl rand -hex 24      # POSTGRES_PASSWORD (ponla también dentro de DATABASE_URL)
```
</details>

## 🧳 Todo lo pones tú

OpenNotetaker es **solo el código**. No hay servicio alojado, ni cuentas con nosotros, ni claves compartidas.

- 🖥️ **Tu servidor**: cualquier VPS o servidor casero con Docker. Postgres nunca se expone fuera de Docker.
- 🗝️ **Tus claves**: Mistral y Anthropic te facturan a ti directamente. Cambia de proveedor gracias a interfaces limpias.
- 📁 **Tu almacenamiento**: tu Google Drive, disco local o S3.
- 🙈 **Cero telemetría**: tus grabaciones nunca pasan por la infraestructura de los mantenedores.

## 🔒 Privacidad y seguridad

- **Nunca hay contenido en los logs.** Solo IDs, duraciones, estados y costes. Además, los campos de contenido se tapan automáticamente.
- **Secretos cifrados en reposo** (AES-256-GCM). Login restringido a una lista de emails.
- **La salida del LLM nunca se pinta como HTML.** La infografía la dibujan componentes propios a partir de JSON validado.
- **Por defecto no se hace nada con efectos externos.** Crear eventos en Calendar o borrar audio de Plaud requiere tu confirmación explícita.
- Grabar a otras personas tiene implicaciones legales. Lee [docs/PRIVACY.md](docs/PRIVACY.md) (con notas sobre el RGPD).

¿Has encontrado una vulnerabilidad? Mira [SECURITY.md](SECURITY.md).

## 📍 Hoja de ruta

| Fase                         | Qué obtienes                                                                                                                                        | Estado        |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| **0 · Base**                 | Monorepo, esquema de BD, login con Google, cola de trabajos, Docker, CI, estructura de la app                                                       | ✅ Hecho      |
| **1 · Pipeline principal**   | Subida → transcripción → análisis → vista de grabación + infografía + costes                                                                        | ✅ Construida |
| **2 · Importación de Plaud** | Importación automática desde la nube de Plaud (Atajo de iOS como plan B)                                                                            | ✅ beta       |
| **3 · Chat y búsqueda**      | Chat por grabación y sobre todas las reuniones (o las que elijas), búsqueda de texto completo con ⌘K, citas                                         | ✅            |
| **4 · Integraciones**        | Archivo en Google Drive, Google Calendar (con confirmación), notificaciones push, copias nocturnas cifradas                                         | ✅            |
| **5 · Lanzamiento**          | Interfaz en inglés, instalador de un comando, imágenes en GHCR (amd64 + arm64), docs y demo                                                         | ✅            |
| **Más adelante**             | Whisper local (100 % offline), más proveedores (Groq, compatibles con OpenAI, Ollama), multiusuario, búsqueda semántica, exportar a Notion/Obsidian | 💡            |

Detalles: [docs/PLAN.md](docs/PLAN.md).

## 🛠️ Tecnología

| Capa             | Tecnología                                                                             |
| ---------------- | -------------------------------------------------------------------------------------- |
| Web              | Next.js 16 (App Router, RSC) · React 19 · Tailwind v4 · shadcn/ui · next-intl · PWA    |
| Auth             | Auth.js v5 (Google) + lista de emails permitidos                                       |
| Worker           | Node 22 · pg-boss (cola sobre Postgres, sin Redis) · ffmpeg                            |
| Datos            | Postgres 16 · Drizzle ORM · búsqueda de texto completo con `tsvector`                  |
| IA (por defecto) | Mistral Voxtral o ElevenLabs Scribe (voz a texto) · Anthropic Claude (análisis y chat) |
| Calidad          | TypeScript estricto · Zod en todos los bordes · Biome · Vitest · GitHub Actions        |

Arquitectura a fondo: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · Prompts y esquema de análisis: [docs/PROMPTS.md](docs/PROMPTS.md).

## 🧑‍💻 Desarrollo

```bash
corepack enable                 # pnpm
pnpm install
cp .env.example .env            # DATABASE_URL=postgres://ont:ont@localhost:5432/opennotetaker
pnpm db:up && pnpm db:migrate   # Postgres en Docker
pnpm dev                        # web en http://localhost:3000 + worker
pnpm lint && pnpm typecheck && pnpm test
```

Lee [CONTRIBUTING.md](CONTRIBUTING.md) y [CLAUDE.md](CLAUDE.md) (las reglas del proyecto). Buenas primeras contribuciones: nuevos proveedores de transcripción, traducciones, plantillas de análisis y guías de despliegue.

## ❓ Preguntas frecuentes

<details>
<summary><b>¿Necesito un Plaud?</b></summary>

No. Sirve cualquier archivo de audio: notas de voz del móvil, una exportación de Zoom o cualquier grabadora. Plaud está soportado porque mucha gente ya tiene uno y quiere seguir usándolo sin la suscripción.
</details>

<details>
<summary><b>¿Tiene relación con Plaud?</b></summary>

No. OpenNotetaker es un proyecto open source independiente, **sin relación con Plaud Inc., ni respaldado ni patrocinado por ella.** "Plaud" es una marca de su titular y solo se usa para describir la compatibilidad.
</details>

<details>
<summary><b>¿Puede funcionar 100 % offline?</b></summary>

Todavía no. Por defecto, la transcripción y el análisis usan APIs en la nube porque son baratas y precisas. Un proveedor local con Whisper y LLMs locales (Ollama) están en la hoja de ruta, y las interfaces de proveedor ya están preparadas.
</details>

<details>
<summary><b>¿Qué idiomas soporta?</b></summary>

La transcripción y el análisis funcionan en muchos idiomas (Voxtral y Claude son multilingües). La interfaz está en español e inglés (sigue al navegador o se elige en Ajustes). Las traducciones a otros idiomas son bienvenidas: basta con un archivo nuevo en `apps/web/messages/`.
</details>

<details>
<summary><b>¿Lo puede usar mi equipo?</b></summary>

Hoy está pensado para una persona (o unas pocas cuentas permitidas) por instancia. Los espacios de trabajo multiusuario están en la hoja de ruta.
</details>

## 📄 Licencia

[AGPL-3.0](LICENSE). Úsalo, modifícalo y alójalo libremente. Si ofreces una versión modificada como servicio en red, tienes que publicar tus cambios.

<div align="center">
<br>
<sub>Hecho en abierto. Si OpenNotetaker te ahorra una suscripción, déjale una ⭐</sub>
</div>
