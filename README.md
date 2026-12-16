# GitHub Image Bridge

English | [日本語](README.ja.md)

<img src="assets/brand/logo-horizontal.webp" alt="GitHub Image Bridge" width="480">

**AI ⇄ GitHub = 😑**  
**AI ⇄ Image Bridge ⇄ GitHub = 👌**

GitHub Image Bridge is a lightweight, self-hosted MCP server for transferring and transforming images between AI clients and GitHub.

Save AI-generated images, retrieve assets from public and private repositories, resize images and convert formats without manually moving files. Image processing runs on Cloudflare Workers, so image binaries never pass through the model as text — depending on the operation, the data exchanged with the model can shrink by over 99%.

[Get started](#setup) · [Example prompts](#example-prompts) · [Setup guide](docs/setup.md)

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

Optional conversion before saving commits only the final asset. Existing files are never overwritten by default. Replacement requires an explicit request.

## Optimize images when saving

Ask your AI assistant to convert to WebP or AVIF, resize, remove backgrounds with AI, crop, adjust colors and more using Cloudflare Images. Optimize images as you add them and save the results directly to GitHub.

## Reduce unnecessary token usage

Uploading and converting images does not require routing image binaries through the model's tool arguments or results. Image Bridge transfers and processes the bytes in the cloud and returns compact metadata, including commit SHA, blob SHA and SHA-256.

Image Bridge accepts a file reference, a direct HTTPS URL or a binary HTTPS upload, and returns metadata. Examples from Muse workflows:

- Metadata check: verifying a 37,126-byte image returned a 626-byte metadata-only response (measured). Passing the image itself as Base64 would take 49,504 characters (calculated).
- Image transfer: a 324,342-byte image would require 432,456 Base64 characters (calculated). With Image Bridge, the tool arguments and response stay under 1 KB (measured), regardless of image size.

For operations that do not need to view the image itself, such as saving, replacing or verifying it, the data exchanged with the model can shrink by over 99%. Downloading an image for visual review still returns the image content. Actual token and cost savings depend on the client implementation.

For visual review, download the image normally. For verification, request metadata only to receive the size, format, Git blob SHA and SHA-256 without image content.

Download and save results also include image dimensions and a GitHub file URL when available. Operation errors include machine-readable codes.

## Example prompts

Save images to an existing working branch. These examples assume `feature/design` in `your-name/example`.

| Workflow | Example request to your AI assistant |
| --- | --- |
| Add AI-generated assets | "Save this generated image to `assets/hero.png`." |
| Article cover and social preview images | "Create a cover image for this article, convert it to a 1200×630 WebP, and replace `articles/example-eyecatch.webp`." |
| Replace an image | "Replace `assets/hero.png` with this generated image." |
| Review existing images | "Retrieve `assets/logo.png` from `your-name/example` and check how it looks." |
| Prepare icons in multiple sizes | "Resize `assets/icon.png` to 16×16, 32×32, 192×192 and 512×512, and save each size as a separate PNG." |
| Prepare transparent assets | "Remove the background from `assets/product.jpg` and save a transparent PNG as `assets/product.png`." |
| Import an image from the web | "Save the image at this URL to `assets/reference.png`." |

Use your actual repository, branch and image paths in these example prompts. Image creation and visual review depend on your AI client. URL imports require a trusted, directly accessible HTTPS image URL without redirects or additional authentication.

Image Bridge supports a broad range of Cloudflare Images transformation options, but not compositing or watermark overlays. See the [Cloudflare Images transformation options](https://developers.cloudflare.com/images/optimization/features/) and the MCP tool schema for details.

## Feedback from AI agents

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

*AI-generated feedback based on actual use. Muse's feedback refers to an earlier version of GitHub Image Bridge.*

## Client compatibility

Uses remote MCP with Streamable HTTP and OAuth. Attachment uploads require `openai/fileParams`; clients without attachment support can still upload generated or edited images if their execution environment can send raw file bytes over HTTPS PUT. Visual review requires MCP image content support.

| AI client | Custom remote MCP | AI-assisted deployment | Image Bridge verification |
| --- | --- | --- | --- |
| [ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) | Supported | Verified | All four tools (since v1.0.0) |
| Muse | Supported | Verified | All four tools (since v1.0.0) |
| [Claude](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) | Supported | Not tested | Three tools verified (direct PUT unavailable in tested environment) |
| [Gemini](https://support.google.com/gemini/answer/17209137) | Supported with availability restrictions | Not tested | Partially verified (direct upload and image display not verified) |
| [Grok](https://docs.grok.com/grok/connectors) | Supported | Unavailable (no Cloudflare access in tested setup) | All four tools (since v1.2.0) |

Custom MCP availability may depend on the plan, region or account settings. Remote MCP support alone does not guarantee attachment upload or image display. AI-assisted deployment reflects tested environments with CLI access or equivalent GitHub and Cloudflare access. User authorization and secure credential entry are still required. Clients can also connect to a server deployed by another agent or via the CLI. Versions in the table indicate the earliest release for which the listed operations were verified. See the [release notes](https://github.com/1008k/github-image-bridge/releases) for version-specific verification.

Claude was verified for URL import, image retrieval and display, and transformation in public and private repositories, as well as SHA-guarded replacement and cross-branch saves. Display of an approximately 500 KB image succeeded; images over 2 MB remain untested. Direct PUT authorization succeeded, but the tested execution environment could not resolve the Worker hostname, preventing binary transfer. Other Claude execution environments remain untested.

Gemini was verified for MCP connection, image metadata retrieval, URL import, image transformation and direct PUT authorization. The download tool call succeeded, but image display in chat and actual direct PUT uploads remain unverified. AI-assisted deployment remains untested for both clients.

To test Image Bridge with an AI agent, follow the [shared test fixtures and verification guide](https://github.com/1008k/github-image-bridge/blob/test/image-bridge/fixtures/README.md). The guide identifies the existing test branch, expected results and safe output paths. Write tests require permission to write to the test repository.

Compatibility reports are welcome, including for MCP clients not listed here. Share the client name and version, Image Bridge version, and deployment, connection and tool results in [GitHub Issues](https://github.com/1008k/github-image-bridge/issues).

## Setup

You need your own GitHub and Cloudflare accounts, both of which can be on free plans. Cloudflare charges may apply depending on usage and features such as image transformations (see [Images pricing](https://developers.cloudflare.com/images/pricing/)).

Deploy once and connect multiple MCP clients using the same MCP URL and connection key (TOKEN). See [connecting an MCP client](docs/setup.md#connect-an-mcp-client).

### Ask an AI agent

> Follow https://github.com/1008k/github-image-bridge/blob/main/docs/setup.md to deploy GitHub Image Bridge to my Cloudflare account and register it with my MCP client. Guide me through required authorizations and secure credential entry.

### Install yourself

Follow the [setup guide](docs/setup.md) to deploy with the official Cloudflare CLI and connect your MCP client. Existing deployments are not updated automatically. See [updating your deployment](docs/setup.md#updating).

## Tools

| MCP tool | Operation |
| --- | --- |
| `upload_github_image` | Save an attachment or local binary file, optionally converted |
| `import_github_image` | Add from HTTPS URL, optionally converted |
| `download_github_image` | Retrieve an image or metadata |
| `transform_github_image` | Transform a repository image, optionally across branches |

To replace an existing image, supply its current destination Git blob SHA as `expected_blob_sha`. Your AI assistant can retrieve and supply this value when you explicitly request a replacement.

Supports PNG, WebP, JPEG, GIF, AVIF, APNG, ICO and ICNS. Ordinary transfers: up to 5 MB. Conversion input: up to 20 MB. See [tool usage](docs/setup.md#tools) for details.

## License

[MIT License](LICENSE). See [shared security policy](https://github.com/1008k/.github/blob/main/SECURITY.md) for vulnerability reporting.
