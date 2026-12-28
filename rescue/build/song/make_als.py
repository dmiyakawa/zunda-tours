"""Ableton Live 12 のセット（.als）を作る: arrange.py の譜面と、Live 標準の音色（Core Library のプリセット）を組み合わせる。
使い方: make_als.py ひな形.als 出力.als（ひな形は Live 12 で保存した、MIDI トラックのあるセットなら何でもよい）
プリセット（.adg の BranchPresets）をセットの形（Branches）へ直して埋め込み、Live 側で必要な番号を振り直す"""
import copy, gzip, re, sys, xml.etree.ElementTree as ET
from pathlib import Path
CORE = Path("/mnt/c/ProgramData/Ableton/Live 12 Trial/Resources/Core Library")
POINTEE = re.compile(r".*ModulationTarget$|AutomationTarget$|Pointee$|ControllerTargets\.\d+$")
load = lambda p: ET.fromstring(gzip.open(p).read())
def el(tag, v=None, *kids, **at):
    e = ET.Element(tag, ({"Value": str(v)} if v is not None else {}) | at); e.extend(kids); return e
def chain(kind, devs, i=0):
    ds = el("Devices"); ds.extend(devs)
    for n, d in enumerate(ds): d.set("Id", str(n))
    return el("DeviceChain", None, el(kind, None, ds, el("SignalModulations"), Id=str(i)))
def branch(b):
    kind = b.tag.removesuffix("Preset"); name = b.find("Name").get("Value"); mx = copy.deepcopy(b.find("MixerPreset/AbletonDevicePreset/Device")[0]); mx.tag = "MixerDevice"; mx.attrib.pop("Id", None)
    o = ET.Element(kind, {"Id": b.get("Id")}); g = lambda t: copy.deepcopy(b.find(t))
    inner = "MidiToAudioDeviceChain" if kind in ("DrumBranch", "InstrumentBranch") else "MidiToMidiDeviceChain" if kind == "MidiEffectBranch" else "AudioToAudioDeviceChain"
    o.extend([el("LomId", 0), el("Name", None, el("EffectiveName", name), el("UserName", name), el("Annotation", ""), el("MemorizedFirstClipName", "")), el("IsSelected", "true" if b.get("Id") == "0" else "false"), chain(inner, [device(p) for p in b.find("DevicePresets")]),
              g("BranchSelectorRange"), g("IsSoloed"), g("SessionViewBranchWidth"), el("IsHighlightedInSessionView", "false"), el("SourceContext", None, el("Value")), el("Color", b.find("DocumentColorIndex").get("Value")), g("AutoColored"), g("AutoColorScheme"), el("SoloActivatedInSessionMixer", "false"), el("DevicesListWrapper", None, LomId="0"), mx])
    z = b.find("ZoneSettings")
    if z is not None: z = copy.deepcopy(z); z.tag = "BranchInfo" if kind == "DrumBranch" else "ZoneSettings"; o.append(z)
    return o
def device(p):
    """プリセット（単体なら AbletonDevicePreset、入れ子なら GroupDevicePreset）→ セットに入れる装置"""
    d = copy.deepcopy(p.find("Device")[0])
    for src, dst in (("BranchPresets", "Branches"), ("ReturnBranchPresets", "ReturnBranches")):
        x, y = p.find(src), d.find(dst)
        if x is not None and y is not None:
            for c in list(y): y.remove(c)
            y.extend(branch(b) for b in x)
            if dst == "ReturnBranches":
                for b in y: b.tag = "ReturnBranch"
    return d
def preset(path):
    r = load(CORE / path); g = r.find("GroupDevicePreset"); return device(g) if g is not None else copy.deepcopy(r[0])

class Ids:
    def __init__(s, n): s.n = n
    def fresh(s, tree):
        for e in tree.iter():
            if e.tag in ("LomId", "LomIdView"): e.set("Value", "0")
            elif e.tag.endswith("ListWrapper"): e.set("LomId", "0")
            if e.get("Id") is not None and POINTEE.match(e.tag): e.set("Id", str(s.n)); s.n += 1
def clip(tpl, name, notes, beats, color):
    c = copy.deepcopy(tpl); s = lambda p, v: c.find(p).set("Value", str(v)); s("CurrentStart", 0); s("CurrentEnd", beats); s("Name", name); s("Color", color); s("Loop/LoopEnd", beats); s("Loop/OutMarker", beats); s("Loop/HiddenLoopEnd", beats); s("Loop/LoopOn", "false")
    kt = c.find("Notes/KeyTracks"); [kt.remove(k) for k in list(kt)]; by, nid = {}, 1
    for t, d, p, v in sorted(notes): by.setdefault(int(p), []).append((max(0, t), d, v))
    for i, p in enumerate(sorted(by)):
        ns = el("Notes"); xs = by[p]
        for j, (t, d, v) in enumerate(xs):
            if j + 1 < len(xs): d = min(d, xs[j + 1][0] - t - 0.002)     # 同じ高さの音は重ねない
            if d <= 0.005: continue
            ns.append(ET.Element("MidiNoteEvent", {"Time": f"{t:.5f}", "Duration": f"{d:.5f}", "Velocity": str(int(min(127, max(1, v)))), "OffVelocity": "64", "NoteId": str(nid)})); nid += 1
        kt.append(el("KeyTrack", None, ns, el("MidiKey", p), Id=str(i)))
    g = c.find("Notes/NoteIdGenerator/NextId")
    if g is not None: g.set("Value", str(nid))
    return c
def build(tpl, tracks, bpm, beats):
    """tracks: [(名前, [プリセット…], 直す所 {プリセットの番号: {装置のタグ/項目: 値}}, 音)]"""
    a = load(tpl); ls = a.find("LiveSet"); ts = ls.find("Tracks"); base = next(t for t in ts if t.tag == "MidiTrack"); cl = copy.deepcopy(base.find(".//MidiClip")); rets = [t for t in ts if t.tag == "ReturnTrack"]
    for t in list(ts): ts.remove(t)
    ids = Ids(100000)
    for i, (name, ps, fix, notes) in enumerate(tracks):
        t = copy.deepcopy(base); t.set("Id", str(200 + i)); color = str(i % 14); t.find("Name/EffectiveName").set("Value", name); t.find("Name/UserName").set("Value", name); t.find("Color").set("Value", color)
        for c in t.iter("ClipSlot"):
            v = c.find("Value")
            if v is not None: [v.remove(k) for k in list(v)]
        t.find("DeviceChain/MainSequencer/ClipTimeable/ArrangerAutomation/Events").append(clip(cl, name, notes, beats, color))
        devs = [preset(p) for p in ps]
        for n, kv in fix.items():
            for path, val in kv.items():
                e = devs[n].find(path); assert e is not None, (name, ps[n], path); e.set("Value", str(val))
        dc = t.find("DeviceChain/DeviceChain/Devices"); [dc.remove(d) for d in list(dc)]; dc.extend(devs)
        for n, d in enumerate(dc): d.set("Id", str(n))
        t.find("DeviceChain/Mixer/Volume/Manual").set("Value", "0.5"); ids.fresh(t); ts.append(t)      # 書き出しで割れないよう -6 dB
    ts.extend(rets); m = ls.find("MainTrack"); tid = m.find(".//Tempo/AutomationTarget").get("Id"); m.find(".//Tempo/Manual").set("Value", str(bpm))
    for env in m.iter("AutomationEnvelope"):
        if env.find("EnvelopeTarget/PointeeId").get("Value") == tid: [f.set("Value", str(bpm)) for f in env.iter("FloatEvent")]
    ls.find("NextPointeeId").set("Value", str(ids.n + 1)); tr = ls.find("Transport"); tr.find("LoopStart").set("Value", "0"); tr.find("LoopLength").set("Value", str(beats)); tr.find("CurrentTime").set("Value", "0")
    ls.find("TimeSelection/AnchorTime").set("Value", "0"); ls.find("TimeSelection/OtherTime").set("Value", str(beats)); ls.find("SelectedDocumentViewInMainWindow").set("Value", "0") if ls.find("SelectedDocumentViewInMainWindow") is not None else None
    return a
def write(a, out): Path(out).write_bytes(gzip.compress(b'<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(a, encoding="unicode", short_empty_elements=True).encode()))
