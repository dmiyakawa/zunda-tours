"""film_audio.mjs の記録を読む。 python3 film_audio_report.py 記録.json…"""
import json, sys
f = json.load(open('web/assets/gen/film.json')); L = [(s['t'] + l['t'], l['d'], l['id']) for s in f['scenes'] for l in s['lines']]
for p in sys.argv[1:]:
    d = json.load(open(p)); R = d['rows']; print('==', p.split('/')[-1], R[0]['t'], '→', R[-1]['t'], '行', len(R), 'エラー', d['errs'])
    stall = [(a['t'], b['ctx']) for a, b in zip(R, R[1:]) if b['t'] - a['t'] < 0.2]; print(' 止まり', len(stall), stall[:2])
    ice = [b['t'] for a, b in zip(R, R[1:]) if a['all'] == b['all'] and a['voice'] == b['voice'] and b['all'] > -80]; print(' 音の処理が固まった', len(ice), ice[:1])   # 値がまったく同じなら、音の出口が止まっている
    prev = 0
    for r in R:
        if r['track'] != prev: print('  曲', r['t'], r['track'], r.get('pos'), r.get('want')); prev = r['track']
    print(' 頭出しずれ', sum(abs(r['pos'] - r['want']) > 0.5 for r in R if 'pos' in r), ' 頂点', max((r['peak'], r['t']) for r in R), ' 0dB超', sum(r['peak'] > 1 for r in R))
    low = {}
    for r in R:
        for a, dd, i in L:
            if a + .75 < r['t'] < a + dd: low.setdefault(i, []).append(r['voice'] - r['music'])
    print(' 声と曲の差が小さい', {i: round(sum(v) / len(v), 1) for i, v in low.items() if sum(v) / len(v) < 4})
