# Privacidad y protección de datos

> Esto no es asesoramiento legal. Es una guía práctica para usar OpenNotetaker de forma responsable, sobre todo en la UE (RGPD).

## Qué hace OpenNotetaker con los datos

| Dato                           | Dónde vive                                         | Quién lo procesa                                                           |
| ------------------------------ | -------------------------------------------------- | -------------------------------------------------------------------------- |
| Audio original                 | Tu almacenamiento (Google Drive, disco local o S3) | Proveedor de transcripción (Mistral por defecto), solo durante la petición |
| Transcripción, análisis, chats | Tu Postgres, en tu servidor                        | Proveedor del LLM (Anthropic por defecto), al analizar o chatear           |
| Tokens de OAuth                | Tu Postgres, cifrados con AES-256-GCM              | Nadie más                                                                  |
| Tu huella de voz (opcional)    | Tu Postgres, cifrada (contexto `voice:<usuario>`)  | Nadie más: se calcula y se usa solo en tu servidor                         |
| Telemetría                     | **No existe**                                      | —                                                                          |

OpenNotetaker no tiene servidores propios: el proyecto open source no recibe ningún dato tuyo.

## Antes de grabar a otras personas

- **Avisa siempre y pide consentimiento.** Grabar una conversación en la que participas es legal en España, pero difundirla o tratar los datos de otros sin base legal no lo es. En un uso profesional, informa al principio de la reunión: "Voy a grabar para tomar notas; la grabación no se comparte".
- **Uso profesional = tratamiento de datos.** Si grabas reuniones con clientes, tu empresa es responsable del tratamiento: inclúyelo en el registro de actividades de tratamiento y en tu información de privacidad.
- **Encargados del tratamiento:** Mistral y Anthropic procesan datos por cuenta tuya. Revisa y acepta sus acuerdos de tratamiento de datos (DPA) y confirma que no usan los datos de la API para entrenar modelos. No uses planes gratuitos cuyas condiciones permitan entrenar con tus peticiones (por ejemplo, el plan Experiment de Mistral) para grabaciones reales.
- **Transferencias internacionales:** Anthropic procesa fuera de la UE. Revisa las cláusulas contractuales tipo de su DPA. Si necesitas que todo se quede en la UE, configura proveedores europeos o locales (en la hoja de ruta).
- **Profesiones con secreto profesional** (abogacía, sanidad…): valora el proveedor local u offline y la retención mínima antes de grabar a clientes.

## Reconocer tu voz (opcional) y lo que no hacemos

- **Solo tu voz y solo si lo pides:** al marcar «Este soy yo: recordar mi voz» das tu consentimiento explícito (RGPD art. 9) para crear tu huella de voz a partir de esa grabación. Se calcula **en tu servidor** con un modelo abierto (WeSpeaker ResNet34, Apache-2.0), sin servicios externos ni coste, se guarda cifrada y sirve para poner tu nombre en las grabaciones nuevas. La borras en Ajustes → Perfil; el consentimiento y el borrado quedan en el registro de auditoría.
- **Nunca se crea la huella de otras personas.** Para identificar tu voz se compara cada hablante de la grabación con la tuya sin guardar nada de ellos. A los demás se les nombra por el contexto o a mano.
- **Sin reconocimiento de emociones.** OpenNotetaker no infiere emociones de la voz ni de la cara: el Reglamento de IA de la UE (art. 5.1.f) lo prohíbe en el trabajo y la educación, ser open source no lo exime (art. 2.12) y analizar la voz de terceros exige su consentimiento (RGPD art. 9). El «tono de la conversación» describe lo que se dice (acuerdo, fricción, avance), nunca el estado de ánimo de las personas.

## Compartir una grabación (opcional)

- **Nada se comparte por defecto.** El propietario abre "Compartir" en una grabación y elige: personas por email, acceso general ("Restringido" o "Cualquiera con el enlace") y qué partes se ven (resumen, informe, tareas, infografía, transcripción y audio). El **audio va desmarcado** porque contiene las voces de quienes hablan: compártelo solo si están de acuerdo.
- **Las personas añadidas no crean cuenta.** Entran con Google solo para confirmar su email; no se les crea usuario y no ven nada más de la aplicación (solo "Compartido conmigo").
- **El enlace no se guarda.** Es un HMAC de un valor aleatorio con una clave derivada de `APP_ENCRYPTION_KEY`; la base de datos solo tiene su SHA-256. "Crear un enlace nuevo" invalida el anterior al momento, y "Dejar de compartir" borra el enlace, las personas y el registro de visitas. Rotar `APP_ENCRYPTION_KEY` cambia todos los enlaces.
- **Registro de visitas (quién lo ha visto).** Se guarda la fecha y el email de quien entró con Google. A los anónimos se les cuenta **sin cookies y sin guardar su IP**: un hash con clave (derivada de `APP_ENCRYPTION_KEY`) del día, la grabación, la IP y el navegador, que no se puede revertir y cambia cada día; por eso el número de visitantes anónimos es aproximado. Las recargas en 30 minutos no cuentan y las visitas del propietario tampoco. Solo lo ve el propietario.
- **Siempre visible en la página compartida** (como el nombre de un archivo en Drive): título, tipo, fecha, duración, número de hablantes y el nombre de quien comparte. Todo lo demás solo si está marcado; los bloques "Para ti", el clima, las notas de tono y los roles que adivinó la IA nunca se comparten. Lo no marcado no sale del servidor (no basta con ocultar la pestaña).
- **Caducidad y control.** Cada enlace puede caducar a 1, 7 o 30 días; caducado, nadie salvo el propietario lo abre (tampoco el audio) y la página no muestra ni el título. En Ajustes → Compartir tienes todo lo que compartes, con quién y cuántas veces se ha abierto, y puedes dejar de compartir una grabación o todas a la vez.
- **Límites por visitante** en el audio y en el registro de visitas, para que nadie agote el acceso de los demás ni llene el registro.
- Las páginas compartidas son de solo lectura, sin chat (no gastan tu dinero), no se indexan (`noindex`, sin `Referer`) y responden 404 a cualquier enlace desconocido. Cada cambio queda en el registro de auditoría (`share.*`).
- **Google OAuth en modo "Testing":** solo pueden entrar los usuarios de prueba de tu proyecto de Google. Para compartir con personas concretas, publica la app de OAuth o añádelas como usuarios de prueba; "Cualquiera con el enlace" no necesita nada de esto.

## Retención y derechos

- Ajustes → Retención: borrado automático del audio tras N días, conservando el texto (desactivado por defecto).
- Borrar una grabación elimina en cascada el audio, la transcripción, el análisis y los chats asociados, y manda su carpeta de Google Drive a la papelera de Drive (recuperable 30 días; vacíala tú si quieres que desaparezca antes).
- **Editar grabación → Quitar tramo o Recortar** (menú «…» de la grabación): para cuando alguien sale de la sala o se habla de algo privado. El tramo se borra del archivo de audio (se vuelve a codificar sin él y el archivo anterior se elimina) y de la transcripción (cualquier frase que lo toque desaparece entera). También se borran el análisis (se rehace sin ese tramo), el chat de la grabación, las transcripciones de otros proveedores y los destacados de ese tramo. Queda una entrada en el registro de auditoría con la duración quitada, nunca con el contenido. No se puede deshacer. Fuera de la app: el original en Plaud no cambia; la copia archivada en Drive se sustituye por la nueva (los archivos anteriores van a la papelera de Drive); las copias de seguridad cifradas lo conservan hasta que rotan (14 días diarias, 8 semanas semanales).
- **Editar grabación → Separar**: el tramo pasa a una grabación nueva tuya (con su audio, transcripción, fotos y destacados). Si se mueve, en la original desaparece igual que al quitar un tramo.
- **Fotos**: se guardan sin metadatos (ni ubicación GPS ni modelo del teléfono) y solo las ve quien grabó. Para explicarlas se envían a la IA la foto y unos minutos de transcripción de ese momento; la IA tiene instrucciones de no identificar ni describir a personas por su aspecto. Borrarlas elimina el archivo.
- **Conector para Claude**: con un token que creas tú, Claude puede LEER tus grabaciones (resúmenes, tareas, informes y transcripciones) cuando se lo pides. Lo que Claude lee pasa a tu conversación con Claude y se rige por las condiciones de tu cuenta de Claude. Revocar el token corta el acceso al momento.
- **Destacados**: los ve solo quien grabó (no se comparten). Crear uno envía a la IA unos 4 minutos de transcripción alrededor del momento marcado, igual que el chat.
- Exportación completa de tus datos en JSON y Markdown (fase 4).

## Seguridad operativa

- Mantén el servidor actualizado y Postgres sin exponer a internet.
- Rota las claves de API si sospechas una filtración.
- Las copias de seguridad en Drive contienen transcripciones: protege tu cuenta de Google con verificación en dos pasos.
