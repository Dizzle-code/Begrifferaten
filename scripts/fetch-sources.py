#!/usr/bin/env python3
"""
Fetch the raw open-data sources for the extended dictionary.

Writes compact raw data to OUTDIR, which scripts/build-lexicon.py reads.
Needs network access to kaikki.org, www.openthesaurus.de, www.wikidata.org and query.wikidata.org.

  python3 scripts/fetch-sources.py OUTDIR

Sources
  * German Wiktionary via wiktextract / kaikki.org (CC BY-SA 4.0):
    "Unterbegriffe"/"Oberbegriffe" of every German noun
  * OpenThesaurus (openthesaurus.de, CC BY-SA 4.0 / LGPL): synsets + "Oberbegriff" links
  * Wikidata (CC0): members of the classes in scripts/wikidata-classes.json with their
    German labels/aliases and number of Wikipedia articles (popularity -> rarity tier)
"""
import bz2
import gzip
import io
import json
import os
import re
import sys
import tarfile
import time
import urllib.parse
import urllib.request

UA = 'WordGameLexiconBuilder/1.0 (open-source word game; offline dictionary build)'
HERE = os.path.dirname(os.path.abspath(__file__))


def get(url, data=None, headers=None, tries=4, timeout=300):
    h = {'User-Agent': UA, **(headers or {})}
    for i in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers=h)
            return urllib.request.urlopen(req, timeout=timeout)
        except Exception as e:  # noqa: BLE001
            print(f'  ! {url}: {e}', flush=True)
            if i == tries - 1:
                raise
            time.sleep(5 * (i + 1))


# --------------------------------------------------------------------------- Wiktionary

KAIKKI = [
    'https://kaikki.org/dewiktionary/raw-wiktextract-data.jsonl.gz',
    'https://kaikki.org/dewiktionary/raw-wiktextract-data.json.gz',
]


def kaikki_url():
    for page in ('https://kaikki.org/dewiktionary/rawdata.html', 'https://kaikki.org/dictionary/rawdata.html'):
        try:
            html = get(page, tries=2, timeout=60).read().decode('utf-8', 'replace')
        except Exception:  # noqa: BLE001
            continue
        for href in re.findall(r'href="([^"]+)"', html):
            full = urllib.parse.urljoin(page, href)
            if 'dewiktionary' in full and re.search(r'raw-wiktextract-data\.jsonl?\.gz$', full):
                return full
    return KAIKKI[0]


def words(items):
    out = []
    for x in items or []:
        w = x.get('word') if isinstance(x, dict) else x
        if not w:
            continue
        si = x.get('sense_index') if isinstance(x, dict) else None
        out.append([w, si] if si else w)
    return out


def wiktionary(out):
    url = kaikki_url()
    print('Wiktionary:', url, flush=True)
    n = kept = 0
    with get(url, timeout=1800) as r, gzip.open(r) as src, gzip.open(os.path.join(out, 'de-wiktionary.jsonl.gz'), 'wt', encoding='utf-8') as dst:
        for line in io.TextIOWrapper(src, encoding='utf-8'):
            n += 1
            try:
                e = json.loads(line)
            except ValueError:
                continue
            if e.get('lang_code') != 'de' or e.get('pos') not in ('noun', 'name'):
                continue
            senses = e.get('senses') or []
            rec = {
                'w': e.get('word'),
                'pos': e.get('pos'),
                'g': [(s.get('glosses') or [''])[0][:160] for s in senses[:4]],
                'si': [s.get('sense_index') for s in senses[:4]],
                'hypo': words(e.get('hyponyms')),
                'hyper': words(e.get('hypernyms')),
                'syn': words(e.get('synonyms'))[:20],
            }
            # sense-level relations (some extractor versions put them there)
            for s in senses:
                for k, f in (('hyponyms', 'hypo'), ('hypernyms', 'hyper')):
                    for w in words(s.get(k)):
                        rec[f].append([w, s.get('sense_index')] if isinstance(w, str) else w)
            dst.write(json.dumps(rec, ensure_ascii=False) + '\n')
            kept += 1
    print(f'  {n} entries read, {kept} German nouns kept', flush=True)


# ------------------------------------------------------------------------ OpenThesaurus

OT_URL = 'https://www.openthesaurus.de/export/openthesaurus_dump.tar.bz2'


def sql_tuples(s, i):
    """Parse "(…),(…);" starting at s[i] -> list of rows, end index."""
    rows, row, n = [], [], len(s)
    while i < n:
        c = s[i]
        if c == '(':
            row = []
            i += 1
            while True:
                c = s[i]
                if c == "'":
                    j, buf = i + 1, []
                    while True:
                        ch = s[j]
                        if ch == '\\':
                            buf.append({'n': '\n', 't': '\t', 'r': '\r', '0': '\0'}.get(s[j + 1], s[j + 1]))
                            j += 2
                        elif ch == "'":
                            if s[j + 1] == "'":
                                buf.append("'")
                                j += 2
                            else:
                                break
                        else:
                            buf.append(ch)
                            j += 1
                    row.append(''.join(buf))
                    i = j + 1
                else:
                    j = i
                    while s[j] not in ',)':
                        j += 1
                    tok = s[i:j].strip()
                    row.append(None if tok == 'NULL' else (int(tok) if re.fullmatch(r'-?\d+', tok) else tok))
                    i = j
                if s[i] == ',':
                    i += 1
                    continue
                if s[i] == ')':
                    i += 1
                    rows.append(row)
                    break
        elif c == ';':
            return rows, i + 1
        else:
            i += 1
    return rows, i


def openthesaurus(out):
    print('OpenThesaurus:', OT_URL, flush=True)
    raw = get(OT_URL, timeout=900).read()
    tables, cols = {}, {}
    with tarfile.open(fileobj=io.BytesIO(raw), mode='r:bz2') as t:
        for m in t.getmembers():
            if not m.isfile():
                continue
            print('  file', m.name, m.size, flush=True)
            s = t.extractfile(m).read().decode('utf-8', 'replace')
            for cm in re.finditer(r'CREATE TABLE `(\w+)` \((.*?)\n\)', s, re.S):
                cols[cm.group(1)] = re.findall(r'^\s*`(\w+)`', cm.group(2), re.M)
            for im in re.finditer(r'INSERT INTO `(\w+)`(?: \(([^)]*)\))? VALUES\s*', s):
                name = im.group(1)
                if im.group(2):
                    cols[name] = re.findall(r'`(\w+)`', im.group(2))
                rows, _ = sql_tuples(s, im.end())
                tables.setdefault(name, []).extend(rows)
    keep = {k: {'cols': cols.get(k), 'rows': v} for k, v in tables.items()
            if k in ('term', 'synset', 'synset_link', 'link_type', 'category', 'category_link', 'word_grammar', 'term_level')}
    for k, v in keep.items():
        print(f'  {k}: {len(v["rows"])} rows, columns {v["cols"]}', flush=True)
    with gzip.open(os.path.join(out, 'openthesaurus.json.gz'), 'wt', encoding='utf-8') as f:
        json.dump(keep, f, ensure_ascii=False)


# ----------------------------------------------------------------------------- Wikidata

WDQS = 'https://query.wikidata.org/sparql'


def sparql(q):
    body = urllib.parse.urlencode({'query': q}).encode()
    hdr = {'Accept': 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded'}
    last = None
    for ep in (WDQS,):
        try:
            with get(ep, data=body, headers=hdr, tries=2, timeout=600) as r:
                return json.load(r)['results']['bindings']
        except Exception as e:  # noqa: BLE001
            last = e
    raise last


PREFIX = """PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX wikibase: <http://wikiba.se/ontology#>
PREFIX schema: <http://schema.org/>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX skos: <http://www.w3.org/2004/02/skos/core#>
"""


def members_query(spec):
    """spec "Q123:mode[:de][:dewiki]": all = instances and subclasses, sub = subclasses only,
    inst = direct instances, taxon = species below a taxon; ":de" = of German origin,
    ":dewiki" = only items with a German Wikipedia article (for very big classes)."""
    parts = spec.split(':')
    cls, mode = parts[0], (parts[1] if len(parts) > 1 else 'all')
    where = {
        'taxon': f'?item wdt:P171+ wd:{cls} . ?item wdt:P105 wd:Q7432 . OPTIONAL {{ ?item wdt:P225 ?taxname }}',
        'sub': f'?item wdt:P279+ wd:{cls} .',
        'inst': f'?item wdt:P31 wd:{cls} .',
        'all': f'?item (wdt:P31|wdt:P279)/wdt:P279* wd:{cls} .',
    }[mode]
    if 'de' in parts[2:]:
        where += ' ?item wdt:P495 wd:Q183 .'
    if 'dewiki' in parts[2:]:  # big classes: only items with a German Wikipedia article
        where += ' ?dewiki schema:about ?item ; schema:isPartOf <https://de.wikipedia.org/> .'
    return PREFIX + f"""SELECT ?item ?label ?alias ?links ?dewiki ?taxname WHERE {{
  {where}
  ?item rdfs:label ?label . FILTER(LANG(?label) = "de")
  OPTIONAL {{ ?item skos:altLabel ?alias . FILTER(LANG(?alias) = "de") }}
  OPTIONAL {{ ?item wikibase:sitelinks ?links }}
  OPTIONAL {{ ?dewiki schema:about ?item ; schema:isPartOf <https://de.wikipedia.org/> }}
}}"""


def wikidata(out):
    cfg_path = os.path.join(HERE, 'wikidata-classes.json')
    cfg = json.load(open(cfg_path, encoding='utf-8')) if os.path.exists(cfg_path) else {}
    found = {}
    # 2) members of the configured classes (an existing file is completed, not refetched)
    path = os.path.join(out, 'wikidata.json.gz')
    data = json.load(gzip.open(path, 'rt', encoding='utf-8'))['members'] if os.path.exists(path) else {}

    def collect(items, spec, depth=0):
        try:
            rows = sparql(members_query(spec))
        except Exception as e:  # noqa: BLE001
            cls, mode = (spec.split(':') + ['all'])[:2]
            if mode != 'taxon' or depth >= 3:
                print(f'  ! {spec}: {e}', flush=True)
                return False
            # too big for one query: split into the child taxa
            kids = sparql(PREFIX + f'SELECT ?c WHERE {{ ?c wdt:P171 wd:{cls} }}')
            print(f'  {spec}: split into {len(kids)} child taxa', flush=True)
            ok = True
            for k in kids:
                ok &= collect(items, k['c']['value'].rsplit('/', 1)[-1] + ':taxon', depth + 1)
            return ok
        for b in rows:
            qid = b['item']['value'].rsplit('/', 1)[-1]
            it = items.setdefault(qid, {'label': b['label']['value'], 'alias': [], 'links': 0, 'dewiki': False})
            if 'alias' in b and b['alias']['value'] not in it['alias']:
                it['alias'].append(b['alias']['value'])
            if 'links' in b:
                it['links'] = max(it['links'], int(b['links']['value']))
            if 'dewiki' in b:
                it['dewiki'] = True
            if 'taxname' in b:
                it['taxon'] = b['taxname']['value']
        print(f'  {spec}: {len(rows)} rows -> {len(items)} items', flush=True)
        time.sleep(1)
        return True

    for pid, specs in cfg.items():
        if pid.startswith('_') or (pid in data and data[pid].get('_complete')):
            continue
        items = {}
        ok = True
        for spec in specs:
            ok &= collect(items, spec)
        items['_complete'] = ok
        data[pid] = items
        with gzip.open(path, 'wt', encoding='utf-8') as f:
            json.dump({'search': found, 'members': data}, f, ensure_ascii=False)
    with gzip.open(os.path.join(out, 'wikidata.json.gz'), 'wt', encoding='utf-8') as f:
        json.dump({'search': found, 'members': data}, f, ensure_ascii=False)


def main(out, only=None):
    os.makedirs(out, exist_ok=True)
    jobs = {'wikidata': wikidata, 'openthesaurus': openthesaurus, 'wiktionary': wiktionary}
    failed = []
    for name, fn in jobs.items():
        if only and name not in only:
            continue
        t = time.time()
        try:
            fn(out)
        except Exception as e:  # noqa: BLE001
            print(f'!! {name} failed: {e}', flush=True)
            failed.append(name)
        print(f'-- {name}: {time.time() - t:.0f} s', flush=True)
    if len(failed) == len([j for j in jobs if not only or j in only]):
        sys.exit(1)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2].split(',') if len(sys.argv) > 2 else None)
