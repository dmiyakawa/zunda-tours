"""伴奏の Live セットを作る。使い方: make_live_set.py ひな形.als 出力.als"""
import sys
from arrange import live
from make_als import build, write
from score import BPM, END_BAR
T, AMP, CAB, PED, IR = "Devices/Instruments/Tension/Guitar & Plucked/", "Devices/Audio Effects/Amp/", "Devices/Audio Effects/Cabinet/", "Devices/Audio Effects/Pedal/", "Racks/Instrument Racks/"
SOUND = {
    "kit": ["Racks/Drum Racks/Acoustic/Dry Session Kit.adg"], "rock": ["Racks/Drum Racks/Acoustic/Acuff Kit.adg"],
    "bass": [IR + "Bass/Basic Electric Drive Bass.adg"],
    "gtr_l": [T + "Single Coil Guitar.adv", PED + "Guitar Dirt.adv", AMP + "Heavy.adv", CAB + "4x12 Cab.adv"], "gtr_r": [T + "Single Coil Guitar.adv", PED + "Guitar Dirt.adv", AMP + "Heavy.adv", CAB + "2x12 Cab.adv"],
    "mute_l": [T + "Strat Muted Guitar.adv", PED + "Guitar Dirt.adv", AMP + "Heavy.adv", CAB + "2x12 Cab.adv"], "mute_r": [IR + "Guitar/Guitar Electric Muted.adg", AMP + "Heavy.adv", CAB + "4x12 Cab.adv"],
    "clean": [IR + "Guitar/Guitar Electric Clean.adg"], "lead": [T + "Single Coil Guitar.adv", AMP + "Screamer.adv", CAB + "4x12 Cab.adv"],
    "synth": [IR + "Synth Lead/Basic OG Lead.adg"], "arp": [IR + "Plucked/Multi Saw Pluck.adg"], "pad": [IR + "Pad/Basic Saw Pad.adg"], "strings": [IR + "Strings/Ac Strings Orch.adg"], "strhi": [IR + "Strings/Ac Strings Orch.adg"], "piano": [IR + "Piano & Keys/Grand Piano.adg"],
}
amp = lambda n, **k: {n: {f"{a}/Manual": v for a, v in k.items()}}
FIX = {"gtr_l": amp(2, Gain=6, Middle=7, Bass=4, Treble=6), "gtr_r": amp(2, Gain=5, Middle=6), "mute_l": amp(2, Gain=5, Middle=6), "mute_r": amp(1, Middle=6)}      # アンプのつまみ
if __name__ == "__main__":
    write(build(sys.argv[1], [(k, SOUND[k], FIX.get(k, {}), ns) for k, ns in live().items()], BPM, (END_BAR + 1) * 4), sys.argv[2])
