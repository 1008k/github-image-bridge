# Image response probe

A standalone, temporary MCP compatibility probe used to isolate image response handling. It intentionally returns JSON-RPC directly without the MCP SDK. It is not part of the Image Bridge build, runtime or release assets.

## Deploy

After running npm ci at the repository root, run from this directory using the repository's installed Cloudflare CLI (cf):

```sh
npx --no-install cf deploy
```

The local configuration uses a separate Worker named `image-response-probe`. Check the target account and ensure that name is not used by an unrelated Worker before deploying. Enable its workers.dev endpoint if necessary. Connect the MCP client to `https://<worker>.<account-subdomain>.workers.dev/mcp` without authentication. The `/health` endpoint returns the probe version. The Worker serves only fixed synthetic test data; it has no secrets, GitHub access, storage or production bindings. Deploy temporarily, not as a public service.

## Cases

All image cases return the same 32×32 PNG in version 0.0.2.

| Tool | Text | Image | structuredContent | outputSchema |
| --- | --- | --- | --- | --- |
| a_image | No | Yes | No | No |
| b_text_image | Yes | Yes | No | No |
| c_structured | Yes | Yes | Yes | No |
| d_schema | Yes | Yes | Yes | Yes |
| e_text | Yes | No | No | No |

Refresh the client's tool definitions after changes. Check image bytes and actual visual recognition separately, alongside metadata, and record the client/version, date, probe version and result. Do not infer image delivery from metadata alone.

## Observations (December 2026)

In the tested ChatGPT integration, v0.0.1 cases A/B/C delivered image blocks, D delivered only schema-shaped metadata, and E delivered text. The initial PNG failed decoding. With v0.0.2, A/B visually decoded successfully; C/D returned older v0.0.1 results during that run, so do not treat those as fresh visual tests.

Image Bridge v1.2.2 removed only the advertised download outputSchema while retaining internal Zod validation, text, structuredContent and image blocks. After refreshing/reconnecting the client, two repository WebP images were visually recognized, and metadata_only continued to omit images. See [PR #22](https://github.com/1008k/github-image-bridge/pull/22). This establishes the compatibility issue in the tested integration, not a universal MCP limitation or the date of any client-side change.

## Cleanup

Remove the temporary MCP connection from the client, then delete only the `image-response-probe` Worker in the Cloudflare dashboard. Do not delete the production Image Bridge Worker. No persistent resources are created by this probe.
