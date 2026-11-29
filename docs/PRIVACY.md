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

## Retención y derechos

- Ajustes → Retención: borrado automático del audio tras N días, conservando el texto (desactivado por defecto).
- Borrar una grabación elimina en cascada el audio, la transcripción, el análisis, los chats asociados y los archivos exportados en Drive.
- Exportación completa de tus datos en JSON y Markdown (fase 4).

## Seguridad operativa

- Mantén el servidor actualizado y Postgres sin exponer a internet.
- Rota las claves de API si sospechas una filtración.
- Las copias de seguridad en Drive contienen transcripciones: protege tu cuenta de Google con verificación en dos pasos.
