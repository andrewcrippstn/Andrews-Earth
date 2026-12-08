"""Writes a larger synthetic .osm.pbf for timing the reader: sorted nodes / ways / relations in blocks of 8000 (as osmium writes them, header says Sort.Type_then_ID),
   most nodes are noise (roads, trees), a share belong to building footprints, some multipolygon buildings.
   python3 gen_big.py OUT [nodes=3000000] [buildings=150000] [sorted=1]"""
import sys, random, struct, zlib
sys.path.insert(0, '/home/claude/proj/tests-1.14.0')
from mkpbf import varint, zz, fld, vint, ldel, packed_u, packed_s_delta, Block, blob
out_path = sys.argv[1]; N = int(sys.argv[2]) if len(sys.argv) > 2 else 3000000; NB = int(sys.argv[3]) if len(sys.argv) > 3 else 150000
srt = (sys.argv[4] if len(sys.argv) > 4 else '1') == '1'
coherent = (sys.argv[5] if len(sys.argv) > 5 else '0') == '1'      # 1: like real data (a feature's nodes have consecutive ids, mapped in batches, nearby coordinates)
random.seed(7); BLK = 8000
lat0, lon0 = -43.6, 144.7
lat = [0] * (N + 1); lon = [0] * (N + 1); ways = []; rels = []
if coherent:
    nid = 1; wid = 1; cla, clo = lat0 * 1e7, lon0 * 1e7; k = 0
    while nid + 14 < N:
        if k % 400 == 0: cla = (lat0 + random.random() * 3.0) * 1e7; clo = (lon0 + random.random() * 3.7) * 1e7; kind_bias = random.random()      # a new mapping batch somewhere else
        k += 1; r = random.random()
        if r < 0.25 * kind_bias * 2:                                                    # building, 4 corners with consecutive ids
            ids = list(range(nid, nid + 4)); nid += 4; cla += random.randint(-3000, 3000); clo += random.randint(-3000, 3000)
            for q, i in enumerate(ids): lat[i] = int(cla) + (q in (2, 3)) * 300; lon[i] = int(clo) + (q in (1, 2)) * 400
            tags = {'building': random.choice(['house', 'yes', 'apartments', 'shed'])}
            if k % 3 == 0: tags['height'] = str(random.choice([6, 9, 12]))
            ways.append((wid, ids + [ids[0]], tags)); wid += 1
            if k % 150 == 0:
                inn = list(range(nid, nid + 4)); nid += 4
                for q, i in enumerate(inn): lat[i] = int(cla) + 100 + (q in (2, 3)) * 100; lon[i] = int(clo) + 100 + (q in (1, 2)) * 100
                ways.append((wid, inn + [inn[0]], {})); rels.append((900000000 + wid, [(wid - 1, 'outer'), (wid, 'inner')], {'building': 'yes', 'height': '15'})); wid += 1
        elif k % 9000 == 0:                                                             # a race track: a closed loop of 60 nodes (highway=raceway), plus a kart track (leisure=track, sport=karting)
            ids = list(range(nid, nid + 60)); nid += 60
            for q, i in enumerate(ids):
                ang = 6.2831853 * q / 60; lat[i] = int(cla + 4000 * __import__('math').sin(ang)); lon[i] = int(clo + 6000 * __import__('math').cos(ang))
            ways.append((wid, ids + [ids[0]], {'highway': 'raceway', 'name': 'Test Circuit %d' % k, 'sport': 'motor'})); wid += 1
            ids = list(range(nid, nid + 30)); nid += 30
            for q, i in enumerate(ids):
                ang = 6.2831853 * q / 30; lat[i] = int(cla + 40000 + 1500 * __import__('math').sin(ang)); lon[i] = int(clo + 2500 * __import__('math').cos(ang))
            ways.append((wid, ids + [ids[0]], {'leisure': 'track', 'sport': 'karting', 'name': 'Kart %d' % k})); wid += 1
        else:                                                                           # road, 12 consecutive nodes
            ids = list(range(nid, nid + 12)); nid += 12
            for q, i in enumerate(ids): cla += random.randint(-800, 800); clo += random.randint(-800, 800); lat[i] = int(cla); lon[i] = int(clo)
            ways.append((wid, ids, {'highway': random.choice(['residential', 'track', 'service']), 'name': 'Road %d' % wid})); wid += 1
    N = nid - 1; lat = lat[:N + 1]; lon = lon[:N + 1]
else:
    for i in range(1, N + 1): lat[i] = int((lat0 + random.random() * 3.0) * 1e7); lon[i] = int((lon0 + random.random() * 3.7) * 1e7)
    free = list(range(1, N + 1)); random.shuffle(free); wid = 1; pos = 0
    for b in range(NB):
        n0 = free[pos:pos + 4]; pos += 4
        tags = {'building': random.choice(['house', 'yes', 'apartments', 'shed'])}
        if b % 3 == 0: tags['height'] = str(random.choice([6, 9, 12]))
        ways.append((wid, n0 + [n0[0]], tags)); wid += 1
    for r in range(NB // 100):
        o = free[pos:pos + 4]; pos += 4; i = free[pos:pos + 4]; pos += 4
        ways.append((wid, o + [o[0]], {})); ways.append((wid + 1, i + [i[0]], {})); rels.append((900000000 + r, [(wid, 'outer'), (wid + 1, 'inner')], {'building': 'yes', 'height': '15'})); wid += 2
    while pos + 12 < N:
        seg = free[pos:pos + 12]; pos += 12; ways.append((wid, seg, {'highway': random.choice(['residential', 'track', 'service']), 'name': 'Road %d' % wid})); wid += 1
ways.sort(key=lambda w: w[0])
out = bytearray(blob('OSMHeader', ldel(4, b'OsmSchema-V0.6') + ldel(4, b'DenseNodes') + (ldel(5, b'Sort.Type_then_ID') if srt else b'')))
for s in range(1, N + 1, BLK):
    ids = list(range(s, min(N, s + BLK - 1) + 1)); b = Block()
    dense = ldel(1, packed_s_delta(ids)) + ldel(8, packed_s_delta([lat[i] for i in ids])) + ldel(9, packed_s_delta([lon[i] for i in ids]))
    out += blob('OSMData', b.table() + ldel(2, ldel(2, dense)) + vint(17, 100))
for s in range(0, len(ways), BLK):
    b = Block(); wb = b''
    for wayid, refs, tags in ways[s:s + BLK]:
        ks = [b.s(k) for k in tags]; vs = [b.s(v) for v in tags.values()]
        wb += ldel(3, vint(1, wayid) + (ldel(2, packed_u(ks)) + ldel(3, packed_u(vs)) if tags else b'') + ldel(8, packed_s_delta(refs)))
    out += blob('OSMData', b.table() + ldel(2, wb) + vint(17, 100))
b = Block(); wb = b''
for relid, members, tags in rels:
    t = dict(tags); t['type'] = 'multipolygon'; ks = [b.s(k) for k in t]; vs = [b.s(v) for v in t.values()]; roles = [b.s(r) for _, r in members]
    wb += ldel(4, vint(1, relid) + ldel(2, packed_u(ks)) + ldel(3, packed_u(vs)) + ldel(8, packed_u(roles)) + ldel(9, packed_s_delta([m for m, _ in members])) + ldel(10, packed_u([1] * len(members))))
out += blob('OSMData', b.table() + ldel(2, wb) + vint(17, 100))
open(out_path, 'wb').write(out); print('wrote', out_path, round(len(out) / 1e6, 1), 'MB', N, 'nodes', len(ways), 'ways', len(rels), 'relations')
