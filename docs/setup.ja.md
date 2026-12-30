# セットアップガイド

[README](../README.ja.md) · [English](setup.md)

## 利用条件

- GitHubアカウントとCloudflareアカウント（Workers、KV、Images、Rate Limiting Binding）。
- Streamable HTTPとOAuthまたはBearerヘッダーの設定に対応するリモートMCPクライアント。添付ファイルからの追加には `openai/fileParams` が必要です。HTTPS URLからの追加は標準のMCPツール引数で利用できます。ローカル画像の直接転送にはバイナリをHTTPS PUTで送信できる実行環境が必要です。
- CLIで導入する場合はGit、Node.js 22以降、npm。

単一利用者向けのセルフホスト型サーバーで、利用量や機能によってCloudflareの[Workers](https://developers.cloudflare.com/workers/platform/pricing/)・[Images](https://developers.cloudflare.com/images/pricing/)などの料金が発生する場合があります。

### 導入方法の選び方

| 方法 | 向いているケース | 必要なもの |
| --- | --- | --- |
| [AIエージェントによる導入](#aiエージェントによる導入) | 導入や更新をAIに任せたい | 利用者の認可を得たCLIまたはCloudflare API操作手段 |
| [CLIでセットアップする](#cliでセットアップする) | 自分の端末からデプロイしたい | Git、Node.js 22以降、npm |
| [API経由のデプロイ](#api経由のデプロイ) | ローカルビルドなしで公開成果物を配置したい | Cloudflare API操作手段とSHA-256検証手段 |

## AIエージェントによる導入

接続・更新・新規導入のどれが必要か確認します。安全な端末でCLIを使うか、Cloudflare APIを利用できる場合は[API経由のデプロイ](#api経由のデプロイ)を選びます。どちらも使えない場合は利用者の端末での操作を案内します。接続キーを安全に生成・保存できる場合は登録し、そうでなければ後述の設定手順を案内します。PATやCloudflareの認証情報をチャットで求めず、完了報告にキーを表示しません。

### 導入結果と残作業の案内

完了・未完了・未検証の項目を区別します。確認済みWorkerのCloudflare Dashboard設定画面と `/health` の直接リンク・確認結果、MCP登録名（GitHub Image Bridge）、`/mcp` の接続先と[接続手順](#mcpクライアントへの接続)を提示します。PATが未発行なら後述の入力済み発行フォームへの直接リンクと、Owner・リポジトリ・有効期限・Contents権限を案内します。他のSecretsが未設定なら、名前・必要な入力内容・キー生成手順を示し、認証情報の実値は表示しません。設定済みの認証情報は維持します。URLが不明なら確定方法を伝え、MCP URLとTOKENの安全な保管を案内します。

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

- **設定値**：`MCP_BASE_URL` には実際のWorkerのHTTPS URL（パスなし）、`GITHUB_ALLOWED_OWNERS` には許可Ownerのカンマ区切りリストを指定します。4項目ともSecret Bindingとして宣言しています。
- **ファイルの取り扱い**：`secrets.deploy.json` はGit管理対象外です。アクセスを制限し、デプロイと動作確認が完了したら削除してください。実際の値をコマンド引数やチャットに記録しないでください。
- **認証情報の保管**：接続キーは今後のクライアント登録に備えて安全に保管します。PATはWorkerのSecretとして有効な状態を維持する必要がありますが、クライアント登録用に控えておく必要はありません。
- **変更・ローテーション**：既存Workerの変更はCloudflare Dashboardで安全に行えます。PATの漏えいが疑われる場合は失効させて再発行し、接続キーの漏えいが疑われる場合はキーを変更してクライアントを再認証してください。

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

独自HTTPクライアントやスクリプトから接続する場合は、`User-Agent: GitHub-Image-Bridge/<version>` のようにデプロイ済みバージョンを含めた識別可能な値を指定することを推奨します。バージョンが不明なら `GitHub-Image-Bridge` のみでも構いません。HTTP 403の原因がUser-Agentとは限らないため、セキュリティ設定を変更する前にCloudflareのセキュリティイベントやアクセス制限を確認してください。

### 固定Bearer認証（任意）

OAuthを利用できない非対話環境では、WorkerのSecretに `MCP_API_TOKEN` を追加できます。形式は `gib_` に暗号学的乱数32バイトの小文字16進表記（64文字）を続けたものです。安全な端末で生成し、CloudflareダッシュボードとクライアントのSecret管理に登録します。既存の接続キーとは別の値を使います。

Streamable HTTPの接続先は同じ `/mcp` で、HTTPヘッダー `Authorization: Bearer <API_TOKEN>` を設定します。OAuthの接続キーやPUT用トークンとは別物です。未設定時はOAuthのみ。固定トークンに有効期限はないため、漏えい時は直ちに変更または削除してください。発行済みPUT認証は最大300秒有効です。更新時は任意のSecretも保持してください。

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

更新後は以下を確認してください。

- **KVとSecretの保持**：既存環境に新しいKVを作成しないでください。必要ならデプロイ前にローカル設定に既存KVのIDを指定します。既存OAuth KVと設定済みの全Secret（任意の `MCP_API_TOKEN` を含む）が維持されていることを確認し、CLIで任意のSecretが失われた場合はダッシュボードで安全に再設定してから固定Bearer接続を確認してください。
- **旧スコープの再認証**：従来の読み取り・書き込みスコープで認可したクライアントは再接続・再認可が必要です。接続キーとPATはそのまま利用できます。
- **ツール定義の更新**：MCPクライアントのツール定義を更新します。新しい引数が反映されない場合は、必要に応じて再接続・再登録し、既存の接続キーを使用してください。
- **動作確認**：画像取得と利用する操作を作業ブランチで確認します。

## 手動セットアップ・復旧

既存のWorkerとBindingを確認し、不足している設定を補います。復旧のためだけに接続キーを再生成しないでください。

### API経由のデプロイ

[GitHub Releases](https://github.com/1008k/github-image-bridge/releases)から同じ正式リリースの `oauth.js`、`worker.config.json`、`LICENSE`、`SHA256SUMS` を取得し、SHA-256を照合します。成果物は利用者固有の設定を含まないビルド済みWorkerです。取得・検証・APIへのファイル転送が可能なら、Gitやnpmによるビルドは不要です。バンドルをチャットに展開したり、再生成したりしないでください。

Releaseの成果物を取得できない場合は、[distブランチ](https://github.com/1008k/github-image-bridge/tree/dist)にある同じ4ファイルを利用できます。`package.json` で対象の正式リリースとバージョンが一致することを確認し、同じコミットから全ファイルを取得してSHA-256を照合します。どちらからも取得できない場合はソースと依存関係を取得し、cfでビルドします。

```sh
npm ci
npx cf build
```

- **バンドル成果物**：ローカルビルドの場合は `.cloudflare/output/v1/workers/default/worker.config.json` とバンドル済みモジュール（エントリーポイント `.cloudflare/output/v1/workers/default/bundle/oauth.js`）を利用します。未バンドルのエントリーファイルだけでは動作しません。設定の正本は[cloudflare.config.ts](../cloudflare.config.ts)です。[CloudflareのBuild Output仕様](https://developers.cloudflare.com/cf/projects/)を参照してください。
- **BindingとSecret**：独立したOAuth KV・Images・Rate Limit・公開URLと上記の4つのSecretを設定します。安全にバンドルを転送できない場合は利用者の端末でCLIを使用します。
- **workers.devルートの有効化**：APIから直接アップロードする場合、`workersDev: true` だけでは公開ルートが有効になりません。アカウントのworkers.devサブドメインを確認し、`POST /accounts/{account_id}/workers/scripts/{script_name}/subdomain` に `{"enabled":true}` を送信して有効にします。
- **更新時のSecret保持**：`PUT /accounts/{account_id}/workers/scripts/{script_name}` で更新する場合は、multipartアップロードのmetadataに `"keep_bindings": ["secret_text"]` を指定し、既存OAuth KVのIDとImages・Rate Limit Bindingも指定してください。Secretの保持指定を省略すると設定が失われる可能性があります。更新後は `/health` の `version` と認可済みMCPクライアントからの画像取得を確認します。[Workerアップロードのmetadata仕様](https://developers.cloudflare.com/workers/configuration/multipart-upload-metadata/)を参照してください。

## 使い方

詳細な引数はMCPツール定義、変換オプションは[Cloudflare Imagesの仕様](https://developers.cloudflare.com/images/optimization/binding/)を参照してください。

| ツール | 基本引数・動作 |
| --- | --- |
| `upload_github_image` | `repo, branch, path`、任意の `file` または `url`。添付は `openai/fileParams`（`file_id`、`download_url`）。URLは信頼できる直接HTTPS URL（リダイレクト・追加認証なし）。両方省略時は直接PUT認証を発行、両方指定は拒否 |
| `download_github_image` | `repo, path, ref?, metadata_only?, preview_width?`。ref省略時は既定ブランチ。通常は画像本体を返す |
| `process_github_image` | `repo, path, ref, output_path`。任意の `transform`、`destination_repo`、`branch`。元画像を保持 |

### GitHubへの画像追加

file省略時は署名付き認証（`upload_url`、`upload_token`、PUT、300秒、`max_bytes`）を発行します。発行だけでは保存されません。有効期限内にバイナリを送ります。シェルのトレースを無効にし、実行環境の変数から認証情報を渡してください。

```sh
printf 'Authorization: Bearer %s\n' "$UPLOAD_TOKEN" | \
  curl --disable --fail --request PUT --header @- --data-binary @"$IMAGE_PATH" "$UPLOAD_URL"
```

保存先・変換・コミットメッセージ・差し替え条件は署名で固定されます。厳密な一回限りではなく、通常の競合確認を適用します。期限切れなら再発行します。非公開GitHubのraw URLは取得できない場合があります。URL取り込みにはPATを送らないため、`process_github_image` を利用してください。

### GitHub画像取得

通常取得はMCP画像コンテンツを返します（ChatGPTのファイルIDではありません）。表示可否はクライアントに依存します。メタデータのみの取得では画像本体を省略します。

### GitHub画像コピー・変換

`transform` を省略すると元バイト列を保持してコピーします（最大5MB、Images Binding不要）。別リポジトリへの保存は `destination_repo` と `branch` を指定します。同一リポジトリでは `branch` の既定値は `ref` です。取得元・保存先ともにOwner制限とPAT権限が適用されます。

変換にはImages BindingとContents: Read and writeのPATが必要です。upload・processともに `transform` を指定できます。例：`{"format":"webp","width":1200,"quality":85}`。最終画像だけを保存し、変換失敗時は書き込みません。変換出力はWebP、AVIF、JPEG、PNG、GIF。通常転送はPNG、WebP、JPEG、GIF、AVIF、APNG、ICO、ICNS、SVG（最大5MB）、変換入力は最大20MB、出力は5MBです。拡張子と実形式は一致させます（APNGは.pngも可）。

### プレビューとコミットメッセージ

目視確認には `preview_width`（1〜2048px）を指定すると、拡大せず縮小したWebP静止画を返します。元画像のメタデータを保持し、プレビュー情報は `preview` に分離します。`metadata_only` との併用はできません。変換結果の確認には `dry_run: true` と `transform` を指定し、`output_path` を含む保存先指定を省略します。どちらもImages Bindingの変換利用枠を消費しますが、GitHubへの書き込みは行いません。SVGは対象外です。

保存系ツールでは任意の `commit_message`（1行、最大500 UTF-16コード単位）を指定できます。省略時は自動生成します。認証情報や署名付きURLは含めないでください。直接PUTでは署名対象となり、dry_runでは指定できません。

### 既存画像の差し替え

書き込み先は既存ブランチ、既定は新規追加です。明示的な差し替え依頼がある場合だけ、保存先のパス・ブランチを指定した `download_github_image` の `metadata_only: true` またはGitHubのメタデータで現在の `blob_sha`（SHA-256ではない）を取得し、 `expected_blob_sha` に指定します。削除は不要です。未作成・競合・通常ファイル以外は拒否します。SHAを更新して自動再試行しないでください。

### 応答とエラー

結果はMCPのテキスト・structuredContentまたは直接PUTのJSONで返します。ハッシュに加え、取得可能な場合は `width`・`height`（ピクセル）と `github_url` を返します。保存URLはコミットに固定し、取得できない場合は保存先ブランチを指します。透過情報は返しません。非公開画像にはGitHub権限が必要です。変換結果には元・変換後の容量と削減率を含みます。

エラーにはメッセージとJSON詳細（`code`、取得可能な `http_status`・確認済み `current_blob_sha`）を含みます。SHAは上書きの承認ではありません。`GITHUB_WRITE_UNKNOWN` の場合は再試行前に保存先を確認してください。保存成功後に応答が読めない場合、未取得のcommit/blob SHAはnullになります。直接PUTは競合409、サイズ413、上流障害502、判別可能なタイムアウト504、入力不正400を返します。

### SVG

SVGは元バイト列を保持した追加・取り込み・コピーとメタデータ取得に対応します。先頭8KiB以内の開始要素と名前空間による形式識別のみを行い、XMLの完全性や無害性は保証しません。信頼できるSVGを使用してください。変換・画像表示・プレビュー・寸法取得は対象外です。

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

認証情報や署名付きURLはログ、コマンド引数、リポジトリに記録せず、チャットへの貼り付けも避けてください。接続キーの受け渡しについては[AIエージェントによる導入](#aiエージェントによる導入)を参照してください。PATの権限は必要なリポジトリに限定してください。公開リポジトリはPATの選択範囲外でも読み取れる場合があるため、許可Ownerも限定してください。画像取得元URLはHTTPSに限定し、内部・ローカルホスト名、IPリテラル、リダイレクトなどを拒否しますが、DNS解決先の検証までは行いません。本サーバーを不特定多数向けに公開しないでください。

## 開発

開発者向けの確認コマンドです。

```sh
npm ci
npm run check
```

要件・制約は[プロジェクト仕様書](project-spec.md)、開発時のルールは[AGENTS.md](../AGENTS.md)を参照してください。

依存関係の更新時はnpmで `package.json` と `package-lock.json` を更新し、両方をコミットしてください。lockfileは公式npmレジストリで生成し、CIランナー固有のミラーへの依存を避けます。

### リリース（メンテナー向け）

バージョン更新をマージし、公開するタイミングでmainの[Release](https://github.com/1008k/github-image-bridge/actions/workflows/release.yml) Workflowを手動実行します。バージョン入力は不要です。テスト・ビルド・リリースノートの生成・成果物付きReleaseの公開・最新Releaseの `dist` への反映を行います。

正式Releaseと `dist` への反映が成功すると、同じWorkflowのRegistryジョブがGitHub OIDCで公式MCP Registryのメタデータを更新します。登録済みの同一内容はスキップし、内容の不一致・不明な応答・新しいバージョンがある場合は停止します。公開APIで更新を確認し、失敗時はRegistryの状態を確認してから同じReleaseを再実行します。再実行時に同一バージョンが登録済みでスキップされた場合は検証が自動再実行されないため、公開Registryで対象バージョンと `latest` の両方が一致しているか確認してください。

失敗時は同じコミットを使用するため、元のWorkflow runを再実行します。公開済み成果物とタグは上書きしません。未公開のドラフトの成果物に不整合がある場合は、状態を確認してそのドラフトだけを削除し（タグは保持）、再実行します。

## v1からv2への移行

`import_github_image` は同じ引数で `upload_github_image` に、`transform_github_image` は `process_github_image` に変更し、`format` を含む変換オプションを `transform` にまとめる。旧ツール名は登録しない。MCP URL・認証設定は変更不要。クライアントが古いツール一覧を保持している場合は更新または再接続する。
