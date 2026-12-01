import {
  SAMPLE_DURATION_S,
  sampleAnalysis,
  sampleHighlight,
  sampleSegments,
} from "@opennotetaker/prompts/fixtures";
import type { ZodType } from "zod";
import type { AudioInput, ChatChunk, LlmProvider, Msg, TranscriptionProvider } from "../types";

/**
 * Offline providers that return the bundled sample meeting. For development, e2e tests and
 * screenshots: no network, no cost. Enabled with AI_PROVIDERS=fixtures.
 */
export class FixtureTranscriptionProvider implements TranscriptionProvider {
  readonly id = "fixtures";
  readonly model = "sample-meeting";

  async transcribe(input: AudioInput) {
    // Stretch the sample timeline over the real audio so the player and stats line up.
    const scale = input.durationS > 0 ? input.durationS / SAMPLE_DURATION_S : 1;
    return {
      segments: sampleSegments.map((s) => ({ ...s, start: s.start * scale, end: s.end * scale })),
      language: "es",
      durationS: input.durationS,
      usage: { units: input.durationS, unit: "seconds" as const, costEur: 0 },
    };
  }
}

export class FixtureLlmProvider implements LlmProvider {
  readonly id = "fixtures";
  readonly model = "sample-analysis";

  async generateStructured<T>(schema: ZodType<T>, _messages: Msg[]) {
    // The sample that fits the requested schema: the meeting analysis or a highlight.
    const fits = schema.safeParse(sampleAnalysis);
    return {
      data: fits.success ? fits.data : schema.parse(sampleHighlight),
      usage: { units: 0, unit: "tokens" as const, costEur: 0 },
    };
  }

  async describeImage() {
    return {
      text: "La diapositiva muestra el **plan del piloto**: tres semanas con dos departamentos y la integración con el ERP **antes del 15 de enero**, justo lo que se estaba comentando.",
      usage: { units: 0, unit: "tokens" as const, costEur: 0 },
    };
  }

  async *chat(messages: Msg[]): AsyncIterable<ChatChunk> {
    const last = messages.at(-1)?.content ?? "";
    const global = messages[0]?.content.includes("<index>") ?? false;
    const answer = global
      ? "Esta semana tienes **dos cosas pendientes** de la reunión con Acme [R1]:\n- Enviar la **propuesta del piloto** con alcance y fechas el **5 de diciembre** [R1 08:32].\n- Entregar la **integración con el ERP** antes del 15 de enero: es la condición para ampliar el contrato [R1 33:05].\n\nLaura dejó claro que, si el piloto sale bien, ampliarán a doce meses (unos 48.000 €) [R1 12:31]."
      : last.includes("Sobre este fragmento")
        ? "Ese fragmento es la **condición clave** para ampliar el contrato: la integración con el ERP tiene que estar entregada **antes del 15 de enero** [33:05]. Tú te comprometiste a esa fecha justo después [33:24], así que conviene asignar hoy a alguien a la integración."
        : "Te tocan **dos tareas**:\n- Enviar la propuesta del piloto con alcance y fechas el **5 de diciembre** [08:32].\n- Confirmar quién da soporte durante el piloto [47:14].\n\nAdemás, el equipo debe entregar la integración con el ERP antes del 15 de enero [33:05].";
    // Stream word by word, like a real provider.
    for (const word of answer.split(/(?<= )/)) {
      yield { type: "text", text: word };
    }
    yield { type: "done", usage: { units: 0, unit: "tokens", costEur: 0 } };
  }
}
