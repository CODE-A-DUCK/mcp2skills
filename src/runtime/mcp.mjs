export function endpoint(value) {
  if (!value) throw new Error("Set UPSTREAM_URL.");
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Invalid endpoint URL.");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    throw new Error("HTTPS required except on loopback.");
  }
  if (url.username || url.password || url.hash) throw new Error("Use a URL without userinfo or fragment.");
  return url;
}

export function authHeaders() {
  const headers = new Headers();
  const token = process.env.MCP_AUTH_TOKEN;
  if (token) {
    try { headers.set("Authorization", "Bearer " + token); }
    catch { throw new Error("Invalid MCP_AUTH_TOKEN."); }
  }
  return headers;
}

export function outputLimit(text) {
  const match = /^(\d+)(k?)$/i.exec(text);
  const n = match ? Number(match[1]) * (match[2] ? 1024 : 1) : NaN;
  if (!Number.isSafeInteger(n) || n < 64) throw new Error("Use --max-output 64 or more bytes, e.g. 16k.");
  return n;
}

const protocol = "2026-07-28";
function headerValue(value) {
  if (/^[\x20-\x7e\t]*$/.test(value) && value.trim() === value && !(value.startsWith("=?base64?") && value.endsWith("?="))) return value;
  const bytes = new TextEncoder().encode(value);
  return "=?base64?" + btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")) + "?=";
}
async function readReply(res, id, countBytes) {
  if (!res.headers.get("content-type")?.toLowerCase().includes("text/event-stream")) {
    if (!countBytes) return res.json();
    const text = await res.text();
    countBytes(Buffer.byteLength(text));
    return JSON.parse(text);
  }
  if (!res.body) throw new Error("Empty SSE stream.");
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += done ? "\n\n" : value;
      const events = buffer.split(/\r\n\r\n|\n\n|\r\r/);
      buffer = events.pop();
      for (const event of events) {
        const data = event.split(/\r\n|\r|\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).replace(/^ /, "")).join("\n");
        if (!data.trim()) continue;
        const msg = JSON.parse(data);
        if (msg?.id === id) {
          countBytes?.(Buffer.byteLength(data));
          return msg;
        }
      }
      if (done) throw new Error("No matching MCP reply.");
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}
export async function rpc(url, headers, method, params, id, version, countBytes) {
  headers.set("Content-Type", "application/json");
  headers.set("Accept", "application/json, text/event-stream");
  headers.set("Mcp-Method", method);
  headers.set("MCP-Protocol-Version", protocol);
  if (method === "tools/call") headers.set("Mcp-Name", headerValue(String(params.name)));
  const _meta = {
    "io.modelcontextprotocol/protocolVersion": protocol,
    "io.modelcontextprotocol/clientCapabilities": {},
    "io.modelcontextprotocol/clientInfo": { name: "mcp2skills", version }
  };
  const res = await fetch(url, {
    method: "POST",
    headers,
    redirect: "error",
    credentials: "omit",
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params: { ...params, _meta } })
  }).catch(() => { throw new Error("MCP request failed. Check the endpoint and connection."); });
  if (res.headers.has("mcp-session-id")) throw new Error("Stateful MCP is unsupported.");
  if (!res.ok) throw new Error("MCP HTTP " + res.status);
  const reply = await readReply(res, id, countBytes).catch(() => { throw new Error("Invalid or incomplete MCP reply."); });
  if (reply?.id !== id) throw new Error("Mismatched MCP response ID.");
  if (reply.error) throw new Error("MCP error " + Number(reply.error.code));
  if (!reply.result || typeof reply.result !== "object") throw new Error("Missing MCP result.");
  if (reply.result.resultType === "input_required") throw new Error("Interactive MCP calls are unsupported.");
  return reply.result;
}
