import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { chmod, readFile } from "node:fs/promises";
import { resolve } from "node:path";

const read = async path => (await readFile(path, "utf8")).replaceAll("\r\n", "\n");
const raw = {
  name: "raw-templates",
  setup(build) {
    build.onResolve({ filter: /\?raw$/ }, args => ({
      path: resolve(args.resolveDir, args.path.slice(0, -4)), namespace: "raw"
    }));
    build.onLoad({ filter: /.*/, namespace: "raw" }, async args => ({
      contents: await read(args.path), loader: "text"
    }));
  }
};
const shared = { bundle: true, target: "es2022", plugins: [raw], legalComments: "none" };

execFileSync(process.execPath, ["node_modules/typescript/bin/tsc", "-p", "tsconfig.types.json"], { stdio: "inherit" });
await build({ ...shared, entryPoints: ["src/core/index.ts"], format: "esm", outfile: "dist/core/index.js" });
await build({ ...shared, entryPoints: ["src/cli/index.ts"], format: "esm", platform: "node",
  external: ["../core/index.js"], outfile: "dist/cli/index.js" });
await chmod("dist/cli/index.js", 0o755);
