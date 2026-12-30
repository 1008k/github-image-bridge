import { test } from "node:test";
import assert from "node:assert/strict";
import { validateDestination, uploadImageToGitHub, githubToken, githubFileUrl } from "../src/github.mjs";

const image = { bytes: new Uint8Array([137,80,78,71,13,10,26,10]), size_bytes: 8, sha256: "abc", format: "png" };
const rootTree = "1".repeat(40);
const branchInfo = { name: "feature-image", commit: { commit: { tree: { sha: rootTree } } } };
const options = { allowedOwners: "example-owner", repo: "example-owner/images", branch: "feature-image", token: "placeholder" };

test("保存先が未作成なら画像を追加する", async () => {
  const calls = [];
  const fetchImpl = async (url, request) => {
    calls.push({ url, request });
    return url.includes("/branches/") ? Response.json({name:"feature-image"}) : request.method === "PUT"
      ? Response.json({ content: { sha: "blob" }, commit: { sha: "commit" } }, { status: 201 })
      : new Response(null, { status: 404 });
  };
  const result = await uploadImageToGitHub(image, { ...options, path: "assets/images/example.png", fetchImpl });
  assert.equal(result.commit_sha, "commit");
  assert.equal(result.path, "assets/images/example.png");
  assert.match(calls[2].url, /repos\/example-owner\/images\/contents\/assets\/images\/example.png/);
  assert.equal(calls.length, 3);
  assert.ok(calls.every(({request}) => request.signal instanceof AbortSignal));
  assert.equal(JSON.parse(calls[2].request.body).content, "iVBORw0KGgo=");
  assert.equal(JSON.parse(calls[2].request.body).message, "Add image: assets/images/example.png");
});

test("既存画像の上書きを拒否する", async () => {
  let calls = 0;
  await assert.rejects(uploadImageToGitHub(image, { ...options, path: "articles/example.png", fetchImpl: async (url) => { calls++; return url.includes("/branches/") ? Response.json({ name: "feature-image" }) : Response.json({ sha: "existing" }); } }), /already exists/);
  assert.equal(calls, 2);
});

test("存在しないブランチへの転送を拒否する", async () => {
  let calls = 0;
  await assert.rejects(uploadImageToGitHub(image, { ...options, path: "articles/example.png", fetchImpl: async () => { calls++; return new Response(null,{status:404}); } }), /branch check failed/);
  assert.equal(calls, 1);
});

test("Fine-grained PATのみ受け付ける", () => {
  assert.equal(githubToken({GITHUB_TOKEN:"github_pat_test"}), "github_pat_test");
  for (const token of [undefined, "", "ghp_test", "github_pat_ test"]) assert.throws(() => githubToken({GITHUB_TOKEN:token}), /PAT/);
});

test("ドット付きディレクトリや高解像度サフィックスを含む正常なパスを許可する", () => {
  for (const path of [".wordpress-org/banner.png", ".github/assets/icon.png", "assets/v2.0/icon.png", "128x128@2x.png", "icons/128x128@2x.png", ".wordpress-org/icon@2x.png"]) {
    assert.doesNotThrow(() => validateDestination(image, { ...options, path }));
  }
});

test("不正な保存先・形式・ブランチ・Ownerは通信前に拒否する", async () => {
  const paths = ["../secret.png", "assets/../secret.png", "./icon.png", "assets/./icon.png", "/assets/icon.png", "assets//icon.png", "assets/icon.png/"];
  for (const [changes, message] of [
    ...paths.map(path => [{ path }, /Invalid image path/]),
    [{ path: "icons/icon@2x.webp" }, /does not match the file extension/],
    [{ branch: "" }, /Invalid GitHub branch/],
    [{ branch: "feature." }, /Invalid GitHub branch/],
    [{ branch: "feature.lock" }, /Invalid GitHub branch/],
    [{ repo: "other/images" }, /owner is not allowed/],
    [{ allowedOwners: undefined }, /owner is not allowed/]
  ]) {
    let called = false;
    await assert.rejects(uploadImageToGitHub(image, {
      ...options, path: "articles/example.png", ...changes,
      fetchImpl: async () => { called = true; return new Response(null, { status: 500 }); }
    }), message);
    assert.equal(called, false);
  }
});

test("読み取り専用PATによるGitHubの書き込み拒否を伝える", async () => {
  const calls = [];
  await assert.rejects(uploadImageToGitHub(image, { ...options, path: "image.png", token: "github_pat_read_only", fetchImpl: async (url, request) => {
    calls.push(request);
    assert.equal(request.headers.authorization, "Bearer github_pat_read_only");
    return new Response(null, { status: url.includes("/branches/") ? 200 : request.method === "PUT" ? 403 : 404 });
  } }), /GitHub upload failed: HTTP 403/);
  assert.equal(calls.length, 3);
});

test("明示された現在のblob SHAで画像を更新し、GitHubにもSHAを渡す", async () => {
  const sha = "a".repeat(40);
  const calls = [];
  const result = await uploadImageToGitHub(image, { ...options, path: "image.png", expected_blob_sha: sha, fetchImpl: async (url, request) => {
    calls.push(request);
    if (url.includes("/branches/")) return Response.json(branchInfo);
    if (url.endsWith("/git/trees/" + rootTree)) return Response.json({ tree: [{ path: "image.png", type: "blob", mode: "100644", sha }] });
    if (request.method === "PUT") {
      assert.equal(JSON.parse(request.body).sha, sha);
      assert.equal(JSON.parse(request.body).branch, options.branch);
      return Response.json({content:{sha:"new"},commit:{sha:"commit"}});
    }
    return Response.json({type:"file",sha});
  }});
  assert.equal(result.blob_sha, "new");
  assert.equal(calls.length, 4);
});

test("不正SHA・競合・未作成・通常ファイル以外では更新しない", async () => {
  const sha = "a".repeat(40);
  for (const [expected_blob_sha, existing, status] of [
    ["bad", {type:"file",sha}, 200],
    [sha, {type:"file",sha:"b".repeat(40)}, 200],
    [sha, null, 404],
    [sha, {type:"symlink",sha}, 200]
  ]) {
    await assert.rejects(uploadImageToGitHub(image, { ...options, path:"image.png", expected_blob_sha, fetchImpl: async (url, request) => {
      assert.notEqual(request.method, "PUT");
      return url.includes("/branches/") ? Response.json({name:options.branch}) : Response.json(existing,{status});
    }}), /SHA|does not exist/);
  }
});
test("確認後に競合してもGitHubの拒否を伝える", async () => {
  const sha = "a".repeat(40);
  await assert.rejects(uploadImageToGitHub(image, {...options,path:"image.png",expected_blob_sha:sha,fetchImpl:async(url,request)=>{
    if (url.includes("/branches/")) return Response.json(branchInfo);
    if (url.endsWith("/git/trees/" + rootTree)) return Response.json({ tree: [{ path: "image.png", type: "blob", mode: "100644", sha }] });
    if (request.method==="PUT") return new Response(null,{status:409});
    return Response.json({type:"file",sha});
  }}), /HTTP 409/);
});

test("差し替え先の実体をツリーで確認し、特殊ファイルや不完全な応答を拒否する", async () => {
  const sha = "a".repeat(40);
  const dirSha = "2".repeat(40);
  const regular = { path: "image.png", type: "blob", mode: "100644", sha };
  for (const entry of [
    { ...regular, mode: "120000" },
    { ...regular, mode: "160000", type: "commit" },
    { ...regular, mode: "040000", type: "tree" },
    { ...regular, sha: "b".repeat(40) },
    null
  ]) {
    await assert.rejects(uploadImageToGitHub(image, { ...options, path: "image.png", expected_blob_sha: sha, fetchImpl: async (url, request) => {
      assert.notEqual(request.method, "PUT");
      if (url.includes("/branches/")) return Response.json(branchInfo);
      if (url.includes("/git/trees/")) return Response.json({ tree: entry ? [entry] : [] });
      return Response.json({ type: "file", sha });
    } }), /SHA|regular file/);
  }
  for (const tree of [{ truncated: true, tree: [regular] }, {}]) {
    await assert.rejects(uploadImageToGitHub(image, { ...options, path: "image.png", expected_blob_sha: sha, fetchImpl: async (url, request) => {
      assert.notEqual(request.method, "PUT");
      if (url.includes("/branches/")) return Response.json(branchInfo);
      if (url.includes("/git/trees/")) return Response.json(tree);
      return Response.json({ type: "file", sha });
    } }), { code: "GITHUB_TREE_FAILED", message: "Incomplete GitHub destination tree" });
  }
  for (const mode of ["040000", "120000"]) {
    let saved = false;
    const operation = uploadImageToGitHub(image, { ...options, path: "assets/image.png", expected_blob_sha: sha, fetchImpl: async (url, request) => {
      if (url.includes("/branches/")) return Response.json(branchInfo);
      if (url.endsWith("/git/trees/" + rootTree)) return Response.json({ tree: [{ path: "assets", type: mode === "040000" ? "tree" : "blob", mode, sha: dirSha }] });
      if (url.endsWith("/git/trees/" + dirSha)) return Response.json({ tree: [regular] });
      if (request.method === "PUT") {
        saved = true;
        return Response.json({content:{sha:"new"}}, {status:200});
      }
      return Response.json({type:"file",sha});
    } });
    if (mode === "040000") await operation;
    else await assert.rejects(operation, /regular directory/);
    assert.equal(saved, mode === "040000");
  }
});

test("GitHub file links preserve nested refs and encode path segments", () => {
  assert.equal(githubFileUrl("example-owner/images", "feature/icons", "assets/icon@2x.png"), "https://github.com/example-owner/images/blob/feature/icons/assets/icon%402x.png");
});

test("conflicts report SHA only for verified regular files without writing", async () => {
  const sha = "a".repeat(40);
  for (const [existing, mode, treeStatus, expected] of [
    [{ type: "file", sha }, "100644", 200, sha],
    [{ type: "file", sha }, "100755", 200, sha],
    [{ type: "file", sha }, "120000", 200, undefined],
    [{ type: "file", sha }, "160000", 200, undefined],
    [{ type: "file", sha }, "100644", 503, undefined],
    [{ type: "symlink", sha }, "120000", 200, undefined],
    [{ type: "file", sha: "secret" }, "100644", 200, undefined]
  ]) {
    for (const expected_blob_sha of [undefined, "b".repeat(40)]) {
      let treeCalls = 0;
      await assert.rejects(uploadImageToGitHub(image, { ...options, path: "image.png", expected_blob_sha, fetchImpl: async (url, request) => {
        assert.notEqual(request.method, "PUT");
        if (url.includes("/branches/")) return Response.json(branchInfo);
        if (url.includes("/git/trees/")) {
          treeCalls++;
          return Response.json({ tree: [{ path: "image.png", type: "blob", mode, sha }] }, { status: treeStatus });
        }
        return Response.json(existing);
      } }), error => error.code === (expected_blob_sha ? "SHA_MISMATCH" : "FILE_EXISTS") && error.current_blob_sha === expected);
      assert.equal(treeCalls, existing.type === "file" && existing.sha === sha ? 1 : 0);
    }
  }
});

test("upstream write server errors have unknown outcomes without retries", async () => {
  for (const status of [408, 500, 502, 503, 504]) {
    let writes = 0;
    await assert.rejects(uploadImageToGitHub(image, { ...options, path: "image.png", fetchImpl: async (url, request) => {
      if (url.includes("/branches/")) return Response.json(branchInfo);
      if (request.method === "PUT") { writes++; return new Response(null, { status }); }
      return new Response(null, { status: 404 });
    } }), { code: "GITHUB_WRITE_UNKNOWN", http_status: status });
    assert.equal(writes, 1);
  }
});

test("a confirmed write remains successful when its response body cannot be read", async () => {
  for (const body of ["not json", "null", '{"commit":{"sha":123},"content":{"sha":false}}']) {
    let writes = 0;
    const result = await uploadImageToGitHub(image, { ...options, path: "image.png", fetchImpl: async (url, request) => {
      if (url.includes("/branches/")) return Response.json(branchInfo);
      if (request.method === "PUT") { writes++; return new Response(body, { status: 201 }); }
      return new Response(null, { status: 404 });
    } });
    assert.equal(writes, 1);
    assert.equal(result.commit_sha, null);
    assert.equal(result.blob_sha, null);
    assert.equal(result.github_url, "https://github.com/example-owner/images/blob/feature-image/image.png");
    assert.equal(result.sha256, image.sha256);
  }
});

test("an interrupted write has an unknown outcome and is not retried", async () => {
  let writes = 0;
  await assert.rejects(uploadImageToGitHub(image, { ...options, path: "image.png", fetchImpl: async (url, request) => {
    if (url.includes("/branches/")) return Response.json(branchInfo);
    if (request.method === "PUT") { writes++; throw new Error("private details"); }
    return new Response(null, { status: 404 });
  } }), { code: "GITHUB_WRITE_UNKNOWN", message: "GitHub upload outcome unknown; verify the destination before retrying" });
  assert.equal(writes, 1);
});

test("unreadable replacement preflight responses prevent writes", async () => {
  for (const stage of ["branch", "destination", "tree"]) {
    const sha = "a".repeat(40);
    await assert.rejects(uploadImageToGitHub(image, { ...options, path: "image.png", expected_blob_sha: sha, fetchImpl: async (url, request) => {
      assert.notEqual(request.method, "PUT");
      if (url.includes("/branches/")) return stage === "branch" ? new Response("invalid") : Response.json(branchInfo);
      if (url.includes("/git/trees/")) return new Response("invalid");
      return stage === "destination" ? new Response("invalid") : Response.json({ type: "file", sha });
    } }), { code: ({ branch: "GITHUB_BRANCH_FAILED", destination: "GITHUB_DESTINATION_FAILED", tree: "GITHUB_TREE_FAILED" })[stage] });
  }
});

test("write deadline expiry preserves unknown outcome and timeout classification", async t => {
  t.mock.method(AbortSignal, "timeout", () => AbortSignal.abort());
  let writes = 0;
  await assert.rejects(uploadImageToGitHub(image, { ...options, path: "image.png", fetchImpl: async (url, request) => {
    if (url.includes("/branches/")) return Response.json(branchInfo);
    if (request.method === "PUT") { writes++; request.signal.throwIfAborted(); }
    return new Response(null, { status: 404 });
  } }), { code: "GITHUB_WRITE_UNKNOWN", timed_out: true });
  assert.equal(writes, 1);
});

test("optional commit message is passed unchanged and invalid messages fail before network access", async () => {
  const path = "image.png";
  for (const commit_message of ["", " ", "a".repeat(501), "line\nline", 42, null]) {
    await assert.rejects(uploadImageToGitHub(image, { ...options, path, commit_message, fetchImpl: async () => assert.fail("Unexpected request") }), /Invalid commit message/);
  }
  const commit_message = "画像を最適化";
  await uploadImageToGitHub(image, { ...options, path, commit_message, fetchImpl: async (url, request) => {
    if (url.includes("/branches/")) return Response.json(branchInfo);
    if (request.method !== "PUT") return new Response(null, { status: 404 });
    assert.equal(JSON.parse(request.body).message, commit_message);
    return Response.json({}, { status: 201 });
  } });
});
