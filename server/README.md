# Nomes do mall e acesso administrativo

O serviço usa Node.js 24.19 ou posterior com SQLite. A aplicação do mapa e a API usam a mesma origem. O arquivo Excel é lido no navegador e o servidor recebe apenas as mudanças aprovadas de nome por setor e LUC. O cadastro de posições vem de src/assets/luc.json e os objetos manuais de referência vêm de src/assets/db.json. O compartilhamento inclui nomes e histórico. Ferramentas de desenhos, corredores e pontos de referência continuam com a persistência original.

## Rodar localmente

Na raiz do projeto, execute `npm ci` e `npm run build`. Mantenha `npm run survey:server` e `npm run preview` em terminais separados. Acesse http://127.0.0.1:4186/?admin=1. O endereço precisa corresponder à origem configurada.

Na primeira execução, o serviço gera um código de uso único em `~/.indoor-wayfinder/ativacao.txt`. Abra o arquivo no computador do administrador e digite o código no formulário junto de uma senha nova com pelo menos 12 caracteres. O código é removido após a ativação. Existe uma conta administrativa. O serviço armazena o resultado da derivação da senha com scrypt e sal aleatório. As sessões duram uma hora e são encerradas quando o serviço reinicia.

Use o botão de saída ao terminar. O atalho Ctrl + Shift + A e cinco cliques no logotipo abrem o login ou encerram a sessão. A URL com `?admin=0` também encerra a sessão desse navegador.

Para desenvolvimento com Vite, configure `MALL_ORIGIN=http://127.0.0.1:5173` nos dois terminais antes de iniciar o serviço e `npm run dev`. A gravação das edições manuais em src/assets/db.json é exclusiva do servidor de desenvolvimento e exige sessão válida.

## Atualizar o mapa

Em **Importar Excel**, escolha a planilha .xlsx com a primeira aba no formato do levantamento. Confira Incluir, Atualizar e Revisar. Desmarque linhas que devem aguardar. A aprovação inclui todas as linhas marcadas, inclusive em outros setores e fora do filtro. A partir de uma instalação nova, reimporte a última planilha aprovada. O servidor não usa versões antigas salvas no navegador.

Os visitantes recebem atualizações ao carregar o mapa, ao retornar à janela e a cada 15 segundos enquanto a página está ativa. Uma aprovação desatualizada é rejeitada. Feche e reabra a importação e compare a planilha novamente. O histórico permite restaurar a situação anterior a uma das cinco últimas mudanças. A restauração também gera uma nova versão.

## Ocupação e funcionamento

Após entrar, abra **Ocupação**. A seleção inicial usa dezembro como referência para conferência. Troque o mês conforme a vistoria desejada. O relatório não informa o ano. O grupo Ausente exige contrato ativo, mesma LUC, setor e contrato no levantamento e ausência no mês selecionado. A contagem de três meses considera o mês escolhido e os dois anteriores no mesmo arquivo. Uma divergência mensal indica presença e ausência contraditórias entre o mês e pelo menos uma das colunas Ocupação e Resultado. Os filtros podem se sobrepor.

Use **Atualizar relatório** com o CSV completo do financeiro, separado por ponto e vírgula, e a lista de nomes fantasia em Excel. Confira a prévia e clique em **Salvar relatório interno** para substituir a versão anterior. A tabela privada de presença não altera o histórico comercial. Ela guarda a última carga e os doze indicadores mensais contidos nela. O campo de prévia indica se havia marca apta para o mapa no Excel analisado. A marca publicada vem da importação comercial, que é independente.

## Implantação separada

A imagem web existente não inicia o serviço. Antes de publicar, execute `node server/wayfinder.mjs` com o mesmo catálogo e db.json do frontend. Direcione o prefixo mais específico `/api/wayfinder/` do domínio do mapa para o serviço, preservando o caminho e os cookies, antes da rota genérica `/api/`. Use uma única réplica com volume persistente privado para `MALL_DATA`. A porta padrão é 4190. Configure `MALL_HOST` para o endereço da interface interna do serviço e `MALL_ORIGIN` para a origem HTTPS exata sem barra final. O armazenamento deve ficar fora da raiz pública. Ative a conta pelo canal administrativo antes de distribuir o acesso. Guarde cópias consistentes de mall.sqlite com acesso restrito.

Execute `npm test` para verificar sessão, autorização, histórico, conflitos e persistência com um banco temporário.
