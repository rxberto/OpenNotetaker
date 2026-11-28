<div align="center">

[English](README.md) · **Español**

<img src="docs/assets/hero-es.png" alt="OpenNotetaker: tus reuniones, transcritas, resumidas y con buscador, en tu propio servidor" width="100%">

<sub><i>La pantalla del banner es un concepto de diseño de la vista de grabación (fase 1). Más abajo tienes las <a href="#-capturas">capturas reales</a>.</i></sub>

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

[**Empezar**](#-empezar-en-5-minutos) · [**Funciones**](#-funciones) · [**Cómo funciona**](#-cómo-funciona) · [**Costes**](#-cuánto-cuesta) · [**Hoja de ruta**](#-hoja-de-ruta) · [**FAQ**](#-preguntas-frecuentes)

</div>

---

> [!IMPORTANT]
> **Estado: desarrollo temprano (fase 0 de 5 terminada ✅).** La base ya funciona: monorepo, base de datos, login con Google, cola de trabajos, imágenes Docker y la estructura de la app. **La subida de audio, la transcripción y el análisis llegan en la fase 1.** ⭐ Dale una estrella para seguir el progreso. Las contribuciones son bienvenidas.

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

|     | Función                                                                                                                 | Estado              |
| --- | ----------------------------------------------------------------------------------------------------------------------- | ------------------- |
| 🎙️  | **Cualquier fuente de audio**: subida web, Atajo de iOS (compartir desde la app de Plaud o Notas de voz), token de API  | Fase 1              |
| 📝  | **Transcripción con hablantes y marcas de tiempo** (Mistral Voxtral por defecto); los audios largos se trocean solos    | Fase 1              |
| 🧠  | **Análisis estructurado**: resumen, decisiones, tareas con responsable y fecha, plazos, compromisos, personas, importes | Fase 1              |
| 📊  | **Infografía y analíticas**: tiempo de habla por persona, temas, cifras clave (pintadas desde JSON, nunca HTML del LLM) | Fase 1              |
| 🔄  | **Importación automática desde la nube de Plaud**: grabas, sincronizas y listo                                          | Fase 2              |
| 💬  | **Chat por reunión y sobre todas las reuniones**, con citas `[mm:ss]` que saltan al audio                               | Fase 3              |
| 📁  | **Archivo en Google Drive**, plazos en Google Calendar (solo si lo confirmas), notificaciones push                      | Fase 4              |
| 📱  | **PWA instalable** en iPhone y Android, interfaz oscura inspirada en las apps de IA que ya usas                         | ✅ Estructura lista |
| 🔐  | **Login con Google + lista de emails permitidos**, tokens cifrados, cabeceras estrictas, cero contenido en logs         | ✅ Hecho            |
| 💰  | **Registro de costes**: lo que te ha costado cada grabación                                                             | Fase 1              |

## 📸 Capturas

**Capturas reales** de la versión actual (fase 0).

<table>
  <tr>
    <td width="72%"><img src="docs/assets/screenshots/home.png" alt="Inicio: barra lateral, saludo, barra de subida y tarjetas de sugerencia"></td>
    <td width="28%"><img src="docs/assets/screenshots/home-mobile.png" alt="Inicio en el móvil"></td>
  </tr>
  <tr>
    <td><sub>Inicio: barra lateral al estilo ChatGPT, saludo en tu zona horaria y barra de subida</sub></td>
    <td><sub>Móvil / PWA instalada</sub></td>
  </tr>
</table>

<details>
<summary><b>Pantalla de login</b></summary>
<br>
<img src="docs/assets/screenshots/login.png" alt="Login con Google">
</details>

### 🎨 Lo que viene: conceptos de diseño

> [!NOTE]
> Son **conceptos de diseño** de pantallas que todavía no existen, hechos con el mismo sistema de diseño. Se irán sustituyendo por capturas reales a medida que salga cada fase.

<table>
  <tr>
    <td width="50%"><img src="docs/assets/concepts/recording.png" alt="Concepto: vista de grabación con resumen, tareas, tiempo de habla y temas"></td>
    <td width="50%"><img src="docs/assets/concepts/chat.png" alt="Concepto: chat sobre todas las reuniones con citas"></td>
  </tr>
  <tr>
    <td><sub><b>Vista de grabación</b> (fase 1): reproductor, resumen, tareas con responsable y fecha, tiempo de habla y temas</sub></td>
    <td><sub><b>Chat sobre todas tus reuniones</b> (fase 3): "¿Qué le prometí a Laura en octubre?", respondido con citas</sub></td>
  </tr>
</table>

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

| Concepto                                                  | Coste                                                                                   |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Servidor                                                  | 0 € extra si ya tienes uno (2 vCPU y 2–4 GB sobran; no ejecuta IA en local por defecto) |
| Transcripción (Mistral Voxtral, ≈ 0,17 €/h)               | ≈ 1,70 €, a menudo cubierto por el cupo mensual incluido de Mistral                     |
| Análisis y chat (Claude, ≈ 0,05–0,15 € por hora de audio) | ≈ 1–3 €                                                                                 |
| **Total**                                                 | **≈ 1–3 € al mes**                                                                      |

Pon un tope de gasto en la consola de cada proveedor y OpenNotetaker nunca te dará un susto. El coste de cada grabación queda registrado en la app.

## 🚀 Empezar en 5 minutos

**Necesitas:** un servidor Linux (o tu ordenador) con Docker, una [clave de API de Mistral](https://console.mistral.ai), una [clave de API de Anthropic](https://console.anthropic.com) y un cliente OAuth de Google para el login.

```bash
git clone https://github.com/rxberto/OpenNotetaker.git opennotetaker && cd opennotetaker
cp .env.example .env        # rellena tus claves (cada variable está explicada dentro)
docker compose up -d --build
```

Abre `http://localhost:3100` (o ponlo detrás de tu proxy inverso) y entra con Google. La base de datos se migra sola en el primer arranque.

📖 **Guía completa:** [docs/DEPLOY.md](docs/DEPLOY.md). Cubre el servidor, Google Cloud, Nginx/Caddy/Traefik, HTTPS, el Atajo de iOS, instalar la PWA, copias de seguridad y actualizaciones.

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

| Fase                         | Qué obtienes                                                                                                                                        | Estado       |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| **0 · Base**                 | Monorepo, esquema de BD, login con Google, cola de trabajos, Docker, CI, estructura de la app                                                       | ✅ Hecho     |
| **1 · Pipeline principal**   | Subida → transcripción → análisis → vista de grabación + infografía + costes                                                                        | 🚧 Siguiente |
| **2 · Importación de Plaud** | Importación automática desde la nube de Plaud (Atajo de iOS como plan B)                                                                            | ⏳           |
| **3 · Chat y búsqueda**      | Chat por grabación y sobre todas las reuniones, búsqueda de texto completo, citas                                                                   | ⏳           |
| **4 · Integraciones**        | Archivo en Google Drive, Calendar, notificaciones push, Telegram, copias nocturnas                                                                  | ⏳           |
| **5 · Lanzamiento**          | Interfaz en inglés, instalador, imágenes en GHCR (amd64 + arm64), docs y demo                                                                       | ⏳           |
| **Más adelante**             | Whisper local (100 % offline), más proveedores (Groq, compatibles con OpenAI, Ollama), multiusuario, búsqueda semántica, exportar a Notion/Obsidian | 💡           |

Detalles: [docs/PLAN.md](docs/PLAN.md).

## 🛠️ Tecnología

| Capa             | Tecnología                                                                          |
| ---------------- | ----------------------------------------------------------------------------------- |
| Web              | Next.js 16 (App Router, RSC) · React 19 · Tailwind v4 · shadcn/ui · next-intl · PWA |
| Auth             | Auth.js v5 (Google) + lista de emails permitidos                                    |
| Worker           | Node 22 · pg-boss (cola sobre Postgres, sin Redis) · ffmpeg                         |
| Datos            | Postgres 16 · Drizzle ORM · búsqueda de texto completo con `tsvector`               |
| IA (por defecto) | Mistral Voxtral (voz a texto) · Anthropic Claude (análisis y chat)                  |
| Calidad          | TypeScript estricto · Zod en todos los bordes · Biome · Vitest · GitHub Actions     |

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

La transcripción y el análisis funcionan en muchos idiomas (Voxtral y Claude son multilingües). La interfaz está hoy en español y el inglés llega en la fase 5. Las traducciones son bienvenidas.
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
