"""Sestavi stran/index.html iz vir/predloga.html + vir/izdelki.json.
Uporaba (iz mape fuelme-za-programerja):  python3 vir/sestavi.py
Po spremembi izdelkov v izdelki.json zaženi ta skript in ponovno objavi mapo stran/.
"""
import json, os
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
d = json.load(open(os.path.join(root, 'vir', 'izdelki.json'), encoding='utf-8'))
VER = '6'  # povečaj, ko zamenjaš slike (prisili telefone, da naložijo nove)
for p in d['products'].values():
    for k in list(p):
        if k not in ('caffeine', 'isCan') and (p[k] is None or p[k] == [] or p[k] == '' or p[k] is False):
            p.pop(k)
    if p.get('img'):
        p['img'] = p['img'].split('?')[0] + '?v=' + VER
t = open(os.path.join(root, 'vir', 'predloga.html'), encoding='utf-8').read()
js = json.dumps(d, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
assert t.count('__DATA__') == 1
open(os.path.join(root, 'stran', 'index.html'), 'w', encoding='utf-8').write(t.replace('__DATA__', js))
print('OK:', len(d['products']), 'izdelkov ->', os.path.join('stran', 'index.html'))

# Javni katalog za Fitnes polico uporablja iste šifre, cene in različice slik.
catalog = [
    {
        'id': product_id,
        'name': f"{p['eyebrow']} – {p['title']}",
        'price': p.get('price'),
        'image': p.get('img'),
        'novo': p.get('novo', False),
        'shelfCategory': p['shelfCategory'],
        'isCan': p['isCan'],
    }
    for product_id, p in d['products'].items()
]
with open(os.path.join(root, 'stran', 'izdelki.json'), 'w', encoding='utf-8') as f:
    json.dump({'products': catalog}, f, ensure_ascii=False, indent=2)
    f.write('\n')

# Isti katalog omejuje izbiro izdelkov tudi na strežniku.
with open(os.path.join(root, 'stran', 'admin', 'izdelki-id.json'), 'w') as f:
    json.dump(list(d['products']), f)

initial_gyms = {
    gym_id: {
        'id': gym_id,
        'name': name,
        'layout': d['machines'].get(gym_id, d['machines']['default']),
    }
    for gym_id, name in d['gyms'].items()
}
with open(os.path.join(root, 'stran', 'admin', 'zacetni-fitnesi.json'), 'w', encoding='utf-8') as f:
    json.dump(initial_gyms, f, ensure_ascii=False)
