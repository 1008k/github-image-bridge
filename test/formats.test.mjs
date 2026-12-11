import { test } from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readImage } from "../src/inspect.mjs";
import { validateDestination } from "../src/github.mjs";
import { uploadGithubImage } from "../src/upload.mjs";
globalThis.crypto ??= webcrypto;
const ascii = value => [...new TextEncoder().encode(value)];
const png = [137,80,78,71,13,10,26,10];
const fixtures = [
  ["png", png, ["png"]],
  ["webp", [...ascii("RIFF"),8,0,0,0,...ascii("WEBPVP8 ")], ["webp"]],
  ["jpeg", [255,216,255,224,0,2,255,217], ["jpg","jpeg","JPG"]],
  ["gif", [...ascii("GIF89a"),1,0,1,0,0,0,0], ["gif"]],
  ["gif", [...ascii("GIF87a"),1,0,1,0,0,0,0], ["gif"]],
  ["avif", [0,0,0,20,...ascii("ftypavif"),0,0,0,0,...ascii("mif1")], ["avif"]],
  ["avif", [0,0,0,20,...ascii("ftypmif1"),0,0,0,0,...ascii("avis")], ["avif"]],
  ["apng", [...png,0,0,0,8,...ascii("acTL"),0,0,0,1,0,0,0,0,0,0,0,0], ["apng","png"]],
  ["ico", [0,0,1,0,1,0,...Array(16).fill(0)], ["ico"]],
  ["icns", [...ascii("icns"),0,0,0,8], ["icns"]]
];
const url = "https://files.example.test/file";
const destination = {repo:"example-owner/images",branch:"feature/image",allowedOwners:"example-owner"};
test("対応画像を実データで判定し、バイト列を変えずに保存できる", async () => {
  for (const [format, bytes, extensions] of fixtures) {
    const data = Uint8Array.from(bytes);
    const image = await readImage(url, {fetchImpl:async () => new Response(data)});
    assert.equal(image.format, format);
    assert.deepEqual(image.bytes, data);
    for (const ext of extensions) validateDestination(image, {...destination,path:"images/example."+ext});
    assert.throws(() => validateDestination(image,{...destination,path:"images/example.svg"}));
  }
});
test("類似形式や不一致を拒否する", async () => {
  for (const bytes of [
    [0,0,0,20,...ascii("ftypheic"),0,0,0,0,...ascii("mif1")],
    [0,0,0,24,...ascii("ftypavif"),0,0,0,0],
    [0,0,2,0,1,0,...Array(16).fill(0)]
  ]) await assert.rejects(readImage(url,{fetchImpl:async () => new Response(Uint8Array.from(bytes))}),/Unsupported image format/);
  assert.throws(() => validateDestination({format:"png"},{...destination,path:"image.apng"}),/does not match the file extension/);
  await assert.rejects(uploadGithubImage({...destination,url,path:"image.gif"},{GITHUB_ALLOWED_OWNERS:"example-owner",GITHUB_TOKEN:"github_pat_test",MCP_CAN_WRITE:true},{
    read:async () => ({format:"jpeg"}),
    upload:async () => assert.fail("アップロードしない")
  }),/does not match the file extension/);
});
