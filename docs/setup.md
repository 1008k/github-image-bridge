# Setup guide

[README](../README.md) · [日本語](setup.ja.md)

## Requirements

- Your own GitHub and Cloudflare accounts, with Workers, KV, Images and Rate Limiting bindings available.
- A remote MCP client supporting Streamable HTTP and OAuth. File attachments require client support for `openai/fileParams`; direct HTTPS URL imports use ordinary MCP tool arguments. Local binary uploads require a client capable of sending raw bytes over HTTPS PUT.
- Git, Node.js 22 or later, and npm for CLI installation.

This server is intended for a single user per deployment, not a shared hosted service. Cloudflare usage may incur charges; see [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [Images pricing](https://developers.cloudflare.com/images/pricing/).

## AI-assisted installation

Agents should inspect their available environment and permissions:

- With a safe interactive terminal, access to GitHub and npm, and cf, use the standard CLI setup.
- With Cloudflare API access, follow [direct API deployment](#direct-api-deployment), using release assets or a local build.
- Otherwise, guide the user through local CLI deployment and assist with client registration afterward.

No dedicated Cloudflare integration is required; confirm whether to connect, update, or create a new instance before changing an existing deployment.

Generate a cryptographically random connection key (256 bits recommended) and register it as `MCP_ACCESS_SECRET` if secure generation, storage and handoff are possible. Otherwise, guide the user to generate and save a valid key and enter it through a secure local secrets file or the Cloudflare dashboard for an existing Worker. The user should also register the PAT directly if no secure input channel is available.

Do not request GitHub PATs or Cloudflare credentials in chat. Avoid handing off the connection key through chat; only consider this in a private conversation if the user explicitly requests it and understands retention and access risks. Rotate exposed keys.

### Installation handoff

When finishing the installation attempt, distinguish completed steps, remaining steps and verification results. Provide the following information so the user can complete any manual work. Do not regenerate or reset credentials that are already configured.

- If a PAT is still needed, provide the direct [prefilled PAT creation form](https://github.com/settings/personal-access-tokens/new?name=GitHub+Image+Bridge&description=Image+transfer+and+transformation+via+MCP&contents=write) and the resource owner, repositories, expiration and Contents permission to select.
- If a connection key is still needed, provide the generation command below and secure storage instructions. Otherwise, explain how to access the saved key or use the key the user configured.
- A direct link to the deployed Worker's settings in the Cloudflare dashboard, using the confirmed account and Worker name.
- Missing secret names and required values: actual Worker HTTPS origin for `MCP_BASE_URL`, comma-separated allowed owners for `GITHUB_ALLOWED_OWNERS`, fine-grained PAT for `GITHUB_TOKEN`, and connection key for `MCP_ACCESS_SECRET`. Explain secure entry without displaying actual PAT or key values.
- The actual health check URL (including `/health`) and its result, explicitly marking unverified checks.
- MCP registration name (GitHub Image Bridge), actual endpoint (including `/mcp`), Streamable HTTP and OAuth, required scopes and connection key entry instructions. If client registration cannot be performed directly, guide the user through it.

Once deployment is complete, remind the user to save the actual MCP URL (including `/mcp`) and securely store the connection key (TOKEN) in a password manager or equivalent secure storage. Do not display the key in the handoff. These two values can be reused to connect additional MCP clients without redeploying.

If an actual URL cannot yet be determined, for example because the Worker has not been created, explain how to obtain it and what remains to be done rather than guessing.

## Install with the CLI

Choose the latest stable tag from [GitHub Releases](https://github.com/1008k/github-image-bridge/releases), clone that version (no fork required), and authenticate with Cloudflare:

```sh
# Replace X.Y.Z with the published release tag.
git clone --branch X.Y.Z https://github.com/1008k/github-image-bridge.git
cd github-image-bridge
npm ci
npx cf auth login
npx cf auth whoami
```

Confirm the target account and that no unrelated Worker uses the name `github-image-bridge`. Enable your workers.dev subdomain in the Cloudflare dashboard if necessary. To deploy a separate instance (including a test instance), change `worker.name` in `cloudflare.config.ts` before building or deploying, use an independent OAuth KV namespace and connection key, and set `MCP_BASE_URL` to the new Worker origin.

### Create a GitHub fine-grained PAT

Open the [PAT creation form](https://github.com/settings/personal-access-tokens/new?name=GitHub+Image+Bridge&description=Image+transfer+and+transformation+via+MCP&contents=write) with the name and Contents permission prefilled. Select the resource owner, required repositories and expiration. Use Contents: Read and write for uploads and transformations, or Read-only for downloads.

### Configure variables and secrets

Generate and securely save a random connection key (256 bits recommended; 32–256 printable ASCII characters without spaces). In a private, unrecorded terminal:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Create a private local file named `secrets.deploy.json` using a secure editor:

```json
{
  "MCP_BASE_URL": "https://github-image-bridge.YOUR-SUBDOMAIN.workers.dev",
  "GITHUB_ALLOWED_OWNERS": "your-name",
  "GITHUB_TOKEN": "YOUR_FINE_GRAINED_PAT",
  "MCP_ACCESS_SECRET": "YOUR_RANDOM_CONNECTION_KEY"
}
```

Use the actual Worker HTTPS origin without a path and comma-separated allowed owners. All four settings are declared as secret bindings. Keep the file out of version control (ignored by this repository), restrict access to it, and remove it after deployment and verification succeed. Keep the connection key in secure storage for future client registrations. The PAT must remain valid in the Worker's secret binding but does not need to be retained for client registration. Do not put real values in commands or chat. For an existing Worker, update individual values securely in the Cloudflare dashboard. If a PAT may have been exposed, revoke it and replace it. If a connection key may have been exposed, rotate it and reauthorize clients.

### Deploy

```sh
npm run deploy -- --secrets-file secrets.deploy.json
```

The CLI provisions the OAuth KV and configures the Images and Rate Limit bindings. Record the public URL and check that `/health` returns HTTP 200 with JSON `status: "ok"` and the deployed `version` before connecting. If deployment fails, inspect the Worker and KV before retrying; do not blindly delete resources.

## Connect an MCP client

One deployment can serve multiple MCP clients for the same user. Keep the following two values for future registrations:

- MCP URL: the Worker HTTPS endpoint including `/mcp`.
- TOKEN: the connection key configured as `MCP_ACCESS_SECRET`. Store it securely, for example in a password manager, and enter it on the authorization page of each client.

The GitHub PAT remains in the Worker and is not needed for client registration. TOKEN here means the connection key, not an OAuth access token or a temporary upload token.

1. After configuration is applied, verify that `/health` returns HTTP 200. Versions before 1.1.1 return plain `ok` without a version.
2. Register the Worker URL with `/mcp` appended in a Streamable HTTP and OAuth capable MCP client.
3. Enter the connection key on the authorization page. The page supports English and Japanese and allows retrying an incorrect key.
4. Authorize access to GitHub Image Bridge (`mcp:access`). GitHub read/write permissions follow the PAT; write tools may be listed even with a read-only PAT, but GitHub rejects writes.

Start with a download, then test URL imports, file uploads (if supported), and transformations on an existing working branch. Do not redeploy, generate or rotate a key just to add or reconnect a client.

See the [release notes](https://github.com/1008k/github-image-bridge/releases) for version-specific verification.

## Updating

New [GitHub releases](https://github.com/1008k/github-image-bridge/releases) do not automatically update your deployed Worker. To receive release notifications, select **Watch → Custom → Releases** on GitHub. Read the release notes before updating. Compare the deployed `version` from `/health` with the latest stable release; if the response is plain `ok`, the exact version is not available.

To ask an AI agent to update an existing deployment:

> Follow https://github.com/1008k/github-image-bridge/blob/main/docs/setup.md#updating to update my existing GitHub Image Bridge Worker to the latest stable release. Preserve its settings, secrets and OAuth KV.

For a deployment installed through the API, follow [direct API deployment](#direct-api-deployment) using the latest stable release assets. For CLI installations, use the steps below.

From the original checkout, confirm the account, Worker name and existing KV namespace ID before deployment. Preserve local configuration for renamed instances.

```sh
git fetch --tags
# Replace X.Y.Z with the published release tag.
git switch --detach X.Y.Z
npm ci
npx cf auth whoami
npm run deploy
```

Do not provision a replacement KV for an existing instance. If necessary, set its existing namespace ID in the local configuration before deploying. After updating, verify that the OAuth KV and four secrets are retained. Clients authorized with the former read/write scopes must reconnect and authorize again; the existing connection key and PAT can be reused. After deployment, refresh the MCP tool definitions in the client. If new arguments are still missing, reconnect or re-register the MCP server if necessary; reuse the existing connection key. Verify a download and the workflows you use on a working branch.

## Manual setup and recovery

Inspect the existing Worker and bindings before completing missing configuration. Never regenerate the connection key merely to recover a deployment.

### Direct API deployment

Download `oauth.js`, `worker.config.json`, `LICENSE` and `SHA256SUMS` from the same stable [GitHub release](https://github.com/1008k/github-image-bridge/releases) and verify the SHA-256 checksums. These prebuilt files contain no user-specific settings. If the environment can retrieve, verify and transfer the files to the API, Git and npm builds are unnecessary. Do not paste the bundle into chat or reconstruct it.

If release assets cannot be retrieved, use the same four files from the [dist branch](https://github.com/1008k/github-image-bridge/tree/dist) instead. Check `package.json` against the intended stable release, retrieve all files from the same commit, and verify the checksums before deploying. If neither source of prebuilt assets is available, build from source:

```sh
npm ci
npx cf build
```

For a local build, use `.cloudflare/output/v1/workers/default/worker.config.json` and bundled modules (entry point `.cloudflare/output/v1/workers/default/bundle/oauth.js`), not the unbundled source entry point. The deployment configuration is [cloudflare.config.ts](../cloudflare.config.ts); see the [Cloudflare Build Output documentation](https://developers.cloudflare.com/cf/projects/). Configure an independent OAuth KV, Images, Rate Limit, public URL and the four secrets above. Preserve the existing KV and secrets during updates. If the generated bundle cannot be transferred safely, use the CLI on the user's machine.

For direct script uploads, explicitly enable the Worker's workers.dev route using `POST /accounts/{account_id}/workers/scripts/{script_name}/subdomain` with `{"enabled":true}`; `workersDev: true` in the build configuration does not itself activate the route when using the API directly. Ensure the account's workers.dev subdomain already exists.

When updating with `PUT /accounts/{account_id}/workers/scripts/{script_name}`, include `"keep_bindings": ["secret_text"]` in the multipart upload metadata to retain all four existing secrets. Supply the existing OAuth KV namespace ID and required Images and Rate Limit bindings in the upload metadata. Omitting secret retention may remove the secrets. Check the deployed `version` via `/health` and confirm an already authorized MCP client can still download after the update. See the [Worker upload metadata reference](https://developers.cloudflare.com/workers/configuration/multipart-upload-metadata/).

## Tools

### Upload

`upload_github_image` accepts `{file?, repo, branch, path}`. When `file` is supplied, the client passes it through `openai/fileParams` with required `file_id` and `download_url`. Specify a repository (e.g. `your-name/example`), an existing branch and a relative image path. Missing branches are rejected; existing files are rejected by default.

For a client that can send a local binary file over HTTPS, omit `file`. The tool returns `upload_url`, `upload_token`, `method: "PUT"`, `expires_in: 300` and `max_bytes`. Before expiry, send the raw file bytes to that URL with the Authorization header `Bearer <upload_token>`. For example, in a POSIX shell with tracing disabled (`set +x`), use runtime-provided variables and pass the authorization header through standard input rather than curl's command arguments. Never print or log the token:

```sh
printf 'Authorization: Bearer %s\n' "$UPLOAD_TOKEN" | \
  curl --disable --fail --request PUT --header @- --data-binary @"$IMAGE_PATH" "$UPLOAD_URL"
```

The destination and optional conversion/replacement conditions are fixed by the signed grant. The PUT response contains the usual commit and image metadata; issuing a grant alone does not save anything. If it expires, request another grant. The grant is not a strictly single-use token; the create-only and expected blob SHA checks still apply. Do not automatically retry a replacement after a conflict.

`import_github_image` accepts `{url, repo, branch, path}` and uses the same validation and save pipeline. Provide a trusted direct HTTPS image URL accessible to the Worker, without redirects or additional authentication headers. Do not invent URLs or copy signed URLs into chat. The client must be able to supply an actual image URL; this tool does not generate images or resolve provider-specific file IDs. Private GitHub raw URLs may return HTTP 404 without authentication; the server does not send the GitHub PAT to URL imports. Use the repository transform tool for GitHub images instead. Redirecting GitHub URLs are not supported.

Both upload and import accept an optional `transform` object (the same conversion options as the transform tool, including required `format`). For example, set `path` to `assets/hero.webp` and `transform` to `{"format":"webp","width":1200,"quality":85}`. With Images enabled, the input limit is 20 MB and the saved output limit is 5 MB. Only the final image is committed; failed conversions do not save files.

Successful MCP operations return both text and MCP `structuredContent`. Direct PUT returns JSON with the same save metadata.

Uploads and downloads support PNG, WebP, JPEG (.jpg/.jpeg), GIF, AVIF, APNG, ICO and ICNS, up to 5,000,000 bytes. The actual format must match the extension (APNG may use `.apng` or `.png`); ordinary transfers do not convert images.

### Download

`download_github_image` accepts `{repo, path, ref?, metadata_only?}`. The default branch is used when `ref` is omitted. The tool reads binary data via the GitHub Contents Raw API within the configured owner and PAT permissions, validates format and size, and returns MCP image content unless `metadata_only: true` is set to receive format, size, Git blob SHA (`blob_sha`) and SHA-256 of the actual bytes without image content. It does not create a ChatGPT file ID. Display and editing support depend on the client.

### Transform

`transform_github_image` uses Cloudflare Images to transform a repository image and save it to an existing working branch. `ref` identifies the source branch, tag or commit; optional `branch` selects the destination (defaults to `ref`). The original is preserved by default.

```json
{
  "repo": "your-name/example",
  "ref": "main",
  "branch": "feature/optimize-images",
  "path": "assets/example.png",
  "output_path": "assets/example.webp",
  "format": "webp",
  "quality": 85,
  "width": 1200
}
```

Output formats: WebP, AVIF, JPEG, PNG and GIF. Resize, adjust quality and colors, remove backgrounds, trim borders and more.

- `segment: "foreground"`: remove the background using AI; use WebP or PNG to preserve transparency.
- `trim: "border"`: automatically trim borders.
- `background: "#ffffff"`: fill transparent areas with white.
- `fit: "cover"`, `gravity: "auto"`: crop using automatic point-of-interest detection.

See the tool schema and [Cloudflare Images binding documentation](https://developers.cloudflare.com/images/optimization/binding/) for supported options and defaults. Maximum input is 20 MB; maximum output is 5 MB. The response includes the destination, commit SHA, Git blob SHA, image SHA-256, original and converted sizes and reduction ratio (which can be negative if the output grows). No image content is returned by the transform tool, and no intermediate files are stored persistently.

### Replace an existing image

All three write tools accept optional `expected_blob_sha`. Only use it for an explicitly requested replacement. Retrieve `blob_sha` for the destination path and destination branch with `download_github_image` and `metadata_only: true` (or use GitHub metadata). Pass that SHA, not `sha256`, to the write tool. A missing destination, mismatched SHA or concurrent change is rejected; do not automatically refresh the SHA and retry without verifying the intended replacement. No deletion is required.

Successful saves return `github_url`, a GitHub file link pinned to the saved commit when available. Downloads return a file link for the specified ref or the default branch when it can be resolved. Successful transfers include `width` and `height` in pixels when available from Images.info(). Unsupported formats, missing bindings and inspection failures omit these optional fields. Alpha/transparency is not reported. Private files still require GitHub access. A pending upload grant is not a saved file.

Operation errors include a machine-readable `code`, plus `http_status` or `current_blob_sha` when available. MCP errors retain human-readable text followed by a JSON details line; direct PUT errors retain the `error` field. `FILE_EXISTS`, `SHA_MISMATCH`, `EXT_MISMATCH` and other codes help distinguish failures. An observed SHA is not permission to overwrite or proof that a path is a regular file. Replace only when explicitly requested, with the existing destination checks; do not automatically retry a failed write.

`GITHUB_WRITE_UNKNOWN` means the write outcome could not be established. Retrieve and verify the destination before retrying. If GitHub reports a successful write but its response body is unreadable, the save remains successful; unavailable `commit_sha` and `blob_sha` values are `null`, and the file URL points to the destination branch. Conflict SHA hints are returned only when corroborated by a regular file in the Git tree. Direct PUT uses HTTP 409 for conflicts, 413 for size limits, 502 for upstream failures, 504 for identified upstream timeouts, and 400 for other input errors.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| HTTP 503 | Four runtime settings and required bindings |
| HTTP 400 (server URL) | MCP URL origin matches MCP_BASE_URL |
| Authorization failure | Connection key and client reauthorization |
| Repository access failure | PAT expiration, resource owner, repository selection, Contents permission and allowed owners |
| Missing tools or new arguments | Refresh the client's tool definitions; reconnect if necessary. Verify deployed version and Images binding (for transforms) |
| Write rejected | PAT Contents: Read and write, destination branch and path |
| Direct PUT HTTP 401 or expired authorization | Request a new grant; verify the connection and destination, do not log the token |
| Direct PUT HTTP 429 | Respect the Retry-After header; obtain a fresh grant if needed |
| Destination exists or blob SHA mismatch | Confirm the intended replacement and destination's current blob SHA before retrying |
| Reauthorization required | OAuth KV binding and client connection state |

Restrict PAT permissions and never record credentials or signed URLs in logs, command arguments, repositories or chat. Public GitHub repositories may be readable outside the PAT's selected repository list, so restrict allowed owners as well. Image download URLs must use HTTPS; local/internal hostnames, IP literals and redirects are rejected, but resolved DNS addresses are not validated. Do not operate this server as a public multi-user service.

## Development

```sh
npm ci
npm run check
```

See the [project specification](project-spec.md) and [agent instructions](../AGENTS.md) for development constraints.

Update dependencies with npm and commit both `package.json` and `package-lock.json`. Use the official npm registry when generating the lockfile so installation remains independent of runner-specific mirrors.

### Release (maintainers)

After merging the version update, run [Release](https://github.com/1008k/github-image-bridge/actions/workflows/release.yml) on `main` when ready. No version input is needed. The workflow tests, builds, publishes the release with generated notes and assets, and mirrors the latest release to `dist`.

If it fails, rerun the original workflow run to use the same commit. Published assets and tags are not overwritten. If an incomplete draft has inconsistent assets, inspect and remove only that unpublished draft (keep its tag), then rerun.
