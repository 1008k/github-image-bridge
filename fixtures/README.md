# Live MCP test fixtures

Use repository `1008k/github-image-bridge`, ref `test/image-bridge`, for manual release verification. These fixtures are fixed inputs reused from existing project assets and test outputs; do not overwrite them. This branch is not a release branch and must not be merged into main.

| File (under fixtures/) | Format | Dimensions (px) | Bytes | Git blob SHA | SHA-256 |
| --- | --- | ---: | ---: | --- | --- |
| `logo.webp` | webp | 1406 × 379 | 124200 | `b61e9bcfce66190470089561688a09f7fedea489` | `a832fbee6fdeed4e60f41f5333c145270ccea6e83b5d8316a03825d7869baf0f` |
| `logo.png` | png | 400 × 107 | 41165 | `9bd3d21b929014ecfd5c3a344b3202160383d3a3` | `65d6d260facbd6a1c2e18e68dad97c33b1fb499989a874d9ff848d324ea6cece` |
| `medium.jpg` | jpeg | 1200 × 630 | 504404 | `73dc35eea33e6b2e5723e86273abcb0c6d87fa13` | `5c4c60a7bad5cc6c9240aeced413e7955b834eaabaafbddcdffc1c2abf3a0c8c` |
| `large.png` | png | 3600 × 1890 | 4346485 | `77b08fc73955cf262dc30b58f3a54dfa5d28695f` | `9a4490edea98f6c285c67c2a611711c2f848be60c3a09b120f3a5dac4b4f55d4` |

Dimensions were independently read from the PNG IHDR, WebP image header and JPEG SOF markers in the retrieved original bytes. The large PNG was generated from medium.jpg using Image Bridge with a requested size of 3600 × 1890. The returned PNG header independently confirmed these dimensions. A normal MCP download returned an image content block containing 4,346,485 bytes; visual recognition is a separate client check.

## Run a client check

Check the deployed version and discover the tool list first. For v2, expect exactly `upload_github_image`, `download_github_image`, and `process_github_image`. For v1, use `import_github_image` for URL imports and `transform_github_image` with flat conversion options. In v2 use `upload_github_image` with `url`, and `process_github_image` with `transform: { format, width }`; omit `transform` for byte-preserving copies.

Use a fresh output prefix `tmp/bridge-test/<server-version>/<client>/<run-id>/` on this same branch. Never write to main, fixtures/, or another run's output. Leave previous test files intact unless cleanup is explicitly authorized.

1. Record server version from /health when accessible, client/model version and date; distinguish unknown values from verified ones.
2. Download each fixture with metadata_only=true and compare format, bytes and both hashes above. Download normally and check actual image display independently of tool success. Compare returned dimensions with the expected values above when the server provides them, and verify GitHub file URLs if returned.
3. Import a fixture from its public raw HTTPS URL pinned to a known commit (no redirect), saving under the output prefix. Compare hashes. Transform a fixture to a different format and smaller width; verify actual output metadata and source hashes.
4. Explicitly request replacement of a disposable output: missing and wrong expected_blob_sha must fail without writes; correct current blob SHA must succeed. Record error messages and codes if present. Test extension mismatch and non-image rejection. Never automatically retry an ambiguous write.
5. Test cross-ref save from a pinned source commit to the test branch. Confirm the original is unchanged.
6. If supported, request direct PUT authorization and perform binary PUT with an authorized HTTPS client; verify saved metadata and hash. Record authorization issuance separately from successful transfer. Test attachments if the client supports them. Never log tokens or signed URLs.
7. For private-repository checks, use a separately authorized private test branch and non-sensitive fixtures; do not copy private assets or identifiers into public reports. Skip when unavailable.
8. On v2, verify a byte-preserving copy (matching hashes), a conversion with nested transform, and rejection of simultaneous file and url. On v1.5 or later, check download preview_width and conversion dry_run without writes. On v1.6 or later, verify an explicit commit_message on a disposable output.
9. Test large.png (2–5 MB) with normal download and metadata-only separately. Record payload delivery separately from visual display. Keep malformed and over-limit cases in automated tests unless specifically needed for live verification.

Report pass / fail / not tested per operation, actual metadata, image visibility, any manual intervention and client limitations. Do not claim a passing result solely from a tool call. Record results in [the ongoing client compatibility issue #35](https://github.com/1008k/github-image-bridge/issues/35); keep credentials out of reports. No new automated workflow or deployment is required.
