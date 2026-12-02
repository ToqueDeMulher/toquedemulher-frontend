# Auditoria do painel administrativo — dezembro de 2026

## Estado atual

- Produtos: cadastro, edição básica, upload, imagem principal, estoque e publicação persistem via FastAPI.
- Estoque: o backend usa saldo por produto e `StockMovement`; o ajuste manual é auditável.
- Conteúdo: a faixa de avisos possui rascunho, prévia e publicação separada.
- Feedback: Sonner já é global no layout admin, mas mensagens e estados não eram consistentes.
- Categorias: a interface atual seleciona somente uma categoria. A PR backend #33 adiciona hierarquia,
  categoria principal, ordenação, ativação e exclusão segura.

## Causa do relato de estoque

O backend podia reutilizar na sessão um saldo previamente carregado. O commit `40ae07e` passou a
bloquear e recarregar a linha com `populate_existing`, evitando ajustes calculados sobre saldo antigo.
Essa correção já está na `main` e possui teste de concorrência/regressão.

No frontend ainda faltavam confirmação por nova leitura, estado de alterações pendentes e mensagem
específica. A Etapa 1 adiciona esses controles e preserva o valor mais recente caso uma movimentação
legítima aconteça entre a gravação e a confirmação.

## Lacunas e dependências

- Produtos publicados ainda não possuem revisão editorial separada; editar altera a linha pública.
- Marcas não têm fluxo administrativo completo.
- Carrossel, coleções e importação ainda não existem como recursos utilizáveis.
- O catálogo público mantém cinco categorias codificadas no TypeScript.
- A PR backend #33 deve preceder as telas de categorias e a seleção hierárquica.

Recursos futuros não devem aparecer como links funcionais até que seus contratos estejam completos.

## Diagnóstico — categorias vazias (seletor só com "Selecione")

- Em produção, `GET /api/v1/categories` responde `200 []`: não há categorias
  ativas no banco. O produto publicado também tem `categories: []`.
- Não era falha de integração: o endpoint funciona. O problema era o banco
  vazio somado a uma interface sem estado de carregamento, vazio ou erro, e sem
  tela para cadastrar categorias (as rotas `/categories/admin` já existiam no
  backend, sem uso no painel).
- Correção: tela **Catálogo → Categorias** (criar, editar, hierarquia,
  ativar/desativar, excluir com confirmação), seletores com carregamento,
  vazio orientado com link para o cadastro e erro com "Tentar novamente".
  Nenhuma categoria fictícia é criada. Rascunhos podem ser salvos sem
  categoria; publicar exige uma.

## Diagnóstico — estoque que "não refletia"

- O editor sempre reenviava a quantidade exibida ao abrir o produto, mesmo
  quando só o preço mudava. Uma venda ou reserva feita nesse intervalo era
  sobrescrita pelo saldo antigo; para quem olhava a loja, a alteração "voltava".
- Correção (frontend + backend `fix/admin-stock-concurrency`): o estoque só é
  enviado quando muda, junto de `expected_stock_quantity`. Se o saldo mudou, a
  API responde `409` com o valor atual, nada é gravado, e o painel mostra a
  explicação ao lado do campo, adotando o saldo real como nova base.
- O sucesso só é anunciado depois da releitura do produto no servidor.

## Sistema de feedback

`src/features/admin/ui` concentra `notify` (toasts), `ConfirmProvider`/
`useConfirm` (substitui `window.confirm`, com foco em "Cancelar" nas ações
destrutivas), `SaveStatus` (não salvo, salvando, salvo, erro),
`useUnsavedChangesWarning`, skeletons, estados vazio/erro e `Field`
(rótulo visível, unidade, ajuda e erro ligados por `aria-describedby`).

## Catálogo e navegação (PR `feat/admin-catalog-redesign`)

Depende do backend `feat/admin-catalog-editing` (marcas, arquivamento,
duplicação, remoção de foto e novos atributos no PATCH). A migração
`20261203090000_product_archive.sql` precisa estar aplicada antes do deploy
desse backend.

- **Navegação** (`layout/admin-nav.ts`): grupos Dashboard, Catálogo,
  Personalização, Operação e Conta. Um único item ativo por rota (por exemplo,
  `/admin/produtos/:id` acende "Produtos", não "Novo produto"). Itens sem tela
  ("Importar produtos" e "Pedidos") aparecem desabilitados com o selo
  "Em breve". Barra lateral recolhível no desktop e gaveta no celular, com
  trilha de navegação no topo. O tema passou a ser claro (rosa queimado,
  vinho e neutros), e os tokens valem também dentro de portais (diálogos e
  menus).
- **Produtos** (`/admin/produtos`): tabela no desktop e cartões no celular,
  com miniatura padronizada, marca, categoria principal, preço, saldo (selos
  "baixo" ≤ 5 e "sem estoque") e status (publicado, rascunho, arquivado).
  Filtros de status, categoria, marca, estoque e ordenação ficam na URL, então
  voltar do editor mantém a lista como estava. A busca roda no servidor com
  atraso de 350 ms; a paginação tem 20 itens por página. Ações: Editar,
  Pré-visualizar, Duplicar (rascunho com estoque zerado), Publicar ou Retirar
  da vitrine, Ajustar estoque, Arquivar e Restaurar. Retirar da vitrine e
  arquivar pedem confirmação.
- **Editor** (`/admin/produtos/novo` e `/admin/produtos/:id`): oito seções
  numeradas e uma coluna lateral fixa com status, foto principal, prévia,
  checklist de publicação (o mesmo de `validate_publishable`) e as ações.
  Erros aparecem ao lado do campo e o foco vai para o primeiro inválido. Os
  textos crescem até um limite e mostram contador de caracteres.
  - Criar: o produto é gravado como rascunho, as fotos (otimizadas para WebP
    no navegador, até 1600 px) sobem na ordem escolhida e só então ele é
    publicado, se pedido. Se alguma foto falhar, nada é publicado e o editor
    abre com o aviso. Sem resposta, ou com erro 5xx, a tela avisa que a
    criação pode ter ocorrido e pede para conferir a lista antes de repetir.
  - Editar: o PATCH leva só os campos alterados e nunca leva estoque. Depois
    de salvar, o produto é relido para mostrar exatamente o que foi gravado.
    As fotos são enviadas ou removidas na hora, com confirmação para remover.
  - Marca: seleção com cadastro rápido no próprio formulário. Categorias:
    múltiplas, com principal e aviso quando só há categorias inativas.
- **Estoque**: ajustes num diálogo próprio (entrada, saída ou definir total),
  com motivo, histórico das últimas movimentações e guarda
  `expected_quantity` (409 explicado ao lado do campo). Página
  `/admin/estoque` com indicadores (unidades, sem estoque, baixo) e filtro
  "Precisa de atenção".
- **Marcas** (`/admin/catalogo/marcas`): cadastrar, renomear e excluir
  (bloqueado quando há produtos usando a marca).
- **Prévia**: `/previa/produto` (só para administradores) renderiza a
  `ProductPage` real dentro de um iframe da mesma origem, em largura de
  computador (1366 px) ou de celular (390 px). Os dados chegam por
  `postMessage`, inclusive as alterações ainda não salvas. A prévia não
  chama a API de escrita: links ficam inertes, carrinho e favoritos não
  mudam, e a visita não entra na gamificação. A loja passou a exibir a marca
  na página do produto.
- **Telas removidas**: `ProductCreatePage` e `ProductManagementPage` foram
  substituídas pelo editor. Contato e e-mail do fornecedor e validade por
  lote, que eram campos desabilitados, agora aparecem como texto de ajuda
  dizendo que ainda não são cadastrados pelo painel.

## Conteúdo da loja (PR `feat/store-content-cms`)

Depende do backend `feat/banner-cms`. A migração
`20261203100000_banner_content_revisions.sql` e o bucket de Storage
configurado (`SUPABASE_BANNER_FOLDER`, padrão `banners/`) precisam existir
antes do deploy desse backend.

- **Admin → Personalização → Conteúdo da loja**
  (`/admin/personalizacao/conteudo`), com as abas `?aba=carrossel`, `avisos`
  e `previa`. O endereço antigo `/admin/conteudo/avisos` redireciona para a
  aba de avisos. As abas ficam montadas: trocar de aba não perde edições não
  salvas, e um ponto ao lado do nome indica alterações pendentes.
- **Carrossel**: até 8 banners. A lista tem miniatura, posição e status
  (Publicado, Alterado, Novo, Inativo, Revisar), comparando com o carrossel
  no ar pelo `banner_key`, e permite reordenar. Cada banner tem imagem para
  computador (obrigatória) e para celular (opcional), título, subtítulo,
  texto e destino do botão (só caminhos internos, com sugestões das
  categorias) e texto alternativo obrigatório. Também dá para ativar ou
  desativar (arquivar no rascunho), duplicar e remover com confirmação.
  - As imagens são validadas (tipo e largura mínima de 1200 px no computador
    e 600 px no celular), reduzidas e convertidas para WebP no navegador antes
    do envio. O upload grava só o arquivo; a loja não muda até salvar e
    publicar.
  - **Salvar rascunho** não publica. **Publicar carrossel** exige rascunho
    salvo, ao menos um banner ativo e confirmação, que informa quantos
    banners entram e quais saem. **Descartar** volta ao publicado, também
    com confirmação. "Liberar imagens sem uso" chama a limpeza do backend,
    que nunca apaga imagens referenciadas pelo rascunho, pelo publicado ou
    pelo histórico.
- **Faixa de avisos**: mesmas funções de antes (até 20 mensagens, ordenar,
  ativar, prévia com o componente real, salvar, publicar, descartar), agora
  com erros ao lado de cada campo.
- **Prévia**: a Home real (`/previa/loja`, só para administradores) em
  computador e celular ao mesmo tempo, com o carrossel e a faixa exatamente
  como estão nos editores, inclusive o que não foi salvo. Nada é gravado.
- **Loja**: a Home usa o carrossel publicado (`GET /banners`), com `<picture>`
  para a imagem de celular (até 639 px). Antes da primeira publicação, se a
  API falhar ou se demorar mais de 4 s, mostra os destaques atuais (Perfumes
  e Skincare), que continuam como reserva.

## Integração e identidade — revisão de 02/12/2026

- A alteração local do backend reúne os contratos de catálogo que estavam em
  `feat/admin-catalog-editing` com o CMS de banners: marcas, edição completa,
  duplicação, arquivamento/restauração, fotos e ajuste de estoque com proteção
  contra saldo desatualizado.
- As migrações `20261203090000_product_archive` e
  `20261203100000_banner_content_revisions` foram aplicadas no Supabase
  configurado, com registro no histórico. As três tabelas do CMS têm RLS
  habilitada. O navegador continua usando a API autenticada; chaves de serviço
  permanecem no backend.
- O painel usa o símbolo real da marca, rosa `#f73986`, fundo `#fffafc`, apoio
  escuro `#38212e`, All Round Gothic nos títulos e Noto Sans no conteúdo.
  Textos de ação usam um rosa mais escuro para manter leitura em fundo claro.
  Títulos, seções, navegação, diálogos e ações seguem a mesma hierarquia.
- O menu usa gaveta até 1023 px, corrigindo o conteúdo abaixo da barra lateral
  em tablets. Recursos sem rota não aparecem na navegação. Os filtros de status
  ficam em duas colunas no celular, e as ações da publicação continuam
  acessíveis em uma coluna lateral rolável.
- Categorias da vitrine, busca do menu e filtros da Home vêm de `/categories`.
  Novos slugs abrem suas páginas; categorias superiores incluem produtos das
  subcategorias, e a trilha mostra os ancestrais.
- O limite de banners foi alinhado aos 5 MB do bucket existente. A otimização
  no navegador é mantida; imagens que continuam acima do limite recebem erro
  antes do envio ao Storage.
- A API local foi verificada com o Supabase real para produtos, marcas,
  categorias, estoque, fotos, publicação/arquivamento/restauração/duplicação,
  carrossel, avisos e indicadores. Os registros ficaram em uma transação
  revertida, incluindo as publicações de teste. Os dois uploads temporários
  foram removidos. O conteúdo publicado da loja foi preservado.

As alterações de aplicação estão nos dois repositórios locais. Esta revisão
não publicou frontend ou backend nos provedores de hospedagem.

### Verificações desta revisão

- Node 22: tipagem da aplicação e dos testes, build de produção com API na
  mesma origem e 142 testes unitários com os limites de cobertura do CI.
- Playwright: 75 cenários passaram em desktop/celular; sete repetições foram
  ignoradas porque os tamanhos de tela já são definidos nos testes de navegação
  e responsividade. Foram verificadas as onze telas administrativas em cinco
  larguras, além dos fluxos de compra, autenticação e conteúdo.
- Backend: a suíte completa passou com 297 testes e cinco cenários de
  concorrência ignorados por falta de PostgreSQL de teste dedicado. Após a
  correção do limite de upload, os onze testes de banners, incluindo a nova
  regressão de tamanho, também passaram. O Supabase real foi verificado
  separadamente com transação revertida, sem usar esses testes destrutivos.
- Capturas em `artifacts/admin-review/` mostram o visual com dados de teste;
  não representam os indicadores ou o catálogo reais da loja.
