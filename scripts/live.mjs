import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const sources = JSON.parse(await readFile("examples/snapshots/sources.json", "utf8"));
const url = sources.find(s => s.slug === "openai").url;
const cwd = await mkdtemp(join(tmpdir(), "mcp2skills-live-"));
const env = { ...process.env, MCP_AUTH_TOKEN: "", UPSTREAM_URL: "" };
function run(args) {
  return execFileSync(process.execPath, args, { cwd, env, encoding: "utf8", timeout: 40000 });
}
try {
  console.log(run([resolve("dist/cli/index.js"), url, "--read-only", "--allow", "list_openai_docs"]));
  env.UPSTREAM_URL = url;
  const result = JSON.parse(run(["out/scripts/call.mjs", "list_openai_docs", '{"limit":1}']));
  assert.ok(!result.isError && result.content?.some(item => item.text?.length > 0));
  console.log(JSON.stringify({
    date: new Date().toISOString().slice(0, 10), url, tool: "list_openai_docs",
    arguments: { limit: 1 }, result: "success", contentItems: result.content.length,
    firstTextBytes: Buffer.byteLength(result.content.find(item => item.text).text)
  }, null, 2));
} finally {
  await rm(cwd, { recursive: true, force: true });
}
