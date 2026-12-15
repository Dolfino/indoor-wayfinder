# Prévia dos cinco setores

Para gerar os cinco mapas juntos, use o comando abaixo na raiz do projeto. Abra Mapa.html e mantenha os cinco arquivos Setor-*.html na mesma pasta. Pendencias.csv reúne as exceções dos cinco setores. O filtro e a busca atuam no setor selecionado.

```powershell
python -B tools/verde/mall.py "$HOME/Downloads/LISTA PARA NOME FANTASIA (1).xlsx" "$HOME/Desktop/21. PLANTA MALL" "../Previa-Mall"
```

As tabelas em setores.py descrevem as escalas e os deslocamentos de cada PDF, os intervalos de numeração e as exceções. Nas grades do Amarelo, Azul e Roxo, o gerador verifica se pelo menos 89% da área prevista tem a cor esperada. Esse teste elimina posições sobre corredores ou vazios, mas não confirma a marca. No Branco, as coordenadas foram medidas individualmente. O nome vem do levantamento, inclusive quando a marca impressa em abril era outra. A geometria dos espaços irregulares é uma aproximação retangular.

## Gerar apenas o setor Verde

O gerador cria uma prévia independente, sem chamadas à API, sem editar o banco do Indoor Wayfinder e sem publicar dados. Execute na raiz do projeto com Python 3.10 ou superior e os pacotes openpyxl, Pillow e pypdf.

```powershell
python tools/verde/gerar.py "$HOME/Downloads/LISTA PARA NOME FANTASIA (1).xlsx" "$HOME/Desktop/21. PLANTA MALL/Layout Comercial Abril-26 - SETOR VERDE.pdf" "../Previa-Verde"
```

Abra Setor-Verde.html no navegador. Clique em um nome e alterne entre Nomes e Planta numerada. A seleção permanece destacada em amarelo. A cor verde escura indica os nomes importados. A cor verde clara é o fundo original e não indica vacância. A busca é limitada ao filtro ativo. Em Pendências, selecione uma LUC para ver o motivo. Quando a posição é desconhecida, a prévia retorna à visão geral.

## Critérios de revisão

- A geometria foi calibrada para abril de 2026 a partir das sequências numéricas do PDF e dos limites no WebP. As coordenadas estão em unidades do mapa de 3329 × 3600. O gerador verifica os hashes dos arquivos antes de aplicar a tabela. Uma mudança de planta exige nova calibração.
- A LUC é a chave do cruzamento no setor. A primeira aba da planilha fornece nome, rua e tipo. Registros de mídia ficam de fora. Conferir nomes e posições antes da integração, especialmente as lojas laterais que já aparecem unidas na planta.
- A prévia agrupa frentes consecutivas da mesma rua com nome e tipo iguais. Essa regra é visual e não comprova que os contratos são do mesmo lojista. Cada código continua disponível em verde.json, com limites individuais.
- Objetos preexistentes são lidos de src/assets/db.json. A prévia não consulta dados de produção ou edições privadas no navegador. Sobreposições são encaminhadas para pendencias-verde.csv, junto com marcas ausentes, observações e posições sem correspondência.
- Para atualizar as marcas, execute novamente com a nova planilha. Os três arquivos de saída são substituídos. Mantenha os resultados fora do diretório público do sistema.
