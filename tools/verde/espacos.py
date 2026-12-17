"""Gera posições para conferência pelo administrador. Não atribui lojistas ou LUCs."""
import hashlib
import json
from collections import Counter
from gerar import ASSETS, PLANS, layout, other_layout, overlap

# Retângulos conferidos fora das fileiras regulares. Não incluir estruturas,
# corredores, áreas riscadas ou prolongamentos de lojas já demarcadas.
EXTRA = {
    'verde': {
        'LOJA': [(365,3178,40,46),(255,3376,101,173)],
        'QUIOSQUE': [(1495,161,62,44),(1929,3171,44,44)],
    },
    'azul': {
        'BOX': [(648,846,22,41),(648,892,22,41),(913,1806,41,22),(959,1806,41,22),
                (1234,1887,41,22),(1350,1887,41,22)],
        'LOJA': [(2215,y,82,38) for y in (355,399,443)] +
                [(440,474,87,180),(533,474,136,63),(533,546,136,54),(533,606,136,63)],
        'QUIOSQUE': [(2165,762,39,43),(555,1838,44,66),(1615,1811,33,100),
                     (2166,2241,37,43),(1441,3503,50,34),(1313,3566,39,20)],
    },
    'amarelo': {
        'BOX': [(2409,y,25,46) for y in (3228,3281,3438)],
        'LOJA': [(2488,2050,89,45),(476,2682,87,45),(2489,2777,88,49),(476,3200,89,45)],
        'QUIOSQUE': [(1763,1729,72,153),(1365,3065,50,74),(1363,3189,46,73),
                     (1368,3352,46,74),(1370,3451,46,74)],
    },
    'roxo': {
        'BOX': [(x,1706,25,40) for x in (1892,1924,2024,2056)],
        'LOJA': [(870,7,171,100),(470,3196,92,48),(2469,3379,108,207)],
        'QUIOSQUE': [(1529,358,50,76),(1351,3361,88,123)],
    },
    'branco': {
        'LOJA': [(410,271,137,142),(273,724,183,66),(620,826,166,269),
                 (966,826,166,131),(1831,687,166,131),(1831,826,166,131),
                 (2508,1130,183,67),(620,1241,166,131),(966,1241,166,199),
                 (2004,1241,166,199),(2004,1794,166,131),(620,1933,166,131),
                 (273,1961,183,139)],
        'QUIOSQUE': [(x,219,59,61) for x in (759,975,1172,2141)] +
                    [(1576,239,60,61),(1451,413,61,97),(1449,691,61,98),
                     (1449,989,61,98),(1453,1239,57,97),(1456,1571,58,97),
                     (1455,1875,55,101),(1577,2145,80,60),(1171,2224,62,61)],
    },
}

def build():
    base = json.loads((ASSETS/'luc.json').read_text(encoding='utf8'))
    manual = json.loads((ASSETS/'db.json').read_text(encoding='utf8'))['objects']
    result = {}
    for sector, (_, digest, _) in PLANS.items():
        image = (ASSETS/f'img/centro-fashion-setor-{sector}.webp').read_bytes()
        assert hashlib.sha256(image).hexdigest() == digest
        prefix = sector + ':'
        streets = {key[len(prefix):-4]:cell[0] for key,cell in base.items() if key.startswith(prefix)}
        used = [cell[2:] for key,cell in base.items() if key.startswith(prefix)]
        used.extend([o[k] for k in ('x','y','width','height')] for o in manual if o.get('sectorId','verde') == sector)
        def add(rect, kind, street='', number=''):
            x,y,w,h = rect
            assert 0 <= x < x+w <= 3329 and 0 <= y < y+h <= 3600
            assert not any(overlap(rect,other) for other in used), (sector,rect)
            used.append(rect)
            result[f'{prefix}PX{x}Y{y}'] = [street,kind,x,y,w,h,number]
        grid = layout() if sector == 'verde' else other_layout(sector,image)
        for code,rect in grid.items():
            if prefix+code in base or (sector == 'verde' and code == 'RSPL1279'):
                continue
            kind = 'LOJA' if rect[2] > 60 else 'BOX'
            # O PDF do Roxo mostra a série 22xx em parte da grade 32xx.
            number = '' if sector == 'roxo' and 1690 <= rect[1] < 1930 else code[-4:]
            add(rect,kind,streets[code[:-4]],number)
        for kind,rects in EXTRA[sector].items():
            for rect in rects:
                add(rect,kind)
    print(Counter(k.split(':')[0] for k in result))
    lines = [json.dumps(k)+':'+json.dumps(v,ensure_ascii=False,separators=(',',':')) for k,v in sorted(result.items())]
    header = """// Gerado por tools/verde/espacos.py a partir das plantas de abril de 2026.
const suggestions: Record<string,[string,string,number,number,number,number,string]> = {
"""
    (ASSETS/'spaceSuggestions.ts').write_text(header+',\n'.join(lines)+'\n};\nexport default suggestions;\n',encoding='utf8')

if __name__ == '__main__':
    build()
