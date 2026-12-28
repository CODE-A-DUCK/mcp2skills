# mcp2skills 0.0.2

Skill descriptions now identify representative actions from selected tools. Reference files keep full tool descriptions, including prerequisites after abbreviations and sentence breaks.

## Public call evidence

On 2026-12-28, `npm run test:live` listed [OpenAI Docs](https://developers.openai.com/mcp) without credentials. It selected `list_openai_docs` from 5 tools using `--read-only --allow list_openai_docs`, compiled into a fresh temporary directory and ran `node out/scripts/call.mjs list_openai_docs '{"limit":1}'` with only the endpoint configured. The call succeeded with one content item and 608 UTF-8 bytes of text. Future responses can change.

The stored [snapshot sources](../examples/snapshots/sources.json) identify the original endpoints and collection dates. `npm run bench` uses the saved JSON-RPC replies without making any requests.

## Distribution

1. Run `npm ci`, `npm test`, `npm run bench`, `npm run bench:browser`, `npm run test:live` and `npm pack`.
2. Inspect `tar -tvf` for the CLI executable bit. Windows can archive the entry as 0644 even after chmod. Use a POSIX build or restore mode 0755 in the archive before testing. In a clean directory, install the tarball offline. Verify the binary, a local compilation, the generated script syntax and the package import.
3. Verify the npm name and repository metadata. Publish the tested tarball and verify the public CLI before linking from MCP Slimmer.

The checked archive contains 11 files (16,497 bytes), SHA-256 `7828f142fe82e510c050037db638db3fa8d8f2ca8fb97441a39efd4fd955bce4`. Stage the verified file with `npm stage publish ./mcp2skills-0.0.2.tgz --access public` and approve it on npm.
