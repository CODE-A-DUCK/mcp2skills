#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { parseArgs } from "node:util";
import { compileCatalog, defaultBudget, defaultReferenceBudget, ingest } from "../core/index.js";
import { outputLimit } from "../runtime/mcp.mjs";
import { remoteTools } from "./remote.js";

const help = `mcp2skills <tools.json | https://host/mcp | -> [options]

  -o, --out DIR         New or empty directory (default: out)
      --name SLUG       Skill name (default: mcp-tools)
      --budget N        Maximum SKILL.md bytes (default: ${defaultBudget})
      --reference-budget N  Maximum bytes per reference (default: ${defaultReferenceBudget})
      --allow GLOB      Include matching names (* and ?, repeatable)
      --deny GLOB       Exclude matching names (repeatable, wins)
      --no-destructive  Exclude destructive hints and high-risk verbs
      --read-only       Require readOnlyHint: true and no destructive flags
      --max-output N    Default runner output limit in bytes or KiB (16k)
      --dry-run         Validate and report without writing
  -h, --help            Show help

File and stdin compilation are offline. Remote listing reads MCP_AUTH_TOKEN.
At call time set UPSTREAM_URL and optionally MCP_AUTH_TOKEN.`;

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    help: { type: "boolean", short: "h" }, out: { type: "string", short: "o", default: "out" },
    name: { type: "string" }, budget: { type: "string" }, "reference-budget": { type: "string" }, "max-output": { type: "string" },
    allow: { type: "string", multiple: true }, deny: { type: "string", multiple: true },
    "no-destructive": { type: "boolean" }, "read-only": { type: "boolean" }, "dry-run": { type: "boolean" }
  } });
  if (values.help) return console.log(help);
  if (positionals.length !== 1) throw new Error(help);
  const [input] = positionals;
  const remote = /^https?:\/\//i.test(input) ? await remoteTools(input) : undefined;
  const catalog = ingest(remote?.raw ?? readFileSync(input === "-" ? 0 : input, "utf8"));
  if (remote) catalog.inputBytes = remote.inputBytes;
  const { files, stats: s } = compileCatalog(catalog, {
    budget: values.budget === undefined ? defaultBudget : Number(values.budget),
    referenceBudget: Number(values["reference-budget"] ?? defaultReferenceBudget),
    allow: values.allow, deny: values.deny, name: values.name,
    noDestructive: values["no-destructive"], readOnly: values["read-only"],
    maxOutput: values["max-output"] === undefined ? undefined : outputLimit(values["max-output"])
  });
  for (const warning of s.warnings) console.error("Warning:", warning);
  const check = spawnSync(process.execPath, ["--input-type=module", "--check"], {
    input: files["scripts/call.mjs"], windowsHide: true
  });
  if (check.status !== 0) throw new Error("Generated script failed syntax validation.");
  console.log(`Tools   ${s.tools} / ${s.total}`);
  console.log(`${remote ? "tools/list replies" : "Input"}   ${s.inputBytes} B`);
  console.log(`SKILL.md   ${s.skillBytes} / ${s.budget} B`);
  for (const g of s.groups) console.log(`  ${g.path}   ${g.bytes} B   (${g.withSkillBytes} B loaded)`);
  console.log(`All references   ${s.referenceBytes} B\nscripts/call.mjs   ${s.runnerBytes} B`);
  if (values["dry-run"]) return;
  const dir = values.out;
  await mkdir(dir, { recursive: true });
  if ((await readdir(dir)).length) throw new Error("Output folder is not empty. Choose a new --out directory.");
  for (const sub of ["references", "scripts"]) await mkdir(join(dir, sub));
  for (const [file, body] of Object.entries(files)) await writeFile(join(dir, file), body, { flag: "wx" });
  console.log("Wrote", dir);
}

main().catch(error => {
  console.error("mcp2skills:", error instanceof Error ? error.message : "Compilation failed.");
  process.exitCode = 1;
});
