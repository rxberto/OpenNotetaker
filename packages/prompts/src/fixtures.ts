import type { TranscriptSegment } from "./analysis-prompt";
import type { AnalysisV2 } from "./analysis-v2";

/**
 * Fictional sample meeting used by tests, the `fixtures` AI providers (dev/e2e without API
 * calls) and README screenshots. Not real data. Timestamps assume a 52-minute recording.
 */
export const SAMPLE_DURATION_S = 3128;

const rawSegments: TranscriptSegment[] = [
  {
    start: 2,
    end: 9,
    speaker: "S1",
    text: "Buenos días, Laura. Gracias por sacar un hueco esta semana.",
  },
  {
    start: 9,
    end: 19,
    speaker: "S2",
    text: "Nada, encantada. Viene también Marcos, que lleva la parte técnica en Acme.",
  },
  {
    start: 19,
    end: 27,
    speaker: "S3",
    text: "Hola a los dos. Yo me encargo del ERP, así que me interesa mucho la integración.",
  },
  {
    start: 120,
    end: 141,
    speaker: "S1",
    text: "Perfecto. Os cuento cómo va el proyecto: el módulo de pedidos está terminado y estamos con informes.",
  },
  {
    start: 494,
    end: 512,
    speaker: "S2",
    text: "Nos gustaría hacer un piloto antes de ampliar. ¿Nos podrías mandar una propuesta con alcance y fechas?",
  },
  {
    start: 512,
    end: 524,
    speaker: "S1",
    text: "Claro, te mando la propuesta del piloto el sábado 5 de diciembre.",
  },
  {
    start: 751,
    end: 770,
    speaker: "S2",
    text: "Si el piloto sale bien, ampliamos el contrato a doce meses. Hablamos de unos 48.000 euros.",
  },
  {
    start: 1300,
    end: 1316,
    speaker: "S3",
    text: "Os paso la documentación de la API del ERP para que vayáis mirando los endpoints.",
  },
  {
    start: 1985,
    end: 2004,
    speaker: "S2",
    text: "La condición es que la integración con el ERP esté entregada antes del 15 de enero.",
  },
  {
    start: 2004,
    end: 2015,
    speaker: "S1",
    text: "Lo vemos viable. Nos comprometemos a esa fecha con el equipo actual.",
  },
  {
    start: 2472,
    end: 2490,
    speaker: "S2",
    text: "Y el precio lo revisamos en la reunión de febrero, cuando tengamos datos del piloto.",
  },
  {
    start: 2820,
    end: 2834,
    speaker: "S3",
    text: "Una duda: ¿quién da soporte durante el piloto? Eso aún no lo tengo claro.",
  },
  {
    start: 2834,
    end: 2850,
    speaker: "S1",
    text: "Buena pregunta, lo confirmo con el equipo y te digo.",
  },
  {
    start: 3100,
    end: 3120,
    speaker: "S2",
    text: "Pues quedamos así. Piloto de tres semanas con dos departamentos. Gracias a los dos.",
  },
];

/** Realistic segment lengths: ~2.6 words per second (≈155 words/min). */
export const sampleSegments: TranscriptSegment[] = rawSegments.map((s) => ({
  ...s,
  end: Math.round((s.start + Math.max(1.5, s.text.split(/\s+/).length / 2.6)) * 10) / 10,
}));

export const sampleAnalysis: AnalysisV2 = {
  title: "Reunión semanal con Acme",
  language: "es",
  meeting_type: "meeting",
  summary: {
    tldr: "Acme ampliará el contrato a **12 meses (≈48.000 €)** si la integración con su ERP está entregada **antes del 15 de enero**. Se acuerda un **piloto de 3 semanas** y revisar precios en febrero.",
    bullets: [
      "El módulo de pedidos está terminado; ahora se trabaja en informes.",
      "Acme quiere un **piloto de 3 semanas** con **2 departamentos** antes de ampliar.",
      "La ampliación depende de entregar la **integración con el ERP** antes del **15 de enero**.",
      "El precio se revisará en la **reunión de febrero** con los datos del piloto.",
    ],
  },
  speaker_map: [
    { label: "S1", suggested_name: "Yo", role: "proveedor", confidence: 0.9 },
    { label: "S2", suggested_name: "Laura", role: "cliente (Acme)", confidence: 0.95 },
    { label: "S3", suggested_name: "Marcos", role: "técnico de Acme", confidence: 0.9 },
  ],
  topics: [
    {
      name: "Estado del proyecto",
      start: 0,
      end: 494,
      summary: "Pedidos terminado, informes en curso.",
    },
    { name: "Piloto", start: 494, end: 1300, summary: "Piloto de 3 semanas antes de ampliar." },
    {
      name: "Integración ERP",
      start: 1300,
      end: 2472,
      summary: "Documentación de la API y fecha límite del 15 de enero.",
    },
    {
      name: "Precios y soporte",
      start: 2472,
      end: 3128,
      summary: "Revisión de precios en febrero; soporte del piloto pendiente.",
    },
  ],
  decisions: [
    { text: "Hacer un **piloto de 3 semanas** con 2 departamentos.", t: 3100 },
    { text: "Revisar el precio en la **reunión de febrero**.", t: 2472 },
  ],
  action_items: [
    {
      text: "Enviar la propuesta del piloto con alcance y fechas",
      owner: "Yo",
      due: "2026-12-05",
      due_text: "el sábado 5 de diciembre",
      t: 512,
    },
    {
      text: "Compartir la documentación de la API del ERP",
      owner: "Marcos",
      due: null,
      due_text: null,
      t: 1300,
    },
    {
      text: "Entregar la integración con el ERP",
      owner: "Equipo",
      due: "2027-01-15",
      due_text: "antes del 15 de enero",
      t: 1985,
    },
    {
      text: "Confirmar quién da soporte durante el piloto",
      owner: "Yo",
      due: null,
      due_text: null,
      t: 2834,
    },
  ],
  deadlines: [
    {
      text: "Propuesta del piloto",
      date: "2026-12-05",
      date_text: "el 5 de diciembre",
      importance: "medium",
      t: 512,
    },
    {
      text: "Integración con el ERP entregada",
      date: "2027-01-15",
      date_text: "antes del 15 de enero",
      importance: "high",
      t: 1985,
    },
  ],
  commitments: [
    {
      who: "Yo",
      to_whom: "Laura",
      text: "Mandar la propuesta del piloto el 5 de diciembre",
      t: 512,
    },
    { who: "Yo", to_whom: "Acme", text: "Entregar la integración antes del 15 de enero", t: 2004 },
    { who: "Marcos", to_whom: "Yo", text: "Pasar la documentación de la API del ERP", t: 1300 },
  ],
  open_questions: ["¿Quién da soporte durante el piloto?"],
  people_mentioned: [
    { name: "Laura", context: "Cliente, Acme" },
    { name: "Marcos", context: "Responsable del ERP en Acme" },
  ],
  amounts: [{ value: "48.000 €", context: "Ampliación del contrato a 12 meses", t: 751 }],
  sentiment: {
    overall: "positive",
    notes: "Buena sintonía; el cliente condiciona la ampliación a la fecha del ERP.",
  },
  infographic: {
    headline: "Acme amplía a 12 meses si el ERP llega antes del 15 de enero",
    key_figures: [
      { label: "Importe en juego", value: "48.000 €" },
      { label: "Plazo clave", value: "15 ene" },
      { label: "Piloto", value: "3 semanas" },
      { label: "Tareas", value: "4" },
    ],
    highlights: [
      "Pedidos terminado, informes en curso",
      "Piloto con 2 departamentos",
      "Precio a revisar en febrero",
    ],
    next_steps: [
      "Propuesta del piloto el 5 dic",
      "Documentación de la API del ERP",
      "Integración antes del 15 ene",
    ],
  },
  executive_summary: {
    situation:
      "Reunión de seguimiento con **Acme** (Laura, cliente; Marcos, responsable del ERP). El proyecto avanza: **pedidos terminado**, informes en curso. Acme valora ampliar la relación.",
    outcomes: [
      "Acme ampliará el contrato a **12 meses (≈48.000 €)** si se cumple la condición técnica.",
      "Se acuerda un **piloto de 3 semanas** con **2 departamentos**.",
      "El precio se revisará en **febrero** con datos reales del piloto.",
    ],
    risks: [
      "La ampliación depende de una **única condición**: el ERP integrado **antes del 15 de enero**.",
      "**Nadie** tiene asignado aún el soporte durante el piloto.",
    ],
    recommendation:
      "Enviar la propuesta del piloto el **5 de diciembre** y asignar hoy un responsable de soporte y otro para la integración.",
  },
  climate: {
    phases: [
      { start: 0, end: 480, tone: "neutral", topic: "Estado del proyecto" },
      { start: 480, end: 790, tone: "progress", topic: "Piloto y ampliación a 12 meses" },
      { start: 790, end: 1980, tone: "agreement", topic: "Integración con el ERP" },
      { start: 1980, end: 2470, tone: "friction", topic: "Condición: ERP antes del 15 de enero" },
      { start: 2470, end: 2820, tone: "neutral", topic: "Precio en febrero" },
      { start: 2820, end: 3100, tone: "doubt", topic: "Soporte durante el piloto" },
      { start: 3100, end: 3128, tone: "agreement", topic: "Cierre" },
    ],
    moments: [
      {
        kind: "interest",
        speaker: "S3",
        said: "Marcos dijo que le interesa mucho la integración con el ERP.",
        quote: "me interesa mucho la integración",
        t: 19,
      },
      {
        kind: "decision",
        speaker: "S2",
        said: "Laura propuso hacer un piloto antes de ampliar y pidió una propuesta con alcance y fechas.",
        quote: "Nos gustaría hacer un piloto antes de ampliar",
        t: 494,
      },
      {
        kind: "agreement",
        speaker: "S2",
        said: "Laura dijo que, si el piloto sale bien, ampliarán el contrato a doce meses (unos 48.000 €).",
        quote: "Si el piloto sale bien, ampliamos el contrato a doce meses",
        t: 751,
      },
      {
        kind: "objection",
        speaker: "S2",
        said: "Laura puso como condición que la integración con el ERP esté entregada antes del 15 de enero.",
        quote: "La condición es que la integración con el ERP esté entregada antes del 15 de enero",
        t: 1985,
      },
      {
        kind: "agreement",
        speaker: "S1",
        said: "Se aceptó la fecha del 15 de enero con el equipo actual.",
        quote: "Nos comprometemos a esa fecha con el equipo actual",
        t: 2004,
      },
      {
        kind: "open_question",
        speaker: "S3",
        said: "Marcos preguntó quién dará soporte durante el piloto; quedó sin responder.",
        quote: "¿quién da soporte durante el piloto?",
        t: 2820,
      },
    ],
    unresolved: [
      "Quién da soporte durante el piloto.",
      "El precio se revisará en febrero con los datos del piloto.",
    ],
  },
  meetings: [
    {
      title: "Revisión del piloto con Acme",
      date: "2026-12-14",
      time: "11:00",
      duration_min: 45,
      when_text: "el lunes 14 a las 11",
      t: 2950,
    },
  ],
  visual: {
    tag: "Seguimiento de cliente",
    title: "Acme: piloto antes del contrato anual",
    subtitle: "Estado del proyecto, condiciones para ampliar y próximos pasos con Laura y Marcos.",
    blocks: [
      {
        kind: "cards",
        title: "Estado del proyecto",
        badge: "Acme",
        tone: "blue",
        icon: "grid",
        width: "wide",
        intro: "Dónde está cada módulo antes de hablar de ampliar.",
        items: [
          {
            icon: "check",
            label: "Pedidos",
            text: "Terminado y en uso por el equipo de Acme.",
            status: null,
            t: 120,
          },
          {
            icon: "chart",
            label: "Informes",
            text: "En curso, sin fecha de cierre.",
            status: null,
            t: 240,
          },
          {
            icon: "layers",
            label: "Integración ERP",
            text: "La condición de Marcos para ampliar.",
            status: null,
            t: 1985,
          },
          {
            icon: "users",
            label: "Soporte",
            text: "Nadie asignado aún para el piloto.",
            status: null,
            t: 2820,
          },
        ],
      },
      {
        kind: "quote",
        title: "La condición",
        badge: null,
        tone: "teal",
        icon: "check",
        width: "narrow",
        intro: "La ampliación depende de que la integración llegue a tiempo, con el equipo actual.",
        items: [
          {
            icon: null,
            label: "Marcos",
            text: "Si la integración está antes del 15 de enero, ampliamos.",
            status: null,
            t: 1985,
          },
        ],
      },
      {
        kind: "steps",
        title: "Del piloto al contrato",
        badge: "Plan acordado",
        tone: "teal",
        icon: "flow",
        width: "full",
        intro: null,
        items: [
          { icon: null, label: "Propuesta", text: "Antes del 5 dic", status: null, t: 790 },
          { icon: null, label: "Piloto", text: "3 semanas, 2 equipos", status: null, t: 494 },
          { icon: null, label: "Integración ERP", text: "Antes del 15 ene", status: null, t: 1985 },
          { icon: null, label: "Revisión de precio", text: "Febrero", status: null, t: 2472 },
          { icon: null, label: "Contrato anual", text: "12 meses", status: null, t: 751 },
        ],
      },
      {
        kind: "figures",
        title: "Cifras clave",
        badge: null,
        tone: "amber",
        icon: "money",
        width: "full",
        intro: null,
        items: [
          { icon: null, label: "Contrato anual", text: "48.000 €", status: null, t: 751 },
          { icon: null, label: "Piloto", text: "3 semanas", status: null, t: 494 },
          { icon: null, label: "Entrega ERP", text: "15 ene", status: null, t: 1985 },
        ],
      },
      {
        kind: "status",
        title: "Decisiones y próximos pasos",
        badge: null,
        tone: "slate",
        icon: "list",
        width: "full",
        intro: null,
        items: [
          {
            icon: null,
            label: "Piloto",
            text: "3 semanas con 2 departamentos antes de ampliar.",
            status: "agreed",
            t: 494,
          },
          {
            icon: null,
            label: "Propuesta",
            text: "Alcance y fechas antes del 5 de diciembre.",
            status: "pending",
            t: 790,
          },
          {
            icon: null,
            label: "Precio",
            text: "Se revisa en febrero con los datos del piloto.",
            status: "postponed",
            t: 2472,
          },
          {
            icon: null,
            label: "Soporte del piloto",
            text: "Nadie se comprometió; queda abierto.",
            status: "undecided",
            t: 2820,
          },
        ],
      },
    ],
  },
  report: {
    overview:
      "Reunión de seguimiento con **Acme** (Laura y Marcos) sobre el estado del proyecto y el paso siguiente. Laura prefiere un **piloto de 3 semanas** antes de firmar el contrato anual, y Marcos condiciona la ampliación a la **integración con el ERP antes del 15 de enero**. Queda abierto quién da soporte durante el piloto.",
    sections: [
      {
        title: "Estado del proyecto — pedidos cerrado, informes en marcha",
        intro: "Se repasó dónde está cada módulo antes de hablar del siguiente paso.",
        points: [
          {
            label: "Pedidos",
            text: "El módulo de pedidos está **terminado** y ya lo usa el equipo de Acme.",
            t: 120,
          },
          {
            label: "Informes",
            text: "Los informes siguen **en curso**; no se dio fecha de cierre.",
            t: 240,
          },
        ],
      },
      {
        title: "Piloto — tres semanas antes de ampliar",
        intro:
          "Laura prefiere probar antes de comprometer el contrato anual y pidió una propuesta concreta.",
        points: [
          {
            label: "Formato",
            text: "Piloto de **3 semanas** con **2 departamentos**.",
            t: 494,
          },
          {
            label: "Ampliación",
            text: "Si sale bien, el contrato pasa a **12 meses**, unos **48.000 €**.",
            t: 751,
          },
          {
            label: "Propuesta",
            text: "Hay que enviar alcance y fechas antes del **5 de diciembre**.",
            t: 790,
          },
        ],
      },
      {
        title: "Integración con el ERP — la condición para ampliar",
        intro: "Marcos lleva el ERP y la integración es lo que más le interesa.",
        points: [
          {
            label: "Condición",
            text: "La integración tiene que estar entregada **antes del 15 de enero**.",
            t: 1985,
          },
          {
            label: "Compromiso",
            text: "Se aceptó la fecha **con el equipo actual**, sin ampliar recursos.",
            t: 2004,
          },
          {
            label: "Documentación",
            text: "Marcos compartirá la **documentación de la API** del ERP.",
            t: 1300,
          },
        ],
      },
      {
        title: "Precio y soporte — lo que queda abierto",
        intro: null,
        points: [
          {
            label: "Precio",
            text: "Se revisa en **febrero** con los datos del piloto.",
            t: 2472,
          },
          {
            label: "Soporte",
            text: "**Nadie** tiene asignado aún el soporte durante el piloto.",
            t: 2820,
          },
        ],
      },
    ],
  },
  insights: [
    {
      key: "follow_up_email",
      title: "Email de seguimiento",
      icon: "mail",
      format: "draft",
      intro: "Listo para enviar a Laura y Marcos.",
      items: [],
      body: "Hola, Laura y Marcos:\n\nGracias por la reunión de hoy. Resumo lo que acordamos:\n\n• Haremos un piloto de 3 semanas con 2 departamentos. Os envío la propuesta con alcance y fechas el 5 de diciembre.\n• Nos comprometemos a entregar la integración con vuestro ERP antes del 15 de enero, condición para ampliar el contrato a 12 meses.\n• Revisaremos el precio en la reunión de febrero con los datos del piloto.\n\nMarcos, cuando puedas, compártenos la documentación de la API del ERP. Y confirmo esta semana quién os dará soporte durante el piloto.\n\nUn saludo,",
    },
    {
      key: "client_requirements",
      title: "Lo que pide el cliente",
      icon: "target",
      format: "key_values",
      intro: null,
      items: [
        {
          label: "Condición para ampliar",
          text: "Integración con el ERP antes del 15 de enero",
          score: null,
          speaker: "Laura",
          t: 1985,
        },
        {
          label: "Formato del piloto",
          text: "3 semanas con 2 departamentos",
          score: null,
          speaker: "Laura",
          t: 3100,
        },
        {
          label: "Precio",
          text: "Se revisa en febrero con datos del piloto",
          score: null,
          speaker: "Laura",
          t: 2472,
        },
      ],
      body: null,
    },
    {
      key: "risks",
      title: "Riesgos a vigilar",
      icon: "alert",
      format: "bullets",
      intro: null,
      items: [
        {
          label: null,
          text: "El plazo del 15 de enero cae justo después de Navidad: hay poco margen.",
          score: null,
          speaker: null,
          t: 1985,
        },
        {
          label: null,
          text: "Nadie ha asumido el soporte del piloto todavía.",
          score: null,
          speaker: null,
          t: 2820,
        },
        {
          label: null,
          text: "La ampliación depende de una sola condición técnica.",
          score: null,
          speaker: null,
          t: 751,
        },
      ],
      body: null,
    },
    {
      key: "key_quotes",
      title: "Citas clave",
      icon: "quote",
      format: "quotes",
      intro: null,
      items: [
        {
          label: null,
          text: "Si el piloto sale bien, ampliamos el contrato a doce meses.",
          score: null,
          speaker: "Laura",
          t: 751,
        },
        {
          label: null,
          text: "La condición es que la integración con el ERP esté entregada antes del 15 de enero.",
          score: null,
          speaker: "Laura",
          t: 1985,
        },
      ],
      body: null,
    },
  ],
};

/** What the offline LLM returns for "Highlight" (start/end are clamped around the tap). */
export const sampleHighlight = {
  start: 0,
  end: 1e9,
  title: "La condición para ampliar el contrato",
  summary:
    "Marcos condiciona la ampliación a que la **integración con el ERP** esté **antes del 15 de enero**, con el equipo actual.",
};
