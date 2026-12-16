# セットアップガイド

[README](../README.ja.md) · [English](setup.md)

## 利用条件

- GitHubアカウントとCloudflareアカウント（Workers、KV、Images、Rate Limiting Binding）。
- Streamable HTTPとOAuthに対応するリモートMCPクライアント。添付ファイルからの追加には `openai/fileParams` が必要です。HTTPS URLからの追加は標準のMCPツール引数で利用できます。ローカル画像の直接転送にはバイナリをHTTPS PUTで送信できる実行環境が必要です。
- CLIで導入する場合はGit、Node.js 22以降、npm。

単一利用者向けのセルフホスト型サーバーで、利用量や機能によってCloudflareの[Workers](https://developers.cloudflare.com/workers/platform/pricing/)・[Images](https://developers.cloudflare.com/images/pricing/)などの料金が発生する場合があります。

## AIエージェントによる導入

エージェントは実行環境と権限を確認し、以下の経路から選択してください。Cloudflare専用の連携機能は必須ではありません。

- 安全な対話端末でGitHub・npmにアクセスでき、cfを利用できる場合は、標準のCLIセットアップを使用します。
- Cloudflare APIでデプロイできる場合は、[API経由のデプロイ](#api経由のデプロイ)に従い、ビルド済み成果物またはローカルビルドを利用します。
- どちらも利用できない場合は、利用者の端末でCLIを実行する手順を案内し、デプロイ後のMCP登録を補助します。

必要な認可や機密情報の設定は利用者に案内してください。既存環境がある場合は、接続・更新・新規作成のどれが必要かを確認し、意図しない上書きを避けてください。

新規導入時は接続キーの生成・登録も作業に含めます。

- 安全な生成・登録・受け渡しが可能なら、エージェントが暗号学的に安全な乱数で接続キーを生成し（256bit相当を推奨）、`MCP_ACCESS_SECRET` に登録します。利用者だけがアクセスできるパスワード管理ツールや記録されない対話端末などを利用し、再接続に備えて保存できるようにします。
- 安全な経路がない場合は、利用者が[接続キーの条件](#workersのvariablesとsecretsを設定する)を満たすキーを安全な方法で生成・保存し、安全なローカルSecretファイルまたは既存WorkerのCloudflare Dashboardで設定する方法を案内してください。PATも安全な入力経路がない場合は利用者が直接登録します。
- 接続キーを通常のチャットで受け渡すことは推奨しません。ほかの方法が利用できず、利用者が履歴への残存や第三者アクセスのリスクを理解して明示的に希望する場合に限り、非共有の会話で受け渡す選択肢があります。PATやCloudflareの認証情報はチャットで要求しないでください。接続キーが漏えいした可能性がある場合は変更してください。

### 導入結果と残作業の案内

作業終了時は、完了した操作・未完了の操作・動作確認結果を区別し、利用者が残りの作業を進められるよう以下の情報を提示してください。設定済みの認証情報の再発行や再設定は不要です。

- PATが未発行の場合は、[権限指定済みのPAT発行画面](https://github.com/settings/personal-access-tokens/new?name=GitHub+Image+Bridge&description=Image+transfer+and+transformation+via+MCP&contents=write)への直接リンクと、選択するResource owner・リポジトリ・有効期限・Contents権限。
- 接続キーが未生成の場合は、後述の生成コマンドと安全な保存方法。生成済みの場合は保存先または利用者が設定したキーを使う旨。
- デプロイしたWorkerのCloudflare Dashboard設定画面への直接リンク（確認したアカウントとWorker名を使用）。
- 未設定のSecretsの名前と入力すべき内容。 `MCP_BASE_URL` は実際のWorkerのHTTPS origin、`GITHUB_ALLOWED_OWNERS` は許可Ownerのカンマ区切りリスト、`GITHUB_TOKEN` はFine-grained PAT、`MCP_ACCESS_SECRET` は接続キー。PATとキーの実値は表示せず、利用者が安全に入力する手順を案内。
- 実際のヘルスチェックURL（`/health`まで）と確認結果。未確認なら未確認と明記。
- MCP登録名（GitHub Image Bridge）、実際の接続先URL（`/mcp`まで）、Streamable HTTP・OAuth、必要なスコープと接続キーの入力手順。クライアントに直接登録できない場合は利用者に操作を案内。

デプロイ完了後は、実際のMCP URL（`/mcp`まで）を控え、接続キー（TOKEN）をパスワードマネージャーなどで安全に保管するよう案内してください。完了報告にキーの実値は表示しません。この2点で別のMCPクライアントにも再デプロイせず接続できます。

Workerが未作成など、実際のURLを確定できない場合は推測せず、残作業と確定方法を伝えてください。

## CLIでセットアップする

[GitHub Releases](https://github.com/1008k/github-image-bridge/releases)で最新の正式リリースタグを確認し、そのバージョンのソースを取得してCloudflareで認証します。フォークは不要です。

```sh
# X.Y.Zを公開済みのリリースタグに置き換える
git clone --branch X.Y.Z https://github.com/1008k/github-image-bridge.git
cd github-image-bridge
npm ci
npx cf auth login
npx cf auth whoami
```

対象アカウントを確認し、同名の無関係なWorkerがないことを確認してください。必要ならダッシュボードでworkers.devサブドメインを設定します。テスト用など別名で導入する場合は、ビルド・デプロイ前に `cloudflare.config.ts` の `worker.name` を変更し、独立したOAuth KVと接続キーを使用します。`MCP_BASE_URL` も新しいWorkerのoriginに合わせてください。

### GitHubのFine-grained PATを発行する

[GitHub Image Bridge用のPATを発行する](https://github.com/settings/personal-access-tokens/new?name=GitHub+Image+Bridge&description=Image+transfer+and+transformation+via+MCP&contents=write) から、名前とContents権限が入力済みのフォームを開きます。Resource ownerと利用するリポジトリを選択し、有効期限を設定します。Repository permissionsのContentsがRead and writeになっていることを確認します。取得のみならRead-onlyでも利用できます。

### WorkersのVariablesとSecretsを設定する

暗号学的に安全な乱数で接続キーを生成して保存します。空白を除く印字可能ASCII文字32〜256文字、256bit相当の乱数を推奨します。記録されない端末で実行してください。

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

安全なエディタでローカルに `secrets.deploy.json` を作成します。

```json
{
  "MCP_BASE_URL": "https://github-image-bridge.YOUR-SUBDOMAIN.workers.dev",
  "GITHUB_ALLOWED_OWNERS": "your-name",
  "GITHUB_TOKEN": "YOUR_FINE_GRAINED_PAT",
  "MCP_ACCESS_SECRET": "YOUR_RANDOM_CONNECTION_KEY"
}
```

実際のWorkerのHTTPS URL（パスなし）と許可Ownerのカンマ区切りリストを指定します。4項目ともSecret Bindingとして宣言しています。このファイルはGit管理対象外です。アクセスを制限し、デプロイと動作確認が完了したら削除してください。接続キーは今後のクライアント登録に備えて安全に保管します。PATはWorkerのSecretとして有効な状態を維持する必要がありますが、クライアント登録用に控えておく必要はありません。実際の値をコマンド引数やチャットに記録しないでください。既存Workerの変更はCloudflare Dashboardで安全に行えます。PATの漏えいが疑われる場合は失効させて再発行し、接続キーの漏えいが疑われる場合はキーを変更してクライアントを再認証してください。

### デプロイ

```sh
npm run deploy -- --secrets-file secrets.deploy.json
```

cfがOAuth用KVを作成し、Images・Rate Limit Bindingを設定します。公開URLを控え、`/health` がHTTP 200とJSONの `status: "ok"`、デプロイ済みの `version` を返すことを確認してください。失敗時はWorkerとKVの状態を確認してから再実行し、むやみに削除しないでください。

## MCPクライアントへの接続

一度デプロイすれば、同じ利用者が複数のMCPクライアントから利用できます。今後の登録に備えて以下の2点を控えてください。

- MCP URL：WorkerのHTTPS接続先URL（`/mcp`まで）。
- TOKEN：`MCP_ACCESS_SECRET` に設定した接続キー。パスワードマネージャーなどで安全に保管し、各クライアントの認可画面で入力します。

GitHub PATはWorker側に保持されるため、クライアント登録には不要です。ここでいうTOKENは接続キーであり、OAuthアクセストークンや一時アップロード用トークンとは異なります。

AIエージェントに登録を依頼する場合も、接続キーは認可画面で利用者が入力してください。既存サーバーへの接続だけなら再デプロイやキーの生成・変更は不要です。Cloudflare側の設定を反映してから接続します。

- 公開URLの `/health` がHTTP 200を返すことを確認します。v1.1.1より前はバージョン情報なしのテキスト `ok` を返します。
- MCPクライアントに公開URL + `/mcp` を登録し、認可画面で接続キーを入力し、権限を確認して接続します。入力が誤っていた場合は同じ画面で再入力できます。認可画面はブラウザーの言語設定に応じて日本語または英語で表示されます。
- GitHub Image Bridgeへのアクセス（`mcp:access`）を許可します。GitHubの読み書き権限はPATに従います。読み取り専用PATでも追加・変換ツールは表示されますが、書き込みはGitHubが拒否します。
- まず画像取得を試し、次に既存のテスト用作業ブランチで画像変換・追加を確認します。添付画像の追加はファイル受け渡し仕様に対応したクライアントで確認し、URLからの追加は直接取得可能な画像URLで確認します。

バージョン別の動作確認状況は[リリースノート](https://github.com/1008k/github-image-bridge/releases)を参照してください。

## 更新・運用

[GitHub Releases](https://github.com/1008k/github-image-bridge/releases)で新しいバージョンが公開されても、Cloudflare上のWorkerは自動更新されません。GitHubの **Watch → Custom → Releases** でリリース通知を受け取れます。更新前にリリースノートを確認し、`/health` の `version` を最新の正式リリースと比較してください。テキスト `ok` の場合は正確なバージョンを取得できません。

AIエージェントに更新を依頼する場合：

> https://github.com/1008k/github-image-bridge/blob/main/docs/setup.ja.md#更新運用 に従って、既存のGitHub Image Bridgeを最新の正式リリースに更新してください。設定・Secret・OAuth KVは保持してください。

API経由で導入した場合は、最新の正式リリースの成果物を使い、[API経由のデプロイ](#api経由のデプロイ)に従って更新します。CLIで導入した場合は以下の手順を使用します。

初回に取得した作業ディレクトリで更新します。デプロイ前に対象アカウント・Worker名・既存KVのIDを確認し、別名で導入した場合はローカル設定を保持してください。

```sh
git fetch --tags
# X.Y.Zを公開済みのリリースタグに置き換える
git switch --detach X.Y.Z
npm ci
npx cf auth whoami
npm run deploy
```

既存環境に新しいKVを作成しないでください。必要ならデプロイ前にローカル設定に既存KVのIDを指定します。更新後は既存OAuth KV・4つのSecretが維持されることを確認してください。従来の読み取り・書き込みスコープで認可したクライアントは再接続・再認可が必要です。接続キーとPATはそのまま利用できます。デプロイ後はMCPクライアントのツール定義を更新します。新しい引数が反映されない場合は、必要に応じて再接続・再登録し、既存の接続キーを使用してください。画像取得と利用する操作を作業ブランチで確認します。

## 手動セットアップ・復旧

既存のWorkerとBindingを確認し、不足している設定を補います。復旧のためだけに接続キーを再生成しないでください。

### API経由のデプロイ

[GitHub Releases](https://github.com/1008k/github-image-bridge/releases)から同じ正式リリースの `oauth.js`、`worker.config.json`、`LICENSE`、`SHA256SUMS` を取得し、SHA-256を照合します。成果物は利用者固有の設定を含まないビルド済みWorkerです。取得・検証・APIへのファイル転送が可能なら、Gitやnpmによるビルドは不要です。バンドルをチャットに展開したり、再生成したりしないでください。

Releaseの成果物を取得できない場合は、[distブランチ](https://github.com/1008k/github-image-bridge/tree/dist)にある同じ4ファイルを利用できます。`package.json` で対象の正式リリースとバージョンが一致することを確認し、同じコミットから全ファイルを取得してSHA-256を照合します。どちらからも取得できない場合はソースと依存関係を取得し、cfでビルドします。

```sh
npm ci
npx cf build
```

ローカルビルドの場合は `.cloudflare/output/v1/workers/default/worker.config.json` とバンドル済みモジュール（エントリーポイント `.cloudflare/output/v1/workers/default/bundle/oauth.js`）を利用します。未バンドルのエントリーファイルだけでは動作しません。設定の正本は [cloudflare.config.ts](../cloudflare.config.ts) です。[CloudflareのBuild Output仕様](https://developers.cloudflare.com/cf/projects/)を参照し、独立したOAuth KV・Images・Rate Limit・公開URLと上記の4つのSecretを設定します。更新時は既存KVとSecretを維持してください。安全にバンドルを転送できない場合は利用者の端末でCLIを使用します。

APIから直接アップロードする場合、`workersDev: true` だけでは公開ルートが有効になりません。アカウントのworkers.devサブドメインを確認し、`POST /accounts/{account_id}/workers/scripts/{script_name}/subdomain` に `{"enabled":true}` を送信してWorkerの公開ルートを有効にします。

`PUT /accounts/{account_id}/workers/scripts/{script_name}` で更新する場合は、multipartアップロードのmetadataに `"keep_bindings": ["secret_text"]` を指定し、既存の4つのSecretを維持します。既存OAuth KVのIDとImages・Rate Limit Bindingもmetadataに指定してください。Secretの保持指定を省略すると設定が失われる可能性があります。更新後は `/health` の `version` と認可済みMCPクライアントからの画像取得を確認します。[Workerアップロードのmetadata仕様](https://developers.cloudflare.com/workers/configuration/multipart-upload-metadata/)を参照してください。

## 使い方

### GitHubへの画像追加

MCPツール`upload_github_image`は`{file?, repo, branch, path}`を受け取ります。`file`は指定する場合に`openai/fileParams`で渡す画像情報（`file_id`と`download_url`が必須）、`repo`は対象リポジトリ（例:`your-name/example`）、`branch`は既存の作業ブランチ、`path`は保存先の相対パスです。ブランチが存在しない場合は拒否し、保存先にファイルがある場合も既定では拒否します。

実行環境からローカルファイルをHTTPSで直接送信できる場合は、`file` を省略します。`upload_url`、`upload_token`、`method: "PUT"`、`expires_in: 300`、`max_bytes` が返るので、期限内にAuthorizationヘッダー `Bearer <upload_token>` を付けて画像バイナリをそのURLへPUTします。以下はトレースを無効にしたPOSIXシェル（`set +x`）での例です。実行環境内の変数を利用し、認証ヘッダーはcurlのコマンド引数ではなく標準入力から渡します。トークンを表示・記録しないでください。

```sh
printf 'Authorization: Bearer %s\n' "$UPLOAD_TOKEN" | \
  curl --disable --fail --request PUT --header @- --data-binary @"$IMAGE_PATH" "$UPLOAD_URL"
```

保存先・変換・差し替え条件は署名で固定されます。PUTの応答にコミットSHAなどの通常の保存結果が返り、URL発行だけでは保存しません。期限切れなら再発行します。厳密な一回限りのトークンではありませんが、新規追加・blob SHA一致の制約は適用されます。競合後の差し替えを自動再試行しないでください。

`import_github_image` は `{url, repo, branch, path}` を受け取り、同じ検証・保存処理を利用します。Workerから直接取得できる信頼済みのHTTPS画像URLを指定します。リダイレクトや追加認証ヘッダーには対応しません。URLを推測したり、署名付きURLをチャットへ貼り付けたりしないでください。画像の生成や各サービス独自のファイルID解決は行いません。非公開GitHubリポジトリのraw URLは認証なしではHTTP 404になることがあります。URL取得にGitHub PATは送信しないため、GitHub上の画像には変換ツールを利用してください。リダイレクトを伴うURLも利用できません。

両追加ツールは任意の `transform` オブジェクトを受け付けます（変換ツールと同じ変換オプション、`format` 必須）。例：`path` を `assets/hero.webp`、`transform` を `{"format":"webp","width":1200,"quality":85}` に指定。Imagesが有効な場合、入力20MB・出力5MBが上限です。最終画像だけをコミットし、変換失敗時は保存しません。

MCP操作の成功時はテキストとMCP標準の `structuredContent` を返します。直接PUTは同じ保存結果をJSONで返します。

PNG、WebP、JPEG（`.jpg` / `.jpeg`）、GIF、AVIF、APNG、ICO、ICNSに対応します。通常のアップロード・取得は最大5,000,000バイトで、形式変換は行いません。実際の形式と拡張子を合わせてください（APNGは`.apng`と`.png`の両方に対応）。

### GitHub画像取得

読み取り専用ツール `download_github_image` は `{repo, path, ref?, metadata_only?}` を指定します。`ref` を省略するとリポジトリのデフォルトブランチから取得します。許可OwnerとPATの権限の範囲でRaw APIからバイナリを取得します。5MB制限・画像形式と拡張子の一致検証を適用します。

通常は取得した画像をMCP標準の `image` コンテンツとして返します。`metadata_only: true` を指定すると実データの形式・サイズ・Git blob SHA（`blob_sha`）・SHA-256を返し、画像コンテンツは省略します。ChatGPTのファイルIDを発行する機能ではなく、形式ごとの表示・編集可否はクライアントに依存します。

### GitHub画像変換

`transform_github_image` はGitHub上の画像を取得し、Cloudflare Images Bindingで変換して既存の作業ブランチへ保存します。`ref` は取得元のブランチ・タグ・コミット、任意の `branch` は保存先です。`branch` の省略時は従来どおり `ref` を使用します。元画像は既定で保持します。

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

出力形式はWebP、AVIF、JPEG、PNG、GIF。リサイズ、品質調整、背景除去、余白除去、切り抜き位置、色調整などの標準変換に対応します。代表的な指定例は次のとおりです。

- `segment: "foreground"`：AI背景除去。透過を残す場合はWebPやPNGなどを指定します。
- `trim: "border"`：余白の自動除去。
- `background: "#ffffff"`：透過部分を白で塗りつぶす。
- `fit: "cover"`、`gravity: "auto"`：注目点を自動判定して切り抜く。

利用可能な引数はMCPツール定義、各オプションの挙動は[Cloudflare Imagesの仕様](https://developers.cloudflare.com/images/optimization/binding/)を参照してください。省略時の既定値や変換固有の制約はCloudflareに従います。変換元は最大20MB、変換後および通常転送は最大5MBです。

変換結果として保存先、コミットSHA、Git blob SHA、画像のSHA-256、元サイズ、変換後サイズ、削減率（容量が増えた場合は負の値）を返しますが、画像データは返さず、中間ファイルも永続保存しません。

`cloudflare.config.ts` の `IMAGES` Bindingを使用します。CloudflareアカウントでImagesの変換が利用可能であることが必要です。AI背景除去を含め、利用量に応じて[料金](https://developers.cloudflare.com/images/pricing/)が発生する場合があります。

### 既存画像の差し替え

3つの書き込みツールは任意の `expected_blob_sha` を受け付けます。差し替えを明示された場合のみ、保存先パス・保存先ブランチを指定した `download_github_image` の `metadata_only: true` またはGitHubのメタデータで現在の `blob_sha` を確認し、書き込みツールに指定してください。`sha256` とは別の値です。未作成・SHA不一致・競合時は拒否します。意図した差し替えか確認せず、SHAを自動取得し直して再試行しないでください。削除は不要です。

保存成功時は `github_url` としてGitHubのファイル閲覧URLを返します。コミットSHAが取得できる場合はそのコミットに固定します。画像取得時は指定refまたは取得できた既定ブランチの閲覧URLを返します。取得・保存結果にはImages.info()から取得できた実寸法 `width`・`height`（ピクセル）を追加します。未対応形式・Bindingなし・取得失敗時は省略します。透過情報は返しません。非公開ファイルの閲覧にはGitHubの権限が必要です。アップロード認証の発行だけでは保存されません。

操作エラーには `code` と、取得可能な場合は `http_status`・`current_blob_sha` が含まれます。MCPでは従来のメッセージにJSON形式の詳細行を追加し、直接PUTでは既存の `error` フィールドを維持します。`FILE_EXISTS`・`SHA_MISMATCH`・`EXT_MISMATCH` などで失敗を区別できます。観測したSHAは上書き許可や通常ファイルの保証ではありません。差し替えは明示された場合だけ既存の保存先検証を経て実行し、失敗した書き込みを自動再試行しないでください。

`GITHUB_WRITE_UNKNOWN` は保存結果を確定できない通信失敗です。再試行前に保存先を取得して内容を確認してください。GitHubが保存成功を返した後に応答本文を取得できない場合、保存結果は成功として扱い、取得できなかった `commit_sha`・`blob_sha` は `null`、閲覧URLは保存先ブランチを指します。保存先SHAはGit Trees APIで通常ファイルかつ一致することを確認できた場合だけ返します。直接PUTの操作エラーは競合409、サイズ超過413、上流障害502、判別可能な上流タイムアウト504（その他の入力エラー400）を返します。

## トラブルシューティング

| 症状 | 確認箇所 |
| --- | --- |
| HTTP 503 | 4つの実行時設定とBinding |
| HTTP 400（接続先URL） | MCP URLとBASE URLのoriginが一致しているか |
| 認証で失敗 | 接続キー、再接続 |
| リポジトリ取得に失敗 | PATの有効期限、Resource owner、リポジトリ選択、Contents権限、Owner許可リスト |
| ツールや新しい引数が見えない | クライアントのツール定義更新、必要なら再接続。デプロイ済みバージョン、IMAGES Binding（変換時） |
| 書き込みが拒否される | PATのContents: Read and write、保存先ブランチ・パス |
| 直接PUTがHTTP 401または認証期限切れ | 接続・保存先を確認して再発行。トークンをログに出さない |
| 直接PUTがHTTP 429 | Retry-Afterに従い、必要なら認証を再発行 |
| 保存先が既存またはblob SHA不一致 | 意図した差し替えか、保存先の現在のblob SHAを確認してから再試行 |
| 再認証が必要 | OAuth KVのBinding、クライアントの接続状態 |

認証情報や署名付きURLはログ、コマンド引数、リポジトリに記録せず、チャットへの貼り付けも避けてください。接続キーの受け渡しについては[AIエージェントに導入を依頼する](#aiエージェントによる導入)を参照してください。PATの権限は必要なリポジトリに限定してください。公開リポジトリはPATの選択範囲外でも読み取れる場合があるため、許可Ownerも限定してください。画像取得元URLはHTTPSに限定し、内部・ローカルホスト名、IPリテラル、リダイレクトなどを拒否しますが、DNS解決先の検証までは行いません。本サーバーを不特定多数向けに公開しないでください。

## 開発

開発者向けの確認コマンドです。

```sh
npm ci
npm run check
```

要件・制約は[プロジェクト仕様書](project-spec.md)、開発時のルールは[AGENTS.md](../AGENTS.md)を参照してください。

依存関係の更新時はnpmで `package.json` と `package-lock.json` を更新し、両方をコミットしてください。lockfileは公式npmレジストリで生成し、CIランナー固有のミラーへの依存を避けます。

### リリース（メンテナー向け）

バージョン更新をマージし、公開するタイミングでmainの [Release](https://github.com/1008k/github-image-bridge/actions/workflows/release.yml) Workflowを手動実行します。バージョン入力は不要です。テスト・ビルド・リリースノートの生成・成果物付きReleaseの公開・最新Releaseの `dist` への反映を行います。

失敗時は同じコミットを使用するため、元のWorkflow runを再実行します。公開済み成果物とタグは上書きしません。未公開のドラフトの成果物に不整合がある場合は、状態を確認してそのドラフトだけを削除し（タグは保持）、再実行します。
