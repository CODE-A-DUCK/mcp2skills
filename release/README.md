# mcp2skills 0.0.1

Resource grouping, bounded reference pages, a two-level index fallback and tool-weighted loading benchmarks.

## Public call evidence

On 2026-12-28, `npm run test:live` listed [OpenAI Docs](https://developers.openai.com/mcp) without credentials. It selected `list_openai_docs` from 5 tools using `--read-only --allow list_openai_docs`, compiled into a fresh temporary directory and ran `node out/scripts/call.mjs list_openai_docs '{"limit":1}'` with only the endpoint configured. The call succeeded with one content item and 608 UTF-8 bytes of text. Future responses can change.

The stored [snapshot sources](../examples/snapshots/sources.json) identify the original endpoints and collection dates. `npm run bench` uses the saved JSON-RPC replies without making any requests.

## Distribution

1. Run `npm ci`, `npm test`, `npm run bench`, `npm run bench:browser`, `npm run test:live` and `npm pack`.
2. Inspect `tar -tvf` for the CLI executable bit. Windows can archive the entry as 0644 even after chmod. Use a POSIX build or restore mode 0755 in the archive before testing. In a clean directory, install the tarball offline. Verify the binary, a local compilation, the generated script syntax and the package import.
3. Verify the npm name and repository metadata. Publish the tested tarball and verify the public CLI before linking from MCP Slimmer.

The checked archive contains 11 files (16,457 bytes), SHA-256 `d4dd46f6506829fb0667dc0b000a345786a1631bce4fe32f27a2755424fe81b3`. Publish it with `npm publish ./mcp2skills-0.0.1.tgz --access public`.
