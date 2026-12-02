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
