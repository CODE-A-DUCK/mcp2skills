import { parseArgs } from "node:util";

// The limit includes JSON escaping, truncation metadata and the final newline.
function format(result, limit) {
  const json = JSON.stringify(result);
  const bytes = Buffer.byteLength(json);
  if (!limit || bytes < limit) return json;
  const short = { truncated: true, bytes, ...(result.isError ? { isError: true } : {}) };
  const preview = n => JSON.stringify({ ...short, preview: json.slice(0, n) });
  if (Buffer.byteLength(preview(0)) >= limit) return JSON.stringify(short);
  let lo = 0, hi = Math.min(limit, json.length);
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (Buffer.byteLength(preview(mid)) < limit) lo = mid;
    else hi = mid - 1;
  }
  if (/[\uD800-\uDBFF]/.test(json[lo - 1])) lo--;
  return preview(lo);
}

async function run(routes, defaultLimit, version) {
  const { values, positionals } = parseArgs({
    allowPositionals: true, options: { "max-output": { type: "string" } }
  });
  const [name, input = "{}"] = positionals;
  if (!name || positionals.length > 2) throw new Error("Usage: node scripts/call.mjs <tool> '<json>' [--max-output 16k]");
  const route = routes.get(name);
  if (!route) throw new Error("Unknown tool.");
  const limit = values["max-output"] === undefined ? defaultLimit : outputLimit(values["max-output"]);
  let args;
  try { args = JSON.parse(input); }
  catch { throw new Error("Invalid argument JSON."); }
  if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("Expected a JSON object.");
  for (const key of route.required) {
    if (!Object.hasOwn(args, key)) throw new Error("Missing argument: " + key);
  }
  const url = endpoint(process.env.UPSTREAM_URL);
  const headers = authHeaders();
  for (const mirror of route.mirrors) {
    let value = args;
    for (const key of mirror.path) value = value && Object.hasOwn(value, key) ? value[key] : undefined;
    if (value == null) continue;
    if (mirror.type === "integer" ? !Number.isSafeInteger(value) : typeof value !== mirror.type) {
      throw new Error("Invalid mirrored parameter.");
    }
    headers.set("Mcp-Param-" + mirror.name, headerValue(String(value)));
  }
  const result = await rpc(url, headers, "tools/call", { name, arguments: args }, 1, version);
  process.stdout.write(format(result, limit) + "\n");
  if (result.isError) process.exitCode = 1;
}
