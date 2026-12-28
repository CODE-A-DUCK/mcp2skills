import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compile, compileCatalog, filterTools, ingest, lint } from "../dist/core/index.js";
import { mcpLarge } from "./fixtures.mjs";

const sample = readFileSync("examples/tools.json", "utf8");
const tools = names => JSON.stringify({ tools: names.map(name => ({ name })) });
const refs = files => Object.keys(files).filter(k => k.startsWith("references/"));

for (const filename of ["cloudflare", "openai", "deepwiki", "synthetic"]) {
  test(filename + " reproducible output, exact byte counts and complete references", () => {
    const raw = filename === "synthetic" ? mcpLarge : readFileSync("examples/snapshots/" + filename + ".json", "utf8");
    const { files, stats } = compile(raw);
    assert.deepEqual(compile(raw), { files, stats });
    assert.deepEqual(Object.keys(files), ["SKILL.md", ...refs(files), "scripts/call.mjs"]);
    assert.equal(stats.tools, JSON.parse(raw).result.tools.length);
    assert.equal(stats.inputBytes, Buffer.byteLength(raw));
    assert.equal(stats.skillBytes, Buffer.byteLength(files["SKILL.md"]));
    assert.equal(stats.runnerBytes, Buffer.byteLength(files["scripts/call.mjs"]));
    assert.ok(stats.skillBytes <= 4096);
    assert.equal(stats.referenceBytes, refs(files).reduce((n, p) => n + Buffer.byteLength(files[p]), 0));
    for (const g of stats.groups) {
      assert.equal(g.bytes, Buffer.byteLength(files[g.path]));
      assert.equal(g.withSkillBytes, stats.skillBytes + g.bytes);
      assert.ok(files["SKILL.md"].includes("(" + g.path + ")"));
    }
    assert.doesNotMatch(Object.values(files).join(""), /outputSchema|response-only-value/);
    assert.doesNotMatch(files["SKILL.md"], /inputSchema|"properties"|client\.ts/);
  });
}

test("skill discovery describes selected tools and keeps long prerequisites in references", () => {
  const description = "Search files, e.g. *.ts or *.md. " + "More details. ".repeat(20) + "IMPORTANT: call list_roots first.";
  const raw = JSON.stringify([{ name: "searchFiles", description }, { name: "delete_account" }]);
  const { files } = compile(raw, { noDestructive: true });
  const line = files["SKILL.md"].split("\n")[2];
  assert.match(line, /search files/i);
  assert.doesNotMatch(line, /delete|IMPORTANT/i);
  const ref = files["references/general.md"];
  assert.ok(ref.includes(description.replaceAll("*", "\\*")));
  assert.match(compile(tools(["repos_search", "issues_list"])).files["SKILL.md"].split("\n")[2], /repos.*issues/i);
  const generic = compile(JSON.stringify([{ name: "lookup", description: "Find airport codes." }]));
  assert.match(generic.files["SKILL.md"].split("\n")[2], /airport codes/);
});

test("long descriptions survive splitting and two-hop byte accounting", () => {
  const description = "Search. " + "詳細 ".repeat(70) + "Call list_roots first.";
  const raw = JSON.stringify(Array.from({ length: 30 }, (_, i) => ({ name: "files_search_" + i, description })));
  const { files, stats } = compile(raw, { budget: 512, referenceBudget: 1024 });
  assert.equal(stats.groups.reduce((sum, g) => sum + g.tools, 0), 30);
  for (const g of stats.groups) {
    assert.ok(g.via && files["SKILL.md"].includes("(" + g.via + ")"));
    assert.ok(files[g.via].includes("(" + g.path.slice("references/".length) + ")"));
    assert.ok(files[g.path].includes(description));
    assert.ok(g.bytes <= 1024 && Buffer.byteLength(files[g.via]) <= 1024);
    assert.equal(g.withSkillBytes, stats.skillBytes + Buffer.byteLength(files[g.via]) + Buffer.byteLength(files[g.path]));
  }
});

test("UTF-8 budgets shrink the index, never tool coverage", () => {
  const names = Array.from({ length: 200 }, (_, i) => "group" + Math.floor(i / 2) + "_搜索_" + i);
  const catalog = ingest(tools(names));
  for (const budget of [400, 600, 1024, 4096, 8192, 16000]) {
    const { files, stats } = compileCatalog(catalog, { budget });
    assert.equal(stats.tools, names.length);
    assert.ok(Buffer.byteLength(files["SKILL.md"]) <= budget);
    const headings = refs(files).flatMap(p => [...files[p].matchAll(/^## (.*)$/gm)].map(m => m[1]));
    assert.deepEqual(headings.sort(), [...names].sort());
  }
  for (const budget of [-2, 0, 10, 3.5, NaN, Infinity]) assert.throws(() => compile(sample, { budget }), /budget/i);
});

test("prefixes, action verbs and singletons have deterministic portable paths", () => {
  const raw = tools(["docs.list", "docs.get", "listIssues", "create-issues", "one", "CON_read", "con_get",
    "../..", "__proto__", "constructor", "搜索", "foo|bar"]);
  const { files } = compile(raw);
  assert.deepEqual(refs(files), ["references/docs.md", "references/issues.md", "references/general.md"]);
  assert.match(files["references/general.md"], /CON_read/);
  assert.match(files["references/issues.md"], /create-issues/);
  const result = compile(sample);
  const ref = result.files["references/issues.md"];
  assert.match(ref, /repo \| yes/);
  assert.match(ref, /state \| no/);
  assert.match(ref, /"title":"example"/);
});

test("independent destructive and read-only switches respect glob exclusions and tool selection", () => {
  const raw = tools(["repos.get", "repos/get", "repos.deleteIssue", "repos_drop", "reposRemoveUser",
    "reposDestroy", "repos_delete", "repos_purge", "repos_removed", "admin", "repos_get"]);
  const filtered = filterTools(ingest(raw).tools, { allow: ["repos?g*t", "repos.*"], deny: ["repos/g*"], noDestructive: true });
  assert.deepEqual(filtered.map(t => t.name), ["repos.get", "repos_get"]);
  assert.equal(compile(raw, { noDestructive: true }).stats.tools, 5);
  assert.equal(compile(sample, { noDestructive: true }).stats.tools, 4);
  assert.throws(() => compile(sample, { readOnly: true }), /readOnlyHint/);
  assert.throws(() => compile(raw, { selected: [] }), /No tools/);
  const marked = JSON.stringify([
    { name: "query", annotations: { readOnlyHint: true } },
    { name: "deleteItem", annotations: { readOnlyHint: true } },
    { name: "reset", annotations: { readOnlyHint: true, destructiveHint: true } },
    { name: "get", annotations: { readOnlyHint: "true" } }, { name: "update" }
  ]);
  for (const noDestructive of [true, false]) {
    const { files, stats } = compile(marked, { readOnly: true, noDestructive });
    assert.equal(stats.tools, 1);
    assert.match(files["references/general.md"], /## query/);
    assert.doesNotMatch(files["scripts/call.mjs"], /reset|deleteItem/);
  }
});

test("lint rejects broken frontmatter, references, runner and duplicate or missing tools", () => {
  const { files } = compile(sample);
  const { tools } = ingest(sample);
  const path = "references/issues.md";
  for (const [key, bad] of [
    ["SKILL.md", files["SKILL.md"].replace("name:", "disabled:")],
    ["SKILL.md", files["SKILL.md"].replace(path, "references/other.md")],
    ["scripts/call.mjs", ""], [path, files[path].replace("## issues_create", "")],
    [path, files[path] + "\n## issues_list\n"]
  ]) assert.throws(() => lint({ ...files, [key]: bad }, tools));
});

test("invalid, incomplete and ambiguous catalogs fail explicitly", () => {
  for (const raw of ["{}", "[", "openapi: 2.0", '{"openapi":"3.1.0"}', tools([]), tools(["x","x"]),
    tools(["bad\nname"]), '{"tools":[{"name":"x"}],"nextCursor":"more"}']) assert.throws(() => compile(raw));
  assert.throws(() => compile(sample, { name: "foo\nbar" }), /slug/);
  const mirror = { type: "string", "x-mcp-header": "Zone" };
  for (const properties of [{ a: mirror, b: { ...mirror, "x-mcp-header": "zone" } },
    { a: { type: "array", items: mirror } }, { a: { ...mirror, "x-mcp-header": "bad name" } }]) {
    assert.throws(() => ingest(JSON.stringify([{ name: "invalid", inputSchema: { properties } }])), /x-mcp-header/);
  }
});
