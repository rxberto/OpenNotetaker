# Prompts y esquema de análisis

Los prompts viven en `packages/prompts` y tienen versión (`analysis.v1`, `chat.v1`). Si cambias un prompt, sube la versión: así se puede volver a analizar una grabación sin pisar el análisis anterior.

## Esquema `AnalysisV1` (Zod)

> Implementado en `packages/prompts/src/analysis-v1.ts`. Diferencia con lo de abajo: los límites de **longitud de texto** (`max(80)`, `max(400)`…) se piden en el prompt pero no se validan, para que una frase un poco larga no haga fallar un análisis ya pagado. Los límites de tamaño de las listas sí se validan.

```ts
const AnalysisV1 = z.object({
  title: z.string().max(80), // título corto y descriptivo
  language: z.string(), // "es", "en"…
  meeting_type: z.enum(["meeting", "call", "interview", "class", "consultation", "note", "other"]),
  summary: z.object({
    tldr: z.string().max(400), // 2–3 frases
    bullets: z.array(z.string()).max(10),
  }),
  speaker_map: z.array(
    z.object({
      label: z.string(), // "S1"
      suggested_name: z.string().nullable(), // solo si se deduce claramente
      role: z.string().nullable(), // "cliente", "yo", "proveedor"…
      confidence: z.number().min(0).max(1),
    }),
  ),
  topics: z
    .array(
      z.object({
        name: z.string(),
        start: z.number(),
        end: z.number(), // segundos
        summary: z.string().max(300),
      }),
    )
    .max(12),
  decisions: z.array(z.object({ text: z.string(), t: z.number().nullable() })),
  action_items: z.array(
    z.object({
      text: z.string(),
      owner: z.string().nullable(), // "yo" | nombre | null
      due: z.string().nullable(), // ISO 8601 si es explícito; null si no
      due_text: z.string().nullable(), // literal: "el viernes", "antes de fin de mes"
      t: z.number().nullable(),
    }),
  ),
  deadlines: z.array(
    z.object({
      text: z.string(),
      date: z.string().nullable(),
      date_text: z.string(),
      importance: z.enum(["low", "medium", "high"]),
      t: z.number().nullable(),
    }),
  ),
  commitments: z.array(
    z.object({
      // lo que alguien prometió a otro
      who: z.string(),
      to_whom: z.string().nullable(),
      text: z.string(),
      t: z.number().nullable(),
    }),
  ),
  open_questions: z.array(z.string()),
  people_mentioned: z.array(z.object({ name: z.string(), context: z.string() })),
  amounts: z.array(z.object({ value: z.string(), context: z.string(), t: z.number().nullable() })),
  sentiment: z.object({
    overall: z.enum(["positive", "neutral", "negative", "mixed"]),
    notes: z.string().max(300),
  }),
  infographic: z.object({
    headline: z.string().max(90),
    key_figures: z.array(z.object({ label: z.string(), value: z.string() })).max(6),
    highlights: z.array(z.string()).max(5),
    next_steps: z.array(z.string()).max(5),
  }),
});
```

`speaker_stats` (tiempo de habla, turnos, interrupciones) **no** lo calcula el LLM: se calcula en local a partir de los segmentos.

## Prompt de análisis (`analysis.v1`)

**System** (va en caché junto con el perfil de contexto):

```
Eres un analista de reuniones. Recibes la transcripción de una grabación con marcas
[mm:ss Sx] y devuelves EXCLUSIVAMENTE un objeto que cumpla el esquema proporcionado.

Reglas:
- Escribe en {analysis_language}.
- No inventes. Si un dato no aparece en la transcripción, usa null o una lista vacía.
- Fechas: convierte a ISO 8601 solo si son inequívocas tomando como referencia la fecha
  de grabación {recorded_at} y la zona horaria {timezone}; guarda siempre el texto literal
  en *_text.
- "t" es el segundo de la grabación donde se menciona el punto (para enlazarlo al audio).
- Nombres de hablantes: sugiérelos solo si alguien se presenta o se le nombra
  claramente; si no, null. El usuario es "yo" si el perfil de contexto lo identifica.
- action_items: solo tareas concretas con un verbo de acción. No incluyas ideas vagas.
- commitments: promesas explícitas ("te mando", "me encargo de", "lo tienes el lunes").
- Sé conciso. Calidad antes que cantidad.

Perfil de contexto del usuario (úsalo para reconocer nombres, clientes y términos):
<context>
{context_profile}
</context>
```

**User:**

```
Fecha de grabación: {recorded_at}
Duración: {duration}
Transcripción:
<transcript>
[00:00 S1] …
</transcript>
```

`analysis.v2.6`: las etiquetas `S1`, `S2`… solo van en `speaker_map` y en los campos `speaker`; en `owner`, `who` y `to_whom`, el nombre si se conoce o la etiqueta; en cualquier otro texto, nunca (nombre o descripción natural). La aplicación cambia las etiquetas que queden por nombres al mostrarlas (ver ARCHITECTURE → Nombres de hablante).

Implementación: primero intenta la **salida estructurada** (`output_config.format`, derivada del esquema Zod), que obliga al modelo a responder con el esquema. El esquema completo del análisis es demasiado grande para la gramática que compila la API (400 «The compiled grammar is too large», comprobado el 29-11-2026 con Claude Sonnet 5.5; ni siquiera `AnalysisV1` sola cabe), así que en ese caso el adaptador pasa a **JSON por instrucciones**: el JSON Schema va al final del prompt de sistema (en caché), el modelo responde solo con el objeto y se extrae aunque venga entre ` ``` `. La decisión se recuerda por esquema mientras dura el proceso. En los dos modos se valida con Zod y, si falla, se reintenta una vez añadiendo el error; los errores 4xx de la API muestran su mensaje (describe la petición, nunca la conversación).

## Prompt de chat por grabación (`chat.recording.v1`)

```
Respondes preguntas sobre UNA grabación. Usa solo la transcripción y el análisis
proporcionados. Cita el minuto en formato [mm:ss] cuando afirmes algo concreto.
Si la respuesta no está en la grabación, dilo claramente.
Idioma: el de la pregunta.
```

## Prompt de chat global (`chat.global.v1`)

```
Respondes preguntas sobre el archivo de reuniones del usuario. Recibes fragmentos de
varias grabaciones, cada uno con su id, título, fecha y marcas de tiempo.
- Cita cada afirmación como [[rec:{id}@{mm:ss}]].
- Si los fragmentos no bastan, dilo y sugiere qué buscar.
- No mezcles reuniones: deja claro de cuál viene cada dato.
```

## Glosario y sesgo de transcripción

`user_settings.glossary` (nombres de clientes, siglas, términos técnicos) se envía:

1. Al proveedor de transcripción como `context_bias` de Voxtral (verificado: un campo por término; el límite es la ventana de contexto compartida con el audio, así que se envían como mucho 100 términos).
2. Dentro del perfil de contexto del análisis.

## Evaluación

`packages/prompts/evals/`: 5–10 transcripciones anonimizadas con el análisis esperado (tareas, plazos y compromisos). Un script compara la versión nueva del prompt con la anterior en cobertura de tareas y plazos, alucinaciones (elementos que no aparecen en la transcripción) y coste. Ejecútalo antes de subir la versión de un prompt.
