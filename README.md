# mcp2skills

A deterministic compiler that turns large, stateless MCP catalogs into portable Agent Skills with a zero-dependency Node runner.

Built for agents with shell access that use Skills and the CLI. Filter tools once, review the generated files in Git, and reuse them across clients without configuring a permanent MCP connection in each one. The agent starts with `SKILL.md`, reads argument details from `references/` on demand, and runs `scripts/call.mjs` to call the upstream server. Compiling a local catalog needs no model, account, or proxy.

For small catalogs, an extra file read can outweigh the byte savings. The runner supports stateless Streamable HTTP only. Servers requiring a handshake, stdio, or interactive OAuth are unsupported. If your agent lacks shell or filesystem access, [MCP Slimmer](https://github.com/CODE-A-DUCK/MCP-Slimmer) can limit tool output over HTTP.

Save your MCP `tools/list` response as `tools.json`, then run:

```sh
npx mcp2skills@0.0.2 tools.json --out ./mcp-tools
```

## Measured loading cost (0.0.2 source)

UTF-8 bytes, one equally weighted lookup per tool. P50 and max include SKILL.md, any intermediate index and the target reference. Hops count links followed after SKILL.md assuming the correct path. These figures exclude the runner, network calls and model decisions.

| Catalog | Tools | Input | SKILL.md | P50 | Max | Hops | Chrome ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Synthetic | 60 | 218815 | 1796 | 7264 | 7308 | 1 | 2.2 |
| Synthetic | 200 | 729931 | 4078 | 11704 | 11917 | 1 | 6.7 |
| Synthetic | 1000 | 3650061 | 396 | 13833 | 14241 | 2 | 28.0 |
| Synthetic (1 KiB index) | 1000 | 3650061 | 396 | 13833 | 14241 | 2 | — |
| Cloudflare Docs | 2 | 2966 | 425 | 1315 | 1315 | 1 | — |
| OpenAI Docs | 5 | 4327 | 529 | 2559 | 2559 | 1 | — |
| DeepWiki | 3 | 3010 | 415 | 1756 | 1756 | 1 | — |

The skill description lists representative actions from selected tools. References retain the full tool descriptions, including prerequisites, with whitespace normalized and Markdown escaped. On the 1,000-tool fixture, both budgets need two hops. The largest path loads 396 B of SKILL.md, 5,804 B of INDEX.1.md and 8,041 B of repositories.4.md. The 12,288 B bound applies only to one-hop paths under default budgets with no oversized tool.

After building from source, run `npm run bench` for Node and saved snapshots, or `npm run bench:browser` for Chrome (set `CHROME_PATH` outside the default Windows installation). Each size has one untimed warmup and nine timed synchronous compiles. Times are medians and exclude rendering. Results vary by machine. For small catalogs an extra read can outweigh the byte savings.

## Try it locally

Use Node.js 22.18+ and npm. From a source checkout, run the following commands.

```sh
npm ci
npm run build
node dist/cli/index.js examples/tools.json --name mcp-tools --out ./mcp-tools
```

The output directory must be new or empty. The same command accepts `-` for stdin, a JSON array, an object with `tools` or a JSON-RPC response containing `result.tools`. Supply all pages when importing a local snapshot.

```text
mcp-tools/
  SKILL.md
  references/issues.md
  references/repos.md
  scripts/call.mjs
```

The sample is a fictional catalog. To run a real read-only example, compile the public OpenAI Docs catalog and run the generated script from the skill directory.

```sh
node dist/cli/index.js https://developers.openai.com/mcp --read-only --name openai-docs --out ./openai-docs
cd openai-docs
export UPSTREAM_URL=https://developers.openai.com/mcp
node scripts/call.mjs list_openai_docs '{"limit":1}' --max-output 16k
```

In PowerShell 7, set `$env:UPSTREAM_URL = 'https://developers.openai.com/mcp'`. No install is needed inside a generated skill. Public calls can run without a token. Clear any unrelated `MCP_AUTH_TOKEN` before connecting to another service.

## CLI options

| Option | Behavior |
| --- | --- |
| `--allow 'docs_*'` | Include matching names. Repeat for alternatives. Glob operators are `*` and `?`. |
| `--deny '*admin*'` | Exclude matching names, even when allowed. Repeat as needed. |
| `--no-destructive` | Remove `destructiveHint: true` and names containing the words delete, remove, destroy, drop, purge, revoke, truncate, wipe, terminate, reset, shutdown, overwrite or disable. A leading get, list, read, describe or check suppresses the name heuristic only. |
| `--read-only` | Require `readOnlyHint: true` and reject conflicting destructive flags or names. Unmarked tools are excluded. |
| `--budget 4096` | Cap the complete index, including frontmatter, in bytes. Default is 4 KiB. |
| `--reference-budget 8192` | Cap each reference file in UTF-8 bytes. Defaults to 8 KiB. |
| `--max-output 16k` | Set the default output cap for the generated runner. Off by default. The caller can override it. |
| `--name mcp-tools` | Lowercase slug for the skill, at most 64 characters. |
| `--out ./out` | Choose the destination. Defaults to `out`. |
| `--dry-run` | Validate and report without writing files. Remote inputs still fetch the catalog. |

Both risk filters default to off. They rely on names and upstream hints. Enforce permissions at the upstream service. The runner checks the retained tool names and required argument keys. The server validates full argument values. The compiler stops on empty selections.

The compiler groups tools by resource, stripping a leading namespace from longer names when it covers over 75% of the catalog. It recognizes leading and trailing verbs and simple plural pairs. For example, `github_create_pull_request` and `github_list_pull_requests` share `pull-requests.md`. Singletons and unsafe filenames go into `general.md`. Large groups split at tool boundaries into files such as `issues.md` and `issues.2.md`.

The compiler merges small groups, sorts tools by name and labels split pages with their first tool. If direct links exceed the budget, SKILL.md links to one level of INDEX files. Compilation stops if even those links cannot fit. An oversized tool gets its own file with a warning in `stats.warnings`. Conflicting read-only and destructive signals also produce warnings and are excluded by the read-only filter.

Examples prefer const, the first supplied example, default and then enum. Common formats and basic constraints supply placeholders. Patterns are preserved without running them. Review upstream examples before distributing generated files.

## Network and output

- The CLI calls `tools/list` directly and follows cursors. The runner calls `tools/call` directly. Both support JSON and SSE replies, use HTTPS except on loopback, reject redirects and stateful sessions, and time out after 30 seconds. Servers requiring a handshake, stdio or interactive OAuth are outside V1.
- Only `UPSTREAM_URL` sets the runtime endpoint. Only `MCP_AUTH_TOKEN` supplies a Bearer token for listing or calling. The compiler never copies connection settings into the skill. Use trusted destinations and inspect catalog text before sharing it. Do not put secrets in schemas or descriptions.
- A local report counts the original UTF-8 text. Remote input sums the matched JSON-RPC response bodies across pages, excluding SSE framing and unrelated notifications.
- The runner prints the MCP result as JSON. A positive byte limit of at least 64 accepts a `k` suffix for multiples of 1024. Oversized results become a marked preview with the original JSON byte count. The limit includes escaping and the trailing newline. A tool error keeps `isError` and sets a nonzero exit code.

## Library and verification

```js
import { compile } from "mcp2skills";
const { files, stats } = compile(rawJson, { budget: 4096, referenceBudget: 8192, noDestructive: true });
```

The compiler is deterministic and has no runtime dependencies. `files` maps relative paths to UTF-8 text. The shared core checks frontmatter, links, tool coverage and budget. The CLI additionally runs Node's syntax checker before writing.

```sh
npm test
npm run bench
npm run test:live
npm pack
```

The live check fetches public OpenAI Docs with a cleared token, compiles a single read-only tool in a temporary directory and calls it. The other tests need no public server.

MIT.
