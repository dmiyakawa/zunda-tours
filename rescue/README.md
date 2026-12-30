# ずんだレスキュー

[ずんだツアーズ](../README.md)の続編。ずんだもんが戦闘機でめたんを助けに行く、three.js の実時間描画による映像作品。

公開先: https://mowa-net.jp/zunda_rescue/ （v1.1、約 12 分半）。版ごとのソースはタグ `rescue-v1.0`・`rescue-v1.1`。最初の版は https://mowa-net.jp/zunda_rescue_1st/ （a716406）。

## 動かし方

コマンドは、すべてこの `rescue/` フォルダで実行する。

```sh
build/fetch_vendor.sh                                   # three.js（web/vendor/、git 管理外）
uv run build/paint_fighter.py                           # 機体のテクスチャ → .local/tex/
uv run build/paint_surface.py                           # あんこスター表面のテクスチャ → .local/tex/
blender -b --factory-startup -P build/blender/zundafighter.py   # → web/assets/gen/models/（git 管理外）
blender -b --factory-startup -P build/blender/trench.py
blender -b --factory-startup -P build/blender/ankoswarm.py     # あんファイターと巡洋艦
python3 -m http.server 8766 --bind 127.0.0.1 -d web     # http://127.0.0.1:8766/
```

Blender 5.x と CUDA の GPU（AO を焼くため）が要る。機体の文字入れに Windows のフォント（BIZ UDゴシック、Bahnschrift）を使う。

## 構成

| パス | 中身 |
|---|---|
| `build/charts.py` | 機体のテクスチャ展開図の割り付け。塗る側と形を作る側で共用 |
| `build/paint_fighter.py` | 色・法線・粗さ/金属を、展開図に実寸（m）で描く |
| `build/paint_surface.py` | あんこスター表面の、20m で繰り返すテクスチャ |
| `build/blender/kit.py` | 形づくりの共通部品（断面を並べた曲面、面取りした箱、管、AO の焼き込み、書き出し） |
| `build/blender/zundafighter.py` | ずんだもん機。翼 4 枚は `wing_*` を Y 軸まわりに回して開閉する |
| `build/blender/ankoswarm.py` | 敵の量産機（餅に餡を被せた胴と、桃色の枠の板翼）と巡洋艦 |
| `build/blender/trench.py` | 溝の部品 12 種（床 3・壁 4・地表 3・橋・砲塔）。AO は頂点色 |
| `web/index.html` | 本編のページ（開始・終了・設定・サウンドトラックの画面を含む）。試作ページは `web/proto.html` |
| `web/js/` | `menu.js` 設定とサウンドトラック（歌詞も）、`proto.js` 試作ページ、`fighter.js` 機体の仕上げ、`trench.js` 溝の並べ方、`env.js` 映り込み |
| `build/check/stage.mjs` | 模型と舞台を好きな角度で撮る（`node build/check/stage.mjs 出力先 スクリプト.js`） |
| `build/check/shots.mjs` | 実 GPU のヘッドレス Chrome で撮影（`node build/check/shots.mjs 出力先 all`）と速度の計測（`… perf`）。Playwright の場所は環境変数 `PLAYWRIGHT` |

## 確認用の URL パラメータ（`proto.html`）

`?view=chase|side|front|low|cockpit|orbit`、`&t=秒`（時刻を止める）、`&wings=0|1`、`&pr=描画倍率`、`&msaa=0|4`、`&sm=影の解像度`、`&clean`（操作と数値を隠す）

## 台本と配役（段階 B）

- 台本は `build/lines.yaml`。人が読む形は `build/build_script_md.py`、声・顔・台本の確認ページは `build/build_casting.py`（`web/assets/gen/casting/`）
- 全台詞の音声: `build/build_voices.py`（VOICEVOX と Irodori-TTS のサービスが要る。Irodori の分は `uv run --with gradio_client` で動かす。変わった行だけ作り直す）。コアの会話と目覚め（場面 7〜9）と黒幕の声のほかは 1.05 倍（モブ岩・モブ瀬は 1.1 倍）で話し、間は種類で分けて詰める（読点は半分、文の切れ目は 8 割、「……」は 0.55 秒以上。`TEMPO`・`PAUSE`・`squeeze`）。Irodori の元の声は `.local/voice_src/` に残り、速さを変えても作り直さない。モブの声は `.local/voices/<役>.wav`（git 管理外）を参照音声にしてそろえる。無ければ `voice_try.py` で候補を作り、選んだものをこの名前で置く（選んだ番号は `casting.yaml` の `pick`。作り直した声は元と同じにはならない）
- 候補作り: `build/voice_try.py`（Irodori-TTS）、`build/face_try.py`（ComfyUI、ポート 8199）。立ち絵は `build/build_tachie.py`
- モブの表情差分: `build/face_express.py`（仮採用の顔の、顔の中だけを描き直す。髪・服・線は元の絵のまま）。候補から選んだ番号を `casting.yaml` の `express` に書き（`patch` は、描き直しで消えたばんそうこうを別の表情から移す指定）、`build_faces.py` で書き出す。どの台詞のどこで変わるかは `web/js/film.js` の `MOB`
- 読みの点検: `uv run build/check/reading.py`。VOICEVOX が「は」「へ」を含む台詞をどう読むかを一覧にする（読みをひらがなで書くと、助詞の「は」が「ハ」になることがある）

## 本編

```sh
build/fetch_prev.sh                 # 前作のモデルと曲を web/assets/gen/prev/ へ（一つ上の ../web/assets/gen/ から。先に前作の素材を作っておく）
build/music.sh                      # 劇伴（ACE Music v1 Flash）→ web/assets/gen/music/。候補は --seeds
uv run build/build_faces.py         # 仮採用のモブの顔と表情差分
uv run build/build_film.py          # 台詞の音声の長さと build/timing.yaml の間 → web/assets/gen/film.json
node build/build_ad.mjs             # 宣伝の場面の音 → web/assets/gen/ad/ad.mp3（配信中に実行）
uv run --with pillow --with numpy python build/build_icon.py   # アイコン
```

`http://127.0.0.1:8766/` で再生する。スペースで再生/停止、←→ で5秒ずつ移動、n と b で次・前の場面。設定で「再生位置の帯と時間を表示する」を選ぶと、下に帯が出て、クリックで頭出しできる。

- 尺を変えるときは `build/timing.yaml` の間だけを直して `build_film.py` を回す。曲に合わせる脱出の場面は、`at` に台詞の時刻を直に書いている。動きもカメラも台詞の始まり・終わりを基準にしているので、一緒にずれる
- テーマ曲: `build/song/build.sh` で `web/assets/gen/song/theme.mp3` を作る（約 25 秒）。歌と和音の譜面は `build/song/score.py`、伴奏の譜面は `arrange.py`（骨組みは `build_song.py` の `TR`）、ミックスは `build_song.py`、点検は `check_song.py`
  - 歌は Synthesizer V Studio 2 Pro で書き出し、`.local/song/synthv/{mai,teto}.wav` に置く。譜面を変えたときの手順:
    1. `make_svp.py 書き出し先/pass1.svp 書き出し先 --plain` → `open_svp.sh pass1.svp` で開き、「ファイルを出力」
    2. `fit_pitch.py mai=pass1_mai.wav teto=pass1_teto.wav`（速い音で高さが届かない分の補正を `vocal_pitch.json` に書く）
    3. `make_svp.py 書き出し先/vocal.svp 書き出し先` → 開いて書き出す → `check_vocal.py mai=… teto=…` で高さを確かめる
  - 節ごとの歌い方は `make_svp.py` の `EXPR` と `MODES`。歌声がない環境では `build.sh --voicevox` で代役の声になる
  - 伴奏は Ableton Live 12 の標準音源（Core Library のみ）。譜面や音色を変えたときの手順:
    1. `make_live_set.py ひな形.als 出力.als` で Live のセットを作る（ひな形は Live 12 で保存した、MIDI トラックとクリップのあるセット。読むだけ）。音色とアンプのつまみは `make_live_set.py` の `SOUND` と `FIX`
    2. Live で開き、名前を `theme.wav` として「個別のトラックすべて」、1.1.1 から 66 小節、32 ビット、ノーマライズなしで書き出す
    3. できた `theme <楽器>.wav` を `.local/song/live/` に置き、`check_stems.py .local/song/live` で高さと時刻を確かめてから `build.sh`
    - Live が無いときは `build.sh --gs` で仮の音源（GeneralUser GS 2.0.3、S. Christian Collins）の伴奏になる
  - 歌声は Synthesizer V の Mai 2 と 重音テト AI 2（代役は VOICEVOX:冥鳴ひまり、VOICEVOX:波音リツ）
- 二人で同時に言う台詞は、二人目の行に `with: 一人目の id` を付ける。声の長さと始まりがそろい、顔が左右に出る（場面 10 の `m_shinjiro`）
- `web/js/film.js` 再生・字幕・通信の顔（眠るめたんの乱れた通信も）、`web/js/kit.js` 描画の土台・機体・舞台・弾と爆発・カメラ、`web/js/audio.js` 音（前作のものに頭出しと振り切れ止めを足した）
- 場面: `web/js/battle.js` 0〜6、`web/js/core.js` 7・8、`web/js/escape.js` 10、`web/js/scenes.js` 9・11・12 と結線
- `web/js/flight.js` 飛び方。道筋を「速さ・旋回・宙返り・高さ」で決め（`pilot`）、機首の向きと傾きは道筋から計算する（`attitude`）。向きを手で決めない。`web/js/works.js` 配管の森と表面の塔。道筋を渡すと、その周りを空けて並べる
- 地表の速さは `battle.js` の `VS`。機体どうしの間隔は秒で書き、`pilot` の `k` で m を保つ（速さだけを変えても、編隊や追う距離は変わらない）。直角の角は `corner`（突き当たりの壁は `Works` の `ends`）と `bite`（機体の傾きと揺れ戻し）
- 航跡と煙の尾は `kit.js` の `fx.wake`・`fx.smoke`。道筋に沿った切れ目のない帯で、主役機とあんこもん機には、強く引いたときだけ翼の先に自動で出る
- 仮のもの: 戦艦・あんこもん機・遊覧船・コバコの船は前作のモデル（あんこもん機は塗り替え）、あんこもんの曲は前作の曲、配管の森・塔・コアは単純な形の組み合わせ、モブの顔は表情が変わるだけで口は動かない
- 宣伝の曲 `.local/shuffle_shuffle.mp3` は OpenTracks の「shuffle shuffle」。音源のままの配布は禁止なので、このリポジトリにも公開先にも置かない。公開するときは、台詞と混ぜて加工した 1 本の音声にする
- 点検: `node build/check/film.mjs 出力先 sheet s04,s05 3`（3 秒ごとに撮影）、`… at 12.5,40`、`… run 開始秒 秒数`（1080p のコマ時間）。`build/check/tile.sh フォルダ 出力.jpg 4` で一覧に並べる
- 飛び方の点検: `node build/check/film.mjs 出力先 flight s03,s04`（画面に映っている間の、機首と進む向きのずれ・旋回半径・傾く速さ・速さ・高さ）。場面を分けて 4 本まで同時に走らせてよい
- 再生は、始める場面を GPU で描き終え、最初の曲と声を読み終えてから時計を動かす（`film.js` の `ready`）。先に時計を動かすと、描画の準備が長い環境では、画が止まったまま曲だけが進む
- 台詞と台詞の間は、掛け合いは 0.2〜0.4 秒、話題や相手が変わる所は 0.7〜1.1 秒（`timing.yaml` の頭に書いた目安）
- 砲台は `kit.js` の `K.gun(場所, 狙い, …)`。台座・砲塔・砲身が別々に回り、砲口の場所を返す（溜まる光や弾の出どころに使う）
- 音は曲・効果音のほかに、戦場の地鳴りと遠くの砲声を場面ごとの `war`（0〜1）で敷く（`audio.js` の `Ambient.war`）
- 突入（場面 5）は、二つ目の台詞で落ち始め、最後の台詞の終わりに穴へ入る。落ちる速さは、台詞の長さに合わせて自動で決まる
- 場面 0 の題名とあらすじは `index.html` の `#opening`。出る時刻は `film.js` の `overlay`。ジングルは題名の間だけ鳴り、終わると場面 1 の曲に替わる
- 曲の大きさは `web/js/audio.js` の `level`（`bgm`）で全体を、各場面の `music` の `gain` で曲ごとに変える。声が埋もれる行は `lines.yaml` に `up: 1.35` のように書いて持ち上げる
- 音の点検: `node build/check/film_audio.mjs 記録.json 開始秒 秒数` で実時間に鳴らし、`python3 build/check/film_audio_report.py 記録.json` で曲の切り替え・頭出し・音量を見る。WSL で音を実際に鳴らすと、音声出力が時々止まって曲と声が固まる（`build/check/audio_stall.mjs` で見分ける）。そのため、この点検は音の出口を切って測る。2 本まで同時に走らせてよい

## 公開

```sh
sh build/deploy.sh -n mowa-net.jp:/var/www/html/zunda_rescue/   # 差分の確認
sh build/deploy.sh mowa-net.jp:/var/www/html/zunda_rescue/
```

- 宣伝の場面の曲「shuffle shuffle」（KK、OpenTracks）は、曲だけの MP3 を公開できない。元のファイルは `.local/shuffle_shuffle.mp3` に置き、声・スピーカーの加工と混ぜた `ad.mp3` だけを公開する。台詞の声か `timing.yaml` を変えたら `build_ad.mjs` も回す（`m_ad` で始まる台詞の声は `ad.mp3` に入っていて、単独では鳴らさない）
- JS・CSS・アイコンには `build/stamp.py` がハッシュを付ける。絵・モデル・曲を同じ名前で差し替えたときは付かないので、ブラウザのキャッシュが残ることがある
- 歌詞と、歌のないところの場面の説明は `web/js/menu.js` の `SOUNDTRACK`（始まりの小節で書く）。譜面を変えたら合わせて直す

## ライセンスと来歴

コードと文章は MIT。キャラクター・立ち絵・声・歌・曲・画像は対象外で、扱いは [../NOTICE.md](../NOTICE.md) に書いている。

2026-12-28 までは単独のリポジトリで作り、履歴ごとここへ移した（コミットのハッシュは元と違う）。モブと黒幕の声の参照音声は、移すときに履歴からも外した。
