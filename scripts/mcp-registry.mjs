import { isDeepStrictEqual } from 'node:util';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const name = 'io.github.1008k/github-image-bridge';
const base = 'https://registry.modelcontextprotocol.io/v0.1/servers/' + encodeURIComponent(name) + '/versions/';
const stable = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/;

export function manifest(version, tag) {
  if (typeof version !== 'string' || !stable.test(version) || version !== tag) {
    throw new Error('Registry version must match the stable release tag');
  }
  return {
    $schema: 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json',
    name,
    description: 'AI to GitHub: 99%+ less image data for AI vs. Base64 in some flows. Resize or convert on save.',
    title: 'GitHub Image Bridge',
    repository: { url: 'https://github.com/1008k/github-image-bridge', source: 'github' },
    version,
    websiteUrl: 'https://happas.jp/github-image-bridge/',
  };
}

function older(a, b) {
  if (typeof a !== 'string' || !stable.test(a)) return false;
  const left = a.split('.').map(BigInt);
  const right = b.split('.').map(BigInt);
  for (let i = 0; i < 3; i++) {
    if (left[i] !== right[i]) return left[i] < right[i];
  }
  return false;
}

async function getVersion(version, request) {
  const response = await request(base + encodeURIComponent(version), {
    redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Registry lookup failed: HTTP ' + response.status);
  const entry = await response.json();
  const meta = entry?._meta?.['io.modelcontextprotocol.registry/official'];
  if (entry?.server?.name !== name || meta?.status !== 'active') {
    throw new Error('Unexpected or inactive Registry entry');
  }
  return { server: entry.server, latest: meta.isLatest === true };
}

export async function registryAction(candidate, request = fetch) {
  const exact = await getVersion(candidate.version, request);
  if (exact) {
    if (!isDeepStrictEqual(exact.server, candidate)) throw new Error('Existing Registry version differs; inspect it instead of overwriting');
    return 'skip';
  }
  const latest = await getVersion('latest', request);
  if (!latest?.latest || !older(latest.server.version, candidate.version)) {
    throw new Error('Registry latest version not confirmed older than release; stop');
  }
  return 'publish';
}

export async function verifyPublished(candidate, request = fetch) {
  const exact = await getVersion(candidate.version, request);
  const latest = await getVersion('latest', request);
  if (!exact?.latest || !latest?.latest || !isDeepStrictEqual(exact.server, candidate) || !isDeepStrictEqual(latest.server, candidate)) {
    throw new Error('Registry publication has not been verified; inspect the public version before retrying');
  }
}

async function main() {
  const [mode, tag, output] = process.argv.slice(2);
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const candidate = manifest(version, tag);
  if (mode === 'prepare' && output) {
    const action = await registryAction(candidate);
    await writeFile(output, JSON.stringify(candidate, null, 2) + '\n');
    console.log(action);
  } else if (mode === 'verify') {
    await verifyPublished(candidate);
    console.log('Registry version verified');
  } else {
    throw new Error('Usage: mcp-registry.mjs prepare <tag> <server.json> | verify <tag>');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
