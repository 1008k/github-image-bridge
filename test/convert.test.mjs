import { test } from "node:test";
import assert from "node:assert/strict";
import { transformGithubImage } from "../src/convert.mjs";
import { processSchema } from "../src/index.mjs";

const args = { repo: "example-owner/images", path: "image.png", ref: "feature/images", output_path: "image.webp", format: "webp" };
const { format: defaultFormat, ...baseArgs } = args;
const bytes = Uint8Array.from([82,73,70,70,8,0,0,0,87,69,66,80,86,80,56,32]);
const parseProcess = input => {
  const { transform, ...rest } = processSchema.parse(input);
  return { ...rest, ...transform };
};
function setup(response = new Response(bytes)) {
  const calls = [];
  const handle = {
    transform(options) { calls.push(["transform", options]); return this; },
    async output(options) { calls.push(["output", options]); return { response: () => response }; }
  };
  const env = { GITHUB_ALLOWED_OWNERS: "example-owner", GITHUB_TOKEN: "github_pat_test", IMAGES: { input(stream) { assert.ok(stream instanceof ReadableStream); calls.push(["input"]); return handle; } } };
  const deps = {
    download: async (input, env, options) => { calls.push(["download", input, options]); return { bytes: new Uint8Array(100), size_bytes: 100 }; },

    upload: async (image, options) => { calls.push(["upload", options]); assert.deepEqual(image.bytes, bytes); assert.match(image.sha256, /^[a-f0-9]{64}$/); return { path: options.path, commit_sha: "commit" }; }
  };
  return { calls, env, deps };
}

test("変換設定をCloudflareへ渡し元画像と異なるパスへ保存する", async () => {
  const { calls, env, deps } = setup();
  const options = {
    segment: "foreground", trim: { border: { color: "#ffffff", tolerance: 0.2, keep: 4 } },
    background: "#ffffff", gravity: { x: 0.5, y: 0.3, mode: "box-center" }, rotate: 90, flip: "h", brightness: 1.2,
    contrast: 1.1, saturation: 0, gamma: 1.2, sharpen: 1, blur: 0,
    border: { color: "white", width: 4 }
  };
  const result = await transformGithubImage(parseProcess({ ...baseArgs, transform: { format: defaultFormat, ...options, width: 1200, quality: 85, anim: false } }), env, deps);
  assert.deepEqual(calls.map(c => c[0]), ["download", "input", "transform", "output", "upload"]);
  assert.equal(calls[0][2].maxBytes, 20_000_000);
  assert.deepEqual(calls[2][1], { ...options, width: 1200 });
  assert.deepEqual(calls[3][1], { format: "image/webp", quality: 85, anim: false });
  assert.equal(calls[4][1].branch, args.ref);
  assert.equal(result.path, args.output_path);
  assert.equal(result.original_bytes, 100);
  assert.equal(result.converted_bytes, bytes.length);
});

test("省略したオプションはCloudflareの既定値を使う", async () => {
  const { calls, env, deps } = setup();
  await transformGithubImage(args, env, deps);
  assert.equal(calls.some(c => c[0] === "transform"), false);
  assert.deepEqual(calls.find(c => c[0] === "output")[1], { format: "image/webp" });
});

test("権限不足・不正パス・形式不一致は取得前に拒否する", async () => {
  const { calls, env, deps } = setup();
  await assert.rejects(transformGithubImage(args, { ...env, GITHUB_TOKEN: undefined }, deps), /PAT/);
  for (const input of [
    { ...args, repo: "other/images" },
    { ...args, output_path: "../image.webp" },
    { ...args, output_path: "image.png" },
    { ...args, path: "image.webp" },
    { ...args, ref: undefined }
  ]) await assert.rejects(transformGithubImage(input, env, deps));
  assert.deepEqual(calls, []);
});

test("変換失敗・不正な出力・サイズ超過では保存しない", async () => {
  for (const response of [new Response(null, { status: 500 }), new Response("not image"), new Response(new Uint8Array(5_000_001))]) {
    const { calls, env, deps } = setup(response);
    await assert.rejects(transformGithubImage(args, env, deps));
    assert.equal(calls.some(c => c[0] === "upload"), false);
  }
});

test("MCP変換スキーマは標準オプションの形式を受け付け、未知のキーや不正な型を拒否する", () => {
  for (const options of [{ trim: "border", gravity: "face" }, { trim: { border: true }, gravity: "auto" }, { trim: { top: 4, left: 2 }, fit: "squeeze" }, { border: { top: 2, bottom: 3 }, blur: 0.5 }]) {
    const input = { ...baseArgs, transform: { format: defaultFormat, ...options } };
    assert.deepEqual(processSchema.parse(input), input);
  }
  for (const options of [{ segment: "background" }, { gravity: { x: "0.5" } }, { trim: { unknown: true } }, { unknown: true }]) {
    assert.equal(processSchema.safeParse({ ...baseArgs, transform: { format: defaultFormat, ...options } }).success, false);
  }
  assert.equal(processSchema.safeParse({ ...baseArgs, format: defaultFormat }).success, false);
});

test("取得元refと保存先branchを分離し、置換SHAを変換設定に混入させない", async()=>{
  const {calls,env,deps}=setup();
  const sha="a".repeat(40);
  await transformGithubImage(parseProcess({...baseArgs,ref:"main",branch:"feature/replace",expected_blob_sha:sha,transform:{format:defaultFormat}}),env,deps);
  assert.equal(calls[0][1].ref,"main");
  assert.equal(calls.find(c=>c[0]==="upload")[1].branch,"feature/replace");
  assert.equal(calls.find(c=>c[0]==="upload")[1].expected_blob_sha,sha);
  assert.equal(calls.some(c=>c[0]==="transform"),false);
});
test("同じパスの変換は別ブランチまたは明示置換の場合のみ許可する",async()=>{
  for(const extra of [{branch:"feature/other"},{expected_blob_sha:"a".repeat(40)}]){
    const {env,deps}=setup();
    await transformGithubImage({...args,path:"image.webp",...extra},env,deps);
  }
  const {env,deps}=setup();
  await assert.rejects(transformGithubImage({...args,path:"image.webp"},env,deps),/different/);
});

test("transformation metadata describes final bytes", async () => {
  const {env, deps} = setup();
  env.IMAGES.info = async stream => {
    assert.deepEqual(new Uint8Array(await new Response(stream).arrayBuffer()), bytes);
    return { width: 320, height: 200 };
  };
  const result = await transformGithubImage({...args, width: 1200}, env, deps);
  assert.equal(result.width, 320);
  assert.equal(result.height, 200);
});

test("別リポジトリへの変換は保存先ブランチを明示する", async () => {
  const { calls, env, deps } = setup();
  const input = { ...baseArgs, destination_repo: "example-owner/other", transform: { format: defaultFormat } };
  await assert.rejects(transformGithubImage({ ...args, destination_repo: input.destination_repo }, env, deps), /branch is required/);
  await assert.rejects(transformGithubImage({ ...args, destination_repo: "other/images", branch: "work" }, env, deps), /owner/);
  assert.deepEqual(calls, []);
  await transformGithubImage(parseProcess({ ...input, branch: "work" }), env, deps);
  assert.equal(calls[0][1].repo, args.repo);
  assert.equal(calls.find(c => c[0] === "upload")[1].repo, input.destination_repo);
});

test("format省略時は無変換コピーを選択し、変換オプションのみの指定は拒否する", async () => {
  const env = { GITHUB_ALLOWED_OWNERS: "example-owner", GITHUB_TOKEN: "github_pat_test" };
  const input = { ...baseArgs, output_path: "copy.png" };
  const bytes = new Uint8Array([137,80,78,71,13,10,26,10]);
  let writes = 0;
  const deps = {
    download: async () => {
      return { bytes, format: "png", size_bytes: bytes.length };
    },
    upload: async image => { writes++; assert.deepEqual(image.bytes, bytes); return { path: input.output_path }; }
  };
  await assert.rejects(transformGithubImage({ ...input, anim: false }, env, deps), /Format is required/);
  assert.equal(writes, 0);
  const result = await transformGithubImage(parseProcess(input), env, deps);
  assert.equal(result.source_path, input.path);
  assert.equal(result.converted_bytes, undefined);
  assert.equal(writes, 1);
});

test("dry_run converts without writing and rejects destination options", async () => {
  const { calls, env, deps } = setup();
  const { output_path, ...source } = args;
  const { format: dryFormat, ...dryBase } = source;
  const input = { ...source, dry_run: true };
  for (const extra of [{ output_path }, { branch: "work" }, { destination_repo: args.repo }, { expected_blob_sha: "a".repeat(40) }, { commit_message: "Preview" }, { format: undefined }, { repo: "other/images" }]) {
    await assert.rejects(transformGithubImage({ ...input, ...extra }, env, deps));
  }
  await assert.rejects(transformGithubImage(input, { ...env, GITHUB_TOKEN: undefined }, deps), /PAT/);
  assert.deepEqual(calls, []);
  const result = await transformGithubImage(parseProcess({ ...dryBase, dry_run: true, transform: { format: dryFormat } }), env, deps);
  assert.deepEqual(result.image.bytes, bytes);
  assert.equal(result.metadata.dry_run, true);
  assert.equal(result.metadata.original_bytes, 100);
  assert.equal(result.metadata.converted_bytes, bytes.length);
  assert.equal(calls.some(c => c[0] === "upload"), false);
});

test("conversion forwards commit message only to the save operation", async () => {
  const { calls, env, deps } = setup();
  await transformGithubImage(parseProcess({ ...baseArgs, commit_message: "Optimize image", transform: { format: defaultFormat } }), env, deps);
  assert.equal(calls.find(c => c[0] === "upload")[1].commit_message, "Optimize image");
  assert.equal(calls.some(c => c[0] === "transform"), false);
});

test("PNG conversion accepts APNG output and preserves detected format", async () => {
  const apng = Uint8Array.from([
    137,80,78,71,13,10,26,10,
    0,0,0,8, 97,99,84,76, 0,0,0,2, 0,0,0,0, 0,0,0,0
  ]);
  const { env, deps } = setup(new Response(apng));
  deps.upload = async image => {
    assert.deepEqual(image.bytes, apng);
    assert.equal(image.format, "apng");
    return { path: "animated.png", format: image.format, commit_sha: "commit" };
  };
  const result = await transformGithubImage(parseProcess({
    ...baseArgs,
    output_path: "animated.png",
    transform: { format: "png" }
  }), env, deps);
  assert.equal(result.format, "apng");
  assert.equal(result.path, "animated.png");
});
