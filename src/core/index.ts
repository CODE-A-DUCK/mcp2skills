import { ingest } from "./ingest.js";
import { filterTools } from "./filter.js";
import { emit, lint, bytes } from "./skill.js";
import type { Catalog, Compilation, Options } from "./types.js";

export type * from "./types.js";
export { ingest, filterTools, lint, bytes };
export const defaultBudget = 4096;
export const defaultReferenceBudget = 8192;

export function compileCatalog(catalog: Catalog, options: Options = {}): Compilation {
  const { budget = defaultBudget, referenceBudget = defaultReferenceBudget, name = "mcp-tools", maxOutput } = options;
  if (!Number.isSafeInteger(budget) || budget < 1) throw new Error("Budget must be a positive byte count.");
  if (!Number.isSafeInteger(referenceBudget) || referenceBudget < 1) throw new Error("Invalid reference budget.");
  if (maxOutput !== undefined && (!Number.isSafeInteger(maxOutput) || maxOutput < 64)) {
    throw new Error("Output limit must be at least 64 bytes.");
  }
  if (name.length > 64 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) {
    throw new Error("Use a lowercase slug of up to 64 characters for the skill name.");
  }
  const tools = filterTools(catalog.tools, options);
  if (!tools.length) throw new Error(options.readOnly
    ? "No tools match. Read-only requires readOnlyHint: true and no destructive flags."
    : "No tools selected. Adjust your filters.");
  const { files, pages, warnings } = emit(name, tools, budget, referenceBudget, maxOutput);
  lint(files, tools, budget);
  const skillBytes = bytes(files["SKILL.md"]);
  const sizes = new Map(Object.keys(files).filter(p => p.startsWith("references/")).map(p => [p, bytes(files[p])]));
  const groups = pages.map(page => {
    const path = "references/" + page.path;
    const size = sizes.get(path)!;
    const indexBytes = page.via ? sizes.get(page.via)! : 0;
    return { path, bytes: size, tools: page.names.length, via: page.via, withSkillBytes: size + skillBytes + indexBytes };
  });
  for (const t of catalog.tools) {
    if (t.readOnly && t.destructive) warnings.push(t.name + ": readOnlyHint conflicts with destructive indicators.");
  }
  return { files, stats: { warnings,
    tools: tools.length, total: catalog.tools.length, inputBytes: catalog.inputBytes,
    skillBytes, budget, groups, referenceBytes: [...sizes.values()].reduce((n, size) => n + size, 0),
    runnerBytes: bytes(files["scripts/call.mjs"])
  } };
}

export function compile(raw: string, options?: Options) {
  return compileCatalog(ingest(raw), options);
}
