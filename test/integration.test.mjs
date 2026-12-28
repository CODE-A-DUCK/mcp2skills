import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const cli = resolve("dist/cli/index.js");
const node = (cwd, args, env = {}) => run(process.execPath, args, {
  cwd, env: { ...process.env, UPSTREAM_URL: "", MCP_AUTH_TOKEN: "", ...env }, timeout: 15000
});

async function temp(t) {
  const path = await mkdtemp(join(tmpdir(), "mcp2skills-"));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
}

async function listen(t, respond) {
  const requests = [];
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const request = { method: req.method, url: req.url, headers: req.headers, body: raw ? JSON.parse(raw) : null };
    requests.push(request);
    res.setHeader("Content-Type", "application/json");
    respond(request, res, requests.length);
  });
  await new Promise((ok, fail) => server.once("error", fail).listen(0, "127.0.0.1", ok));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { requests, base: "http://127.0.0.1:" + server.address().port };
}

test("CLI lists over JSON and SSE, follows pagination, then standalone wrapper calls MCP", async t => {
  const dir = await temp(t);
  let replyBytes = 0;
  const { base, requests } = await listen(t, ({ body }, res, n) => {
    const first = { name: "find_docs", inputSchema: { type: "object", required: ["search"], properties: {
      search: { type: "object", properties: { region: { type: "string", "x-mcp-header": "Region" } } }
    } } };
    const result = n === 1 ? { tools: [first], nextCursor: "page-2" }
      : n === 2 ? { tools: [{ name: "delete_docs" }, { name: "read_docs" }] }
      : { content: [{ type: "text", text: "ok" }] };
    const data = JSON.stringify({ jsonrpc: "2.0", id: body.id, result });
    if (n <= 2) replyBytes += Buffer.byteLength(data);
    if (n === 1) return res.end(data);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.write(': ping\r\n\r\ndata: {"method":"notifications/progress"}\r\n\r\ndata: {"id":99,"result":{}}\r\n\r\n');
    res.write("event: message\r\ndata: " + data.slice(0, 10));
    setTimeout(() => res.write(data.slice(10) + "\r\n\r\n"), 5);
    // Intentionally leave the stream open. The client must cancel on the matching ID.
  });
  const token = "private-bearer-9672";
  const url = base + "/mcp?signature=private-url";
  const r = await node(dir, [cli, url, "--no-destructive", "--allow", "*_docs"], { MCP_AUTH_TOKEN: token });
  assert.ok(r.stdout.includes("tools/list replies   " + replyBytes + " B"));
  assert.match(r.stdout, /2 \/ 3/);
  assert.equal(requests[0].headers.authorization, "Bearer " + token);
  assert.equal(requests[1].headers.authorization, "Bearer " + token);
  assert.equal(requests[1].body.params.cursor, "page-2");
  assert.equal(requests[0].headers["mcp-name"], undefined);
  const out = join(dir, "out");
  const files = ["SKILL.md", "references/docs.md", "scripts/call.mjs"];
  const contents = (await Promise.all(files.map(name => readFile(join(out, name), "utf8")))).join("");
  assert.doesNotMatch(contents + r.stdout + r.stderr, /private-|DOCS_TOKEN|delete_docs/);
  await assert.rejects(node(out, ["scripts/call.mjs", "find_docs", '{"search":{}}']), /Set UPSTREAM_URL/);
  const env = { UPSTREAM_URL: base + "/runtime", MCP_AUTH_TOKEN: "runtime-value" };
  const args = JSON.stringify({ search: { region: "東京" } });
  const result = await node(out, ["scripts/call.mjs", "find_docs", args], env);
  assert.equal(JSON.parse(result.stdout).content[0].text, "ok");
  assert.equal(requests[2].headers["mcp-name"], "find_docs");
  assert.equal(requests[2].headers.authorization, "Bearer runtime-value");
  assert.equal(requests[2].url, "/runtime");
  assert.equal(requests[2].headers["mcp-param-region"], "=?base64?" + Buffer.from("東京").toString("base64") + "?=");
  assert.deepEqual(requests[2].body.params.arguments, JSON.parse(args));
  for (const [i, req] of requests.entries()) {
    assert.equal(req.method, "POST");
    assert.equal(req.headers["mcp-method"], i === 2 ? "tools/call" : "tools/list");
    assert.equal(req.headers["mcp-method"], req.body.method);
    assert.equal(req.headers["mcp-protocol-version"], "2026-07-28");
    const meta = req.body.params._meta;
    assert.equal(meta["io.modelcontextprotocol/protocolVersion"], "2026-07-28");
    assert.deepEqual(meta["io.modelcontextprotocol/clientCapabilities"], {});
  }
  await assert.rejects(node(out, ["scripts/call.mjs", "delete_docs"], env), /Unknown tool/);
  await assert.rejects(node(out, ["scripts/call.mjs", "find_docs"], env), /Missing argument/);
  assert.equal(requests.length, 3);
});

test("remote failures do not expose credentials or leave files behind", async t => {
  const dir = await temp(t);
  const marker = "secret-marker-54321";
  const { base, requests } = await listen(t, (req, res) => {
    const reply = { id: req.body.id, result: { tools: [{ name: "search" }] } };
    if (req.url === "/redirect") { res.writeHead(307, { location: "/other" }); return res.end(); }
    if (req.url === "/session") res.setHeader("Mcp-Session-Id", "session");
    if (req.url === "/address") reply.result.tools[0].description = base + req.url;
    if (req.url === "/echo") reply.result.tools[0].description = marker;
    if (req.url === "/cursor") reply.result.nextCursor = "again";
    if (req.url === "/mismatch") reply.id = 1234;
    if (req.url === "/error") { res.writeHead(401); return res.end(marker); }
    res.end(JSON.stringify(reply));
  });
  for (const path of ["/redirect", "/address", "/echo", "/session", "/cursor", "/mismatch", "/error"]) {
    await assert.rejects(node(dir, [cli, base + path], { MCP_AUTH_TOKEN: marker }), e => {
      assert.doesNotMatch(e.stdout + e.stderr, /secret-marker/);
      return true;
    });
  }
  assert.ok(!requests.some(r => r.url === "/other"));
  assert.deepEqual(await readdir(dir), []);
});

test("offline CLI validates before writing, supports stdin and refuses overwrites", async t => {
  const dir = await temp(t);
  const input = resolve("examples/tools.json");
  await node(dir, [cli, input, "--dry-run"]);
  await assert.rejects(node(dir, [cli, input, "--budget", "99"]), /budget/i);
  await assert.rejects(node(dir, [cli, input, "--read-only"]), /readOnlyHint/);
  await assert.rejects(node(dir, [cli, input, "--max-output", "1"]), /64/);
  assert.deepEqual(await readdir(dir), []);
  const proc = node(dir, [cli, "-", "--deny", "*_delete", "--name", "demo"]);
  proc.child.stdin.end(await readFile(input));
  assert.match((await proc).stdout, /4 \/ 5/);
  const main = await readFile(join(dir, "out/SKILL.md"), "utf8");
  assert.match(main, /name: "demo"/);
  assert.doesNotMatch(main, /issues_delete/);
  await assert.rejects(node(dir, [cli, input]), /not empty/);
});

test("JSON output limit counts escaped UTF-8, preserves errors and accepts overrides", async t => {
  const dir = await temp(t);
  const { base, requests } = await listen(t, ({ body, url }, res) => {
    const isError = url === "/error";
    const result = { content: [{ type: "text", text: '中文🙂"\\\n'.repeat(500) }], isError };
    res.end(JSON.stringify({ id: body.id, result }));
  });
  await node(dir, [cli, resolve("examples/tools.json"), "--max-output", "1k"]);
  const args = ["out/scripts/call.mjs", "repos_search", '{"query":"abc"}'];
  const env = { UPSTREAM_URL: base };
  for (const limit of [1024, 64, 65, 74, 100, 149, 320, 10240]) {
    const override = limit === 1024 ? [] : ["--max-output", String(limit)];
    const { stdout } = await node(dir, [...args, ...override], env);
    assert.ok(Buffer.byteLength(stdout) <= limit);
    const result = JSON.parse(stdout);
    if (limit === 10240) assert.ok(result.content[0].text.startsWith("中文"));
    else assert.equal(result.truncated, true);
    assert.ok(!result.preview || result.preview.isWellFormed());
  }
  assert.equal(requests[0].headers.authorization, undefined);
  await assert.rejects(node(dir, args, { UPSTREAM_URL: base + "/error" }), err => {
    assert.equal(JSON.parse(err.stdout).isError, true);
    assert.ok(Buffer.byteLength(err.stdout) <= 1024);
    return true;
  });
  await assert.rejects(node(dir, [...args, "--max-output", "123invalid"], env), /max-output/);
  await assert.rejects(node(dir, [args[0], args[1], "bad"], env), /Invalid argument JSON/);
  await assert.rejects(node(dir, [args[0], args[1], "[]"], env), /JSON object/);
  await assert.rejects(node(dir, args, { UPSTREAM_URL: "http://example.org/" }), /HTTPS required/);
  assert.equal(requests.length, 9);
});
