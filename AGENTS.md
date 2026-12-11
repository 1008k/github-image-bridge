# AGENTS.md

`docs/policy-index.yaml` に従い、作業に必要な文書を参照する。

メンテナー環境では、作業前に共有リファレンスの `shared-index.yaml` を確認し、関連する文書を参照する。

参照手段の優先順:

1. `shared-reference-router` または `SHARED_REFERENCE_ROOT`
2. 認証済みrepository readerによる `1008k/shared-reference@main` のread-only参照

外部の開発者はプロジェクト内の文書だけで作業できる。メンテナー環境で参照できない場合も、その旨を明示してプロジェクト内の文書で続行する。共有基準の推測・複製や、参照のための追加設定は行わない。
