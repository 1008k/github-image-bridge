import test from 'node:test';
import assert from 'node:assert/strict';
import { manifest, registryAction, verifyPublished } from '../scripts/mcp-registry.mjs';

const current = manifest('2.0.0', '2.0.0');
const next = manifest('2.0.1', '2.0.1');
const entry = (server, isLatest = true, status = 'active') => ({
  server, _meta: { 'io.modelcontextprotocol.registry/official': { status, isLatest } },
});
const response = (value, status = 200) => new Response(JSON.stringify(value), { status });
function mock(exact, latest) {
  return async (url) => {
    assert.match(url, /^https:\/\/registry\.modelcontextprotocol\.io\/v0\.1\/servers\/io\.github\.1008k%2Fgithub-image-bridge\/versions\//);
    return url.endsWith('/latest') ? latest : exact;
  };
}
test('manifest version follows a stable exact release tag', () => {
  assert.equal(current.version, '2.0.0');
  for (const tag of ['v2.0.0', '2.0.1', '2.0.0-beta', '02.0.0']) assert.throws(() => manifest('2.0.0', tag));
});
test('already published identical version skips without a latest lookup', async () => {
  assert.equal(await registryAction(current, mock(response(entry(current)), undefined)), 'skip');
});
test('missing exact version and confirmed older latest allow publication', async () => {
  assert.equal(await registryAction(next, mock(response({}, 404), response(entry(current)))), 'publish');
});
test('existing changed or inactive entries stop', async () => {
  await assert.rejects(registryAction(current, mock(response(entry({ ...current, title: 'Changed' })))));
  await assert.rejects(registryAction(current, mock(response(entry(current, true, 'deprecated')))));
});
test('unknown failures, missing latest, same or newer versions stop', async () => {
  await assert.rejects(registryAction(next, mock(response({}, 503))));
  for (const latest of [response({}, 404), response(entry(next)), response(entry(manifest('3.0.0', '3.0.0'))), response(entry(current, false))]) {
    await assert.rejects(registryAction(next, mock(response({}, 404), latest)));
  }
});
test('verify requires both exact and latest active matching metadata', async () => {
  await verifyPublished(next, mock(response(entry(next)), response(entry(next))));
  await assert.rejects(verifyPublished(next, mock(response(entry(next)), response(entry(current)))));
});
