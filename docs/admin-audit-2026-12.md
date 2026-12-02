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
