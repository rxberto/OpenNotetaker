import { PlaudAuthError } from "./oauth";

type Fetch = typeof fetch;

/**
 * Minimal MCP client (Streamable HTTP transport, JSON-RPC 2.0) for calling Plaud's official
 * tools. One session per sync; handles both JSON and SSE responses.
 */
export class McpHttpClient {
  private sessionId: string | null = null;
  private nextId = 1;
  private initialized = false;

  constructor(
    private readonly url: string,
    private readonly accessToken: string,
    private readonly fetchImpl: Fetch = fetch,
  ) {}

  private async post(payload: Record<string, unknown>): Promise<Response> {
    const res = await this.fetchImpl(this.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${this.accessToken}`,
        "mcp-protocol-version": "2025-06-18",
        ...(this.sessionId ? { "mcp-session-id": this.sessionId } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", ...payload }),
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 401 || res.status === 403) {
      throw new PlaudAuthError(`Plaud MCP rejected the token (${res.status})`, false);
    }
    if (!res.ok && res.status !== 202) throw new Error(`Plaud MCP error (${res.status})`);
    return res;
  }

  private async request(method: string, params: Record<string, unknown>): Promise<unknown> {
    const id = this.nextId++;
    const res = await this.post({ id, method, params });
    const sid = res.headers.get("mcp-session-id");
    if (sid) this.sessionId = sid;
    const message = await readMessage(res, id);
    if (message.error) throw new Error(`Plaud MCP ${method} failed (${message.error.code})`);
    return message.result;
  }

  private async init() {
    if (this.initialized) return;
    await this.request("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "OpenNotetaker", version: "1.0" },
    });
    await this.post({ method: "notifications/initialized" });
    this.initialized = true;
  }

  /** Input schemas of the server's tools (to adapt to the exact argument names it declares). */
  async listTools(): Promise<
    { name: string; inputSchema?: { properties?: Record<string, unknown>; required?: string[] } }[]
  > {
    await this.init();
    const result = (await this.request("tools/list", {})) as { tools?: { name: string }[] };
    return (result?.tools ?? []) as never;
  }

  /** Calls a tool and returns its structured result (structuredContent, or JSON text content). */
  async callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    await this.init();
    const result = (await this.request("tools/call", { name, arguments: args })) as {
      isError?: boolean;
      structuredContent?: unknown;
      content?: { type: string; text?: string }[];
    };
    if (result?.isError) throw new Error(`Plaud tool ${name} returned an error`);
    if (result?.structuredContent !== undefined) return result.structuredContent;
    const text = result?.content?.find((c) => c.type === "text")?.text;
    if (text === undefined) return null;
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`Plaud tool ${name} returned non-JSON content`);
    }
  }
}

type RpcMessage = { id?: number; result?: unknown; error?: { code: number; message?: string } };

/** Reads the JSON-RPC response with this id from a JSON body or an SSE stream. */
async function readMessage(res: Response, id: number): Promise<RpcMessage> {
  const type = res.headers.get("content-type") ?? "";
  if (type.includes("text/event-stream")) {
    const text = await res.text();
    for (const event of text.split(/\r?\n\r?\n/)) {
      const data = event
        .split(/\r?\n/)
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trimStart())
        .join("\n");
      if (!data) continue;
      const msg = JSON.parse(data) as RpcMessage;
      if (msg.id === id) return msg;
    }
    throw new Error("Plaud MCP: no response in event stream");
  }
  const body = (await res.json()) as RpcMessage | RpcMessage[];
  const msg = Array.isArray(body) ? body.find((m) => m.id === id) : body;
  if (!msg) throw new Error("Plaud MCP: empty response");
  return msg;
}
