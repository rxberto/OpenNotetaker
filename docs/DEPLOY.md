# Despliegue

Guía pensada para un VPS que **ya tiene otra aplicación** (por ejemplo, un Hetzner CX23 con 2 vCPU, 4 GB y 40 GB). OpenNotetaker corre en su propio stack de Docker, aislado y con límites de recursos.

> **¿Sin dominio o con el VPS compartido con otra app?** Mira [DEPLOY-VPS.md](DEPLOY-VPS.md): Tailscale Funnel + Vercel delante, sin abrir puertos.

## 0. Requisitos

- Ubuntu 22.04/24.04 con Docker Engine y el plugin Compose v2.
- Un subdominio apuntando a la IP del VPS (por ejemplo, `notes.tudominio.com`). Sin dominio, puedes usar `TU_IP.sslip.io` con Let's Encrypt.
- Claves y credenciales:
  - **Mistral:** en el panel de administración → Claves API. Crea una clave solo para OpenNotetaker.
  - **Anthropic:** en la consola de Anthropic → API Keys.
  - **Google Cloud:** cliente OAuth (ver el paso 3).

## 1. Proveedores: límites de gasto (antes que nada)

**Mistral** (`admin.mistral.ai`):

- El plan incluye un cupo mensual compartido entre Studio, la API y Vibe, que se gasta antes que nada.
- Para gastar por encima del cupo hace falta tener activado el pago por uso **y** saldo de créditos positivo. Sin créditos, las peticiones fallan con el error 402 y OpenNotetaker deja la grabación en `quota_blocked`.
- Activa el "Tope mensual de gasto adicional": 0 € si solo quieres usar el cupo, o 3–5 € si quieres margen.
- En Privacidad, confirma que los datos de la API no se usan para entrenar modelos.

**Anthropic:** pon un límite de gasto mensual para la organización o el espacio de trabajo en la consola.

**Gasto real de Claude (opcional):** en la Consola de Claude → Ajustes → Claves de administración, crea una clave de administración (`sk-ant-admin…`; hace falta ser administrador de la organización) y pégala en Ajustes → Proveedores → «Gasto real». OpenNotetaker solo la usa para **leer** lo que Anthropic factura por la clave de API de OpenNotetaker (la reconoce por sus 4 últimos caracteres; el gasto de otras claves de tu organización no se mezcla). Sin ella, el gasto de Claude se calcula con los tokens que Anthropic factura en cada respuesta × su tarifa oficial.

## 2. Preparar el servidor

**Opción rápida: instalador** (usa las imágenes publicadas en GHCR, sin compilar nada):

```bash
curl -fsSL https://raw.githubusercontent.com/rxberto/OpenNotetaker/main/install.sh -o install.sh
less install.sh   # léelo antes de ejecutarlo: es corto
bash install.sh --dir /opt/opennotetaker --domain notes.tudominio.com --emails tu@gmail.com
```

El instalador:

1. comprueba Docker, Compose v2 y openssl;
2. descarga `docker-compose.yml` y `.env.example` de la última versión publicada;
3. genera el `.env` con secretos aleatorios (permisos 600). **Nunca sobrescribe uno existente**;
4. descarga las imágenes y arranca.

No pide claves de IA: se añaden después en **Ajustes → Proveedores de IA**, donde se guardan cifradas. Opciones: `--version vX.Y.Z`, `--no-start` y `--yes` (sin preguntas). Después sigue con los pasos 3 (Google) y 5 (reverse proxy).

**Opción manual: desde el código** (para desarrollar o compilar en tu servidor):

```bash
sudo mkdir -p /opt/opennotetaker && sudo chown $USER /opt/opennotetaker && cd /opt/opennotetaker
git clone https://github.com/rxberto/OpenNotetaker.git .
cp .env.example .env
openssl rand -base64 32   # → APP_ENCRYPTION_KEY
openssl rand -base64 32   # → AUTH_SECRET
openssl rand -hex 24      # → POSTGRES_PASSWORD (ponla también dentro de DATABASE_URL)
nano .env
```

Cortafuegos (si no está ya configurado):

```bash
sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw enable
```

## 3. Google Cloud (login, Google Drive y Google Calendar)

El inicio de sesión solo pide `openid`, `email` y `profile`. Google Drive y Google Calendar son **opcionales** y se conectan aparte, desde **Ajustes**, cada uno con su consentimiento: si no los conectas, OpenNotetaker nunca pide esos permisos.

1. En Google Cloud Console, crea un proyecto `opennotetaker`.
2. **APIs y servicios → Biblioteca:** habilita **Google Drive API** (archivo y copias en Drive) y/o **Google Calendar API** (añadir tareas y plazos).
3. **Google Auth Platform → Público (pantalla de consentimiento):** tipo **External**.
   - **Acceso a datos (scopes):** `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`, `https://www.googleapis.com/auth/drive.file` y `https://www.googleapis.com/auth/calendar.app.created`.
   - **Publica la app («In production»).** Mientras esté en _Testing_, Google hace caducar a los **7 días** el permiso de los usuarios de prueba, y con él el refresh token. Drive dejaría de funcionar cada semana y la app te pediría «Reconectar». La excepción son las apps que solo piden nombre, email y perfil, que no es el caso con Drive. Fuente: [OAuth 2.0 → Refresh token expiration](https://developers.google.com/identity/protocols/oauth2#expiration) y [Manage App Audience](https://support.google.com/cloud/answer/15549945).
   - `drive.file` es un scope **no sensible** ([Drive API scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)): Google no muestra la pantalla de «app no verificada» por él y no exige la verificación de scopes sensibles ni el límite de 100 usuarios.
   - `calendar.app.created` permite crear calendarios secundarios y gestionar los eventos **de esos calendarios** ([Calendar API scopes](https://developers.google.com/workspace/calendar/api/auth)). OpenNotetaker crea uno, «OpenNotetaker», y no ve ni toca tus otros calendarios. **VERIFICAR:** la documentación oficial no indica si este scope es no sensible o sensible. Compruébalo en la consola, en _Acceso a datos_, donde los sensibles llevan la marca «sensitive». Si fuera sensible y la app no está verificada, Google mostrará la pantalla de «app no verificada»; para uso personal se puede continuar desde «Configuración avanzada».
   - **VERIFICAR:** la página de Drive dice que los scopes no sensibles «solo requieren la verificación básica». No he podido confirmar si una app personal en producción que solo usa scopes no sensibles necesita enviarla. En la práctica, sin verificar, Google muestra el nombre del proyecto en vez del de la marca.
4. **Clientes → Crear cliente → Aplicación web.** Añade los dos URIs de redirección autorizados:
   - `https://notes.tudominio.com/api/auth/callback/google` (inicio de sesión)
   - `https://notes.tudominio.com/api/integrations/google/callback` (conectar Drive o Calendar)
5. Copia el ID y el secreto en `.env` (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, o `GOOGLE_CLIENT_SECRET_FILE` con un secreto de Docker). El worker también los usa, para renovar el token de Drive.

Con `drive.file`, OpenNotetaker solo ve los archivos que crea él mismo (en la carpeta `OpenNotetaker/`), nunca el resto de tu Drive. En Calendar **nunca se crea nada automáticamente**: cada tarea o plazo se añade solo cuando lo confirmas en el diálogo «¿Añadir a Google Calendar?». Si lo añades otra vez, se actualiza el mismo evento. El refresh token se guarda cifrado (AES-256-GCM, ligado a tu usuario). Al desconectar se borra y se revoca en Google; lo que ya está en tu Drive se queda allí.

## 4. Docker Compose

El repo incluye `docker-compose.yml` con tres servicios:

| Servicio | Qué hace                                                                                | Límite de memoria |
| -------- | --------------------------------------------------------------------------------------- | ----------------- |
| `db`     | Postgres 16. Solo en la red interna de Docker, nunca publicado                          | 512 MB            |
| `worker` | Pipeline y cola (pg-boss). **Aplica las migraciones al arrancar**                       | 768 MB, 1 CPU     |
| `web`    | PWA + API. Escucha en `127.0.0.1:${WEB_PORT:-3100}`, solo accesible desde el propio VPS | 512 MB            |

El audio subido se guarda en el volumen `audio` (montado en `/data` en `web` y `worker`). Inclúyelo en tus copias de seguridad.

Variables de IA útiles (todas en `.env.example`): `TRANSCRIPTION_PROVIDER` (`mistral` o `elevenlabs`, con `ELEVENLABS_API_KEY`), `MISTRAL_TRANSCRIBE_MODEL` (por defecto `voxtral-small-transcribe-3`), `ANTHROPIC_ANALYSIS_MODEL` (por defecto `claude-sonnet-5-5`), `USD_TO_EUR` (tipo de cambio para el registro de costes) y `AI_PROVIDERS=fixtures` para probar la instalación sin gastar: cada audio devuelve una reunión de ejemplo.

Las copias de seguridad las hace el propio worker (paso 10), en el volumen `backups`.

Los límites suman unos 1,8 GB como máximo, así que a tu otra app le quedan más de 2 GB.

## 5. Reverse proxy (elige el que ya tengas)

**Nginx:**

```nginx
server {
  server_name notes.tudominio.com;
  client_max_body_size 500M;
  location / {
    proxy_pass http://127.0.0.1:3100;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_buffering off;           # streaming del chat
    proxy_read_timeout 300s;
  }
}
```
Después: `sudo certbot --nginx -d notes.tudominio.com`.

**Caddy:**

```caddy
notes.tudominio.com {
  request_body { max_size 500MB }
  reverse_proxy 127.0.0.1:3100
}
```

**Traefik:** con un `docker-compose.override.yml`, quita `ports` del servicio `web`, únelo a la red de Traefik y añade etiquetas:

```yaml
labels:
  - traefik.enable=true
  - traefik.http.routers.ont.rule=Host(`notes.tudominio.com`)
  - traefik.http.routers.ont.tls.certresolver=letsencrypt
  - traefik.http.services.ont.loadbalancer.server.port=3000
```

**Sin proxy previo:** el perfil con un Caddy incluido (`docker compose --profile caddy up -d`) llega en la fase 5. Mientras tanto, instala Caddy en el host con la configuración de arriba.

## 6. Arrancar

```bash
docker compose up -d --build   # construye las imágenes desde el código
docker compose logs -f worker  # debe mostrar "migrations applied" y "worker ready"
```

Con imágenes publicadas (instalador): `docker compose pull && docker compose up -d --no-build`. Las imágenes son multi-arquitectura (amd64 y arm64, sirven en una Raspberry Pi 4/5 o un VPS ARM) y llevan atestación de procedencia: `gh attestation verify oci://ghcr.io/rxberto/opennotetaker-web:<versión> --owner rxberto`.

Abre `https://notes.tudominio.com` y entra con Google. Después, en **Ajustes**: proveedores de IA (solo administradores), Plaud, Google Drive y Google Calendar.

## 7. Plaud: importación automática

1. Comprueba que `AUTH_URL` es la dirección pública https de tu instancia: Plaud devuelve el navegador a `AUTH_URL/api/integrations/plaud/callback`.
2. En OpenNotetaker: Ajustes → Plaud → elige qué importar al conectar (solo lo nuevo, recomendado, o los últimos 7/30 días) → **Conectar Plaud**.
3. Inicia sesión en la página de Plaud y acepta. Al volver verás «Conectado».
4. En la app de Plaud, deja activada la sincronización con la nube. A partir de ahí, cada grabación nueva llega sola: el worker mira cada `PLAUD_POLL_MINUTES` (5 por defecto), la descarga, la procesa y te manda el aviso push.

Si la sesión caduca verás «Reconecta» (y te llega un aviso). Nada se borra de tu nube de Plaud. Si Plaud cambia su acceso, el Atajo de iOS de abajo sigue funcionando como plan B.

## 8. Atajo de iOS (subida desde la app de Plaud o desde Notas de voz)

1. En OpenNotetaker: Ajustes → Tokens de ingesta → crea un token y cópialo.
2. En Atajos, crea uno nuevo que aparezca en la hoja de compartir y acepte archivos.
3. Añade la acción "Obtener contenido de URL":
   - URL: `https://notes.tudominio.com/api/ingest`
   - Método: POST · Cuerpo: formulario → campo `file` = entrada del atajo
   - Cabecera: `Authorization: Bearer <token>`
4. Desde la app de Plaud: Compartir → Exportar audio → elige tu atajo.

Para probarlo desde la terminal: `curl -H "Authorization: Bearer ont_…" -F file=@reunion.m4a https://notes.tudominio.com/api/ingest`. El límite por defecto es de 30 subidas por hora y token (`INGEST_RATE_LIMIT_PER_HOUR`).

## 9. Instalar la PWA en el iPhone

Abre la web en Safari → Compartir → Añadir a pantalla de inicio. Abre la app desde el icono y acepta las notificaciones; en iOS solo funcionan con la PWA instalada.

## 10. Copias de seguridad y restauración

**Qué se hace solo:** cada noche (`BACKUP_CRON`, por defecto `30 3 * * *` en `DEFAULT_TIMEZONE`) el worker:

1. ejecuta `pg_dump --format=custom`;
2. lo **cifra en streaming** antes de escribirlo en disco (AES-256-GCM);
3. guarda `opennotetaker-AAAA-MM-DD.dump.enc` en el volumen `backups`, que solo monta el worker;
4. aplica la rotación: **14 diarias + 8 semanales** (la más reciente de cada una de las últimas 8 semanas).

Si en **Ajustes → Copias de seguridad** (solo administradores) activas «Subir también a mi Google Drive», cada copia se sube además a `OpenNotetaker/Copias de seguridad/`. Las que salen de la rotación se mueven a la **papelera** de Drive (recuperables 30 días), nunca se borran definitivamente. Si una copia falla, los administradores reciben un push. `BACKUP_CRON=off` las desactiva.

**Clave de cifrado:** por defecto se deriva de `APP_ENCRYPTION_KEY` con HKDF-SHA256, con una sal aleatoria por archivo y una etiqueta propia («opennotetaker:backup:v1»).

- **Por qué:** una copia no sirve sin `APP_ENCRYPTION_KEY` (todas las API keys y tokens de dentro van sellados con ella). Así hay un único secreto que custodiar, y aun así la clave de las copias nunca es la que sella los secretos.
- **`BACKUP_ENCRYPTION_KEY` (opcional):** úsala si rotas la clave maestra a menudo o si quieres entregar las copias a alguien que no deba tener la clave de la app.
- **Guarda la clave fuera del servidor** (en un gestor de contraseñas). Sin ella, las copias son ilegibles. Si rotas la clave maestra, conserva la anterior para abrir las copias antiguas.

**Copia manual:** botón «Hacer copia ahora» en Ajustes, o:

```bash
docker compose exec worker node --import tsx src/backup/cli.ts backup
```

**Restaurar** (sustituye los datos actuales):

```bash
# 1. Para la web y el worker (la base de datos sigue en marcha)
docker compose stop web worker
# 2. Si la copia viene de Drive, descárgala y ponla en la carpeta actual. Luego:
docker compose run --rm -v "$PWD:/restore:ro" worker \
  node --import tsx src/backup/cli.ts restore /restore/opennotetaker-AAAA-MM-DD.dump.enc --yes
#    (o, si está en el volumen del servidor: ... restore /backups/opennotetaker-AAAA-MM-DD.dump.enc --yes)
# 3. Arranca de nuevo
docker compose up -d
```
La restauración descifra a un archivo temporal y solo lo usa si la etiqueta de autenticación cuadra: una copia corrupta, manipulada o con otra clave se rechaza antes de tocar la base de datos. Después ejecuta `pg_restore --clean --if-exists --single-transaction`, así que o se restaura todo o nada.

**Probar una copia sin tocar producción:**

```bash
docker compose exec db createdb -U ont prueba_restore
docker compose exec worker node --import tsx src/backup/cli.ts restore \
  /backups/opennotetaker-AAAA-MM-DD.dump.enc --target-db prueba_restore
docker compose exec db dropdb -U ont prueba_restore
```
El e2e de CI hace exactamente esto en cada push. **Descifrar sin restaurar:** `... src/backup/cli.ts decrypt <archivo.enc> <salida.dump>`.

- Prueba una restauración al menos una vez después del primer despliegue.
- Copia también, de vez en cuando, el volumen `audio` (los audios no van en el dump) o activa el archivo en Drive.

## 11. Actualizar

Con imágenes publicadas: cambia `ONT_VERSION` en `.env` a la versión nueva (mira las [releases](https://github.com/rxberto/OpenNotetaker/releases)) y:

```bash
cd /opt/opennotetaker && docker compose pull && docker compose up -d --no-build
```
Desde el código:

```bash
cd /opt/opennotetaker && git pull
docker compose up -d --build   # el worker aplica las migraciones nuevas al arrancar
```
Fija `ONT_VERSION` a una versión concreta en producción. Usar `latest` solo te lo recomiendo para pruebas.

## 12. Problemas habituales

- **Detrás de varios proxies o de un túnel** (p. ej. Vercel → Tailscale Funnel → servidor; Cloudflare Tunnel): el último salto reescribe `X-Forwarded-Host`. Pon en `AUTH_URL` la dirección pública **canónica**. La app fija con ella el host reenviado, así que las acciones del servidor solo se aceptan desde esa dirección (protección CSRF intacta).

| Síntoma                                | Causa probable                                                                                   |
| -------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Grabaciones en `quota_blocked`         | Cupo de Mistral agotado y sin créditos → espera al día 1 o añade créditos                        |
| Drive deja de subir a los 7 días       | Pantalla de consentimiento de OAuth en modo _Testing_ → pásala a _In production_                 |
| Error 413 al subir                     | `client_max_body_size` o `max_size` del proxy, o `MAX_UPLOAD_MB`                                 |
| Grabación en `failed` "not configured" | Falta `MISTRAL_API_KEY` o `ANTHROPIC_API_KEY` en `.env`; reinicia el worker y pulsa "Reintentar" |
| Error 415 al subir                     | El archivo no tiene audio que ffprobe reconozca                                                  |
| El chat se corta                       | Falta `proxy_buffering off` o el timeout del proxy es corto                                      |
| La otra app va lenta                   | Revisa `docker stats`; baja `cpus` del worker                                                    |
