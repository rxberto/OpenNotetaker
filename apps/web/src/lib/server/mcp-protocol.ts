/**
 * Minimal MCP server over Streamable HTTP, stateless and JSON-only (no SSE streams, no
 * sessions): initialize, ping, tools/list, tools/call. Read-only tools. Pure dispatcher (the data
 * access is injected), so the protocol is unit-tested without a database.
 */
export const MCP_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"] as const;

export interface ToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** Returns Markdown/plain text for Claude, or throws ToolInputError for bad arguments. */
  run(args: Record<string, unknown>): Promise<string>;
}

export class ToolInputError extends Error {}

type Id = string | number | null;
interface RpcRequest {
  jsonrpc?: string;
  id?: Id;
  method?: unknown;
  params?: unknown;
}

const result = (id: Id, value: unknown) => ({ jsonrpc: "2.0" as const, id, result: value });
const error = (id: Id, code: number, message: string) => ({
  jsonrpc: "2.0" as const,
  id,
  error: { code, message },
});

/** One JSON-RPC message in → the response, or null for a notification (HTTP 202). */
export async function handleMcpMessage(
  msg: unknown,
  tools: ToolDef[],
  server: { name: string; version: string; instructions: string },
): Promise<object | null> {
  if (!msg || typeof msg !== "object" || Array.isArray(msg)) {
    return error(null, -32600, "Invalid request");
  }
  const req = msg as RpcRequest;
  const isNotification = req.id === undefined;
  if (req.jsonrpc !== "2.0" || typeof req.method !== "string") {
    return isNotification ? null : error(req.id ?? null, -32600, "Invalid request");
  }
  if (isNotification) return null; // notifications/initialized, cancelled…
  const id = req.id as Id;
  const params = (req.params && typeof req.params === "object" ? req.params : {}) as Record<
    string,
    unknown
  >;

  switch (req.method) {
    case "initialize": {
      const asked = String(params.protocolVersion ?? "");
      const version = (MCP_VERSIONS as readonly string[]).includes(asked) ? asked : MCP_VERSIONS[0];
      return result(id, {
        protocolVersion: version,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: server.name, version: server.version },
        instructions: server.instructions,
      });
    }
    case "ping":
      return result(id, {});
    case "tools/list":
      return result(id, {
        tools: tools.map((t) => ({
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema,
          annotations: { readOnlyHint: true, openWorldHint: false },
        })),
      });
    case "tools/call": {
      const tool = tools.find((t) => t.name === params.name);
      if (!tool) return error(id, -32602, "Unknown tool");
      const args =
        params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments)
          ? (params.arguments as Record<string, unknown>)
          : {};
      try {
        const text = await tool.run(args);
        return result(id, { content: [{ type: "text", text }], isError: false });
      } catch (err) {
        // Tool errors go back to the model as text; never internal details.
        const message = err instanceof ToolInputError ? err.message : "The tool failed.";
        return result(id, { content: [{ type: "text", text: message }], isError: true });
      }
    }
    default:
      return error(id, -32601, "Method not found");
  }
}
