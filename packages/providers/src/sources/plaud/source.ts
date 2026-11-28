import { Readable } from "node:stream";
import { z } from "zod";
import type { RecordingSource, SourceItem } from "../../types";
import { McpHttpClient } from "./mcp";
import { PLAUD_MCP_URL } from "./oauth";

type Fetch = typeof fetch;

// Tool fields per https://docs.plaud.ai/plaud-mcp-cli/mcp (duration in ms). Unknown fields pass.
const PlaudFile = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String),
    name: z.string().nullish(),
    created_at: z.string().nullish(),
    start_at: z.string().nullish(),
    duration: z.number().nullish(),
  })
  .passthrough();
type PlaudFile = z.infer<typeof PlaudFile>;

/** list_files may return an array or wrap it ({files|items|data|list: […]}). */
function extractFiles(result: unknown): PlaudFile[] {
  const candidates = [
    result,
    ...(result && typeof result === "object"
      ? ["files", "items", "data", "list", "data_file_list"].map(
          (k) => (result as Record<string, unknown>)[k],
        )
      : []),
  ];
  const list = candidates.find(Array.isArray) as unknown[] | undefined;
  if (!list) throw new Error("Plaud list_files: unexpected response shape");
  return list.flatMap((f) => {
    const parsed = PlaudFile.safeParse(f);
    return parsed.success ? [parsed.data] : [];
  });
}

/** Plaud timestamps may come without a zone suffix: they are UTC. */
export function parsePlaudDate(value: string | null | undefined): Date | undefined {
  if (!value) return undefined;
  const iso = /[zZ]|[+-]\d{2}:?\d{2}$/.test(value) ? value : `${value}Z`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

const day = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Only https downloads from Plaud's own storage hosts: the URL comes from a remote response,
 * so anything else (internal IPs, other domains) is refused (SSRF guard).
 */
const ALLOWED_AUDIO_HOSTS = [/\.amazonaws\.com$/i, /(^|\.)plaud\.ai$/i];
export function assertSafeAudioUrl(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password)
    throw new Error("Plaud audio URL refused");
  if (!ALLOWED_AUDIO_HOSTS.some((re) => re.test(url.hostname)))
    throw new Error("Plaud audio URL host refused");
  return url;
}

/**
 * RecordingSource for the user's own Plaud cloud, through Plaud's official MCP tools
 * (list_files / get_file). The cursor is the newest recording start (ISO); listing re-reads
 * from the day before it, and the recordings' unique (user, source, external_id) index makes
 * the overlap harmless.
 */
export class PlaudSource implements RecordingSource {
  readonly id = "plaud" as const;
  private readonly mcp: McpHttpClient;

  constructor(
    accessToken: string,
    private readonly fetchImpl: Fetch = fetch,
    mcpUrl = PLAUD_MCP_URL,
    private readonly now = () => new Date(),
  ) {
    this.mcp = new McpHttpClient(mcpUrl, accessToken, fetchImpl);
  }

  async listNew(cursor?: string): Promise<{ items: SourceItem[]; cursor: string }> {
    const since = parsePlaudDate(cursor) ?? this.now();
    const from = new Date(since.getTime() - 24 * 3600 * 1000);
    const to = new Date(this.now().getTime() + 24 * 3600 * 1000);
    const files = extractFiles(
      await this.mcp.callTool("list_files", { date_from: day(from), date_to: day(to) }),
    );

    let newest = since;
    const items: SourceItem[] = [];
    for (const f of files) {
      const recordedAt = parsePlaudDate(f.start_at) ?? parsePlaudDate(f.created_at);
      if (recordedAt && recordedAt < since) continue; // already imported in an earlier sync
      if (recordedAt && recordedAt > newest) newest = recordedAt;
      items.push({
        externalId: f.id,
        title: f.name?.trim() || undefined,
        recordedAt,
        durationS: f.duration != null ? f.duration / 1000 : undefined,
      });
    }
    return { items, cursor: newest.toISOString() };
  }

  private fileIdArg: string | null = null;

  /** get_file's id argument, as the server declares it (VERIFICAR: docs don't name it). */
  private async idArgument(): Promise<string> {
    if (this.fileIdArg) return this.fileIdArg;
    const tool = (await this.mcp.listTools()).find((t) => t.name === "get_file");
    const props = Object.keys(tool?.inputSchema?.properties ?? {});
    this.fileIdArg =
      tool?.inputSchema?.required?.[0] ??
      props.find((p) => /id$/i.test(p)) ??
      props[0] ??
      "file_id";
    return this.fileIdArg;
  }

  async download(externalId: string): Promise<Readable> {
    const arg = await this.idArgument();
    const file = (await this.mcp.callTool("get_file", { [arg]: externalId })) as {
      presigned_url?: string;
    } | null;
    if (!file?.presigned_url) throw new Error("Plaud get_file: no audio URL");
    const url = assertSafeAudioUrl(file.presigned_url);
    const res = await this.fetchImpl(url, {
      redirect: "error",
      signal: AbortSignal.timeout(10 * 60_000),
    });
    if (!res.ok || !res.body) throw new Error(`Plaud audio download failed (${res.status})`);
    return Readable.fromWeb(res.body as import("node:stream/web").ReadableStream);
  }
}
