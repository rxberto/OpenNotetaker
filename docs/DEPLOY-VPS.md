# Guía: OpenNotetaker en un VPS (compartido) con Vercel delante, sin dominio

Esta es la forma en que se despliega la instancia del propio autor: un VPS barato que **ya tiene otra
aplicación en producción**, sin dominio propio y sin abrir ningún puerto nuevo. Coste extra: **0 €**
(Tailscale y Vercel en sus planes gratuitos).

Si tienes dominio y un reverse proxy, la guía general es [DEPLOY.md](DEPLOY.md). Esta la complementa:
los pasos de Google Cloud, Plaud, copias de seguridad, etc. son los mismos y se enlazan desde aquí.

## Qué montamos

```mermaid
flowchart LR
    U["📱 Tu navegador / PWA"] -->|"HTTPS<br/>tu-proyecto.vercel.app"| V["Vercel (región UE)<br/>solo hace de proxy"]
    V -->|"HTTPS"| T["Tailscale Funnel<br/>maquina.tu-tailnet.ts.net"]
    T -->|"127.0.0.1:3100"| W["web (Docker)"]
    subgraph VPS ["Tu VPS"]
        T
        W --- K["worker"] --- D[("Postgres")]
        O["Tu otra app<br/>(80/443, intacta)"]
    end
    K -->|"cada 5 min"| P["☁️ Nube de Plaud"]
```

- **La web solo escucha en `127.0.0.1:3100`.** Nada de OpenNotetaker se expone directamente.
- **Tailscale Funnel** publica ese puerto con HTTPS en una URL `*.ts.net`, sin abrir puertos en el
  firewall ni tocar el proxy (80/443) de la otra aplicación.
- **Vercel** da la URL bonita y estable (`*.vercel.app`), con HTTPS, y reenvía todo al Funnel. No
  ejecuta código de OpenNotetaker: es un proyecto con un único `vercel.json`.
- **Aislamiento:** proyecto de Docker, red, volúmenes y Postgres propios. La otra app no se entera.

## 0. Requisitos

|                   |                                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ |
| VPS               | 2 vCPU, 4 GB de RAM, 40 GB de disco (p. ej. Hetzner CX22/CX23). Ubuntu o Debian con Docker y Compose v2            |
| Uso real          | ~220 MB de RAM en reposo, ~1,5 GB de imágenes, ~30 MB de disco por hora de audio                                   |
| Cuentas gratuitas | [Tailscale](https://tailscale.com), [Vercel](https://vercel.com), [Google Cloud](https://console.cloud.google.com) |
| Claves de IA      | Se añaden después, desde Ajustes (ver [DEPLOY.md §1](DEPLOY.md#1-proveedores-límites-de-gasto-antes-que-nada))     |

## 1. Instalar OpenNotetaker en su propia carpeta

```bash
sudo mkdir -p /opt/opennotetaker && sudo chown "$USER": /opt/opennotetaker
cd /opt
curl -fsSL https://raw.githubusercontent.com/rxberto/OpenNotetaker/main/install.sh -o install.sh
less install.sh                     # léelo antes: es corto
bash install.sh --dir /opt/opennotetaker --emails tu@email.com --no-start
```

El instalador descarga `docker-compose.yml` y `.env.example` de la última versión y crea un `.env`
(permisos 600) con secretos aleatorios. Guarda `APP_ENCRYPTION_KEY` en tu gestor de contraseñas: sin
ella no se pueden descifrar las claves ni restaurar copias.

`docker-compose.yml` ya publica la web solo en local (`127.0.0.1:${WEB_PORT:-3100}`). Si 3100 está
ocupado en tu VPS, cambia `WEB_PORT` en `.env`.

## 2. Que la otra aplicación tenga siempre prioridad

Crea `/opt/opennotetaker/docker-compose.override.yml` (Compose lo combina solo con el principal):

```yaml
# Con CPU disputada, la otra app (cpu_shares 1024 por defecto) recibe el doble.
# Si faltase RAM, el kernel sacrifica antes un proceso de OpenNotetaker.
services:
  web:
    cpu_shares: 512
    cpus: 1.0
    oom_score_adj: 500
  worker:
    cpu_shares: 512 # el compose base ya limita el worker a 1 CPU
    oom_score_adj: 500
  db:
    cpu_shares: 512
    cpus: 0.5
    oom_score_adj: 300
```

Sin disputa, OpenNotetaker usa la CPU libre sin trabas. Si la otra app limpia imágenes de Docker en
sus despliegues, comprueba que su filtro no incluya las de `ghcr.io/rxberto/opennotetaker-*`, y
vigila el disco libre (`df -h /`).

## 3. Tailscale Funnel: HTTPS sin abrir puertos

1. Instala Tailscale en el VPS siguiendo [su guía oficial](https://tailscale.com/kb/1031/install-linux)
   y conéctalo: `sudo tailscale up --hostname=opennotetaker`.
2. En el panel de Tailscale, activa **HTTPS certificates** (DNS) y permite **Funnel** para ese
   nodo (el propio comando del paso 3 te da el enlace si falta).
3. Publica el puerto local:

   ```bash
   sudo tailscale funnel --bg 3100
   tailscale funnel status     # → https://opennotetaker.<tu-tailnet>.ts.net (Funnel on)
   ```

`--bg` lo deja configurado de forma persistente (sobrevive a reinicios). Esa URL `*.ts.net` es tu
origen; no hace falta que la uses directamente.

## 4. Vercel: la URL pública (proxy en la UE)

Crea una carpeta **fuera del repo** (es configuración tuya, no del proyecto) con este `vercel.json`:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "regions": ["fra1"],
  "rewrites": [
    {
      "source": "/((?!favicon\\.ico$|favicon\\.svg$|privacidad\\.html$).*)",
      "destination": "https://opennotetaker.<tu-tailnet>.ts.net/$1"
    }
  ],
  "headers": [
    { "source": "/(.*)", "headers": [{ "key": "x-vercel-enable-rewrite-caching", "value": "0" }] }
  ]
}
```

- `regions: fra1` mantiene el proxy en Fráncfort (UE).
- Desactivar la caché de rewrites evita servir páginas de un usuario a otro.
- Las excepciones (`favicon.*`, `privacidad.html`) son archivos estáticos que pones junto al
  `vercel.json`. Google exige una página de privacidad pública para publicar la app de OAuth.

Despliega con `npx vercel deploy --prod` desde esa carpeta (o súbela a un repo privado e impórtalo en
Vercel). Elige un nombre de proyecto: tu URL será `https://<proyecto>.vercel.app`.

## 5. Configurar `.env` y Google

En `/opt/opennotetaker/.env`:

```bash
AUTH_URL=https://<proyecto>.vercel.app
ALLOWED_EMAILS=tu@email.com
ADMIN_EMAILS=tu@email.com
```

`AUTH_URL` es la URL pública: OpenNotetaker fija con ella las cabeceras de host reenviadas, así que
el inicio de sesión y las acciones del servidor funcionan aunque la petición pase por dos proxies.

En Google Cloud sigue [DEPLOY.md §3](DEPLOY.md#3-google-cloud-login-google-drive-y-google-calendar)
con estos valores:

- **Dominio autorizado:** `<proyecto>.vercel.app`. **Página principal** y **política de privacidad:**
  `https://<proyecto>.vercel.app` y `https://<proyecto>.vercel.app/privacidad.html`.
- **URIs de redirección:** `https://<proyecto>.vercel.app/api/auth/callback/google` y
  `https://<proyecto>.vercel.app/api/integrations/google/callback`.
- Copia el ID y el secreto del cliente en `.env` **escribiéndolos tú en el servidor** (no los pegues
  en chats ni en el repo).

## 6. Arrancar y comprobar

```bash
cd /opt/opennotetaker
docker compose pull && docker compose up -d --no-build
docker compose ps                                   # web, worker y db "Up"
curl -s https://<proyecto>.vercel.app/api/health    # {"status":"ok"}
```

Entra con Google, añade las claves de IA y un tope de gasto en **Ajustes**, conecta Plaud
([DEPLOY.md §7](DEPLOY.md#7-plaud-importación-automática)) e instala la PWA en el móvil
([§9](DEPLOY.md#9-instalar-la-pwa-en-el-iphone)). Comprueba también que tu otra aplicación sigue
respondiendo igual que antes.

## 7. Actualizar

```bash
cd /opt/opennotetaker
sed -i 's/^ONT_VERSION=.*/ONT_VERSION=0.1.5/' .env   # la versión nueva, mira las releases
docker compose pull && docker compose up -d --no-build
docker image prune      # solo después de comprobar que la versión nueva funciona
```

Solo se reinician `web` y `worker`; Postgres sigue en marcha y el worker aplica las migraciones al
arrancar.

## Límites conocidos de esta configuración

- **Peticiones grandes a través de Vercel.** El proxy de Vercel corta las peticiones grandes: en una
  prueba del 29-11-2026, 12 MB pasaron y 20 MB devolvieron un error 502, mientras que directamente
  contra el Funnel pasaron 30 MB sin problema. **La app web no se ve afectada** (desde la v0.1.6 sube
  el audio por partes de 8 MiB), ni la importación de Plaud (el worker descarga el audio, no pasa por
  Vercel). El **Atajo de iOS** sí envía el archivo en una sola petición: para audios largos, apúntalo
  a `https://opennotetaker.<tu-tailnet>.ts.net/api/ingest`. Usa tu token de ingesta, no la sesión,
  así que funciona con esa URL.
- **Vercel gratis** tiene cuotas de tráfico generosas para un uso personal, pero son de Vercel: revisa
  su plan si lo compartes con más gente.
- **La URL `*.ts.net`** es pública (es como funciona Funnel), pero solo entra quien esté en
  `ALLOWED_EMAILS`, y la ingesta exige token.
