"""Gera o conjunto offline e consolida pendências sem copiar dados de contrato."""
from pathlib import Path
import argparse
import csv
import json
from gerar import generate
from setores import PLANS


def build(book, directory, out):
    rows=[]
    buttons=[]
    for sector in PLANS:
        generate(book,directory/f'Layout Comercial Abril-26 - SETOR {sector.upper()}.pdf',out)
        data=json.loads((out/f'{sector}.json').read_text(encoding='utf8'))
        with (out/f'pendencias-{sector}.csv').open(encoding='utf-8-sig') as file:
            header,*pending=csv.reader(file,delimiter=';')
        rows.extend([[sector.title(),*v] for v in pending])
        placed=sum(len(g['codes']) for g in data['groups'])
        assert placed+len(pending)==len(data['entries'])
        buttons.append(f'<button data-sector="{sector.title()}" title="{placed} de {len(data["entries"])} espaços">{sector.title()}</button>')
    with (out/'Pendencias.csv').open('w',encoding='utf-8-sig',newline='') as file:
        csv.writer(file,delimiter=';').writerows([['Setor',*header],*rows])
    html="""<!doctype html><html lang="pt-BR"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Centro Fashion • Mapa do mall</title>
<style>
body{margin:0;display:flex;flex-direction:column;height:100dvh;background:#123830;font:14px system-ui;color:white}
nav{display:flex;gap:5px;align-items:center;padding:9px 15px;overflow:auto}
strong{padding:0 14px 0 5px;white-space:nowrap}
button{border:0;background:transparent;border-radius:7px;font:inherit;padding:8px 15px;color:white;cursor:pointer}
button:hover{background:#ffffff25}button[aria-pressed=true]{background:#fff;color:#133b32;font-weight:600}
iframe{border:0;width:100%;flex:1}
@media(max-width:650px){nav{padding:6px 2px;gap:0}strong{display:none}button{font-size:13px;flex:1;padding:9px 4px}}
</style><nav aria-label="Setores"><strong>Centro Fashion</strong>__BUTTONS__</nav>
<iframe title="Mapa do setor selecionado"></iframe>
<script>
const buttons=Array.from(document.querySelectorAll('button'))
function show(){
 const match=buttons.find(b=>b.dataset.sector===location.hash.slice(1))||buttons[0]
 for(const b of buttons)b.setAttribute('aria-pressed',String(b===match))
 document.querySelector('iframe').src='Setor-'+match.dataset.sector+'.html'
}
for(const b of buttons)b.onclick=()=>location.hash=b.dataset.sector
window.onhashchange=show
show()
</script></html>"""
    (out/'Mapa.html').write_text(html.replace('__BUTTONS__',''.join(buttons)),encoding='utf8')


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    for key in ('planilha','pasta_dos_pdfs','destino'):
        parser.add_argument(key,type=Path)
    args=parser.parse_args()
    build(args.planilha,args.pasta_dos_pdfs,args.destino)
