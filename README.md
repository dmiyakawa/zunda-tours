# ずんだツアーズ（宇宙遊覧ライド風デモ）

近未来の宇宙船で遊覧するライド・アトラクション風の Web アプリ。three.js でその場で描画し、
効果音と BGM は Web Audio でその場で合成する。台詞は VOICEVOX で事前に作った音声を使う。
操作はできないが、ドラッグ（タッチ・矢印キー）で周りを見渡せる。船室は全周ガラス張りのドームなので、どの方向にも景色が見える。約 6 分半。

登場人物: ずんだもん（添乗員）、春日部つむぎ（運航管理・船内通信）、漆黒のめたん（戦艦）、ブイブイ・コバコ（配送船）

## 動かし方

```sh
# 1) three.js を取得（web/vendor/three/ に展開。git 管理外）
zunda-tour/build/fetch_vendor.sh

# 2) 音声・立ち絵を作る（web/assets/gen/ に出力。git 管理外）
systemctl --user start voicevox-engine          # tts/systemd/README.md
tts/.venv/bin/python zunda-tour/build/build_assets.py
systemctl --user stop voicevox-engine

# 3) 静的ファイルとして配信して開く（file:// では音声の fetch ができない）
cd zunda-tour/web && python3 -m http.server 8765
# → http://127.0.0.1:8765/
```

- 立ち絵 PSD は `.local/cache/tts/tachie/` に展開済みであること（`ttsx fetch-assets`。tts/README.md）
- `build_assets.py` は台詞ごとにキャッシュする。`lines.yaml` を直したら再実行すれば変わった行だけ作り直す（`--force` で全部）
- 読み間違いは `lines.yaml` の `say`（読み上げ用の文字列）で直す。`build_assets.py --kana [ID ...]` で VOICEVOX がどう読むかをカナで確かめられる
  （例: 「環」をタマキ、「母星」をハハボシと読んでいたので、`say` では「わ」「ぼせい」と書いている）

## 構成

| パス | 中身 |
|---|---|
| `build/lines.yaml` | 台詞（字幕・読み・表情・声の調整）と話者の設定 |
| `build/build_assets.py` | VOICEVOX で音声（mp3）と口パク用のタイミング、PSD から表情ごとの立ち絵（webp）を作り、`web/assets/gen/data.js` に一覧を書く |
| `build/fetch_vendor.sh` | three.js を npm レジストリから取ってくる |
| `web/js/story.js` | シナリオ。章ごとに setup（その章から始めるための状態づくり）と run（本編） |
| `web/js/main.js` | 描画ループ、ポストエフェクト（ブルーム・色収差・ビネット）、見回し操作、進行役（時間は AudioContext の時計に従うので一時停止で全部止まる） |
| `web/js/audio.js` | 台詞の再生（通信は無線っぽく加工）、効果音の合成、BGM のステップシーケンサ |
| `web/js/ui.js` | 通信ウィンドウ（顔の切り出し・口パク・まばたき）、字幕、フェード |
| `web/js/world/` | 船室、宇宙（星雲・星・恒星・惑星2つ）、発着所、戦艦、コバコ号、戦艦内部と脱出通路、爆発などの効果 |

## 確認用の URL パラメータ

- `?ch=N` … N 章から始める（開始画面にもリンクあり）。`&autostart` で開始ボタンを押さずに始まる（自動再生が許されている場合）
- `&lowres` … 描画解像度を下げる
- `&nocabin` … 船室を消して外だけ見る

## クレジット

VOICEVOX:ずんだもん / VOICEVOX:四国めたん / VOICEVOX:春日部つむぎ / VOICEVOX:ブイブイ・コバコ、立ち絵：坂本アヒル。
いずれも各キャラクターの利用規約に従う（tts/profiles/*.yaml に出典と規約の URL）。終了画面にも表示している。
