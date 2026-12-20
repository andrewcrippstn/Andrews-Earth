"""Writes a small .osm.pbf (zlib blobs, DenseNodes, ways, one multipolygon relation) for testing the plug-in's reader."""
import struct, zlib, sys, random
def varint(n):
    out = bytearray()
    while True:
        b = n & 0x7f; n >>= 7
        if n: out.append(b | 0x80)
        else: out.append(b); return bytes(out)
def zz(n): return (n << 1) if n >= 0 else ((-n << 1) - 1)
def fld(f, wt, payload): return varint(f << 3 | wt) + payload
def vint(f, n): return fld(f, 0, varint(n))
def ldel(f, b): return fld(f, 2, varint(len(b)) + b)
def packed_u(vals): return b''.join(varint(v) for v in vals)
def packed_s_delta(vals):
    out = []; prev = 0
    for v in vals: out.append(zz(v - prev)); prev = v
    return b''.join(varint(x) for x in out)
class Block:
    def __init__(self): self.strs = [b'']; self.idx = {}
    def s(self, text):
        if text not in self.idx: self.idx[text] = len(self.strs); self.strs.append(text.encode())
        return self.idx[text]
    def table(self): return ldel(1, b''.join(ldel(1, x) for x in self.strs))
def blob(kind, data):
    z = zlib.compress(data); body = vint(2, len(data)) + ldel(3, z)
    header = ldel(1, kind.encode()) + vint(3, len(body))
    return struct.pack('>I', len(header)) + header + body
def write(path, buildings, relations=()):
    """buildings: list of (wayid, [(lat,lon)...], {tags}); relations: list of (relid, outer ring, inner ring, tags)"""
    nodes = {}; nid = 1000
    def node(lat, lon):
        nonlocal nid
        k = (round(lat * 1e7), round(lon * 1e7))
        if k not in nodes: nodes[k] = nid; nid += 1
        return nodes[k]
    ways = []; wid = 5000
    for wayid, pts, tags in buildings:
        refs = [node(*p) for p in pts]; refs.append(refs[0]); ways.append((wayid, refs, tags))
    rels = []
    for relid, outer, inner, tags in relations:
        o = [node(*p) for p in outer]; o.append(o[0]); i = [node(*p) for p in inner]; i.append(i[0])
        wid += 1; ways.append((wid, o, {})); wid += 1; ways.append((wid, i, {}))
        rels.append((relid, [(wid - 1, 'outer'), (wid, 'inner')], tags))
    out = bytearray(blob('OSMHeader', ldel(4, b'OsmSchema-V0.6') + ldel(4, b'DenseNodes')))
    # nodes block, sorted by id
    items = sorted((i, k) for k, i in nodes.items()); b = Block()
    ids = [i for i, _ in items]; lat = [k[0] for _, k in items]; lon = [k[1] for _, k in items]
    # granularity 100 => units of 1e-7 degrees
    dense = ldel(1, packed_s_delta(ids)) + ldel(8, packed_s_delta(lat)) + ldel(9, packed_s_delta(lon))
    out += blob('OSMData', b.table() + ldel(2, ldel(2, dense)) + vint(17, 100))
    b = Block(); wb = b''
    for wayid, refs, tags in ways:
        ks = [b.s(k) for k in tags]; vs = [b.s(v) for v in tags.values()]
        wb += ldel(3, vint(1, wayid) + (ldel(2, packed_u(ks)) + ldel(3, packed_u(vs)) if tags else b'') + ldel(8, packed_s_delta(refs)))
    for relid, members, tags in rels:
        t = dict(tags); t['type'] = 'multipolygon'
        ks = [b.s(k) for k in t]; vs = [b.s(v) for v in t.values()]
        roles = [b.s(r) for _, r in members]
        wb += ldel(4, vint(1, relid) + ldel(2, packed_u(ks)) + ldel(3, packed_u(vs)) + ldel(8, packed_u(roles)) + ldel(9, packed_s_delta([m for m, _ in members])) + ldel(10, packed_u([1] * len(members))))
    out += blob('OSMData', b.table() + ldel(2, wb) + vint(17, 100))
    open(path, 'wb').write(out)
def rect(lat, lon, dlat, dlon): return [(lat, lon), (lat, lon + dlon), (lat + dlat, lon + dlon), (lat + dlat, lon)]
if __name__ == '__main__':
    random.seed(3); b = []; cl, co = -42.45, 146.60
    n = 1
    for i in range(12):
        for j in range(12):
            h = random.choice([None, '12', '25', '6']); tags = {'building': random.choice(['house', 'apartments', 'yes', 'commercial'])}
            if h: tags['height'] = h
            if (i + j) % 7 == 0: tags['building:levels'] = '5'
            if (i + j) % 11 == 0: tags['building:colour'] = '#c06040'
            b.append((n, rect(cl + i * 0.0006, co + j * 0.0008, 0.00035, 0.0005), tags)); n += 1
    # an L shaped building and a tagged non-building
    b.append((900, [(cl + .01, co), (cl + .01, co + .001), (cl + .0105, co + .001), (cl + .0105, co + .0005), (cl + .011, co + .0005), (cl + .011, co)], {'building': 'yes', 'height': '30'}))
    rel = [(7001, rect(cl + .02, co, .001, .001), rect(cl + .0003 + .02, co + .0003, .0004, .0004), {'building': 'yes', 'height': '18'})]
    write(sys.argv[1] if len(sys.argv) > 1 else '/tmp/test.osm.pbf', b, rel)
    print('wrote', len(b), 'ways +', len(rel), 'relation')
