# GitHub Image Bridge

[English](README.md) | 日本語

<img src="assets/brand/logo-horizontal.webp" alt="GitHub Image Bridge" width="480">

**AI ⇄ GitHub = 😑**  
**AI ⇄ Image Bridge ⇄ GitHub = 👌**

GitHub Image Bridgeは、AIクライアントとGitHubの間で画像の転送・変換を行う、軽量なセルフホスト型MCPサーバーです。

AIで生成した画像の保存、公開・非公開リポジトリ内の画像の取得、リサイズや形式変換を、手動でファイルを受け渡すことなく実行できます。画像処理はCloudflare Workers上で完結するため、画像バイナリをテキストとしてモデルに渡す必要がないため、用途によってはモデルとやり取りするデータ量を99%以上削減できます。

[導入する](#サーバーのセットアップ) · [依頼例](#aiへの依頼例) · [セットアップガイド](docs/setup.ja.md)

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

追加時に変換を指定すると、最終画像だけをコミットします。既定では既存ファイルを上書きしません。差し替えは明示した場合のみ可能です。

## 保存と同時に画像を最適化

Cloudflare Imagesを利用し、WebP・AVIFへの変換、リサイズ、AI背景除去、トリミング、色調整などをAIへの依頼だけで実行できます。画像の追加と最適化を一度に行い、結果をGitHubに直接保存できます。

## 余分なトークン消費を抑える

画像の追加・変換では、画像バイナリをモデルのツール引数や結果に載せる必要がありません。クラウド側で処理し、コミットSHA・blob SHA・SHA-256などのコンパクトなメタデータを返します。

Image Bridgeではファイル参照、直接取得可能なHTTPS URL、またはHTTPSによるバイナリ転送を利用し、メタデータを受け取ります。Museでの利用例：

- メタデータ確認：37,126バイトの画像の確認は、メタデータのみの応答626バイトで完了しました（実測値）。画像そのものをBase64で渡すと49,504文字になります（計算値）。
- 画像転送：324,342バイトの画像はBase64にすると432,456文字（計算値）。Image Bridgeでは、画像の大きさによらずツール引数と応答は1KB未満に収まります（実測値）。

保存・差し替え・容量確認のように画像そのものを見る必要がない操作では、モデルとやり取りするデータ量を99%以上削減できる場合があります。目視確認のために画像を取得する場合は、画像コンテンツが返ります。実際のトークン削減量や料金への効果は、クライアントの実装に依存します。

目視確認には通常の画像取得を、同じ画像かどうかや容量の確認には画像データを返さないメタデータ取得を利用できます。形式・サイズ・Git blob SHA・SHA-256を確認できます。

取得・保存結果には、取得可能な場合に画像の幅・高さとGitHub上の閲覧URLも含まれます。操作エラーには原因を判別するためのコードが含まれます。

## AIへの依頼例

保存先は既存の作業ブランチです。以下の例では `your-name/example` の `feature/design` を想定しています。

| 用途 | AIへの依頼例 |
| --- | --- |
| AIで作った画像を追加 | 「この生成画像を `assets/hero.png` に保存して」 |
| 記事のアイキャッチ・OGP画像 | 「この記事のアイキャッチを作って、1200×630pxのWebPに変換し、`articles/example-eyecatch.webp` を差し替えて」 |
| 既存画像の差し替え | 「`assets/hero.png` をこの生成画像で差し替えて」 |
| 既存画像の確認 | 「`your-name/example` の `assets/logo.png` を取得して、見た目を確認して」 |
| 複数サイズのアイコンを用意 | 「`assets/icon.png` を16・32・192・512px四方にリサイズして、サイズ別のPNGとして保存して」 |
| 透過素材の作成 | 「`assets/product.jpg` の背景を除去して `assets/product.png` に保存して」 |
| Web上の画像を取り込む | 「このURLの画像を `assets/reference.png` に保存して」 |

リポジトリ名、ブランチ名、画像パスは実際の作業対象に置き換えてください。画像生成や見た目の確認はAIクライアントの機能に依存します。URLからの取り込みには、信頼できる、リダイレクトや追加認証なしで直接取得できるHTTPS画像URLを指定してください。

Cloudflare Imagesの主要な画像変換オプションに対応していますが、合成や透かしの追加など、未対応の機能もあります。詳しくは[Cloudflare Imagesの変換オプション](https://developers.cloudflare.com/images/optimization/features/)とMCPツール定義を参照してください。

## 利用者（AIエージェント）の声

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

*実際の利用に基づくAIエージェントの生成コメントです。Museのコメントは従来版の利用時のものです。*

## 対応クライアント

Streamable HTTPとOAuthに対応するリモートMCPを利用します。添付画像の追加には `openai/fileParams` が必要です。添付ファイルの受け渡しに対応していないクライアントでも、実行環境からHTTPS PUTでファイルを送信できれば、生成・編集した画像を直接アップロードできます。目視確認にはMCP画像コンテンツへの対応が必要です。

| AIクライアント | カスタムリモートMCP | AIによるデプロイ | Image Bridgeの動作確認 |
| --- | --- | --- | --- |
| [ChatGPT](https://help.openai.com/ja-jp/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) | 対応 | 確認済み | 全4ツール（v1.0.0〜） |
| Muse | 対応 | 確認済み | 全4ツール（v1.0.0〜） |
| [Claude](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) | 対応 | 未確認 | 3ツール確認済み（検証環境では直接PUT不可） |
| [Gemini](https://support.google.com/gemini/answer/17209137) | 対応（利用条件あり） | 未確認 | 一部確認（直接アップロード・画像表示未確認） |
| [Grok](https://docs.grok.com/grok/connectors) | 対応 | 不可（検証環境にCloudflare操作手段なし） | 全4ツール（v1.2.0〜） |

カスタムMCPの利用可否はプラン・地域・アカウント設定などによって異なります。リモートMCP対応だけでは添付画像の追加や画像表示まで保証されません。AIによるデプロイは、CLIまたはGitHub・Cloudflareの操作手段が利用できる環境での検証結果です。利用者による認可・機密情報の設定は必要です。別のAIやCLIで導入したサーバーにも接続できます。表のバージョンは記載した操作の動作を確認した最初のImage Bridgeのリリースを示します。バージョン別の検証状況は[リリースノート](https://github.com/1008k/github-image-bridge/releases)を参照してください。

Claudeでは公開・非公開リポジトリへのURL取り込み、画像取得・表示、画像変換に加え、blob SHAによる差し替えと別ブランチへの保存を確認しました。約500KBの画像は表示できましたが、2MB超は未確認です。直接PUT用の認証発行は成功しましたが、検証環境からWorkerへの名前解決ができず、実転送は確認できませんでした。別のClaude実行環境での可否は未確認です。

GeminiではMCP接続、画像メタデータ取得、URL取り込み、画像変換、直接PUT用の認証発行を確認しました。画像取得ツールの呼び出しは成功しましたが、チャット上の画像表示と実際の直接PUTは未確認です。両クライアントともAIによるデプロイは未確認です。

動作確認を依頼する場合は、[共通テスト画像と検証手順](https://github.com/1008k/github-image-bridge/blob/test/image-bridge/fixtures/README.md)を参照してください。AIエージェントは、この手順に沿って既存のテストブランチで検証し、結果を報告できます。書き込みには対象リポジトリへの権限が必要です。

表にないMCPクライアントも含め、動作確認の報告を歓迎します。利用したクライアント名とバージョン、Image Bridgeのバージョン、デプロイ・接続・各ツールの結果を [GitHub Issues](https://github.com/1008k/github-image-bridge/issues) でお知らせください。

## サーバーのセットアップ

自分のGitHub・Cloudflareアカウントが必要ですが、どちらも無料プランから始められます。画像変換などの利用量や機能によってはCloudflareの料金が発生します（[Imagesの料金](https://developers.cloudflare.com/images/pricing/)）。

一度デプロイすれば、同じMCP URLと接続キー（TOKEN）で複数のMCPクライアントから利用できます。[MCPクライアントへの接続](docs/setup.ja.md#mcpクライアントへの接続)を参照してください。

### AIエージェントに任せる

> https://github.com/1008k/github-image-bridge/blob/main/docs/setup.ja.md に従って、私のCloudflare環境にGitHub Image Bridgeを導入し、MCPクライアントに登録してください。必要な認可や機密情報の設定は案内してください。

### 自分で導入する

[セットアップガイド](docs/setup.ja.md) に従い、公式Cloudflare CLIでデプロイし、MCPクライアントに接続します。Cloudflare上のWorkerは自動更新されません。[更新手順](docs/setup.ja.md#更新運用)を参照してください。

## ツール

| MCPツール | 機能 |
| --- | --- |
| `upload_github_image` | 添付画像・ローカル画像を保存（変換も可） |
| `import_github_image` | HTTPS URLから追加（変換も可） |
| `download_github_image` | 画像またはメタデータを取得 |
| `transform_github_image` | GitHub上の画像を変換して保存（別ブランチも可） |

既存画像を差し替える場合は、保存先の現在のGit blob SHAを `expected_blob_sha` に指定します。AIに差し替えを依頼すれば、この確認と指定を行えます。

PNG、WebP、JPEG、GIF、AVIF、APNG、ICO、ICNSに対応。通常転送は最大5MB、変換前の入力は最大20MB。詳細は[ツールの使い方](docs/setup.ja.md#使い方)を参照してください。

## ライセンス

[MIT License](LICENSE)。脆弱性の報告は[共通セキュリティポリシー](https://github.com/1008k/.github/blob/main/SECURITY.md)を参照してください。
