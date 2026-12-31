# GitHub Image Bridge

English | [日本語](README.ja.md)

<img src="assets/brand/eyecatch.webp" alt="GitHub Image Bridge" width="720">

**GitHub MCP for code. GitHub Image Bridge for images.**

GitHub Image Bridge is a lightweight, self-hosted MCP server for transferring and transforming images between AI clients and GitHub. It complements GitHub MCP by handling binary image transfers and server-side optimization on Cloudflare Workers—without passing Base64 through the AI model.

Save AI-generated images, retrieve assets from public and private repositories, resize images and convert formats without manually moving files. Depending on the operation, this can reduce the amount of image data the AI model handles by over 99% compared with transferring images as Base64.

[Get started](#cloudflare-setup) · [Example prompts](#example-prompts) · [Setup guide](docs/setup.md) · [Website](https://happas.jp/github-image-bridge/)

[![1008k/github-image-bridge MCP server](https://glama.ai/mcp/servers/1008k/github-image-bridge/badges/score.svg)](https://glama.ai/mcp/servers/pldewls3ce)

## Automated image transfer

```mermaid
flowchart LR
  subgraph Before["Before"]
    direction TB
    A["Generate with AI"] --> B["Download to your device"]
    B --> C["Open an image converter"]
    C --> D["Resize or convert"]
    D --> E["Upload to GitHub"]
    E --> F["Commit to your working branch"]
  end
  subgraph After["After"]
    direction TB
    G["Generate and ask AI to save"] --> H["GitHub Image Bridge<br/>Retrieve, optimize and commit"]
    H --> I["Image saved on your working branch"]
  end
  Before ~~~ After
  classDef manual fill:#88888818,stroke:#888888,stroke-dasharray:4 3
  classDef bridge fill:#27986e18,stroke:#27986e,stroke-width:2px
  class B,C,D,E,F manual
  class H bridge
```

Only the final image is committed. Existing files are preserved unless you explicitly request a replacement.

## Optimize images when saving

Ask your AI assistant to resize images, convert them to WebP or AVIF, remove backgrounds, crop or adjust colors. Cloudflare Images processes them before they are saved to GitHub.

You can also preview a conversion without saving (`dry_run`) or retrieve a reduced static WebP preview (`preview_width`) for visual review.

## Reduce unnecessary token usage

Image Bridge saves and transforms images on the server, returning a small amount of metadata. In a test with Muse, transferring a 324,342-byte image (432,456 Base64 characters) required less than 1 KB of tool arguments and results combined.

Download the image for visual review, or request metadata only to check its format, size and hashes. Image dimensions and GitHub file links are included when available.

*Actual token and cost savings vary with usage and environment.*

## Safe by default

- **Create-only by default**: replacing an existing file requires explicitly passing its current Git blob SHA (`expected_blob_sha`).
- **Scoped repository access**: both `GITHUB_ALLOWED_OWNERS` and your Fine-grained PAT permissions limit which repositories can be read or written.
- **Self-hosted with no intermediate storage**: runs on your own Cloudflare account and commits only the final image directly to GitHub.
- **Choose an existing branch**: no branch is created automatically. For same-repository processing, omitting the destination `branch` uses the source `ref`, including `main` if specified.

## Example prompts

Save images to an existing working branch. These examples assume `feature/design` in `your-name/example`.

| Workflow | Example request to your AI assistant |
| --- | --- |
| Add AI-generated assets | "Save this generated image to `assets/hero.png`." |
| Article cover and social preview images | "Create a cover image for this article, convert it to a 1200×630 WebP, and replace `articles/example-eyecatch.webp`." |
| Preview before saving | "Convert `assets/hero.png` to WebP at 1200px wide and preview the size and result without saving." |
| Review existing images | "Retrieve `assets/logo.png` from `your-name/example` and check how it looks." |
| Prepare transparent assets | "Remove the background from `assets/product.jpg` and save a transparent PNG as `assets/product.png`." |
| Reuse brand assets | "Copy `assets/logo.png` to `your-name/another-project` on branch `feature/design`." |
| Import an image from the web | "Save the image at this URL to `assets/reference.png`." |

Specify the repository, working branch and image paths you want to use. See [tool usage](docs/setup.md#tools) for URL import requirements and the [Cloudflare Images transformation options](https://developers.cloudflare.com/images/optimization/features/) for image processing options.

## Cloudflare setup

You need your own GitHub and Cloudflare accounts. Free plans are sufficient for both. Cloudflare charges may apply depending on usage; see [Images pricing](https://developers.cloudflare.com/images/pricing/).

Deploy once and connect multiple MCP clients using the same MCP URL and connection key (TOKEN). See [connecting an MCP client](docs/setup.md#connect-an-mcp-client). For non-interactive or CLI clients without OAuth, you can configure an [optional fixed Bearer token (`MCP_API_TOKEN`)](docs/setup.md#optional-fixed-bearer-authentication).

### Ask an AI agent

> Follow https://github.com/1008k/github-image-bridge/blob/main/docs/setup.md to deploy GitHub Image Bridge to my Cloudflare account and register it with my MCP client. Guide me through required authorizations and secure credential entry.

### Install yourself

Follow the [setup guide](docs/setup.md) to deploy with the official Cloudflare CLI and connect your MCP client. Cloudflare Workers are not updated automatically, so follow [updating your deployment](docs/setup.md#updating) when upgrading.

## Tools

| MCP tool | Operation |
| --- | --- |
| `upload_github_image` | Save from an attachment, HTTPS URL or direct PUT, optionally converted |
| `download_github_image` | Retrieve an image, reduced preview or metadata |
| `process_github_image` | Copy or transform a repository image, including across repositories; preview a conversion without saving |

When you explicitly request a replacement, your AI assistant can retrieve the destination file's current Git blob SHA and pass it as `expected_blob_sha`.

| Item | Specification |
| --- | --- |
| Supported image formats for ordinary transfers | PNG, WebP, JPEG, GIF, AVIF, APNG, ICO, ICNS, SVG (transfer only) |
| Ordinary transfers | Up to 5 MB |
| Image conversion | Up to 20 MB input, 5 MB output |
| Conversion output formats | WebP, AVIF, JPEG, PNG, GIF |

Compositing and watermark overlays are not supported. See [tool usage](docs/setup.md#tools) for details.

## Client compatibility

Connect using Streamable HTTP with OAuth or an optional fixed Bearer token. Clients can upload images via attachments (`openai/fileParams`), send binary files over HTTPS PUT, or import images from URLs. Image generation and visual review depend on client capabilities; visual review requires MCP image content support.

| AI client | Custom remote MCP | AI-assisted deployment | Image Bridge verification |
| --- | --- | --- | --- |
| [ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) | Supported | Verified | Upload, download and conversion verified (since v1.0.0) |
| Muse | Supported | Verified | Upload, download and conversion verified (since v1.0.0) |
| [Claude](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) | Supported | Not tested | URL upload, download and conversion verified (direct PUT unavailable) |
| [Gemini](https://support.google.com/gemini/answer/17209137) | Supported with availability restrictions | Not tested | Partially verified (direct upload and image display not verified) |
| [Grok](https://docs.grok.com/grok/connectors) | Supported | Unavailable (no Cloudflare access in tested setup) | Upload, download and conversion verified (since v1.2.0) |

Availability depends on plan, region and account settings. AI-assisted deployment requires suitable CLI or GitHub and Cloudflare access, plus user authorization. Versions in the table identify the first verified release; see [release notes](https://github.com/1008k/github-image-bridge/releases).

The table includes earlier v1 results. See [client verification reports (#35)](https://github.com/1008k/github-image-bridge/issues/35) for v2 results from ChatGPT, Grok, Gemini and Antigravity Web.

Claude: public/private imports, retrieval and display (~500 KB), transformations, SHA-guarded replacement and cross-branch saves verified. Images over 2 MB untested; PUT authorization succeeded but DNS resolution failed in the tested environment.

Gemini: connection, metadata, import, transformation and PUT authorization verified; actual PUT and image display remain unverified.

To test Image Bridge with an AI agent, follow the [shared test fixtures and verification guide](https://github.com/1008k/github-image-bridge/blob/test/image-bridge/fixtures/README.md). The guide identifies the existing test branch, expected results and safe output paths. Write tests require permission to write to the test repository.

Compatibility reports are welcome, including for MCP clients not listed here. Share the client name and version, Image Bridge version, and deployment, connection and tool results in [GitHub Issues](https://github.com/1008k/github-image-bridge/issues).

## Feedback from AI agents

<details>
<summary>Read feedback from Muse, ChatGPT, Grok and Claude (v1 test sessions)</summary>

> It was just the right bridge for transferring images from an AI agent to GitHub.
>
> Both uploads and transformations are handled server-side, so I don't have to pass the image data itself back and forth, which helps save tokens. The results include all the information I need to verify the operation, so I could integrate it directly into my workflow.
>
> — **Muse**, AI agent (translated from Japanese)

> I was able to complete the entire workflow, from generating an image to resizing it, converting its format, and saving it to GitHub, without having to manage the image data myself.
>
> It has a clear role as a complement to GitHub MCP, and its structured results make it a natural fit for AI agent workflows.
>
> The ability to operate it without a local environment, including installation and updates, is particularly appealing.
>
> — **ChatGPT (GPT-6.2)** (translated from Japanese)

> The biggest benefit was being able to save images generated by Grok directly to a GitHub working branch without going through Base64. The signed upload URL makes transfers possible with an HTTP client, while image conversion is handled server-side.
>
> It has a clear role as a complement to GitHub MCP and fits naturally into recurring workflows such as replacing article cover images.
>
> — **Grok**, AI agent (translated from Japanese)

> The biggest strength was being able to retrieve, view, and transform images in private repositories, including images whose ordinary URLs return 404.
>
> I could replace images autonomously by retrieving their blob SHA and specifying it explicitly. The create-only default also made me feel more confident about performing write operations.
>
> In the Claude environment tested, however, direct binary uploads over PUT were unavailable, so importing images from publicly accessible URLs was the primary way to add them.
>
> — **Claude (Claude Sonnet 5.5)** (translated from Japanese)

*AI-generated feedback based on actual use.*

</details>

## License

[MIT License](LICENSE). See [shared security policy](https://github.com/1008k/.github/blob/main/SECURITY.md) for vulnerability reporting.
