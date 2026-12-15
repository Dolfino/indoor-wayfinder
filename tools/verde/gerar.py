"""Prévia offline do setor Verde. Requer openpyxl, Pillow e pypdf."""
from pathlib import Path
from setores import PLANS, other_layout
from collections import Counter
import argparse, base64, csv, hashlib, io, json, re
from openpyxl import load_workbook
from pypdf import PdfReader
from PIL import Image

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parents[1] / 'src/assets'
STREETS = 'RMDAL RCDQR ADDCX RDPDI RPDPR RLBBR RGLRC RSPL RSNAL RCESL RDRJM RSNJG'.split()


def layout():
    # Limites internos medidos no WebP de 3329 x 3600. Cada fila tem duas
    # frentes. A esquerda usa o número ímpar e a direita o par da próxima rua.
    cells = {}
    top = [(508,537,542,572),(652,681,687,717),(797,826,832,861),
           (941,971,976,1005),(1086,1115,1120,1150),(1231,1260,1265,1295),
           (1375,1405,1410,1439),(1520,1549,1554,1584),(1664,1694,1699,1729),
           (1809,1839,1844,1873),(1959,1989,1994,2023)]
    bottom = [top[0],(656,681,687,713),(800,826,832,858),(953,977,982,1005),
              (1098,1121,1127,1150),(1242,1266,1271,1295),(1387,1411,1416,1439),
              (1539,1562,1567,1591),(1670,1694,1699,1723),(1814,1839,1844,1867),
              (1959,1997,2002,2041)]
    def section(indices, columns, start, count, y):
        for i in indices:
            a,b,c,d = columns[i]
            for j in range(count):
                yy = round(y + j*57.84)
                n = start + 4*j
                cells[STREETS[i]+str(n)] = [a, yy, b-a+1, 53]
                cells[STREETS[i+1]+str(n+1)] = [c, yy, d-c+1, 53]
    section(range(11),top,1107,14,382)
    section(range(11),top,1167,10,1249.5)
    section([0,1],top,1207,3,1828)
    section([9,10],top[:10]+[(1959,1983,1988,2041)],1215,4,1944)
    section([0],top,1227,3,2117)
    section(range(11),bottom,1239,7,2290.7)
    section(range(3,11),bottom[:10]+[(1974,1998,2003,2027)],1271,3,2805)
    for code in ['RGLRC1279','RSPL1280']:
        cells.pop(code)
    cells['RMDAL1271']=[478,2806,50,53]
    cells['RMDAL1275']=[478,2864,50,52]
    for street,x,n in [('APCBR',2137,1104),('RANPM',363,1103)]:
        for i in range(2):
            cells[street+str(n+i*4)] = [x,322+i*52,26,51]
    # Lojas laterais, com divisões virtuais quando a planta já une duas LUCs.
    for street,x,positions in [
        ('APCBR',2171,{1122:580,1126:641,1130:701,1138:808,1142:874,1146:935,
         1154:1041,1158:1106,1162:1168,1170:1271,1174:1336,1178:1398,
         1186:1504,1190:1569,1194:1628,1196:1708,1198:1786,1202:1851,
         1234:2197,1238:2259,1242:2320,1250:2428,1254:2492,1258:2555,
         1266:2659,1270:2724,1274:2784}),
        ('RANPM',254,{1127:638,1131:700,1139:812,1147:933,1159:1104,1163:1164,
         1171:1272,1175:1334,1179:1396,1203:1735,1207:1798,1211:1857,
         1219:1966,1223:2028,1227:2090,1235:2197,1239:2262,1243:2322,
         1251:2429,1267:2662,1271:2722})]:
        for n,y in positions.items():
            cells[street+str(n)] = [x,y,101,54]
    return cells


def overlap(a,b):
    x,y,w,h = a
    u,v,p,q = b
    return min(x+w,u+p)>max(x,u) and min(y+h,v+q)>max(y,v)


def generate(book, pdf, out):
    sector=pdf.stem.split()[-1].lower()
    pdfhash, imagehash, placement=PLANS[sector]
    webp = (ASSETS/f'img/centro-fashion-setor-{sector}.webp').read_bytes()
    if hashlib.sha256(pdf.read_bytes()).hexdigest()!=pdfhash or hashlib.sha256(webp).hexdigest()!=imagehash:
        raise ValueError('Planta alterada. Recalibre os limites antes de usar.')
    original = PdfReader(pdf).pages[0].images[0].image.convert('RGB')
    data = json.loads((ASSETS/'db.json').read_text(encoding='utf8'))
    manual = [dict(name=o['name'], rect=[o[k] for k in ('x','y','width','height')],type=o['type'])
              for o in data['objects'] if o.get('sectorId','verde')==sector]
    sheet = load_workbook(book,read_only=True,data_only=True).active
    rows = iter(sheet.values)
    header = next(rows)
    fields = [header.index(k) for k in ['LUC','RUA','Tipo','SETOR','Nome fantasia (MARCA)']]
    cells = layout() if sector=='verde' else other_layout(sector,webp)
    entries = {}
    for row in rows:
        luc,street,kind,source,name = [str(row[i] or '').strip().upper() for i in fields]
        if source != 'SETOR '+sector.upper() or kind == 'MIDIA':
            continue
        if not luc or luc in entries:
            raise ValueError('LUC ausente ou duplicada: '+luc)
        rect = cells.get(luc)
        issues = []
        if not rect:
            issues.append({'RSNAL1212':'Quiosque 1221 na planta, 1212 na lista',
                           'RGLC1276':'Confirmar sigla e rua',
                           'RDPDI1274':'Área da farmácia existente'}.get(luc,'Sem posição confirmada'))
        elif any(overlap(rect,m['rect']) for m in manual):
            issues.append('Demarcação manual preservada')
        if not name:
            issues.append('Marca em branco')
        elif (name==str(row[header.index('Lojista')] or '').strip().upper() and len(name.split())>=4) or re.search(r'^(S/P|SL/P|FECHADA|SEM MARCA|NAO TEM|BOX NAO EXISTE)$|S/ PLACA|SEM PLACA|SEM NOME|S/ NOME|NAO TEM -|[?]|ALUGUEL|OBS:',name):
            issues.append('Revisar marca')
        entries[luc]=dict(luc=luc,street=street,kind=kind,name=name,rect=rect,
                          issue=' · '.join(issues))
    # Um rótulo por grupo contínuo na mesma frente e rua.
    groups=[]
    placed=[v for v in entries.values() if not v['issue']]
    for v in sorted(placed,key=lambda z:(z['rect'][0],z['rect'][1])):
        x,y,w,h=v['rect']
        if groups:
            g=groups[-1]
            a,b,c,d=g['rect']
            if (a==x and w==c and 0<=y-b-d<=9 and g['name']==v['name']
                and g['street']==v['street'] and g['kind']==v['kind']
                and v['luc'][-4:].isdigit() and g['codes'][-1][-4:].isdigit()
                and abs(int(v['luc'][-4:])-int(g['codes'][-1][-4:])) in (2,4)):
                g['rect'][3]=y+h-b
                g['codes'].append(v['luc'])
                continue
        groups.append(dict(name=v['name'],street=v['street'],kind=v['kind'],
                           codes=[v['luc']],rect=v['rect'][:]))
    for i,g in enumerate(groups):
        x,y,w,h=g['rect']
        assert 0<=x<x+w<=3329 and 0<=y<y+h<=3600
        assert not any(overlap(g['rect'],m['rect']) for m in manual+groups[:i]),g
    assert sorted(c for g in groups for c in g['codes'])==sorted(v['luc'] for v in placed)
    out.mkdir(parents=True,exist_ok=True)
    with (out/f'pendencias-{sector}.csv').open('w',encoding='utf-8-sig',newline='') as f:
        writer=csv.writer(f,delimiter=';')
        writer.writerow(['LUC','Rua','Tipo','Marca informada','Motivo'])
        for v in entries.values():
            if v['issue']:
                writer.writerow([("'" if v[k].startswith(('=','+','-','@')) else '')+v[k]
                                 for k in ['luc','street','kind','name','issue']])
    payload=dict(sector=sector,placement=placement,groups=groups,manual=manual,entries=list(entries.values()))
    packed=json.dumps(payload,ensure_ascii=False,separators=(',',':'))
    (out/f'{sector}.json').write_text(packed,encoding='utf8')
    buf=io.BytesIO()
    original.save(buf,format='JPEG',quality=91)
    html=(HERE/'modelo.html').read_text(encoding='utf8')
    html=html.replace('Setor Verde','Setor '+sector.title()).replace('__WEBP__',base64.b64encode(webp).decode()).replace('__PDF__',base64.b64encode(buf.getvalue()).decode())
    (out/f'Setor-{sector.title()}.html').write_text(html.replace('__DATA__',packed.replace('<',r'\u003c')),encoding='utf8')
    print(len(entries),len(placed),len(groups),Counter(v['issue'] for v in entries.values()))
    print(sector,Counter(v['kind'] for v in placed))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    for arg in ('planilha','pdf','destino'):
        parser.add_argument(arg,type=Path)
    args=parser.parse_args()
    generate(args.planilha,args.pdf,args.destino)
