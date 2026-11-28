/**
 * Who the user is shapes what the analysis prioritizes. The UI labels live in the web app's
 * i18n messages; these hints are prompt text only.
 */
export const PERSONAS = [
  "student",
  "executive",
  "sales",
  "calls",
  "professional",
  "creator",
  "personal",
  "other",
] as const;

export type Persona = (typeof PERSONAS)[number];

export const PERSONA_HINTS: Record<Persona, string> = {
  student:
    "Es estudiante. Prioriza apuntes claros, conceptos y definiciones, fechas de exámenes o entregas y preguntas de repaso con su respuesta.",
  executive:
    "Es directivo/a. Prioriza decisiones, responsables, riesgos, cifras y siguientes pasos. Sé especialmente conciso.",
  sales:
    "Trabaja en ventas. Prioriza necesidades del cliente, objeciones, señales de compra, importes, siguientes pasos y un email de seguimiento listo para enviar.",
  calls:
    "Tiene muchas llamadas telefónicas. Prioriza quién llamó y por qué, lo acordado, datos mencionados (teléfonos, direcciones, importes, referencias) y recordatorios. Muy breve.",
  professional:
    "Es profesional con clientes (abogacía, salud, asesoría…). Prioriza hechos relevantes, recomendaciones dadas, documentos o pasos necesarios, plazos y lo que quedó por preguntar.",
  creator:
    "Crea contenido o es periodista. Prioriza citas textuales con su minuto, ideas, posibles titulares y una estructura del contenido.",
  personal:
    "Usa la app para notas de voz personales. Prioriza ideas, recordatorios y una versión limpia y ordenada de lo dictado.",
  other: "",
};

export const isPersona = (v: unknown): v is Persona => PERSONAS.includes(v as Persona);

/** The "about me" block injected in the (cached) system prompt. */
export function userContextBlock(input: {
  persona?: string | null;
  useCases?: string[];
  contextProfile?: string;
  glossary?: string[];
}): string {
  const lines: string[] = [];
  if (isPersona(input.persona) && PERSONA_HINTS[input.persona])
    lines.push(PERSONA_HINTS[input.persona]);
  if (input.useCases?.length) lines.push(`Lo usa sobre todo para: ${input.useCases.join(", ")}.`);
  if (input.contextProfile?.trim()) lines.push(input.contextProfile.trim());
  if (input.glossary?.length)
    lines.push(`Glosario (escribe estos términos así): ${input.glossary.join(", ")}.`);
  return lines.length ? lines.join("\n") : "(vacío)";
}
