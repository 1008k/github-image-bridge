---
project:
  name: "GitHub Image Bridge"
  summary: "MCPクライアントとGitHubの間で画像を直接転送するセルフホスト型MCP"
  category: "Cloudflare Workers MCP"
---

# プロジェクト仕様書

## 1. 目的・対象

AIクライアントとGitHub間の画像転送・基本的な最適化を、手動のファイル受け渡しなしで行う。単一利用者のセルフホストを対象とし、本人のCloudflareアカウントとFine-grained PATで許可済みOwner・リポジトリを扱う。標準導入は正式リリースタグとCloudflare CLI（cf）を使用し、フォークを要求しない。

## 2. 機能仕様

| ツール | 入力・動作 |
| --- | --- |
| `upload_github_image` | `repo, branch, path`、任意の `file` または `url`。添付は `openai/fileParams`（`file_id`、`download_url`）。URLは信頼できる直接HTTPS URL（リダイレクト・追加認証なし）。両方省略時は直接PUT認証を発行、両方指定は拒否 |
| `download_github_image` | `repo`・`path`・任意`ref`（既定ブランチ）、`metadata_only`。Raw APIから取得し、標準MCP `image`を返す。`metadata_only`では画像を省略 |
| `process_github_image` | `repo`・`path`・`ref`・`output_path`、任意`destination_repo`・`branch`（同一リポジトリでは既定`ref`、別リポジトリでは必須）・`transform`。変換指定なしは元バイト列を保持してコピー（通常転送上限、Images Binding不要）。`transform`指定時は内部の`format`必須。元画像を保持 |

- 添付・URL・直接PUTは形式・サイズ・保存先の検証を共有する。upload・processの変換指定は共通の`transform`とする。変換にはImages Bindingが必要で、保存時は書き込み可能なPATを使用し、成功した最終画像だけを保存する。
- 保存系ツールは任意の`commit_message`（空白のみ不可、最大500 UTF-16コード単位、改行・ASCII制御文字不可）を受け付ける。省略時は従来の自動生成。直接PUTでは署名対象に含め、`dry_run`では拒否する。認証情報や署名付きURLを含めない。
- 保存先は実在ブランチ。既定は新規追加とし、明示的な差し替え時のみ現在のGit blob SHAを`expected_blob_sha`に指定する。Git Trees APIで通常ファイル・実体・SHAを確認し、Contents APIにもSHAを渡して競合を防ぐ。不正な確認応答・未作成・不一致は拒否する。
- 直接PUTの認証は300秒。署名で保存先・変換・差し替えSHAを固定し、接続キー・PAT・origin変更で失効する。認証情報はURLに含めない。期限・署名・レート・サイズ・保存先を検証し、受信中の期限切れは中断する。厳密な一回限りを保証せず、通常の競合確認を適用する。
- 結果はMCP `structuredContent`とテキスト、直接PUTはJSONで返す。SHA-256・Git blob SHA、取得可能な `github_url`・`width`・`height`（ピクセル）を含む。保存URLは有効なcommit SHAで固定し、取得URLは明示`ref`または取得可能な既定ブランチを使用する。寸法は無料の`Images.info()`から実データを検査し、3秒の上限・失敗・Bindingなしでは省略する。透過情報は返さない。認証発行だけでは保存結果を返さない。
- エラーは機密情報を含まないメッセージとコード、取得可能なHTTP status・通常ファイルと確認済みのblob SHAを返す。MCPは`isError`とテキスト中のJSON詳細、直接PUTは`error`フィールドを維持する。SHAは差し替えの承認ではない。
- 保存成功HTTP statusの受信後に本文が読めない場合は成功とし、未取得のcommit/blob SHAは`null`とする。通信失敗・5xx・408などで保存結果不明なら`GITHUB_WRITE_UNKNOWN`を返し、再試行前に保存先を確認する。直接PUTの操作エラーは競合409、サイズ413、上流障害502、判別可能なタイムアウト504、入力不正400。

- `preview_width`（1〜2048px）は縮小のみのWebP静止画を返し、元画像のメタデータと`preview`を分離する。`metadata_only=true`との併用は拒否する。`dry_run=true`は`transform`必須、保存先指定不可とし、変換結果の画像・容量・圧縮率を返す。どちらもGitHubへの書き込みや中間保存は行わず、Images Bindingと通常の変換利用枠を使用する。SVGは対象外。

## 3. セキュリティ・制約

- Workers + KV + Images + Fine-grained PAT。設定の正本は`cloudflare.config.ts`、バンドル設定は`wrangler.config.ts`。必須の4つの文字列設定と任意の`MCP_API_TOKEN`はSecret Bindingとして外部管理する。
- `GITHUB_ALLOWED_OWNERS`でOwnerを限定する（公開リポジトリはPAT選択範囲外でも取得可能なため）。PATは必要なリポジトリ・Contents権限に限定する。
- OAuth Providerで`mcp:access`を認可し、接続キーは空白を除く印字可能ASCII32〜256文字、256bit相当の乱数を推奨する。設定不足・旧スコープ・旧認可バージョン・キー変更前のトークンは拒否する。独立したOAuth KVとRate Limiting Bindingを使用し、認可画面の日英対応・誤入力時の同意トランザクション更新・試行制限を維持する。
- 非対話環境向けに任意の`MCP_API_TOKEN`（`gib_`と256bit乱数の小文字16進表記64文字）を設定できる。`/mcp`のBearerヘッダーだけで認証し、未設定・不正設定では無効。専用接頭辞の不正試行はOAuthとは別のレート制限キーで拒否し、正常なOAuth通信を制限しない。認証後のMCPハンドラーとGitHub操作制約は共通。固定トークンに有効期限はなく、変更・削除で以後のMCP認証を失効させる。発行済みPUT認証は従来の300秒の制約に従う。
- URL入力は信頼できるHTTPSのみ。内部・ローカルホスト名、IPリテラル、認証情報付きURL、特殊ポート、リダイレクトを拒否する。DNS解決先のIPは検証しない（認証済み個人利用の前提）。未確認URLの自動取得は禁止。追加認証ヘッダー・GitHub PATはURL取得に送信しない。
- 通常転送はPNG、WebP、JPEG、GIF、AVIF、APNG、ICO、ICNS、SVG、最大5,000,000バイト。拡張子と形式を照合する（APNGは.apng/.png、JPEGは.jpg/.jpeg）。変換入力20,000,000バイト、出力5,000,000バイト。出力形式はWebP、AVIF、JPEG、PNG、GIF。対応入力・オプションの挙動・数値制約はCloudflare Imagesに準拠し、MCPは型・構造・出力形式を検証する。
- 認証情報・署名付きURLをログへ出さない。`main`指定はコードで禁止していないため、作業ブランチを明示する。

- SVGはUTF-8の先頭8KiB以内にあるSVG開始要素と名前空間で識別し、元バイト列を保持する。完全なXML構文検証・無害化は行わない。信頼できるSVGのみ扱い、公開・埋め込み時は別途安全性を確認する。変換・Images Bindingによる寸法取得・MCP画像応答は対象外とし、取得時は`metadata_only=true`を使用する。

## 4. 対象外

共有サービス化、合成・描画、無条件上書き、ブランチ自動作成、`main`への自動送信、GitHub App認証・Classic PAT、汎用ファイルストレージ、クライアント固有ファイルID登録、画像生成API、実験的MCP転送拡張。中間ストレージは追加しない。

## 5. 配布・運用

`package.json`をバージョンの正本とし、`/health`は設定・originの検証後、HTTP 200で`status: ok`と`version`を返す。`main`のRelease Workflowを手動実行し、テスト・ビルド済みバンドル、設定、ライセンス、SHA-256チェックサムを正式リリースに添付する。利用者固有設定は含めず、最新成果物と`package.json`を`dist`に配置する。`main`に生成物を含めず、公開済みタグ・成果物は上書きしない。正式リリースとdistへの配置が成功した後、同じRelease WorkflowのRegistryジョブがGitHub OIDCで公式MCP Registryの同名メタデータを更新する。バージョンはpackage.jsonと公開タグに一致させ、登録済みの同一内容はスキップする。異なる内容・不明な応答・新しい登録がある場合は停止する。更新結果は公開APIで確認し、失敗時はRegistryの状態を確認してから同じReleaseを再実行する。利用者のWorkerは更新しない。導入・更新は[セットアップガイド](setup.ja.md)、新規要件はIssueで扱う。

## 6. 完了条件

- ガイドに従って独立した環境を構築でき、設定漏れ・他者の認証を拒否する。
- 既存作業ブランチへの画像追加・明示的差し替えが可能。不正URL・形式・サイズ・Owner・パス・ブランチ・SHA・競合を拒否する。
- 添付・直接PUT・URL入力を実転送で確認する。直接PUTの署名改ざん・期限切れ・設定変更・サイズ超過を拒否する。
- 元バイト列を保持したMCP画像応答（2MB超を含む）と`metadata_only`、変換オプション伝達・権限・失敗時の保存防止・最終画像のみの保存を確認する。
- `npm run check`と既存GitHub Actionsを確認してマージする。デプロイ後の実変換・主要操作は[共通検証手順](https://github.com/1008k/github-image-bridge/blob/test/image-bridge/fixtures/README.md)に従う。
