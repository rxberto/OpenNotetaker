import { describe, expect, it } from "vitest";
import { handleMcpMessage, type ToolDef, ToolInputError } from "./mcp-protocol";

const tools: ToolDef[] = [
  {
    name: "echo",
    description: "Echo",
    inputSchema: { type: "object", properties: { text: { type: "string" } } },
    run: async (args) => {
      if (typeof args.text !== "string") throw new ToolInputError("text is required");
      return args.text;
    },
  },
  {
    name: "boom",
    description: "Fails",
    inputSchema: { type: "object" },
    run: async () => {
      throw new Error("db password=secret");
    },
  },
];
const server = { name: "opennotetaker", version: "1", instructions: "Read-only." };
const call = (msg: unknown) => handleMcpMessage(msg, tools, server);

describe("MCP protocol", () => {
  it("initialize negotiates a supported version", async () => {
    const r = (await call({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-03-26" },
    })) as { result: { protocolVersion: string; capabilities: object } };
    expect(r.result.protocolVersion).toBe("2025-03-26");
    expect(r.result.capabilities).toHaveProperty("tools");
    const unknown = (await call({ jsonrpc: "2.0", id: 2, method: "initialize", params: {} })) as {
      result: { protocolVersion: string };
    };
    expect(unknown.result.protocolVersion).toBe("2025-06-18");
  });

  it("notifications get no response", async () => {
    expect(await call({ jsonrpc: "2.0", method: "notifications/initialized" })).toBeNull();
  });

  it("lists tools as read-only", async () => {
    const r = (await call({ jsonrpc: "2.0", id: 3, method: "tools/list" })) as {
      result: { tools: { name: string; annotations: { readOnlyHint: boolean } }[] };
    };
    expect(r.result.tools.map((t) => t.name)).toEqual(["echo", "boom"]);
    expect(r.result.tools[0]?.annotations.readOnlyHint).toBe(true);
  });

  it("calls a tool; input errors are shown, internal errors are not", async () => {
    const ok = (await call({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "echo", arguments: { text: "hola" } },
    })) as { result: { content: { text: string }[]; isError: boolean } };
    expect(ok.result).toMatchObject({ content: [{ text: "hola" }], isError: false });
    const bad = (await call({
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: { name: "echo", arguments: {} },
    })) as { result: { content: { text: string }[]; isError: boolean } };
    expect(bad.result).toMatchObject({ content: [{ text: "text is required" }], isError: true });
    const boom = JSON.stringify(
      await call({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "boom" } }),
    );
    expect(boom).not.toContain("secret");
  });

  it("rejects malformed messages and unknown methods", async () => {
    expect(await call([1, 2])).toMatchObject({ error: { code: -32600 } });
    expect(await call({ jsonrpc: "2.0", id: 7, method: "resources/write" })).toMatchObject({
      error: { code: -32601 },
    });
    expect(
      await call({ jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "x" } }),
    ).toMatchObject({
      error: { code: -32602 },
    });
  });
});
