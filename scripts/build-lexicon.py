#!/usr/bin/env python3
r"""
Builds src/lib/data/generated.json: extends the hand-curated lexicon with open data.

Sources (both CC BY-SA 4.0, see README):
  * ConceptNet 5.7 (German Wiktionary et al.): "X IsA Y" hyponyms, inflected forms,
    German-English translations.
  * wordfreq: word frequencies of German text corpora -> rarity tier of new words.

Usage:
  # 1) German + German-English edges from ConceptNet (~470 MB download, streamed):
  curl -s https://s3.amazonaws.com/conceptnet/downloads/2019/edges/conceptnet-assertions-5.7.0.csv.gz \
    | zcat | awk -F'\t' '($3 ~ /^\/c\/de\// && ($4 ~ /^\/c\/de\// || $4 ~ /^\/c\/en\//)) || ($3 ~ /^\/c\/en\// && $4 ~ /^\/c\/de\//) { print $2 "\t" $3 "\t" $4 }' > de.tsv
  # 2) pip install wordfreq
  # 3) python3 scripts/build-lexicon.py de.tsv
"""
import json
import re
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path

from wordfreq import zipf_frequency

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'src' / 'lib' / 'data'

# Per prompt: ConceptNet roots whose hyponyms count as answers, and search depth.
# Prompts without an entry (countries, elements, German dishes) stay curated only:
# their curated lists are complete or the category can't be derived reliably.
ROOTS = {
    'brot': (['brot', 'brotsorte'], 2),
    'fruehstueck': (['brötchen', 'brot', 'feingebäck', 'hefegebäck', 'plundergebäck'], 2),
    'gemuese': (['gemüse', 'gemüsesorte', 'kohl', 'blattgemüse', 'wurzelgemüse', 'hülsenfrucht'], 2),
    'obst': (['obst', 'obstsorte', 'beere', 'südfrucht', 'steinobst', 'kernobst', 'zitrusfrucht', 'apfelsorte'], 2),
    'kaese': (['käse', 'käsesorte', 'hartkäse', 'weichkäse', 'schnittkäse', 'frischkäse'], 2),
    'getraenk': (['getränk', 'alkoholisches_getränk', 'erfrischungsgetränk', 'spirituose', 'likör', 'bier', 'wein', 'cocktail', 'tee', 'kaffee', 'saft'], 2),
    'gewuerz': (['gewürz', 'küchenkraut', 'gewürzpflanze', 'gewürzmischung', 'kraut'], 2),
    'suesses': (['süßigkeit', 'süßware', 'bonbon', 'konfekt', 'praline', 'schokolade'], 2),
    'saeugetier': (['säugetier', 'raubtier', 'nagetier', 'huftier', 'paarhufer', 'unpaarhufer', 'primat', 'affe', 'beuteltier', 'wal', 'robbe', 'katze', 'hirsch', 'antilope', 'fledermaus', 'marder'], 2),
    'vogel': (['vogel', 'singvogel', 'greifvogel', 'raubvogel', 'wasservogel', 'eule', 'papagei', 'ente', 'taube', 'specht', 'möwe'], 2),
    'meerestier': (['meerestier', 'meeresfisch', 'wal', 'hai', 'robbe', 'rochen', 'qualle', 'krake', 'tintenfisch', 'muschel', 'krebstier', 'krebs', 'koralle', 'seestern', 'schnecke'], 2),
    'insekt': (['insekt', 'käfer', 'schmetterling', 'falter', 'fliege', 'mücke', 'wespe', 'biene', 'ameise', 'heuschrecke', 'wanze', 'libelle', 'nachtfalter', 'zikade'], 2),
    'hunderasse': (['hunderasse', 'hund', 'terrier', 'schäferhund', 'jagdhund', 'windhund', 'spitz', 'pinscher', 'schnauzer', 'retriever', 'spaniel', 'dogge', 'sennenhund'], 1),
    'baum': (['baum', 'laubbaum', 'nadelbaum', 'obstbaum', 'palme', 'eiche', 'ahorn', 'kiefer', 'tanne', 'fichte', 'pappel', 'weide', 'linde'], 2),
    'blume': (['blume', 'zierpflanze', 'schnittblume', 'zwiebelblume', 'orchidee', 'rose', 'lilie', 'nelke', 'wildblume', 'balkonpflanze'], 2),
    'wetter': (['wetterphänomen', 'wettererscheinung', 'niederschlag', 'wind', 'sturm', 'wolke', 'nebel', 'gewitter', 'regen', 'schnee', 'frost'], 1),
    'gestein': (['gestein', 'mineral', 'edelstein', 'halbedelstein', 'schmuckstein', 'erz', 'sedimentgestein', 'magmatit', 'metamorphit', 'kristall'], 2),
    'werkzeug': (['werkzeug', 'handwerkzeug', 'schneidwerkzeug', 'messwerkzeug', 'zange', 'säge', 'hammer', 'schraubendreher', 'schlüssel', 'feile', 'hobel', 'bohrer', 'meißel', 'gartengerät', 'elektrowerkzeug'], 1),
    'kueche': (['küchengerät', 'küchenutensil', 'küchenhilfe', 'küchenmaschine', 'geschirr', 'besteck', 'kochgeschirr', 'topf', 'pfanne', 'messer', 'löffel', 'schüssel', 'haushaltsgerät'], 1),
    'kleidung': (['kleidungsstück', 'kleidung', 'oberbekleidung', 'unterwäsche', 'kopfbedeckung', 'schuh', 'hose', 'jacke', 'mantel', 'hemd', 'kleid', 'rock', 'mütze', 'hut', 'tracht', 'strumpf'], 1),
    'moebel': (['möbel', 'möbelstück', 'sitzmöbel', 'schrank', 'tisch', 'stuhl', 'bett', 'sofa', 'regal', 'liegemöbel', 'sessel', 'kommode'], 1),
    'instrument': (['musikinstrument', 'instrument', 'blasinstrument', 'holzblasinstrument', 'blechblasinstrument', 'saiteninstrument', 'streichinstrument', 'zupfinstrument', 'tasteninstrument', 'schlaginstrument', 'perkussionsinstrument', 'trommel', 'flöte', 'gitarre', 'laute', 'zither', 'harfe', 'orgel'], 1),
    'beruf': (['beruf', 'handwerk', 'handwerker', 'ausbildungsberuf', 'arzt', 'lehrer', 'ingenieur', 'künstler', 'musiker', 'kaufmann', 'beamter', 'facharzt', 'techniker', 'arbeiter', 'wissenschaftler'], 1),
    'sportart': (['sportart', 'sport', 'ballsport', 'ballspiel', 'kampfsport', 'kampfkunst', 'wassersport', 'wintersport', 'mannschaftssport', 'leichtathletik', 'radsport', 'motorsport', 'reitsport', 'turnen', 'schwimmen'], 1),
    'stadt': (['stadt', 'großstadt', 'kreisstadt', 'kleinstadt', 'hansestadt', 'landeshauptstadt', 'universitätsstadt', 'kurort'], 1),
    'fluss': (['fluss', 'strom', 'nebenfluss'], 1),
    'maerchen': (['märchenfigur', 'fabelwesen', 'sagengestalt', 'mischwesen', 'sagenfigur', 'naturgeist', 'hausgeist', 'wassergeist', 'riese', 'zwerg', 'drache', 'gespenst', 'dämon', 'kobold', 'fee', 'hexe', 'elfe'], 1),
    'tanz': (['tanz', 'gesellschaftstanz', 'volkstanz', 'standardtanz', 'lateinamerikanischer_tanz', 'paartanz', 'modetanz', 'reigen', 'rundtanz'], 1),
    'spiel': (['brettspiel', 'kartenspiel', 'gesellschaftsspiel', 'würfelspiel', 'denkspiel', 'strategiespiel', 'glücksspiel', 'legespiel', 'kinderspiel', 'partyspiel'], 1),
    'himmel': (['himmelskörper', 'stern', 'planet', 'zwergplanet', 'sternbild', 'galaxie', 'mond', 'komet', 'asteroid', 'nebel', 'sternhaufen', 'raumfahrzeug', 'satellit'], 1),
    'koerper': (['körperteil', 'organ', 'knochen', 'muskel', 'drüse', 'gelenk', 'finger', 'zahn', 'sinnesorgan', 'gliedmaße', 'blutgefäß', 'nerv'], 1),
    'farbe': (['farbe', 'farbton', 'blau', 'rot', 'grün', 'gelb', 'braun', 'grau', 'violett', 'orange', 'rosa', 'weiß', 'schwarz', 'pigment'], 1),
    'fahrzeug': (['fahrzeug', 'verkehrsmittel', 'kraftfahrzeug', 'auto', 'schiff', 'boot', 'flugzeug', 'luftfahrzeug', 'wasserfahrzeug', 'schienenfahrzeug', 'zug', 'nutzfahrzeug', 'zweirad', 'fahrrad', 'motorrad', 'wagen', 'kutsche', 'schlitten', 'baumaschine'], 1),
}

# Obvious figurative / off-topic hyponyms seen in the data.
BLOCK = {
    'brot': {'gnadenbrot', 'backware', 'brotkrume', 'brotrinde', 'brotkanten', 'abendbrot', 'pausenbrot', 'butterbrot', 'schulbrot', 'aufstrichbrot', 'frühstücksbrot', 'stulle', 'bemme', 'schnitte', 'brotzeit', 'leib', 'laib', 'kanten', 'knust', 'scherzl', 'ranft', 'brotlaib', 'johannisbrot', 'hasenbrot', 'fettbrot'},
}
GENERIC_BLOCK = {'gegenstand', 'ding', 'sache', 'objekt', 'lebewesen', 'tier', 'pflanze', 'mensch', 'person', 'stoff', 'material', 'produkt', 'gerät', 'mittel', 'begriff', 'name', 'wort', 'teil', 'art', 'sorte', 'form', 'typ'}

ARTICLES = re.compile(r'^(der|die|das|den|dem|des|ein|eine|einen|einem|einer|eines|the|a|an)\s+')


def normalize(s: str) -> str:
    """Must match src/lib/game/normalize.ts."""
    s = unicodedata.normalize('NFKC', s.lower()).strip()
    s = re.sub(r'\s+', ' ', s)
    s = ARTICLES.sub('', s)
    s = s.replace('ä', 'ae').replace('ö', 'oe').replace('ü', 'ue').replace('ß', 'ss')
    s = ''.join(c for c in unicodedata.normalize('NFD', s) if unicodedata.category(c) != 'Mn')
    return re.sub(r'[^a-z0-9]', '', s)


def stem(n: str) -> str:
    if len(n) <= 4:
        return n
    for suf in ('innen', 'en', 'er', 'es', 'n', 'e', 's'):
        if n.endswith(suf) and len(n) - len(suf) >= 4:
            return n[: -len(suf)]
    return n


def term(node: str) -> str:
    """'/c/de/bärlauch_aufstrichbrot/n' -> 'bärlauch aufstrichbrot'"""
    return node.split('/')[3].replace('_', ' ')


def label(t: str) -> str:
    return ' '.join(w[:1].upper() + w[1:] for w in t.split(' '))


def tier_from_zipf(z: float) -> int:
    if z >= 3.8:
        return 1
    if z >= 3.0:
        return 2
    if z >= 2.3:
        return 3
    return 4  # auto-derived words never reach "exotisch": that stays a curated honour


def parse_curated():
    """Parse the curated DSL from lexikon-*.ts (same format as src/lib/data/index.ts)."""
    prompts = {}
    for f in sorted(DATA.glob('lexikon-*.ts')):
        src = f.read_text(encoding='utf-8')
        body = src[src.index('String.raw`') + 11: src.rindex('`')]
        for block in re.split(r'^#\s*', body, flags=re.M):
            if not block.strip():
                continue
            head, _, rest = block.partition('\n')
            pid, cat, text, hint, heads = [x.strip() for x in head.split('|')]
            answers = []
            for item in re.split(r'[;\n]', rest):
                item = item.strip()
                if not item:
                    continue
                m = re.match(r'^(.+?)=([1-5])(!?)$', item)
                names = [x.strip() for x in m.group(1).split('/') if x.strip()]
                answers.append(names)
            prompts[pid] = {'heads': [normalize(h) for h in heads.split(',') if h.strip()],
                            'head_labels': [h.strip() for h in heads.split(',') if h.strip()],
                            'answers': answers}
    return prompts


def good_term(t: str) -> bool:
    if len(t) < 3 or len(t) > 28 or t.count(' ') > 2:
        return False
    if re.search(r'[0-9()/,.:;!?"]', t):
        return False
    return bool(re.search(r'[aeiouyäöü]', t))


def compound_of(k: str, vocab: set) -> bool:
    """k is a proper German compound whose head (last part) is a domain word: Speichel|drüse."""
    return any(k[i:] in vocab for i in range(2, len(k) - 2))


def add_hyponyms(pid, spec, cur, known, stems, heads, children, parents, added, entry):
    roots, depth = spec
    root_terms = [r.replace('_', ' ') for r in roots]
    primary = {root_terms[0]} | {r for r in root_terms if normalize(r) in heads}
    vocab = {k for k in set(known) | heads | {normalize(r) for r in root_terms} if len(k) >= 3}
    # ancestors of the roots are never answers (e.g. "Backware" for "Brot")
    ancestors = set()
    frontier = set(root_terms)
    for _ in range(3):
        frontier = {p for t in frontier for p in parents.get(t, ())}
        ancestors |= frontier
    block = BLOCK.get(pid, set()) | GENERIC_BLOCK
    domain = set(root_terms) | {lab.lower() for lab in known.values()}

    accepted = {}  # term -> strong evidence?
    level = set(root_terms) | {lab.lower() for lab in known.values()}
    for d in range(depth):
        nxt = set()
        for p in level:
            for c in children.get(p, ()):
                if c in accepted or c in root_terms or c in ancestors or c in block or not good_term(c):
                    continue
                k = normalize(c)
                if not k or k in heads or k in known or stem(k) in stems:
                    continue
                z = zipf_frequency(c, 'de')
                comp = compound_of(k, vocab)
                multi = len(parents.get(c, set()) & (domain | set(accepted))) >= 2
                strong = comp or multi
                # Polysemy guard: a plain (non-compound) child counts only when hanging
                # directly off the prompt's own umbrella term and not a common word with
                # other meanings ("Organ" -> "Reichstag", "Stück" -> "Kunststück").
                if not strong and not (p in primary and z < 4.0):
                    continue
                if not strong and z >= 4.0:
                    continue
                accepted[c] = strong
                if strong:
                    nxt.add(c)
        level = nxt

    for t, strong in sorted(accepted.items()):
        k = normalize(t)
        # sub-umbrellas: compounds of a root with many children ("Greifvogel", "Kreisstadt")
        if len(children.get(t, ())) >= 6 and any(k.endswith(normalize(r)) for r in root_terms):
            entry['heads'].append(k)
            continue
        tier = tier_from_zipf(zipf_frequency(t, 'de'))
        if ' ' in t:
            tier = max(tier, 3)  # phrase frequencies are unreliable ("Grosser Fuchs")
        added[k] = [label(t), tier, []]
    # roots themselves that are compounds of the umbrella are worth little, too
    for r in root_terms:
        k = normalize(r)
        if k not in known and k not in heads and k not in GENERIC_BLOCK and r not in primary \
                and any(k.endswith(h) for h in heads):
            entry['heads'].append(k)


def main(tsv: str):
    children = defaultdict(set)  # parent term -> child terms (IsA)
    forms = defaultdict(set)  # lemma -> inflected forms
    en_of = defaultdict(set)  # German term -> English terms
    with open(tsv, encoding='utf-8') as fh:
        for line in fh:
            rel, a, b = line.rstrip('\n').split('\t')
            if rel == '/r/IsA' and a.startswith('/c/de/') and b.startswith('/c/de/'):
                children[term(b)].add(term(a))
            elif rel == '/r/FormOf' and a.startswith('/c/de/') and b.startswith('/c/de/'):
                forms[term(b)].add(term(a))
            elif rel == '/r/Synonym':
                if a.startswith('/c/de/') and b.startswith('/c/en/'):
                    en_of[term(a)].add(term(b))
                elif a.startswith('/c/en/') and b.startswith('/c/de/'):
                    en_of[term(b)].add(term(a))

    en_norm = defaultdict(set)  # normalised German term -> English terms
    de_spelling = {}  # normalised German term -> real spelling
    for t, ens in en_of.items():
        n = normalize(t)
        en_norm[n] |= ens
        if n not in de_spelling or len(ens) > len(en_of.get(de_spelling[n], ())):
            de_spelling[n] = t

    parents = defaultdict(set)
    for p, cs in children.items():
        for c in cs:
            parents[c].add(p)

    curated = parse_curated()
    out = {}
    stats = []
    for pid, cur in curated.items():
        known = {}  # normalized key -> label (curated)
        stems = {}
        for names in cur['answers']:
            for n in names:
                k = normalize(n)
                known.setdefault(k, names[0])
                stems.setdefault(stem(k), names[0])
        heads = set(cur['heads'])
        entry = {'add': [], 'alias': {}, 'heads': [], 'en': {}}

        added = {}  # key -> [label, tier, aliases]
        if pid in ROOTS:
            add_hyponyms(pid, ROOTS[pid], cur, known, stems, heads, children, parents, added, entry)

        # inflected forms as extra spellings (e.g. irregular plurals: Bäume -> Baum)
        all_labels = {**{k: v for k, v in known.items()}, **{k: v[0] for k, v in added.items()}}
        for k, lab in list(all_labels.items()):
            for f in forms.get(lab.lower(), ()):
                fk = normalize(f)
                if fk and fk not in known and fk not in added and stem(fk) != stem(k) and good_term(f):
                    if k in added:
                        added[k][2].append(fk)
                    else:
                        entry['alias'].setdefault(lab, []).append(fk)

        # English -> German, for "Meinst du …?" translation hints
        german_keys = set(known) | set(added) | heads | set(entry['heads'])
        # heads are written normalised in the DSL ("kaese"): recover the real spelling
        head_labels = {normalize(h): label(de_spelling.get(normalize(h), h)) for h in cur['head_labels']}
        for k, lab in list(all_labels.items()) + list(head_labels.items()):
            for en in en_norm.get(normalize(lab), ()):
                ek = normalize(en)
                if (len(ek) >= 3 and ek not in german_keys and ek not in entry['en'] and good_term(en)
                        and 'translation' not in ek and en.count(' ') <= 2
                        and (' ' in en or zipf_frequency(en, 'en') >= 2.5)  # words people actually type
                        and zipf_frequency(en, 'de') < zipf_frequency(en, 'en')):  # rather English than German
                    entry['en'][ek] = lab
        entry['add'] = [[v[0], v[1]] + ([v[2]] if v[2] else []) for v in sorted(added.values(), key=lambda x: x[0])]
        entry['heads'] = sorted(set(entry['heads']))
        out[pid] = entry
        stats.append((pid, len(cur['answers']), len(entry['add']), len(entry['en']), len(entry['heads'])))

    (DATA / 'generated.json').write_text(
        json.dumps({'v': 1, 'source': 'ConceptNet 5.7 + wordfreq (CC BY-SA 4.0)', 'prompts': out},
                   ensure_ascii=False, separators=(',', ':')),
        encoding='utf-8')
    tot_c = tot_a = tot_e = 0
    for pid, c, a, e, h in stats:
        tot_c += c; tot_a += a; tot_e += e
        print(f'{pid:12} curated {c:4}  +auto {a:5}  en {e:5}  subheads {h:3}')
    print(f'TOTAL curated {tot_c}  auto {tot_a}  translations {tot_e}')


if __name__ == '__main__':
    main(sys.argv[1])
