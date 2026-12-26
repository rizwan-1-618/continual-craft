"""Download only when missing. Validate pinned data and read JSON from the zip, never execute source."""
from collections import Counter
from hashlib import sha256
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile
import json
import re

REV = '7617e9ff0c68e3158e3ba8ea260e6d83c454ba6f'
ROOT = Path('.learning/data/plancraft')
SHA = {'train.json': '6ac648167901760ba93ca45769c338274360b76d41d81acc4faa0f80503de872',
       'val.json': '213a0089aa943508bfc615f56f39889eeb242da4fb0b6af24233fe0999332f6e',
       'test.json': 'e2359f60c015b990859860788992408e587dffc8d710275a1a9f319fbfed00ce',
       'LICENSE': '60647c7a10c1e2df93fa539028c7ca351fb6cec394ec4dc4e4d03cb76e47284d',
       'source.zip': 'cae15431c787d0fb9da76b494256a35abbdc211978afb535c5057b3ba4faea4e'}

def fetch(name, digest):
    dest = ROOT / name
    if not dest.exists():
        prefix = 'https://raw.githubusercontent.com/gautierdag/plancraft/' + REV + '/'
        url = ('https://codeload.github.com/gautierdag/plancraft/zip/' + REV if name == 'source.zip'
               else prefix + ('' if name == 'LICENSE' else 'plancraft/data/') + name)
        with urlopen(url, timeout=120) as remote:
            raw = remote.read(40_000_000)
        if sha256(raw).hexdigest() != digest:
            raise ValueError('Download hash mismatch for ' + name)
        dest.write_bytes(raw)
    if sha256(dest.read_bytes()).hexdigest() != digest:
        raise ValueError('Source hash mismatch for ' + name)

def clean(name):
    return name.removeprefix('minecraft:')

def permitted(name):
    return re.fullmatch('[a-z0-9_]+', name) and not re.search(
        r'(^|_)(sword|axe|bow|crossbow|trident|arrow|tnt|firework|gunpowder|fire_charge|end_crystal|dispenser|explosive)(_|$)', name)

def main():
    ROOT.mkdir(exist_ok=True, parents=True)
    for file, digest in SHA.items():
        fetch(file, digest)
    with ZipFile(ROOT / 'source.zip') as source:
        def read(group):
            prefix = 'plancraft-' + REV + '/plancraft/environment/' + group + '/'
            return {Path(f).stem: json.loads(source.read(f)) for f in sorted(source.namelist())
                    if f.startswith(prefix) and f.endswith('.json')}
        tags, recipes = read('tags'), read('recipes')

    def expand(entry, seen=()):
        if isinstance(entry, list):
            return {x for part in entry for x in expand(part, seen)}
        if isinstance(entry, str):
            entry = {'tag': entry[1:]} if entry.startswith('#') else {'item': entry}
        if 'item' in entry:
            item = clean(entry['item'])
            return {item} if permitted(item) else set()
        tag = clean(entry['tag'])
        if tag in seen or tag not in tags:
            return set()
        return expand(tags[tag]['values'], (*seen, tag))

    book = []
    for key, recipe in recipes.items():
        typ = clean(recipe['type'])
        if typ == 'crafting_shaped':
            items = [recipe['key'][c] for row in recipe['pattern'] for c in row if c != ' ']
        elif typ == 'crafting_shapeless':
            items = recipe['ingredients']
        elif typ == 'smelting':
            items = [recipe['ingredient']]
        else:
            continue
        out = recipe['result']
        if isinstance(out, str):
            out = {'item': out}
        product = clean(out['item'])
        inputs = [sorted(expand(item)) for item in items]
        if permitted(product) and inputs and all(inputs):
            book.append(dict(id=key, product=product, count=out.get('count', 1),
                             smelt=typ == 'smelting', inputs=sorted(inputs, key=len)))
    (ROOT / 'book.json').write_text(json.dumps(book, sort_keys=True))
    # Only train paths may become supervision. Validation and test retain no path labels.
    seen = set()
    for split in ('train', 'val', 'test'):
        rows = json.loads((ROOT / (split + '.json')).read_text())
        stats, data = Counter(), []
        prior = set(seen)
        for row in rows:
            if row['split'] != split:
                raise ValueError('Invalid split')
            goal = row['target']
            if not permitted(goal):
                stats['out_of_scope'] += 1
                continue
            inv = {k:v for k,v in row['inventory'].items() if permitted(k)}
            key = (goal, tuple(sorted(inv.items())))
            if key in prior:
                stats['cross_split_duplicate'] += 1
                continue
            seen.add(key)
            sample = dict(id=row['id'], goal=goal, inventory=inv, impossible=row['impossible'])
            if split == 'train':
                sample['path'] = row.get('optimal_path') or []
            data.append(sample)
            stats['impossible' if row['impossible'] else 'solvable'] += 1
        (ROOT / (split + '-tasks.json')).write_text(json.dumps(data))
        print(split, len(rows), dict(stats))
    print('Recipes:', len(book))

if __name__ == '__main__':
    main()
