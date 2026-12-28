import { version } from "../../package.json";
import { endpoint, rpc, authHeaders } from "../runtime/mcp.mjs";

export async function remoteTools(source: string) {
  const url = endpoint(source);
  const headers = authHeaders();
  const tools: unknown[] = [];
  const seen = new Set<string>();
  let inputBytes = 0;
  const count = (n: number) => { inputBytes += n; };
  let cursor: string | undefined;
  do {
    if (seen.size >= 1000) throw new Error("Too many MCP pages.");
    const page = await rpc(url, headers, "tools/list", cursor ? { cursor } : {}, seen.size + 1, version, count);
    if (!Array.isArray(page.tools)) throw new Error("Missing tools in MCP response.");
    for (const tool of page.tools) tools.push(tool);
    cursor = page.nextCursor ?? undefined;
    if (cursor !== undefined && typeof cursor !== "string") throw new Error("Invalid MCP cursor.");
    if (cursor && seen.has(cursor)) throw new Error("Repeated MCP cursor.");
    if (cursor) seen.add(cursor);
  } while (cursor);
  const raw = JSON.stringify({ tools });
  for (const value of [source, url.href, process.env.MCP_AUTH_TOKEN]) {
    if (value && raw.includes(JSON.stringify(value).slice(1, -1))) {
      throw new Error("Server echoed connection details. Refusing to write files.");
    }
  }
  return { raw, inputBytes };
}
