# ずんだツアーズ（宇宙遊覧ライド風デモ）

近未来の宇宙船で遊覧するライド・アトラクション風の Web アプリ。three.js でその場で描画する。
主な機体（ずんだ号・漆黒のめたんの戦艦・コバコ号・あんこもんの戦闘機）は Blender のスクリプトで作った glTF モデル。
台詞は VOICEVOX、中盤の BGM 6 曲は ACE Music v1 Flash で事前に作ったもの。開始・終わりの BGM と効果音は Web Audio でその場で合成する。
操作はできないが、ドラッグ（タッチ・矢印キー）で周りを一周見渡せる。再生中は右上のボタンで 🔊 消音（マウスを乗せる・タッチで一度押すと全体の音量のスライダーが出る）・⌂ 最初の画面へ・⏮ 場面の最初へ（始まってすぐなら前の場面へ, B キー）・⏭ 次の場面へ（N キー）。船室は全周ガラス張りのドームなので、どの方向にも景色が見える。約 10 分。

登場人物: ずんだもん（添乗員兼操縦士。出発前のあいさつのあとは操縦席から船内通信で話す）、春日部つむぎ（運航管理・船内通信）、漆黒のめたん（戦艦）、あんこもん（戦闘機）、ブイブイ・コバコ（配送船）

続編の[ずんだレスキュー](rescue/README.md)（約 12 分半の映像作品）も、このリポジトリの `rescue/` にある。以下はずんだツアーズの説明。

## 動かし方

```sh
# 1) three.js を取得（web/vendor/three/ に展開。git 管理外）
build/fetch_vendor.sh

# 2) 音声・立ち絵を作る（web/assets/gen/ に出力。git 管理外）
# ttsx（~/src/tts-base）を editable で使う。uv が ../tts-base を見に行くので、隣に clone しておく
systemctl --user start voicevox-engine          # tts-base の systemd/README.md
uv run build/build_assets.py
systemctl --user stop voicevox-engine

# 3) 3D モデルを作る（web/assets/gen/models/*.glb。git 管理外。Blender 5.x）
for m in zundago battleship kobako ankofighter; do blender -b --factory-startup -P build/blender/$m.py; done

# 4) 中盤の BGM を作る（web/assets/gen/music/*.mp3。git 管理外。ACE Music のサービスと ffmpeg が要る）
acemusic service start --models ~/.local/share/acemusic/models
build/music.sh

# 5) 公開する前に、読み込むファイルの URL に中身のハッシュを付ける（ブラウザに古い JS が残らないように）
python3 build/stamp.py

# 6) 静的ファイルとして配信して開く（file:// では音声の fetch ができない）
cd web && python3 -m http.server 8765
# → http://127.0.0.1:8765/
```

- 立ち絵 PSD は ttsx のキャッシュ（`~/.cache/ttsx/tachie/`）に展開済みであること（`ttsx fetch-assets`。tts-base の README.md）。
  使うのはずんだもん・四国めたん・ブイブイ・コバコ・春日部つむぎ・あんこもん（tts-base の `profiles/` の zundamon / shikoku_metan / buibui_kobako / kasukabe_tsumugi / ankomon）
- `build_assets.py` は台詞ごとにキャッシュする。`lines.yaml` を直したら再実行すれば変わった行だけ作り直す（`--force` で全部）
- 読み間違いは `lines.yaml` の `say`（読み上げ用の文字列）で直す。`build_assets.py --kana [ID ...]` で VOICEVOX がどう読むかをカナで確かめられる
  （例: 「環」をタマキ、「母星」をハハボシと読んでいたので、`say` では「わ」「ぼせい」と書いている）

- モデルや BGM がなくても動く（モデルは手続き生成の簡易版、BGM は合成の曲に切り替わる）
- `blender/*.py` は `-- 出力.glb プレビュー.png` と引数を付けると、出力先を変え Workbench のプレビュー画像も書き出す（引数なしなら `web/assets/gen/models/` へ）
- `music.sh --seeds` で seed 違いの候補を `.local/out/music/` に作る。採用した seed はスクリプト内の `SEED`

## 構成

| パス | 中身 |
|---|---|
| `build/lines.yaml` | 台詞（字幕・読み・表情・声の調整）と話者の設定 |
| `build/build_assets.py` | VOICEVOX で音声（mp3）と口パク用のタイミング、PSD から表情ごとの立ち絵（webp）、アプリのアイコン（漆黒のめたん。`web/assets/gen/icon/`）を作り、`web/assets/gen/data.js` に一覧を書く |
| `build/fetch_vendor.sh` | three.js を npm レジストリから取ってくる（GLTFLoader を含む） |
| `build/blender/` | Blender（bpy）で機体のモデルを作り glb に書き出すスクリプト。`common.py` に形状づくりの部品。マテリアル名と Empty（エンジン・砲塔・点滅灯などの位置）を JS 側が使う。戦艦の艦首の格納口は扉（`bay_door_U` / `bay_door_D`）を JS 側で動かして開け閉めする |
| `build/stamp.py` | `web/index.html` の import map と script / link の URL に、各ファイルの中身のハッシュ（`?v=`）を付ける。JS を直したら公開前に実行する |
| `build/music.sh` | ACE Music で BGM（出港・遊覧・襲撃・あんこもん登場・めたん・脱出）を作り、音量をそろえて mp3 にする |
| `web/js/story.js` | シナリオ。章ごとに setup（その章から始めるための状態づくり）と run（本編） |
| `web/js/main.js` | 描画ループ、ポストエフェクト（ブルーム・色収差・ビネット・放射状ブラー・集中線・反転の衝撃コマ）、見回し操作、進行役（時間は AudioContext の時計に従うので一時停止で全部止まる） |
| `web/js/audio.js` | 台詞の再生（通信は無線っぽく加工、台詞の間は BGM を下げる）、効果音の合成、BGM（生成した曲の再生と、合成曲のステップシーケンサ） |
| `web/js/ui.js` | 通信ウィンドウ（顔の切り出し・口パク・まばたき）、字幕、フェード |
| `web/js/menu.js` | 設定画面（全体・BGM・効果音・声の音量と演出レベル。localStorage に保存）とサウンドトラック（劇中の曲の一覧・再生）。演出レベルの中身（解像度・ブルームの解像度・星雲の空をキューブマップに焼くか・爆発の粒の量）もここ |
| `web/behind.html`, `web/behind/` | 舞台裏の解説ページ（設計・シナリオの書き方・声と顔・絵と音・軽くする工夫・作られ方）と、そこで使う画面写真。開始画面と終了画面からリンクしている（本編のネタバレを含む） |
| `web/js/world/` | 船室、宇宙（星雲・星・恒星・惑星2つ）、発着所と宇宙ステーションの外観（`station.js`）、戦艦、コバコ号、戦艦内部と脱出通路、爆発・ミサイル・ビームなどの効果。`models.js` が glb を読み、マテリアルの差し替えとパネル模様（三方向投影）を担う |

## 最初の版（参考）

https://mowa-net.jp/zunda_tours_1st/ は、最初のコミット 5192238（work-misc にあった頃は cda46a7）のコードに、作り直した音声・立ち絵を添えたもの（手順は `worklog/20261224_001_zunda_tour.result.md` のフォローアップ 17）。

## 確認用の URL パラメータ

- `?ch=N` … N 章から始める（開始画面の章の名前を押しても、その章からすぐ始まる）。`&autostart` で開始ボタンを押さずに始まる（自動再生が許されている場合）
- `&lowres` … 描画解像度を下げる
- `&q=high|mid|low` … 演出レベルを固定する（設定には保存しない。自動で下げることもしない）
- `&nocabin` … 船室を消して外だけ見る

## 動画への書き出し

```sh
node build/record.mjs tours  出力.mp4 --ch 3 --sec 60      # 3 章の頭から 60 秒
node build/record.mjs rescue 出力.mp4 --t 197 --sec 60     # 続編の 197 秒から 60 秒
node build/record.mjs tours  出力.mp4 --sec all            # 全編。最後に終了画面のクレジットを 8 秒写す
```

1080p・60fps（`--size`・`--fps`・`--crf`・`--rate`（上限 Mbps）で変えられる）。Web Audio の合成と画面の時計をそろえて 1 コマずつ進めるので、描画が遅くてもコマ落ちや音のずれは出ない。
視点は演出どおりで、画面のボタン類は写さない。実時間の 8 倍ほどかかる（RTX 3060）。Playwright の場所は環境変数 `PLAYWRIGHT`、ffmpeg と WSL の GPU が要る。

## 演出レベル

設定画面の「演出レベル」は 自動 / 高 / 中 / 低。自動は、スマホ・タブレット（タッチ主体の端末）なら低、それ以外は高から始め、
4 秒ごとにコマの間隔の中央値を見て 40fps を下回っていれば一段下げる（そのとき画面にお知らせを出す）。

| | 高 | 中 | 低 |
|---|---|---|---|
| 描画解像度（CSS ピクセルに対する倍率の上限） | 1.5 | 1.0 | 0.7 |
| ブルームを計算する解像度 | 等倍 | 0.6 倍 | 0.85 倍（描画解像度が低いぶん戻す） |
| 星雲の空 | 毎フレーム計算 | 1024 のキューブマップに焼く | 512 に焼く |
| 爆発・火花の粒 | 等倍 | 0.75 倍 | 0.5 倍 |

星雲の空は 1 画素ごとにノイズを数十回計算するので、全画面だといちばん重い。焼いた空は、空の色や見どころが変わったときだけ焼き直す。
粒子（炎・煙）は、生きている粒がないあいだは計算・転送・描画を止める（レベルによらない）。

## クレジット

VOICEVOX:ずんだもん / VOICEVOX:四国めたん / VOICEVOX:春日部つむぎ / VOICEVOX:ブイブイ・コバコ / VOICEVOX:あんこもん、立ち絵：坂本アヒル、
BGM（中盤）：ACE Music v1 Flash で生成。
いずれも各キャラクターの利用規約に従う（tts-base の profiles/*.yaml に出典と規約の URL。あんこもんは https://zunko.jp/con_ongen_kiyaku.html 、クレジット「VOICEVOX:あんこもん」で商用・非商用とも可）。終了画面にも表示している。

## ライセンス

コードと文章は [MIT](LICENSE)（`rescue/` も同じ）。キャラクター・立ち絵・声・歌・曲・画面写真は対象外で、扱いは [NOTICE.md](NOTICE.md) に書いている。

## 来歴と作業記録

2026-12-24 から 12-27 まで、作業用のリポジトリ（work-misc。非公開）の `zunda-tour/` → `zunda-tours/` で作り、2026-12-27 にこのリポジトリへ分けた。
履歴は git filter-repo で引き継いでいる（コミットのハッシュは work-misc のものと違う）。

`worklog/` は、そのときの指示（`*.request.md`）と作業記録（`*.result.md`）、記録から参照したファイル。
中のパスは分ける前の配置で書かれている（`zunda-tour/`・`zunda-tours/` はこのリポジトリの直下、`tts/` は tts-base、`.ai/logs/` は `worklog/`）。

音声・立ち絵を作る ttsx（tts-base）は今のところ非公開なので、このリポジトリだけでは `build/build_assets.py` は動かない。
