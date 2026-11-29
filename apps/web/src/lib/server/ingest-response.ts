import "server-only";
import { IngestError } from "./ingest";

const MESSAGES: Record<IngestError["code"], string> = {
  too_large: "El archivo supera el tamaño máximo permitido.",
  no_file: "No se ha recibido ningún archivo (campo `file`).",
  unsupported: "El archivo no contiene audio en un formato compatible.",
  bad_request: "Petición no válida: envía multipart/form-data con un campo `file`.",
  bad_chunk: "Subida por partes no válida: trozo incorrecto, incompleta o inexistente.",
};

export function ingestErrorResponse(err: unknown): Response {
  if (err instanceof IngestError) {
    return Response.json({ error: err.code, message: MESSAGES[err.code] }, { status: err.status });
  }
  throw err;
}
