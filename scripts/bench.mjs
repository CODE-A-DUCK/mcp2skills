import { compile } from "../dist/core/index.js";
import { mcpLarge } from "../test/fixtures.mjs";

const seed = JSON.parse(mcpLarge).result.tools;
function synthetic(count) {
  if (count === seed.length) return mcpLarge;
  return JSON.stringify({ tools: Array.from({ length: count }, (_, i) => {
    const tool = seed[i % seed.length];
    return { ...tool, name: tool.name + "_" + i };
  }) });
}

function measure(name, raw, options = {}) {
  const { files, stats: s } = compile(raw, options);
  const times = Array.from({ length: 9 }, () => {
    const start = performance.now();
    compile(raw, options);
    return performance.now() - start;
  });
  const ms = times.sort((a,b) => a-b)[4];
  const encoder = new TextEncoder();
  for (const g of s.groups) {
    const route = ["SKILL.md", g.via, g.path].filter(Boolean);
    const total = route.reduce((sum, path) => sum + encoder.encode(files[path]).length, 0);
    if (total !== g.withSkillBytes) throw new Error("Incorrect byte total for " + g.path);
  }
  const loads = s.groups.flatMap(g => Array(g.tools).fill(g.withSkillBytes)).sort((a,b) => a-b);
  const hops = s.groups.reduce((n,g) => n + g.tools * (g.via ? 2 : 1), 0) / s.tools;
  return [name, s.tools, s.inputBytes, s.skillBytes, loads[Math.ceil(s.tools/2)-1],
    loads.at(-1), hops.toFixed(2), ms.toFixed(2)].join(" | ");
}

const rows = [60, 200, 1000].map(n => measure("Synthetic", synthetic(n)));
if (typeof document === "undefined") {
  rows.push(measure("Synthetic (1 KiB index)", synthetic(1000), { budget: 1024 }));
  const { readFileSync } = await import("node:fs");
  const read = slug => readFileSync("examples/snapshots/" + slug + ".json", "utf8");
  for (const {name, slug} of JSON.parse(read("sources"))) rows.push(measure(name, read(slug)));
  console.log("Catalog | Tools | Input | SKILL.md | P50 B | Max B | Hops | Node ms");
  console.log(rows.join("\n"));
} else {
  document.body.textContent = rows.join("\n");
}
