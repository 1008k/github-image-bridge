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
| `upload_github_image` | repo・branch・path、任意file。添付はopenai/fileParams（file_id・download_url）。省略時は直接PUT認証を発行 |
| `import_github_image` | repo・branch・path・HTTPS URLから追加 |
| `download_github_image` | repo・path・任意ref（既定ブランチ）、metadata_only。Raw APIから取得し、標準MCP imageを返す。metadata_onlyでは画像を省略 |
| `transform_github_image` | repo・path・ref・output_path・format、任意branch（既定ref）と変換オプション。元画像を保持 |

- 添付・URL・直接PUTは形式・サイズ・保存先の検証を共有する。追加・取り込み時の任意transformを含め、変換はImages Bindingに委ね、成功した最終画像だけを保存する。
- 保存先は実在ブランチ。既定は新規追加とし、明示的な差し替え時のみ現在のGit blob SHAをexpected_blob_shaに指定する。Git Trees APIで通常ファイル・実体・SHAを確認し、Contents APIにもSHAを渡して競合を防ぐ。不正な確認応答・未作成・不一致は拒否する。
- 直接PUTの認証は300秒。署名で保存先・変換・差し替えSHAを固定し、接続キー・PAT・origin変更で失効する。認証情報はURLに含めない。期限・署名・レート・サイズ・保存先を検証し、受信中の期限切れは中断する。厳密な一回限りを保証せず、通常の競合確認を適用する。
- 結果はMCP structuredContentとテキスト、直接PUTはJSONで返す。SHA-256・Git blob SHA、取得可能な閲覧URL・寸法を含む。保存URLは有効なcommit SHAで固定し、取得URLは明示refまたは既定ブランチを使用する。寸法は無料のImages.info()から実データを検査し、3秒の上限・失敗・Bindingなしでは省略する。透過情報は返さない。認証発行だけでは保存結果を返さない。
- エラーは機密情報を含まないメッセージとコード、取得可能なHTTP status・通常ファイルと確認済みのblob SHAを返す。MCPはisErrorとテキスト中のJSON詳細、直接PUTはerrorフィールドを維持する。SHAは差し替えの承認ではない。
- 保存成功HTTP statusの受信後に本文が読めない場合は成功とし、未取得のcommit/blob SHAはnullとする。通信失敗・5xx・408などで保存結果不明ならGITHUB_WRITE_UNKNOWNを返し、再試行前に保存先を確認する。直接PUTの操作エラーは競合409、サイズ413、上流障害502、判別可能なタイムアウト504、入力不正400。

## 3. セキュリティ・制約

- Workers + KV + Images + Fine-grained PAT。設定の正本はcloudflare.config.ts、バンドル設定はwrangler.config.ts。4つの文字列設定はSecret Bindingとして外部管理する。
- GITHUB_ALLOWED_OWNERSでOwnerを限定する（公開リポジトリはPAT選択範囲外でも取得可能なため）。PATは必要なリポジトリ・Contents権限に限定する。
- OAuth Providerでmcp:accessを認可し、接続キーは空白を除く印字可能ASCII32〜256文字、256bit相当の乱数を推奨する。設定不足・旧スコープ・旧認可バージョン・キー変更前のトークンは拒否する。独立したOAuth KVとRate Limiting Bindingを使用し、認可画面の日英対応・誤入力時の同意トランザクション更新・試行制限を維持する。
- URL入力は信頼できるHTTPSのみ。内部・ローカルホスト名、IPリテラル、認証情報付きURL、特殊ポート、リダイレクトを拒否する。DNS解決先のIPは検証しない（認証済み個人利用の前提）。未確認URLの自動取得は禁止。追加認証ヘッダー・GitHub PATはURL取得に送信しない。
- 通常転送はPNG、WebP、JPEG、GIF、AVIF、APNG、ICO、ICNS、最大5,000,000バイト。拡張子と形式を照合する（APNGは.apng/.png、JPEGは.jpg/.jpeg）。変換入力20,000,000バイト、出力5,000,000バイト。出力形式はWebP、AVIF、JPEG、PNG、GIF。対応入力・オプションの挙動・数値制約はCloudflare Imagesに準拠し、MCPは型・構造・出力形式を検証する。
- 認証情報・署名付きURLをログへ出さない。main指定はコードで禁止していないため、作業ブランチを明示する。

## 4. 対象外

共有サービス化、合成・描画、無条件上書き、ブランチ自動作成、mainへの自動送信、GitHub App認証・Classic PAT、汎用ファイルストレージ、クライアント固有ファイルID登録、画像生成API、実験的MCP転送拡張。中間ストレージは追加しない。

## 5. 配布・運用

package.jsonをバージョンの正本とし、/healthは設定・originの検証後、HTTP 200でstatus: okとversionを返す。mainのRelease Workflowを手動実行し、テスト・ビルド済みバンドル、設定、ライセンス、SHA-256チェックサムを正式リリースに添付する。利用者固有設定は含めず、最新成果物とpackage.jsonをdistに配置する。mainに生成物を含めず、公開済みタグ・成果物は上書きしない。導入・更新は[セットアップガイド](setup.ja.md)、新規要件はIssueで扱う。

## 6. 完了条件

- ガイドに従って独立した環境を構築でき、設定漏れ・他者の認証を拒否する。
- 既存作業ブランチへの画像追加・明示的差し替えが可能。不正URL・形式・サイズ・Owner・パス・ブランチ・SHA・競合を拒否する。
- 添付・直接PUT・URL入力を実転送で確認する。直接PUTの署名改ざん・期限切れ・設定変更・サイズ超過を拒否する。
- 元バイト列を保持したMCP画像応答（2MB超を含む）とmetadata_only、変換オプション伝達・権限・失敗時の保存防止・最終画像のみの保存を確認する。
- npm run checkと既存GitHub Actionsを確認してマージする。デプロイ後の実変換・主要操作は[共通検証手順](https://github.com/1008k/github-image-bridge/blob/test/image-bridge/fixtures/README.md)に従う。
