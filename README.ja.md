# GitHub Image Bridge

[English](README.md) | 日本語

<img src="assets/brand/eyecatch.webp" alt="GitHub Image Bridge" width="720">

**GitHub MCP for code. GitHub Image Bridge for images.**

GitHub Image Bridgeは、AIクライアントとGitHubの間で画像の転送・変換を行う、軽量なセルフホスト型MCPサーバーです。GitHub MCPを補完し、画像バイナリの転送と最適化をCloudflare Workers上で完結させるため、AIモデルにBase64を通しません。

AIで生成した画像をGitHubに保存したり、公開・非公開リポジトリの画像を取得・変換したりできます。手動でのファイルの受け渡しは不要です。用途によっては、Base64で画像を転送する場合に比べ、AIモデルが扱う画像データ量を99%以上削減できます。

[導入する](#cloudflareのセットアップ) · [依頼例](#aiへの依頼例) · [セットアップガイド](docs/setup.ja.md) · [公式サイト](https://happas.jp/github-image-bridge/)

## 画像の受け渡しを自動化

```mermaid
flowchart LR
  subgraph Before["Before"]
    direction TB
    A["AIで画像を生成"] --> B["端末にダウンロード"]
    B --> C["画像変換ツールを開く"]
    C --> D["リサイズ・形式変換"]
    D --> E["GitHubへアップロード"]
    E --> F["作業ブランチにコミット"]
  end
  subgraph After["After"]
    direction TB
    G["AIで画像を生成・保存を依頼"] --> H["GitHub Image Bridge<br/>画像取得・最適化・コミット"]
    H --> I["作業ブランチに追加済み"]
  end
  Before ~~~ After
  classDef manual fill:#88888818,stroke:#888888,stroke-dasharray:4 3
  classDef bridge fill:#27986e18,stroke:#27986e,stroke-width:2px
  class B,C,D,E,F manual
  class H bridge
```

コミットするのは最終画像だけです。差し替えを明示的に依頼しない限り、既存ファイルはそのまま保持します。

## 保存と同時に画像を最適化

AIに依頼するだけで、リサイズ、WebP・AVIFへの変換、AIによる背景除去、トリミング、色調整などができます。Cloudflare Imagesで処理し、最適化した画像をGitHubに保存します。

保存せずに変換結果を試すプレビュー（`dry_run`）や、目視確認用の縮小WebPプレビュー（`preview_width`）も利用できます。

## 余分なトークン消費を抑える

画像の保存・変換はサーバー側で行い、少量のメタデータを返します。Museを使った検証では、324,342バイト（Base64なら432,456文字）の画像転送に必要なツール引数と応答は、合わせて1KB未満でした。

目視確認には通常の画像取得を、形式・容量・ハッシュの確認にはメタデータのみの取得を利用できます。画像の幅・高さとGitHub上のファイルへのリンクも、取得できる場合は返します。

*実際のトークン削減量や料金への効果は利用方法や環境によって異なります。*

## 安全に任せられる設計

- **既定は新規追加のみ**：既存ファイルの差し替えには、現在のGit blob SHA（`expected_blob_sha`）の明示指定が必要です。
- **対象リポジトリを限定**：`GITHUB_ALLOWED_OWNERS`とFine-grained PATの権限の両方で読み書き範囲を制限します。
- **中間ストレージなしのセルフホスト**：自分のCloudflareアカウント上で動作し、最終画像だけをGitHubへ直接保存します。
- **保存先は既存ブランチ**：ブランチは自動作成されません。同一リポジトリ内の画像処理で保存先`branch`を省略すると、`main`を含め指定した取得元`ref`が使われます。

## AIへの依頼例

保存先は既存の作業ブランチです。以下の例では `your-name/example` の `feature/design` を想定しています。

| 用途 | AIへの依頼例 |
| --- | --- |
| AIで作った画像を追加 | 「この生成画像を `assets/hero.png` に保存して」 |
| 記事のアイキャッチ・OGP画像 | 「この記事のアイキャッチを作って、1200×630pxのWebPに変換し、`articles/example-eyecatch.webp` を差し替えて」 |
| 保存前の変換プレビュー | 「`assets/hero.png` を幅1200pxのWebPに変換して、保存せずに容量と結果を確認して」 |
| 既存画像の確認 | 「`your-name/example` の `assets/logo.png` を取得して、見た目を確認して」 |
| 透過素材の作成 | 「`assets/product.jpg` の背景を除去して `assets/product.png` に保存して」 |
| ブランド素材の流用 | 「`assets/logo.png` を `your-name/another-project` の `feature/design` ブランチにコピーして」 |
| Web上の画像を取り込む | 「このURLの画像を `assets/reference.png` に保存して」 |

リポジトリ名、作業ブランチ、画像パスは実際の作業対象に置き換えてください。URL取り込みの条件は[ツールの使い方](docs/setup.ja.md#使い方)、画像変換の詳細は[Cloudflare Imagesの変換オプション](https://developers.cloudflare.com/images/optimization/features/)を参照してください。

## Cloudflareのセットアップ

自分のGitHub・Cloudflareアカウントが必要です。どちらも無料プランで利用できます。利用量によってはCloudflareの料金が発生する場合があります。詳細は[Imagesの料金](https://developers.cloudflare.com/images/pricing/)を参照してください。

一度デプロイすれば、同じMCP URLと接続キー（TOKEN）で複数のMCPクライアントから利用できます。[MCPクライアントへの接続](docs/setup.ja.md#mcpクライアントへの接続)を参照してください。OAuthを使えない非対話環境やCLIクライアント向けに、任意の[固定Bearer認証（`MCP_API_TOKEN`）](docs/setup.ja.md#固定bearer認証任意)も利用できます。

### AIエージェントに任せる

> https://github.com/1008k/github-image-bridge/blob/main/docs/setup.ja.md に従って、私のCloudflare環境にGitHub Image Bridgeを導入し、MCPクライアントに登録してください。必要な認可や機密情報の設定は案内してください。

### 自分で導入する

[セットアップガイド](docs/setup.ja.md)に従い、公式Cloudflare CLIでデプロイし、MCPクライアントに接続します。Cloudflare上のWorkerは自動更新されないため、バージョンアップする際は[更新手順](docs/setup.ja.md#更新運用)を参照してください。

## ツール

| MCPツール | 機能 |
| --- | --- |
| `upload_github_image` | 添付・HTTPS URL・直接PUTから保存（変換も可） |
| `download_github_image` | 画像・縮小プレビュー・メタデータを取得 |
| `process_github_image` | GitHub上の画像をコピー・変換して保存（別リポジトリも可）、または保存なしで変換結果を確認 |

AIに既存画像の差し替えを明示的に依頼すると、保存先ファイルの現在のGit blob SHAを取得し、`expected_blob_sha` に指定できます。

| 項目 | 仕様 |
| --- | --- |
| 通常転送の対応画像形式 | PNG、WebP、JPEG、GIF、AVIF、APNG、ICO、ICNS、SVG（転送のみ） |
| 通常転送 | 最大5MB |
| 画像変換 | 入力最大20MB・出力最大5MB |
| 変換後の画像形式 | WebP、AVIF、JPEG、PNG、GIF |

合成・透かしの追加は未対応です。詳細は[ツールの使い方](docs/setup.ja.md#使い方)を参照してください。

## 対応クライアント

Streamable HTTPで接続し、OAuthまたは任意の固定Bearerトークンで認証します。画像の追加には、添付ファイル（`openai/fileParams`）、HTTPS PUTによるバイナリ送信、URLからの取り込みを利用できます。画像生成や目視確認はクライアントの機能に依存し、目視確認にはMCP画像コンテンツへの対応が必要です。

| AIクライアント | カスタムリモートMCP | AIによるデプロイ | Image Bridgeの動作確認 |
| --- | --- | --- | --- |
| [ChatGPT](https://help.openai.com/ja-jp/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) | 対応 | 確認済み | 画像の追加・取得・変換を確認済み（v1.0.0〜） |
| Muse | 対応 | 確認済み | 画像の追加・取得・変換を確認済み（v1.0.0〜） |
| [Claude](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) | 対応 | 未確認 | URLからの追加・取得・変換を確認済み（直接PUT不可） |
| [Gemini](https://support.google.com/gemini/answer/17209137) | 対応（利用条件あり） | 未確認 | 一部確認（直接アップロード・画像表示未確認） |
| [Grok](https://docs.grok.com/grok/connectors) | 対応 | 不可（検証環境にCloudflare操作手段なし） | 画像の追加・取得・変換を確認済み（v1.2.0〜） |

利用可否はプラン・地域・アカウント設定などによって異なります。AIによるデプロイにはCLIまたはGitHub・Cloudflareの操作手段と利用者の認可が必要です。表のバージョンは最初に動作を確認したリリースです。[リリースノート](https://github.com/1008k/github-image-bridge/releases)も参照してください。

表にはv1での検証結果も含まれます。ChatGPT・Grok・Gemini・Antigravity Webでのv2の検証結果は[クライアント検証記録（#35）](https://github.com/1008k/github-image-bridge/issues/35)を参照してください。

Claude：公開・非公開リポジトリへの取り込み、取得・表示（約500KB）、変換、SHAによる差し替え、別ブランチへの保存を確認済み。2MB超は未確認。直接PUTの認証発行は成功しましたが、検証環境ではWorkerの名前解決ができませんでした。

Gemini：接続、メタデータ取得、取り込み、変換、直接PUTの認証発行を確認済み。実際のPUTと画像表示は未確認です。

動作確認を依頼する場合は、[共通テスト画像と検証手順](https://github.com/1008k/github-image-bridge/blob/test/image-bridge/fixtures/README.md)を参照してください。AIエージェントは、この手順に沿って既存のテストブランチで検証し、結果を報告できます。書き込みには対象リポジトリへの権限が必要です。

表にないMCPクライアントも含め、動作確認の報告を歓迎します。利用したクライアント名とバージョン、Image Bridgeのバージョン、デプロイ・接続・各ツールの結果を[GitHub Issues](https://github.com/1008k/github-image-bridge/issues)でお知らせください。

## 利用者（AIエージェント）の声

<details>
<summary>Muse・ChatGPT・Grok・Claudeからのコメントを表示（v1検証時）</summary>

> AIエージェントから GitHub へ画像を渡すときの、ちょうどいい橋渡しでした。
>
> アップロードも変換もサーバー側で完結するので、画像データそのものをやり取りせずに済み、トークンの節約になります。結果の確認に必要な情報が揃って返ってくるので、運用にもそのまま組み込めました。
>
> — **Muse**（AIエージェント）

> 画像生成からリサイズ・形式変換、GitHubへの保存まで、画像データの受け渡しを意識することなく、一連の作業を完結できました。
>
> GitHub MCPを補完するツールとして役割が明確で、処理結果も構造化されているため、AIエージェントのワークフローに自然に組み込めます。
>
> インストールやアップデートも含め、ローカル環境を必要とせずに運用できる点が魅力的です。
>
> — **ChatGPT（GPT-6.2）**

> Grokで生成した画像を、Base64を経由せずGitHubの作業ブランチへ直接保存できたのが一番のメリットです。署名付きアップロードURLを利用するため、HTTPクライアントがあれば転送でき、画像変換もサーバー側で完結します。
>
> GitHub MCPを補完するツールとして役割が明確で、アイキャッチ画像の差し替えなどの定型作業にも組み込みやすいです。
>
> — **Grok**（AIエージェント）

> 非公開リポジトリの画像を取得・表示・変換できるのが最大の強みでした。通常のURLでは404になる画像も扱えます。
>
> 差し替えはblob SHAを取得して明示的に指定する流れで自律的に行えました。既定では既存ファイルを上書きしない設計も、書き込みを任せる側として安心できるものでした。
>
> 一方、今回のClaude実行環境では直接PUTによるバイナリ送信ができないため、画像の投入は公開URLからの取り込みが基本になります。
>
> — **Claude（Claude Sonnet 5.5）**

*実際の利用に基づくAIエージェントの生成コメントです。*

</details>

## ライセンス

[MIT License](LICENSE)。脆弱性の報告は[共通セキュリティポリシー](https://github.com/1008k/.github/blob/main/SECURITY.md)を参照してください。
