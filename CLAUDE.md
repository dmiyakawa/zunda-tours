# ずんだツアーズ

宇宙遊覧ライド風の Web アプリ。構成・動かし方は README.md、作り方の解説は web/behind.html。

## 作業記録

- 指示と記録は `worklog/` に置く。work-misc と同じ形式: 作業ID `YYYYMMDD_NNN`、`worklog/<ID>_<要旨>.request.md`（指示）/ `.result.md`（記録）、参照ファイルは `worklog/<ID>/`
- 既存の作業のフォローアップなら、元の request / result に追記してよい（20261224_001 はフォローアップ 19 まで）
- 報告の前に、記録と変更をコミットする。このリポジトリは公開なので、秘密情報（鍵・パスワード・認証の設定・個人の連絡先）を書かない

## 依存

- `build/build_assets.py` は ttsx（`../tts-base`、非公開）を editable で使う（pyproject.toml）。`uv run build/build_assets.py`
- 生成物（`web/assets/gen/`）と three.js（`web/vendor/`）は git 管理外

## 公開（mowa-net.jp）

- JS を直したら `python3 build/stamp.py` で読み込む URL にハッシュを付けてから
- `rsync -a --delete web/ mowa-net.jp:/var/www/html/zunda_tours/`（先に `-n` で差分を確認する）
- 最初の版は `/var/www/html/zunda_tours_1st/`（README の「最初の版」）
