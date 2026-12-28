# ずんだツアーズ

宇宙遊覧ライド風の Web アプリ。構成・動かし方は README.md、作り方の解説は web/behind.html。

続編のずんだレスキューは `rescue/`（独立した web と build を持つ。README は `rescue/README.md`、コマンドは `rescue/` で実行する）。

## 作業記録

- 指示と記録は `worklog/` に置く。work-misc と同じ形式: 作業ID `YYYYMMDD_NNN`、`worklog/<ID>_<要旨>.request.md`（指示）/ `.result.md`（記録）、参照ファイルは `worklog/<ID>/`
- 既存の作業のフォローアップなら、元の request / result に追記してよい（20261224_001 はフォローアップ 19 まで）
- 報告の前に、記録と変更をコミットする。このリポジトリは公開なので、秘密情報（鍵・パスワード・認証の設定・個人の連絡先）を書かない

## 素材とライセンス

- MIT はコードと文章だけ。範囲と各素材の条件は NOTICE.md
- 立ち絵の素材ファイル・声・歌・曲は git に入れない（`web/assets/gen/`・`.local/` は管理外）。レスキューの「shuffle shuffle」の元の MP3 は、公開先にも置かない

## 依存

- `build/build_assets.py` は ttsx（`../tts-base`、非公開）を editable で使う（pyproject.toml）。`uv run build/build_assets.py`
- 生成物（`web/assets/gen/`）と three.js（`web/vendor/`）は git 管理外

## 公開（mowa-net.jp）

- JS を直したら `python3 build/stamp.py` で読み込む URL にハッシュを付けてから
- `rsync -a --delete web/ mowa-net.jp:/var/www/html/zunda_tours/`（先に `-n` で差分を確認する）
- ずんだレスキューは `rescue/` で `sh build/deploy.sh -n mowa-net.jp:/var/www/html/zunda_rescue/`（差分の確認）→ `-n` を外して実行
- 最初の版は `/var/www/html/zunda_tours_1st/`（README の「最初の版」）
