"""Irodori-TTS で役ごとの声の候補を作る。 ~/Irodori-TTS/.venv/bin/python build/voice_try.py [役 ...]
声の説明文（caption）と seed を変えて、同じ台詞を読ませて比べる。出力: .local/voice_try/<役>_<案><seed>.wav"""
import shutil, sys
from pathlib import Path
from gradio_client import Client

OUT = Path(__file__).resolve().parent.parent / ".local/voice_try"
V = {
    "mobiwa": ("がっはっは！ でけえマトだ、外しようがねえ！ どけどけえ！ 道は俺が空ける！", {
        "a": "豪快で野太い低い声の中年男性。屈強な軍人。大声で笑いながら威勢よく話す。",
        "b": "しゃがれた太い声の大柄な男性。荒くれ者のベテランパイロット。力強く叫ぶように話す。",
        "c": "とても低く太い、腹に響く声の大男。五十代。落ち着いた余裕のある口調で、低い声のまま豪快に笑う。",
        "d": "重低音の渋い声の中年男性。体格のいい歴戦の軍人。低くどっしりと、ドスの利いた声で話す。"}),
    "mobuse": ("レディを半年も待たせたんだ。急ごうか。背中は任せて。君は前だけ見ていればいい。", {
        "a": "甘く爽やかな声の若い男性。気障で余裕があり、微笑みながら優しく語りかける。",
        "b": "やや低めの艶のある声の青年。貴公子のように落ち着いて、ささやくように気取って話す。"}),
    "taiman": ("こちらタイマン、異常ないっすよ。", {
        "a": "やる気のない若い男性。だるそうに、気の抜けた声で、投げやりに無線で報告する。",
        "b": "眠そうな声の軽い若者。あくびをこらえるように、だらだらと間延びして話す。"}),
    "core": ("そのとおり。お前たちは、操られている。すべての人類が、操られているのだ。", {
        "a": "感情のない低い声の男性。機械のように平坦に、ゆっくりと、冷たく告げる。",
        "b": "無機質で中性的な声。人工知能のように抑揚がなく、静かに淡々と話す。"}),
}
OUT.mkdir(parents=True, exist_ok=True)
c = Client("http://127.0.0.1:7861/", verbose=False)
for who in sys.argv[1:] or V:
    text, caps = V[who]
    for k, cap in caps.items():
        for seed in (1, 2, 3):
            r = c.predict(text=text, caption=cap, ref_wavs=[], seed_raw=str(seed), api_name="/_run_generation")
            shutil.copy(r[0]["value"] if isinstance(r[0], dict) else r[0], OUT / f"{who}_{k}{seed}.wav")
    print(who, "ok", flush=True)
