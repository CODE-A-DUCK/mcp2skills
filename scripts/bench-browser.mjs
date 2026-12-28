import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
const paths = new Set(["/scripts/bench.mjs", "/dist/core/index.js", "/test/fixtures.mjs"]);
const server = createServer(async (req, res) => {
  if (req.url === "/") return res.end('<body><script type="module" src="/scripts/bench.mjs"></script>');
  if (!paths.has(req.url)) return res.writeHead(404).end();
  res.setHeader("Content-Type", "text/javascript");
  res.end(await readFile("." + req.url));
});
server.listen(0, "127.0.0.1", () => {
  const chrome = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
  const child = spawn(chrome, ["--headless", "--dump-dom", "--no-first-run",
    "http://127.0.0.1:" + server.address().port], { windowsHide: true, timeout: 30000 });
  let html = "";
  child.stdout.on("data", data => html += data);
  child.on("error", console.error);
  child.on("close", () => {
    server.close();
    const rows = html.match(/Synthetic[^<]+/);
    if (!rows) throw new Error("Chrome benchmark failed. Check CHROME_PATH.");
    console.log("Catalog | Tools | Input | SKILL.md | P50 B | Max B | Hops | Chrome ms");
    console.log(rows[0]);
  });
});
