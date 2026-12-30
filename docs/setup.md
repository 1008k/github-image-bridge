# Setup guide

[README](../README.md) · [日本語](setup.ja.md)

## Requirements

- Your own GitHub and Cloudflare accounts, with Workers, KV, Images and Rate Limiting bindings available.
- A remote MCP client supporting Streamable HTTP with OAuth or custom Bearer headers. File attachments require client support for `openai/fileParams`; direct HTTPS URL imports use ordinary MCP tool arguments. Local binary uploads require a client capable of sending raw bytes over HTTPS PUT.
- Git, Node.js 22 or later, and npm for CLI installation.

This server is intended for a single user per deployment, not a shared hosted service. Cloudflare usage may incur charges; see [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [Images pricing](https://developers.cloudflare.com/images/pricing/).

### Choose an installation path

| Path | Best for | Requires |
| --- | --- | --- |
| [AI-assisted installation](#ai-assisted-installation) | Delegating setup or updates to an AI agent | CLI or Cloudflare API access with your authorization |
| [Install with the CLI](#install-with-the-cli) | Deploying from your own terminal | Git, Node.js 22+, npm |
| [Direct API deployment](#direct-api-deployment) | Deploying prebuilt release assets without building locally | Cloudflare API access and SHA-256 verification |

## AI-assisted installation

Confirm whether to connect, update or create an instance. Use the CLI with a secure terminal, [direct API deployment](#direct-api-deployment) with Cloudflare API access, or guide the user through local installation. Generate and securely store the connection key when possible; otherwise guide the user through secret entry below. Never request PATs or Cloudflare credentials in chat. Do not expose connection keys in handoff reports.

### Installation handoff

Report completed, pending and unverified steps. Include direct links to the confirmed Worker's Cloudflare dashboard settings and `/health` URL with its result, plus the MCP registration name (GitHub Image Bridge), `/mcp` endpoint and [connection instructions](#connect-an-mcp-client). For a missing PAT, provide the direct prefilled creation link below and specify owner, repositories, expiration and Contents permission. For other missing secrets, give the names, required values and key-generation instructions without exposing credentials. Preserve configured secrets. If URLs are unknown, explain how to obtain them. Remind the user to save the MCP URL and TOKEN securely for reuse.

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

- **Values**: set `MCP_BASE_URL` to the actual Worker HTTPS origin without a path, and `GITHUB_ALLOWED_OWNERS` to a comma-separated list of allowed owners. All four settings are declared as secret bindings.
- **File handling**: keep `secrets.deploy.json` out of version control (ignored by this repository), restrict access to it, and delete it after deployment and verification succeed. Never put real values in commands or chat.
- **Credential retention**: keep the connection key in secure storage for future client registrations. The PAT must remain valid in the Worker's secret binding, but you do not need to keep it for client registration.
- **Updating or rotating**: update individual values securely in the Cloudflare dashboard. If a PAT may have been exposed, revoke and replace it. If a connection key may have been exposed, rotate it and reauthorize clients.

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

For custom HTTP clients and scripts, set a descriptive `User-Agent`, such as `GitHub-Image-Bridge/<version>` (using the deployed version) or `GitHub-Image-Bridge` if the version is unknown. An HTTP 403 response does not necessarily indicate a User-Agent issue; check the Cloudflare security events and other access restrictions before changing security settings.

### Optional fixed Bearer authentication

For non-interactive clients without OAuth, add a Worker secret named `MCP_API_TOKEN`. Use `gib_` followed by 64 lowercase hexadecimal characters generated from 32 cryptographically random bytes. Generate it securely and store it in the Cloudflare dashboard and the client's secret storage, separately from the connection key.

Use the same Streamable HTTP `/mcp` endpoint with the header `Authorization: Bearer <API_TOKEN>`. This is distinct from the OAuth connection key and temporary PUT token. OAuth remains the default when unset. The fixed token does not expire; rotate or remove it immediately if exposed. Previously issued PUT grants remain valid for up to 300 seconds. Preserve the optional secret when updating.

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

After updating:

- **Preserve KV and secrets**: do not provision a replacement KV for an existing instance. If necessary, set its existing namespace ID in the local configuration before deploying. Verify that the OAuth KV and all configured secrets (including the optional `MCP_API_TOKEN`) are retained; if the CLI removes the optional secret, restore it securely in the dashboard before testing fixed Bearer access.
- **Reconnect if needed**: clients authorized with the former read/write scopes must reconnect and authorize again using the existing connection key and PAT.
- **Refresh tool definitions**: refresh MCP tool definitions in your client. If new arguments are still missing, reconnect or re-register the MCP server using the existing connection key.
- **Verify**: test a download and the workflows you use on an existing working branch.

## Manual setup and recovery

Inspect the existing Worker and bindings before completing missing configuration. Never regenerate the connection key merely to recover a deployment.

### Direct API deployment

Download `oauth.js`, `worker.config.json`, `LICENSE` and `SHA256SUMS` from the same stable [GitHub release](https://github.com/1008k/github-image-bridge/releases) and verify the SHA-256 checksums. These prebuilt files contain no user-specific settings. If the environment can retrieve, verify and transfer the files to the API, Git and npm builds are unnecessary. Do not paste the bundle into chat or reconstruct it.

If release assets cannot be retrieved, use the same four files from the [dist branch](https://github.com/1008k/github-image-bridge/tree/dist) instead. Check `package.json` against the intended stable release, retrieve all files from the same commit, and verify the checksums before deploying. If neither source of prebuilt assets is available, build from source:

```sh
npm ci
npx cf build
```

- **Bundle output**: for a local build, use `.cloudflare/output/v1/workers/default/worker.config.json` and bundled modules (entry point `.cloudflare/output/v1/workers/default/bundle/oauth.js`), not the unbundled source entry point. The deployment configuration is [cloudflare.config.ts](../cloudflare.config.ts); see the [Cloudflare Build Output documentation](https://developers.cloudflare.com/cf/projects/).
- **Bindings and secrets**: configure an independent OAuth KV, Images, Rate Limit, public URL and the four secrets above. If the generated bundle cannot be transferred safely, use the CLI on the user's machine.
- **Enable `workers.dev` route**: for direct script uploads, explicitly call `POST /accounts/{account_id}/workers/scripts/{script_name}/subdomain` with `{"enabled":true}` (`workersDev: true` in the build configuration does not itself activate the route). Ensure the account's workers.dev subdomain already exists.
- **Preserve secrets on update**: when updating with `PUT /accounts/{account_id}/workers/scripts/{script_name}`, include `"keep_bindings": ["secret_text"]` in the multipart upload metadata and supply the existing OAuth KV namespace ID plus required Images and Rate Limit bindings. Omitting secret retention may remove the secrets. Check the deployed `version` via `/health` and confirm an already authorized MCP client can still download. See the [Worker upload metadata reference](https://developers.cloudflare.com/workers/configuration/multipart-upload-metadata/).

## Tools

Use the MCP tool schemas for full arguments and [Cloudflare Images options](https://developers.cloudflare.com/images/optimization/binding/) for transformations.

| Tool | Basic arguments and behavior |
| --- | --- |
| `upload_github_image` | `repo, branch, path`, optional `file` or `url`. Attachment via `openai/fileParams` (`file_id`, `download_url`); trusted direct HTTPS URL without redirects or additional authentication. Omit both for direct PUT; specifying both is rejected |
| `download_github_image` | `repo, path, ref?, metadata_only?, preview_width?`; default branch if omitted; original image content unless metadata only or preview requested |
| `process_github_image` | `repo, path, ref, output_path`; optional `transform`, `destination_repo`, `branch`; original preserved |

### Upload

Without `file`, the upload tool returns a signed grant (`upload_url`, `upload_token`, PUT, 300 seconds, `max_bytes`), not a saved file. Send raw bytes before expiry. Use runtime-provided variables with tracing disabled:

```sh
printf 'Authorization: Bearer %s\n' "$UPLOAD_TOKEN" | \
  curl --disable --fail --request PUT --header @- --data-binary @"$IMAGE_PATH" "$UPLOAD_URL"
```

The signed grant fixes destination, transformation, commit message and replacement conditions. It is not strictly single-use; normal conflict checks apply. Request a fresh grant after expiry. Private raw GitHub URLs may fail because the PAT is never sent to URL imports; use `process_github_image` instead.

### Download

Normal downloads return MCP image content, not a ChatGPT file ID. Visual support depends on the client. Metadata-only returns hashes, size and format without image content.

### Transform

Omit `transform` to copy the original bytes (5 MB limit, no Images Binding required). For another repository, specify `destination_repo` and `branch`; otherwise `branch` defaults to `ref`. Both repositories must satisfy the owner allowlist and PAT permissions.

Transformations require the Images Binding and a PAT with Contents: Read and write for saves. Both upload and process accept optional `transform` with required `format`, e.g. `{"format":"webp","width":1200,"quality":85}`. Only the final image is saved; failed transformations do not write. Transformation output supports WebP, AVIF, JPEG, PNG and GIF. Ordinary transfers support PNG, WebP, JPEG, GIF, AVIF, APNG, ICO, ICNS and SVG (5 MB); conversion input up to 20 MB, output 5 MB. Format must match the extension (APNG may use .png or .apng).

### Preview and commit options

For visual review, set `preview_width` (1–2048 pixels) to return a reduced static WebP without upscaling; original metadata is retained and preview metadata is nested under `preview`. Do not combine with `metadata_only`. For a conversion preview, set `dry_run: true` and `transform`, omitting all destination options including `output_path`. Both use Images Binding and consume transformation usage, without writing to GitHub. SVG is excluded.

All save operations accept an optional single-line `commit_message` (up to 500 UTF-16 code units). Omit it for the generated default. Never include credentials or signed URLs. Direct PUT binds the message to the signed grant; dry runs reject it.

### Replace an existing image

Writes target existing branches and create only by default. For explicitly requested replacements, retrieve the current `blob_sha` (not SHA-256) for the destination path and branch using `download_github_image` with `metadata_only: true` or GitHub metadata and pass it as `expected_blob_sha`. No deletion is needed. Missing files, conflicts and nonregular paths are rejected. Never refresh the SHA and retry automatically.

### Results and errors

Results contain hashes and metadata in MCP text/structuredContent or direct PUT JSON. Optional fields are `width` and `height` (pixels) and `github_url`; saves link to the commit when available, otherwise the destination branch. No transparency field is returned. Private links require GitHub access. Conversion results include original and final sizes and reduction ratio.

Errors include a readable message and JSON details (`code`, optional `http_status` and verified `current_blob_sha`). A SHA hint is not authorization. For `GITHUB_WRITE_UNKNOWN`, verify the destination before retrying. Confirmed saves with unreadable responses return null for unavailable commit/blob SHA. Direct PUT distinguishes conflict (409), size (413), upstream failure (502), identified timeout (504) and input errors (400).

### SVG

SVG supports byte-preserving upload, import and copy, and metadata-only download. Use trusted SVG files: only the opening tag and namespace within the first 8 KiB are checked, not XML integrity or safety. SVG conversion, visual download, preview and dimensions are unsupported.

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

After the release and `dist` mirror succeed, the Registry job updates the official MCP Registry metadata via GitHub OIDC. Identical versions are skipped; mismatches, unexpected responses, or newer versions stop the job. Publication is verified through the public API. On failure, inspect the Registry state before rerunning the same release workflow; if a rerun skips publication because the exact version already exists, verification does not run automatically, so confirm both the exact version and `latest` in the public Registry.

If it fails, rerun the original workflow run to use the same commit. Published assets and tags are not overwritten. If an incomplete draft has inconsistent assets, inspect and remove only that unpublished draft (keep its tag), then rerun.

## Migrating from v1 to v2

Replace `import_github_image` with `upload_github_image` using the same arguments, and `transform_github_image` with `process_github_image`, moving conversion options (including `format`) into `transform`. Old tool names are not registered. The MCP URL and authentication settings remain unchanged. Refresh or reconnect if your client caches the old tool list.
