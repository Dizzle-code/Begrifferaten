"""Decode all-the-cities (GeoNames, CC BY 4.0) and keep German places: python3 decode-cities.py cities.pbf out.json"""
import json, sys
buf = open(sys.argv[1], 'rb').read()
def varint(b, i):
    r = s = 0
    while True:
        c = b[i]; i += 1
        r |= (c & 0x7f) << s; s += 7
        if c < 0x80: return r, i
out = []; i = 0
while i < len(buf):
    ln, i = varint(buf, i); end = i + ln
    c = {}
    while i < end:
        key, i = varint(buf, i); tag, wt = key >> 3, key & 7
        if wt == 0:
            v, i = varint(buf, i)
            if tag == 9: c['pop'] = v
        elif wt == 2:
            l, i = varint(buf, i); s = buf[i:i+l].decode('utf-8'); i += l
            c[{2:'name',3:'country',4:'alt',5:'muni',6:'sub',7:'fc',8:'admin'}.get(tag, str(tag))] = s
        else: raise SystemExit(f'wire type {wt}')
    i = end
    if c.get('country') == 'DE': out.append(c)
json.dump(out, open(sys.argv[2], 'w'), ensure_ascii=False)
print(len(out))
