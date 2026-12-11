#!/usr/bin/env python3
r"""
Builds src/lib/data/generated.json: extends the hand-curated lexicon with open data.

Sources:
  * ConceptNet 5.7 (CC BY-SA 4.0): German hyponyms, inflected forms, German-English translations.
  * Open English WordNet 2024 (CC BY 4.0): the complete English hierarchy of things.
  * OdeNet, Open German WordNet (CC BY-SA 4.0): German words for WordNet concepts (via ILI).
  * GeoNames via the npm package all-the-cities (CC BY 4.0): German places with population.
  * German Wiktionary via wiktextract/kaikki.org (CC BY-SA 4.0): "Unterbegriffe" of German nouns.
  * OpenThesaurus (CC BY-SA 4.0): German synsets with "Oberbegriff" links.
  * Wikidata (CC0): members of the classes in scripts/wikidata-classes.json, with popularity.
  * wordfreq (CC BY-SA 4.0): word frequencies -> rarity tier.

Usage:
  # ConceptNet: German + German-English edges (~470 MB download, streamed)
  curl -s https://s3.amazonaws.com/conceptnet/downloads/2019/edges/conceptnet-assertions-5.7.0.csv.gz \
    | zcat | awk -F'\t' '($3 ~ /^\/c\/de\// && ($4 ~ /^\/c\/de\// || $4 ~ /^\/c\/en\//)) || ($3 ~ /^\/c\/en\// && $4 ~ /^\/c\/de\//) { print $2 "\t" $3 "\t" $4 }' > de.tsv
  curl -sLO https://github.com/globalwordnet/english-wordnet/releases/download/2024-edition/english-wordnet-2024.xml.gz
  git clone --depth 1 https://github.com/hdaSprachtechnologie/odenet   # odenet/odenet/wordnet/deWordNet.xml
  npm pack all-the-cities && tar xzf all-the-cities-*.tgz && python3 scripts/decode-cities.py package/cities.pbf de-cities.json
  pip install wordfreq
  python3 scripts/fetch-sources.py src   # Wiktionary, OpenThesaurus, Wikidata (~30-60 min, mostly Wikidata)
  python3 scripts/build-lexicon.py de.tsv english-wordnet-2024.xml.gz odenet/odenet/wordnet/deWordNet.xml de-cities.json \
    src/de-wiktionary.jsonl.gz src/openthesaurus.json.gz src/wikidata.json.gz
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
# (Left out where WordNet below is cleaner: sky, body, kitchen, colours, weather, myths.)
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
    'gestein': (['gestein', 'mineral', 'edelstein', 'halbedelstein', 'schmuckstein', 'erz', 'sedimentgestein', 'magmatit', 'metamorphit', 'kristall'], 2),
    'werkzeug': (['werkzeug', 'handwerkzeug', 'schneidwerkzeug', 'messwerkzeug', 'zange', 'säge', 'hammer', 'schraubendreher', 'schlüssel', 'feile', 'hobel', 'bohrer', 'meißel', 'gartengerät', 'elektrowerkzeug'], 1),
    'kleidung': (['kleidungsstück', 'kleidung', 'oberbekleidung', 'unterwäsche', 'kopfbedeckung', 'schuh', 'hose', 'jacke', 'mantel', 'hemd', 'kleid', 'rock', 'mütze', 'hut', 'tracht', 'strumpf'], 1),
    'moebel': (['möbel', 'möbelstück', 'sitzmöbel', 'schrank', 'tisch', 'stuhl', 'bett', 'sofa', 'regal', 'liegemöbel', 'sessel', 'kommode'], 1),
    'instrument': (['musikinstrument', 'instrument', 'blasinstrument', 'holzblasinstrument', 'blechblasinstrument', 'saiteninstrument', 'streichinstrument', 'zupfinstrument', 'tasteninstrument', 'schlaginstrument', 'perkussionsinstrument', 'trommel', 'flöte', 'gitarre', 'laute', 'zither', 'harfe', 'orgel'], 1),
    'beruf': (['beruf', 'handwerk', 'handwerker', 'ausbildungsberuf', 'arzt', 'lehrer', 'ingenieur', 'künstler', 'musiker', 'kaufmann', 'beamter', 'facharzt', 'techniker', 'arbeiter', 'wissenschaftler'], 1),
    'sportart': (['sportart', 'sport', 'ballsport', 'ballspiel', 'kampfsport', 'kampfkunst', 'wassersport', 'wintersport', 'mannschaftssport', 'leichtathletik', 'radsport', 'motorsport', 'reitsport', 'turnen', 'schwimmen'], 1),
    'fluss': (['fluss', 'strom', 'nebenfluss'], 1),
    'tanz': (['tanz', 'gesellschaftstanz', 'volkstanz', 'standardtanz', 'lateinamerikanischer_tanz', 'paartanz', 'modetanz', 'reigen', 'rundtanz'], 1),
    'spiel': (['brettspiel', 'kartenspiel', 'gesellschaftsspiel', 'würfelspiel', 'denkspiel', 'strategiespiel', 'glücksspiel', 'legespiel', 'kinderspiel', 'partyspiel'], 1),
    'fahrzeug': (['fahrzeug', 'verkehrsmittel', 'kraftfahrzeug', 'auto', 'schiff', 'boot', 'flugzeug', 'luftfahrzeug', 'wasserfahrzeug', 'schienenfahrzeug', 'zug', 'nutzfahrzeug', 'zweirad', 'fahrrad', 'motorrad', 'wagen', 'kutsche', 'schlitten', 'baumaschine'], 1),
}

# Obvious figurative / off-topic hyponyms seen in the data.
BLOCK = {
    'brot': {'gnadenbrot', 'backware', 'brotkrume', 'brotrinde', 'brotkanten', 'abendbrot', 'pausenbrot', 'butterbrot', 'schulbrot', 'aufstrichbrot', 'frühstücksbrot', 'stulle', 'bemme', 'schnitte', 'brotzeit', 'leib', 'laib', 'kanten', 'knust', 'scherzl', 'ranft', 'brotlaib', 'johannisbrot', 'hasenbrot', 'fettbrot'},
    'maerchen': {'defekthexe', 'trennhexe', 'putzfee', 'traummann', 'kuechenfee', 'gluecksfee', 'zahnfee'},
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
        for p in sorted(level):
            for c in sorted(children.get(p, ())):
                if c in accepted or c in root_terms or c in ancestors or c in block or not good_term(c):
                    continue
                k = normalize(c)
                if not k or k in heads or k in known or stem(k) in stems:
                    continue
                z = zipf_frequency(c, 'de')
                comp = compound_of(k, vocab)
                if z >= 4.0 and not comp:
                    continue  # common word, not curated: almost always another meaning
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


# ---------------------------------------------------------------------------
# WordNet: the English hierarchy (Open English WordNet) is far more complete than
# anything German and openly licensed. Its synsets are linked through the
# Interlingual Index (ILI) to the Open German WordNet (OdeNet), and through
# ConceptNet translations to German words. If there is no German word at all,
# the English one counts ("Brownie").
# ---------------------------------------------------------------------------

# prompt -> [(English lemma, lexfile)] whose hyponyms (all levels) are answers;
# ('id', synset) picks one meaning of an ambiguous word (ids of OEWN 2024)
WN_ROOTS = {
    'brot': [('bread', 'noun.food'), ('bun', 'noun.food'), ('flatbread', 'noun.food')],
    'fruehstueck': [('baked goods', 'noun.food'), ('bread', 'noun.food'), ('pastry', 'noun.food'), ('bun', 'noun.food')],
    'gemuese': [('vegetable', 'noun.food'), ('vegetable', 'noun.plant'), ('legume', 'noun.food'), ('root vegetable', 'noun.food')],
    'obst': [('edible fruit', 'noun.food'), ('edible fruit', 'noun.plant'), ('berry', 'noun.food'), ('citrus', 'noun.food'), ('drupe', 'noun.plant')],
    'kaese': [('cheese', 'noun.food')],
    'getraenk': [('beverage', 'noun.food'), ('alcohol', 'noun.food'), ('drinking water', 'noun.food')],
    'gewuerz': [('flavorer', 'noun.food'), ('herb', 'noun.food'), ('spice', 'noun.food')],
    'suesses': [('sweet', 'noun.food'), ('candy', 'noun.food'), ('id', 'oewn-07617570-n'), ('cookie', 'noun.food')],
    'saeugetier': [('mammal', 'noun.animal')],
    'vogel': [('bird', 'noun.animal')],
    'meerestier': [('saltwater fish', 'noun.animal'), ('cetacean', 'noun.animal'), ('pinniped', 'noun.animal'),
                   ('shark', 'noun.animal'), ('ray', 'noun.animal'), ('crustacean', 'noun.animal'),
                   ('cephalopod', 'noun.animal'), ('echinoderm', 'noun.animal'), ('coelenterate', 'noun.animal'),
                   ('bivalve', 'noun.animal'), ('sea turtle', 'noun.animal'), ('sponge', 'noun.animal'),
                   ('id', 'oewn-01459397-n'), ('sea snake', 'noun.animal'), ('marine mammal', 'noun.animal')],
    'insekt': [('insect', 'noun.animal')],
    'hunderasse': [('dog', 'noun.animal')],
    'baum': [('tree', 'noun.plant')],
    'blume': [('id', 'oewn-11690372-n'), ('bulbous plant', 'noun.plant'), ('orchid', 'noun.plant')],
    'wetter': [('atmospheric phenomenon', 'noun.phenomenon'), ('weather', 'noun.phenomenon'),
               ('precipitation', 'noun.phenomenon'), ('wind', 'noun.phenomenon')],
    'gestein': [('rock', 'noun.substance'), ('rock', 'noun.object'), ('mineral', 'noun.substance'),
                ('id', 'oewn-03601980-n'), ('id', 'oewn-14723913-n'), ('id', 'oewn-14907357-n')],
    'werkzeug': [('tool', 'noun.artifact'), ('hand tool', 'noun.artifact'), ('power tool', 'noun.artifact')],
    'kueche': [('kitchen utensil', 'noun.artifact'), ('kitchen appliance', 'noun.artifact'), ('cookware', 'noun.artifact'),
               ('tableware', 'noun.artifact'), ('id', 'oewn-03158041-n'), ('crockery', 'noun.artifact'),
               ('id', 'oewn-03996832-n'), ('id', 'oewn-03886228-n'), ('id', 'oewn-03886020-n'), ('home appliance', 'noun.artifact')],
    'kleidung': [('clothing', 'noun.artifact'), ('footwear', 'noun.artifact'), ('headdress', 'noun.artifact'),
                 ('garment', 'noun.artifact')],
    'moebel': [('furniture', 'noun.artifact'), ('id', 'oewn-04169042-n')],
    'instrument': [('musical instrument', 'noun.artifact')],
    'beruf': [('id', 'oewn-10499838-n'), ('skilled worker', 'noun.person'), ('id', 'oewn-09655706-n'),
              ('craftsman', 'noun.person'), ('health professional', 'noun.person'), ('scientist', 'noun.person'),
              ('artist', 'noun.person'), ('performer', 'noun.person'), ('serviceman', 'noun.person'),
              ('id', 'oewn-10392072-n'), ('id', 'oewn-10391775-n'), ('merchant', 'noun.person')],
    'sportart': [('sport', 'noun.act'), ('athletic game', 'noun.act'), ('contact sport', 'noun.act')],
    'fluss': [('river', 'noun.object')],
    'maerchen': [('imaginary being', 'noun.person'), ('mythical being', 'noun.person'),
                 ('deity', 'noun.person'), ('mythical monster', 'noun.animal'), ('id', 'oewn-09563541-n')],
    'tanz': [('dance', 'noun.act'), ('social dancing', 'noun.act'), ('folk dancing', 'noun.act'),
             ('ballroom dancing', 'noun.act')],
    'spiel': [('board game', 'noun.act'), ('card game', 'noun.act'), ('parlor game', 'noun.act'),
              ('game of chance', 'noun.act'), ('board game', 'noun.artifact')],
    'himmel': [('celestial body', 'noun.object'), ('constellation', 'noun.object'), ('constellation', 'noun.group'),
               ('id', 'oewn-09467004-n'), ('planet', 'noun.object'), ('galaxy', 'noun.object'), ('nebula', 'noun.object'),
               ('spacecraft', 'noun.artifact'), ('satellite', 'noun.object'), ('satellite', 'noun.artifact')],
    'koerper': [('body part', 'noun.body'), ('organ', 'noun.body'), ('bone', 'noun.body'), ('muscle', 'noun.body'),
                ('gland', 'noun.body'), ('external body part', 'noun.body')],
    'farbe': [('chromatic color', 'noun.attribute'), ('achromatic color', 'noun.attribute'), ('id', 'oewn-04963771-n')],
    'fahrzeug': [('vehicle', 'noun.artifact'), ('craft', 'noun.artifact'), ('ship', 'noun.artifact'),
                 ('id', 'oewn-02861626-n'), ('conveyance', 'noun.artifact')],
}


# instances (named things) only where the prompt asks for names
WN_INSTANCES = {'fluss', 'himmel', 'maerchen'}
BINOMIAL = re.compile(r'^[A-Z][a-z]+( [a-z]+){1,2}$')  # "Melursus ursinus": Latin, nobody types that


class WordNets:
    def __init__(self, oewn_path, odenet_path):
        import gzip
        import xml.etree.ElementTree as ET
        # --- English
        self.lemma_syn = defaultdict(list)   # lemma -> noun synsets
        self.members = defaultdict(list)     # synset -> lemmas
        self.hypo = defaultdict(list)        # synset -> hyponyms
        self.inst = defaultdict(list)        # synset -> instances (named things)
        self.lexfile = {}
        self.ili = {}
        opener = gzip.open if oewn_path.endswith('.gz') else open
        with opener(oewn_path, 'rb') as fh:
            cur_lemma = None
            for ev, el in ET.iterparse(fh, events=('start', 'end')):
                tag = el.tag
                if ev == 'start':
                    if tag == 'Lemma':
                        cur_lemma = (el.get('writtenForm'), el.get('partOfSpeech'))
                    elif tag == 'Sense' and cur_lemma and cur_lemma[1] == 'n':
                        self.lemma_syn[cur_lemma[0].lower()].append(el.get('synset'))
                        self.members[el.get('synset')].append(cur_lemma[0])
                    continue
                if tag == 'Synset':
                    sid = el.get('id')
                    if sid.endswith('-n'):
                        self.lexfile[sid] = el.get('lexfile')
                        if el.get('ili'):
                            self.ili[sid] = el.get('ili')
                        for r in el.findall('SynsetRelation'):
                            if r.get('relType') == 'hyponym':
                                self.hypo[sid].append(r.get('target'))
                            elif r.get('relType') == 'instance_hyponym':
                                self.inst[sid].append(r.get('target'))
                    el.clear()
                elif tag == 'LexicalEntry':
                    cur_lemma = None
                    el.clear()
        # --- German (OdeNet)
        self.de_by_ili = defaultdict(list)    # ili -> German lemmas
        self.de_senses = defaultdict(int)     # German lemma -> number of noun synsets
        de_syn_lemmas = defaultdict(list)
        de_syn_ili = {}
        for ev, el in ET.iterparse(odenet_path, events=('end',)):
            if el.tag == 'LexicalEntry':
                lem = el.find('Lemma')
                if lem is not None and lem.get('partOfSpeech') == 'n':
                    w = lem.get('writtenForm')
                    for sn in el.findall('Sense'):
                        de_syn_lemmas[sn.get('synset')].append(w)
                        self.de_senses[w] += 1
                el.clear()
            elif el.tag == 'Synset':
                if el.get('ili'):
                    de_syn_ili[el.get('id')] = el.get('ili')
                el.clear()
        for syn, lems in de_syn_lemmas.items():
            if syn in de_syn_ili:
                self.de_by_ili[de_syn_ili[syn]].extend(lems)

    def closure(self, roots, instances=False):
        start = []
        for lemma, lexfile in roots:
            if lemma == 'id':  # one specific meaning of an ambiguous word
                start.append(lexfile)
            else:
                start += [s for s in self.lemma_syn.get(lemma, ()) if self.lexfile.get(s) == lexfile]
        seen = set(start)
        todo = list(start)
        while todo:
            s = todo.pop()
            for c in self.hypo.get(s, []) + (self.inst.get(s, []) if instances else []):
                if c not in seen:
                    seen.add(c)
                    todo.append(c)
        return set(start), seen

    def sense_share(self, lemma, synsets):
        """How much of an English word's meaning lies inside the prompt's domain."""
        senses = self.lemma_syn.get(lemma.lower(), ())
        return sum(1 for s in senses if s in synsets) / len(senses) if senses else 0.0


def add_wordnet(pid, wn, de_of_en, known, stems, heads, added, entry, en_extra, english_only):
    roots, syns = wn.closure(WN_ROOTS[pid], pid in WN_INSTANCES)
    block = BLOCK.get(pid, set()) | GENERIC_BLOCK
    vocab = {k for k in set(known) | heads if len(k) >= 3}
    taken = set(known) | heads | set(added)

    def take_de(t, english):
        if not good_term(t) or t[0].islower() and ' ' not in t:
            return None  # German nouns are capitalised; lowercase = adjective/verb noise
        k = normalize(t)
        if not k or k in block or k in heads:
            return None
        if k in known or stem(k) in stems:
            return known.get(k) or stems.get(stem(k))
        if k in added:
            return added[k][0]
        z = zipf_frequency(t, 'de')
        if z >= 4.0 and not compound_of(k, vocab):
            return None
        tier = tier_from_zipf(z)
        if ' ' in t:
            tier = max(tier, 3)
        added[k] = [t if t[0].isupper() else label(t), tier, []]
        taken.add(k)
        return added[k][0]

    for s in sorted(syns):
        if s in roots:
            continue
        english = [m for m in wn.members.get(s, ())
                   if wn.sense_share(m, syns) >= 0.5 and not (BINOMIAL.match(m) and zipf_frequency(m, 'en') < 2)]
        german = []
        # a) OdeNet lemmas of the same concept; ambiguous German words need a second opinion
        for t in wn.de_by_ili.get(wn.ili.get(s), ()):
            agree = any(t in de_of_en.get(e.lower(), ()) for e in english)
            if wn.de_senses[t] <= 1 or agree or compound_of(normalize(t), vocab):
                german.append(t)
        # b) ConceptNet / Wiktionary translations of the English words
        for e in english:
            for t in sorted(de_of_en.get(e.lower(), ())):
                if zipf_frequency(t, 'de') < 4.5 or compound_of(normalize(t), vocab):
                    german.append(t)
        labels = [lab for lab in (take_de(t, english) for t in dict.fromkeys(german)) if lab]
        if labels:
            for e in english:
                ek = normalize(e)
                if ek and ek not in taken and ek not in en_extra and good_term(e):
                    en_extra[ek] = labels[0]
            continue
        # c) no German word at all: the English one counts
        for e in english:
            ek = normalize(e)
            if not ek or ek in taken or ek in block or not good_term(e) or len(ek) < 3:
                continue
            z = zipf_frequency(e, 'de')
            tier = tier_from_zipf(z) if z > 0 else 4
            if ' ' in e:
                tier = max(tier, 3)
            added[ek] = [e[0].upper() + e[1:], tier, []]
            english_only.add(ek)
            taken.add(ek)


def add_cities(path, known, stems, heads, added, english_names):
    """All German places from GeoNames (population >= 1000): bigger = more common."""
    for c in json.load(open(path, encoding='utf-8')):
        if c.get('fc') == 'PPLX':
            continue  # city districts
        name = c['name']
        k = normalize(name)
        if not k or k in known or k in heads or k in added or stem(k) in stems:
            continue
        if k in english_names:
            continue  # "Munich": the German name is already there
        pop = c.get('pop', 0)
        tier = 1 if pop >= 500_000 else 2 if pop >= 100_000 else 3 if pop >= 20_000 else 4
        added[k] = [name, tier, []]


# ----------------------------------------------- German Wiktionary, OpenThesaurus, Wikidata

# German root words per prompt: their "Unterbegriffe" (Wiktionary) and hyponym synsets
# (OpenThesaurus) count. Ambiguous roots ("Gericht": dish / court) are resolved
# automatically: only senses whose sub-terms overlap the curated answers are followed.
DE_ROOTS = {
    'brot': ['Brot', 'Brotsorte', 'Weißbrot', 'Vollkornbrot', 'Fladenbrot'],
    'fruehstueck': ['Gebäck', 'Backware', 'Brötchen', 'Kleingebäck', 'Feingebäck', 'Kuchen', 'Hefegebäck'],
    'gemuese': ['Gemüse', 'Kohl', 'Salat', 'Hülsenfrucht', 'Wurzelgemüse', 'Blattgemüse', 'Kürbis', 'Zwiebel'],
    'obst': ['Obst', 'Frucht', 'Beere', 'Zitrusfrucht', 'Steinobst', 'Kernobst', 'Südfrucht', 'Apfel', 'Birne'],
    'kaese': ['Käse', 'Käsesorte', 'Hartkäse', 'Weichkäse', 'Frischkäse', 'Schnittkäse'],
    'getraenk': ['Getränk', 'Cocktail', 'Bier', 'Wein', 'Spirituose', 'Schnaps', 'Likör', 'Saft', 'Tee', 'Limonade', 'Heißgetränk', 'Erfrischungsgetränk', 'Mischgetränk', 'Kaffeegetränk', 'Weinsorte', 'Rebsorte', 'Biersorte', 'Aperitif', 'Longdrink', 'Branntwein', 'Brand', 'Whisky', 'Schaumwein', 'Bitter', 'Kräuterlikör', 'Mixgetränk', 'Kaltgetränk', 'Milchgetränk'],
    'gewuerz': ['Gewürz', 'Küchenkraut', 'Kraut', 'Gewürzmischung', 'Würzmittel'],
    'suesses': ['Süßigkeit', 'Süßware', 'Bonbon', 'Praline', 'Schokolade', 'Konfekt', 'Lutscher', 'Gummibonbon', 'Fruchtgummi', 'Lakritz', 'Keks', 'Plätzchen', 'Weihnachtsgebäck', 'Dessert', 'Nachtisch', 'Süßspeise', 'Eis', 'Speiseeis', 'Torte', 'Konditorware'],
    'gericht': ['Gericht', 'Speise', 'Suppe', 'Eintopf', 'Auflauf', 'Hauptgericht', 'Nachspeise', 'Mehlspeise', 'Wurst', 'Knödel', 'Fischgericht', 'Fleischgericht', 'Hering', 'Hackfleisch', 'Kartoffelgericht', 'Nudelgericht', 'Eiergericht', 'Hausmannskost', 'Imbiss', 'Salat', 'Pfannkuchen', 'Klops'],
    'saeugetier': ['Säugetier', 'Raubtier', 'Nagetier', 'Huftier', 'Paarhufer', 'Unpaarhufer', 'Affe', 'Menschenaffe', 'Wal', 'Robbe', 'Fledermaus', 'Beuteltier', 'Katze', 'Hund', 'Bär', 'Marder', 'Hirsch', 'Antilope', 'Rind', 'Schaf', 'Ziege', 'Pferd', 'Maus', 'Ratte'],
    'vogel': ['Vogel', 'Singvogel', 'Greifvogel', 'Raubvogel', 'Wasservogel', 'Watvogel', 'Seevogel', 'Eule', 'Papagei', 'Specht', 'Taube', 'Ente', 'Gans', 'Huhn', 'Möwe', 'Reiher', 'Falke', 'Adler', 'Fink', 'Meise', 'Drossel'],
    'meerestier': ['Meerestier', 'Fisch', 'Meeresfisch', 'Hai', 'Rochen', 'Wal', 'Delfin', 'Robbe', 'Krebs', 'Krebstier', 'Muschel', 'Schnecke', 'Tintenfisch', 'Qualle', 'Koralle', 'Seestern', 'Plattfisch', 'Krabbe', 'Garnele'],
    'insekt': ['Insekt', 'Käfer', 'Schmetterling', 'Falter', 'Nachtfalter', 'Fliege', 'Mücke', 'Biene', 'Wespe', 'Hummel', 'Ameise', 'Heuschrecke', 'Libelle', 'Wanze', 'Laus', 'Zikade', 'Schabe', 'Motte'],
    'hunderasse': ['Hunderasse', 'Jagdhund', 'Hütehund', 'Terrier', 'Schäferhund', 'Windhund', 'Spitz', 'Pudel', 'Dackel', 'Schnauzer', 'Pinscher', 'Spaniel', 'Retriever', 'Bracke', 'Molosser'],
    'baum': ['Baum', 'Laubbaum', 'Nadelbaum', 'Obstbaum', 'Eiche', 'Kiefer', 'Ahorn', 'Palme', 'Tanne', 'Fichte', 'Linde', 'Pappel', 'Weide', 'Birke', 'Buche', 'Ulme', 'Esche', 'Zeder', 'Zypresse'],
    'blume': ['Blume', 'Zierpflanze', 'Schnittblume', 'Frühblüher', 'Rose', 'Lilie', 'Tulpe', 'Orchidee', 'Nelke', 'Veilchen', 'Primel', 'Glockenblume', 'Aster', 'Dahlie', 'Iris', 'Narzisse', 'Mohn'],
    'wetter': ['Wetterphänomen', 'Wetter', 'Niederschlag', 'Wind', 'Sturm', 'Wolke', 'Regen', 'Schnee', 'Nebel', 'Gewitter', 'Unwetter', 'Wirbelsturm', 'Hagel', 'Frost', 'Hitze'],
    'gestein': ['Gestein', 'Mineral', 'Edelstein', 'Halbedelstein', 'Schmuckstein', 'Erz', 'Sedimentgestein', 'Magmatit', 'Metamorphit', 'Kristall', 'Quarz', 'Granit', 'Kalkstein', 'Sandstein'],
    'werkzeug': ['Werkzeug', 'Handwerkzeug', 'Elektrowerkzeug', 'Hammer', 'Säge', 'Zange', 'Schraubendreher', 'Schraubenschlüssel', 'Bohrer', 'Feile', 'Meißel', 'Beil', 'Axt', 'Messer', 'Hobel', 'Messwerkzeug', 'Gartengerät', 'Gartenwerkzeug'],
    'kueche': ['Küchengerät', 'Küchenutensil', 'Küchenmaschine', 'Geschirr', 'Besteck', 'Topf', 'Pfanne', 'Küchenmesser', 'Schüssel', 'Kochgeschirr', 'Backform', 'Löffel', 'Gabel', 'Teller', 'Tasse', 'Glas', 'Kanne', 'Sieb', 'Reibe'],
    'kleidung': ['Kleidung', 'Kleidungsstück', 'Oberbekleidung', 'Unterwäsche', 'Hose', 'Hemd', 'Bluse', 'Rock', 'Kleid', 'Mantel', 'Jacke', 'Pullover', 'Schuh', 'Stiefel', 'Kopfbedeckung', 'Hut', 'Mütze', 'Strumpf', 'Socke', 'Handschuh', 'Schal', 'Tracht', 'Uniform', 'Anzug', 'Badebekleidung'],
    'moebel': ['Möbel', 'Möbelstück', 'Sitzmöbel', 'Stuhl', 'Sessel', 'Sofa', 'Tisch', 'Schrank', 'Bett', 'Regal', 'Kommode', 'Bank', 'Hocker', 'Liege', 'Gartenmöbel', 'Büromöbel'],
    'instrument': ['Musikinstrument', 'Instrument', 'Saiteninstrument', 'Streichinstrument', 'Zupfinstrument', 'Blasinstrument', 'Holzblasinstrument', 'Blechblasinstrument', 'Schlaginstrument', 'Tasteninstrument', 'Trommel', 'Gitarre', 'Flöte', 'Horn', 'Laute', 'Zither', 'Orgel', 'Harfe'],
    'beruf': ['Beruf', 'Handwerker', 'Handwerksberuf', 'Lehrberuf', 'Arzt', 'Facharzt', 'Ingenieur', 'Lehrer', 'Künstler', 'Musiker', 'Wissenschaftler', 'Kaufmann', 'Techniker', 'Beamter', 'Fahrer', 'Händler', 'Arbeiter', 'Pfleger'],
    'sportart': ['Sportart', 'Sport', 'Ballsport', 'Ballspiel', 'Wassersport', 'Kampfsport', 'Kampfkunst', 'Wintersport', 'Leichtathletik', 'Motorsport', 'Radsport', 'Turnen', 'Schwimmen', 'Rückschlagspiel', 'Mannschaftssport', 'Extremsport', 'Trendsportart', 'Reitsport', 'Schießsport'],
    'fluss': ['Fluss', 'Strom', 'Nebenfluss'],
    'maerchen': ['Fabelwesen', 'Märchenfigur', 'Sagengestalt', 'Mischwesen', 'Drache', 'Zwerg', 'Riese', 'Hexe', 'Fee', 'Kobold', 'Elfe', 'Dämon', 'Gottheit', 'Nymphe', 'Ungeheuer', 'Monster'],
    'tanz': ['Tanz', 'Gesellschaftstanz', 'Volkstanz', 'Standardtanz', 'Lateinamerikanischer Tanz', 'Paartanz', 'Hoftanz', 'Modetanz', 'Reigen'],
    'spiel': ['Brettspiel', 'Kartenspiel', 'Gesellschaftsspiel', 'Würfelspiel', 'Glücksspiel', 'Strategiespiel', 'Legespiel', 'Partyspiel', 'Kinderspiel', 'Geschicklichkeitsspiel', 'Ratespiel', 'Denkspiel', 'Spiel'],
    'himmel': ['Himmelskörper', 'Planet', 'Zwergplanet', 'Stern', 'Sternbild', 'Komet', 'Mond', 'Galaxie', 'Nebel', 'Asteroid', 'Meteor', 'Himmelserscheinung'],
    'koerper': ['Körperteil', 'Organ', 'Knochen', 'Muskel', 'Drüse', 'Gelenk', 'Sinnesorgan', 'Gliedmaße', 'Blutgefäß', 'Nerv', 'Zahn', 'Finger', 'Gehirn', 'Darm', 'Haut'],
    'farbe': ['Farbe', 'Farbton', 'Rot', 'Blau', 'Grün', 'Gelb', 'Braun', 'Grau', 'Violett', 'Orange', 'Rosa', 'Weiß', 'Schwarz', 'Pastellfarbe'],
    'fahrzeug': ['Fahrzeug', 'Kraftfahrzeug', 'Auto', 'Personenkraftwagen', 'Lastkraftwagen', 'Nutzfahrzeug', 'Wasserfahrzeug', 'Schiff', 'Boot', 'Luftfahrzeug', 'Flugzeug', 'Hubschrauber', 'Schienenfahrzeug', 'Zug', 'Straßenbahn', 'Fahrrad', 'Motorrad', 'Kutsche', 'Wagen', 'Bus', 'Raumfahrzeug', 'Militärfahrzeug', 'Einsatzfahrzeug', 'Baumaschine'],
    'land': [],
    'stadt': [],
    'element': [],
}
# Never offered, whatever a source says (slurs and the like).
OFFENSIVE = {'negerkuss', 'mohrenkopf', 'negerbrot', 'zigeunerschnitzel', 'zigeunersosse', 'zigeunersauce',
             'zigeunerspiess', 'mohrenkuss', 'mohr', 'neger', 'zigeuner', 'eskimo', 'eskimokuss', 'kaffer',
             'hottentotte', 'judensau', 'nafri', 'kanake', 'schlitzauge', 'bimbo', 'krueppel', 'spast', 'mongo'}
OT_BAD_LEVELS = {'vulgär', 'derb'}
OT_DEPTH = {'himmel': 1}  # constellations share synsets with animals ("Steinbock")
SENSE_NUM = re.compile(r'(\d+)')


def senses(si):
    """'1, 2' / '1–3' / '2a' -> {'1', '2', '3'}; None -> {'?'}"""
    if not si:
        return {'?'}
    out = set()
    for part in re.split(r'[,;]', str(si)):
        nums = [int(n) for n in SENSE_NUM.findall(part)]
        if len(nums) == 2 and re.search(r'[–-]', part):
            out.update(str(n) for n in range(nums[0], nums[1] + 1))
        elif nums:
            out.add(str(nums[0]))
    return out or {'?'}


class Wiktionary:
    """German Wiktionary entries; homographs ("Export": trade / Exportbier) stay separate."""

    def __init__(self, path):
        import gzip
        self.recs = defaultdict(list)  # word -> [{'hypo': {sense: children}, 'hyper': {parent: senses}, 'n': senses}]
        for line in gzip.open(path, 'rt', encoding='utf-8'):
            e = json.loads(line)
            hypo, hyper = defaultdict(set), defaultdict(set)
            for h in e['hypo']:
                c, si = (h, None) if isinstance(h, str) else h
                for sn in senses(si):
                    hypo[sn].add(c)
            for h in e['hyper']:
                p, si = (h, None) if isinstance(h, str) else h
                hyper[p] |= senses(si)
            self.recs[e['w']].append({'hypo': hypo, 'hyper': hyper, 'n': max(1, len(e.get('si') or ()))})

    def groups(self, w, parent, target):
        """(children) groups of w whose meaning belongs to the prompt."""
        recs = self.recs.get(w, ())
        if len(recs) == 1 and recs[0]['n'] <= 1:
            r = recs[0]
            kids = list(r['hypo'].values())
            if parent is None or parent in r['hyper']:
                return kids
            # unambiguous, but is it the meaning we came for? ("Altar" the constellation vs. the church altar)
            if not r['hyper'] and (normalize(w).endswith(normalize(parent)[-4:])
                                   or any({normalize(x) for x in cs} & target for cs in kids)):
                return kids
            return []
        if parent is not None:
            # deeper down only senses that name their parent as "Oberbegriff"
            out = []
            for r in recs:
                ok = r['hyper'].get(parent, set())
                if r['n'] <= 1 and parent in r['hyper']:
                    ok = set(r['hypo'])
                out += [cs for sn, cs in r['hypo'].items() if sn in ok and sn != '?' or (r['n'] <= 1 and parent in r['hyper'])]
            return out
        cand = [cs for r in recs for sn, cs in r['hypo'].items() if sn != '?' or r['n'] <= 1]
        fit = [len({normalize(x) for x in cs} & target) for cs in cand]
        ok = [cs for cs, n in zip(cand, fit) if n >= 2]
        if not ok and fit and max(fit) >= 1:
            ok = [cand[fit.index(max(fit))]]
        return ok

    def closure(self, roots, target, depth=4):
        """Hyponyms of the roots, following only senses that fit the prompt."""
        target = frozenset(target)
        out, seen = [], set()
        front = [(r, None) for r in roots]
        for d in range(depth):
            nxt = []
            for w, parent in front:
                for cs in self.groups(w, parent, target):
                    for c in sorted(cs):
                        if c in seen or c in roots:
                            continue
                        seen.add(c)
                        out.append(c)
                        nxt.append((c, w))
            front = nxt
        return out


class OpenThesaurus:
    def __init__(self, path):
        import gzip
        raw = json.load(gzip.open(path, 'rt', encoding='utf-8'))
        rows = lambda t: [dict(zip(raw[t]['cols'], r)) for r in raw[t]['rows']]
        visible = {s['id'] for s in rows('synset') if s['is_visible']}
        levels = {l['id']: l['level_name'] for l in rows('term_level')}
        self.synsets_of = defaultdict(set)
        self.words = defaultdict(list)
        for t in rows('term'):
            if t['synset_id'] in visible and levels.get(t['level_id']) not in OT_BAD_LEVELS:
                self.synsets_of[t['word']].add(t['synset_id'])
                self.words[t['synset_id']].append(t['word'])
        kinds = {l['id']: l['link_name'] for l in rows('link_type')}
        self.down = defaultdict(set)
        for l in rows('synset_link'):
            if kinds.get(l['link_type_id']) == 'Oberbegriff':
                self.down[l['target_synset_id']].add(l['synset_id'])

    def below(self, sid, depth=2):
        seen, front = set(), {sid}
        for _ in range(depth):
            nxt = set()
            for s in front:
                for c in self.down[s]:
                    if c not in seen:
                        seen.add(c)
                        nxt.add(c)
            front = nxt
        return seen

    def closure(self, roots, target, depth=2):
        out = []
        for r in roots:
            cands = sorted(self.synsets_of.get(r, ()))
            for sid in cands:
                sub = self.below(sid, depth)
                ws = [w for s in sorted(sub) for w in self.words[s]]
                fit = len({normalize(w) for w in ws} & target)
                if fit >= 2 or (len(cands) == 1 and fit >= 1):
                    out.extend(ws)
        return list(dict.fromkeys(out))


def links_tier(n: int) -> int:
    return 1 if n >= 120 else 2 if n >= 50 else 3 if n >= 15 else 4


def add_open_de(pid, wk, ot, wd, known, stems, heads, added, en_extra, counts):
    """Wiktionary + OpenThesaurus + Wikidata members of the prompt's category."""
    block = BLOCK.get(pid, set()) | GENERIC_BLOCK | OFFENSIVE
    vocab = {k for k in set(known) | heads if len(k) >= 3}
    target = set(known) | heads

    def take(t, tier=None, strict=True):
        t = t.strip()
        if pid == 'farbe' and t[:1].islower() and ' ' not in t:
            t = t[:1].upper() + t[1:]
        if not good_term(t) or (t[0].islower() and ' ' not in t) or BINOMIAL.match(t):
            return None
        k = normalize(t)
        if not k or len(k) < 3 or k in block or k in heads or any(o in k for o in OFFENSIVE if len(o) >= 5):
            return None
        if k in known or stem(k) in stems or k in added:
            return None
        z = zipf_frequency(t, 'de')
        if strict and z >= 4.0 and not compound_of(k, vocab):
            return None  # common word from a loose relation: more likely noise than an answer
        if tier is None:
            tier = tier_from_zipf(z)
        if ' ' in t:
            tier = max(tier, 3)
        added[k] = [t, tier, []]
        target.add(k)
        return k

    roots = DE_ROOTS.get(pid, [])
    if wk and roots:
        counts['wiktionary'] += sum(1 for t in wk.closure(roots, target) if take(t))
    if ot and roots:
        counts['openthesaurus'] += sum(1 for t in ot.closure(roots, target, OT_DEPTH.get(pid, 2)) if take(t))
    for qid, it in sorted((wd or {}).get(pid, {}).items()):
        if qid.startswith('_'):
            continue
        lab = it['label']
        if 'taxon' in it:
            if not it['dewiki'] or normalize(lab) == normalize(it['taxon']) or BINOMIAL.match(lab):
                continue
        elif not it['dewiki'] and it['links'] < 3:
            continue
        z = zipf_frequency(lab, 'de')
        # word frequency and Wikipedia prominence together ("Adler" is common, the cheese is not)
        tier = (tier_from_zipf(z) + links_tier(it['links']) + 1) // 2 if z > 0 else links_tier(it['links'])
        k = take(lab, tier, strict=False)
        if not k:
            continue
        counts['wikidata'] += 1
        for a in it.get('alias', [])[:6]:
            ak = normalize(a)
            if (good_term(a) and ak and len(ak) >= 4 and ak not in known and ak not in added and ak not in heads
                    and ak not in block and ak not in added[k][2] and not BINOMIAL.match(a)):
                added[k][2].append(ak)


def main(tsv: str, oewn: str = None, odenet: str = None, cities: str = None, wiktionary: str = None,
         openthesaurus: str = None, wikidata: str = None):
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

    de_of_en = defaultdict(set)  # English term -> German terms
    for t, ens in en_of.items():
        for e in ens:
            de_of_en[e.lower()].add(t)
    english_names = {normalize(e) for e in de_of_en} - set(de_spelling)
    wn = WordNets(oewn, odenet) if oewn and odenet else None
    wk = Wiktionary(wiktionary) if wiktionary else None
    ot = OpenThesaurus(openthesaurus) if openthesaurus else None
    wd = None
    if wikidata:
        import gzip
        wd = json.load(gzip.open(wikidata, 'rt', encoding='utf-8'))['members']
        cfg = json.loads((ROOT / 'scripts' / 'wikidata-classes.json').read_text(encoding='utf-8'))
        wd = {pid: v for pid, v in wd.items() if pid in cfg}  # classes dropped from the config stay out
    counts = defaultdict(int)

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
        en_extra = {}
        english_only = set()
        if pid in ROOTS:
            add_hyponyms(pid, ROOTS[pid], cur, known, stems, heads, children, parents, added, entry)
        if wn and pid in WN_ROOTS:
            add_wordnet(pid, wn, de_of_en, known, stems, heads, added, entry, en_extra, english_only)
        if cities and pid == 'stadt':
            add_cities(cities, known, stems, heads, added, english_names)
        if wk or ot or wd:
            add_open_de(pid, wk, ot, wd, known, stems, heads, added, en_extra, counts)

        # inflected forms as extra spellings (e.g. irregular plurals: Bäume -> Baum)
        all_labels = {**{k: v for k, v in known.items()}, **{k: v[0] for k, v in added.items()}}
        for k, lab in list(all_labels.items()):
            for f in sorted(forms.get(lab.lower(), ())):
                fk = normalize(f)
                if fk and fk not in known and fk not in added and stem(fk) != stem(k) and good_term(f):
                    if k in added:
                        added[k][2].append(fk)
                    else:
                        entry['alias'].setdefault(lab, []).append(fk)

        # English -> German, for "Meinst du …?" translation hints
        german_keys = set(known) | (set(added) - english_only) | heads | set(entry['heads'])
        # heads are written normalised in the DSL ("kaese"): recover the real spelling
        head_labels = {normalize(h): label(de_spelling.get(normalize(h), h)) for h in cur['head_labels']}
        for k, lab in list(all_labels.items()) + list(head_labels.items()):
            for en in sorted(en_norm.get(normalize(lab), ())):
                ek = normalize(en)
                if (len(ek) >= 3 and ek not in german_keys and ek not in entry['en'] and good_term(en)
                        and 'translation' not in ek and en.count(' ') <= 2
                        and (' ' in en or zipf_frequency(en, 'en') >= 2.5)  # words people actually type
                        and zipf_frequency(en, 'de') < zipf_frequency(en, 'en')):  # rather English than German
                    entry['en'][ek] = lab
        for ek, lab in en_extra.items():
            if ek not in german_keys and ek not in entry['en']:
                entry['en'][ek] = lab
        # an English word with a German counterpart is matched through the translation
        # ("tractor" -> Traktor), not as a separate English-only answer
        for ek in english_only:
            if ek in added:
                if ek in entry['en'] or ek in en_extra:
                    del added[ek]
        entry['add'] = [[v[0], v[1]] + ([v[2]] if v[2] else []) for v in sorted(added.values(), key=lambda x: x[0])]
        entry['heads'] = sorted(set(entry['heads']))
        out[pid] = entry
        stats.append((pid, len(cur['answers']), len(entry['add']), len(entry['en']), len(entry['heads'])))

    (DATA / 'generated.json').write_text(
        json.dumps({'v': 1, 'source': 'ConceptNet 5.7, wordfreq, Open English WordNet, OdeNet, Wiktionary, OpenThesaurus, Wikidata, GeoNames (CC BY-SA 4.0 / CC BY 4.0 / CC0)', 'prompts': out},
                   ensure_ascii=False, separators=(',', ':')),
        encoding='utf-8')
    tot_c = tot_a = tot_e = 0
    for pid, c, a, e, h in stats:
        tot_c += c; tot_a += a; tot_e += e
        print(f'{pid:12} curated {c:4}  +auto {a:5}  en {e:5}  subheads {h:3}')
    print(f'TOTAL curated {tot_c}  auto {tot_a}  translations {tot_e}')
    print('from', dict(counts))


if __name__ == '__main__':
    main(*sys.argv[1:])
