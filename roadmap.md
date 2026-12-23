# Roadmap — Integração TikTok Shop

- [x] Corrigir iniciais e colisões dos códigos de novos combos, preservando combos existentes e exibindo falhas em português.

- [x] Passo 1: Limpar linhas duplicadas de `tiktok_integration`, aplicar migração (seletores de loja, dimensões padrão, constraint única de mapeamento, `pos_sale_id`/estorno em pedidos, fila + trigger de estoque) e corrigir `pull-products` paginado em lotes com `shop_cipher`, histórico e toast garantidos.
- [x] Item 1: Publicação de produtos selecionados do sistema para o TikTok (`publish-products`) com upload de imagens, categoria recomendada, variações Cor/Tamanho, `seller_sku`, preço de varejo, peso/dimensões configuráveis + vínculo automático por SKU e vínculo manual na UI.
- [x] Item 2: Sincronização de estoque exclusiva da loja Online (tempo real via fila/trigger + garantia no cron de 5 min), sem alterar nem zerar SKUs não vinculados.
- [x] Item 3: Recebimento de pedidos por webhook (`tiktok-webhook` com verificação HMAC-SHA256) e rotina de 5 min, criando vendas em `pos_sales` na loja TikTok Shop (visíveis em Vendas e Dashboard), baixando estoque da loja Online, sem duplicidade e devolvendo estoque em cancelamentos.
- [x] Item 4: Configuração com dois seletores (*Loja de estoque* = Online, *Loja das vendas* = TikTok Shop), peso/dimensões padrão e chaves desligadas ao final.
- [x] Item 5: Renovação automática do access token antes do vencimento (em cada chamada e na rotina de 5 min).
- [x] Item 6: Segurança — manter integração, envio de estoque e importação de pedidos desligados; exibir resumo dos vínculos (batendo vs sem correspondência) antes do primeiro envio de estoque.
- [x] Rotina única a cada 5 minutos (`cron-sync`) configurada via managed scheduling.
- [x] Verificação final: executar `Importar produtos` na loja real, validar build, testes e navegador, commitar alterações e entregar relatório + URL do webhook.
## Etiquetas múltiplas e aniversariantes
- [x] Permitir várias etiquetas em cada venda, preservando histórico, seleção no PDV e resultados por ação.
- [x] Corrigir as três falhas dos avisos de aniversariantes e verificar os requisitos.

## Painel Black
- [x] Criar avisos somente para clientes com vendas concluídas etiquetadas BLACK, com filtros, mensagem, imagem e controle de envio.
- [x] Adicionar permissões, navegação, pop-up para destinatários e regras de acesso seguras.
- [x] Testar o fluxo e verificar o painel no navegador.
- [x] Organizar o script da Black em mensagem inicial, mensagem do presente após resposta e retirada, com datas e responsável por cada confirmação.
- [x] Exibir a segunda mensagem pronta para copiar assim que a primeira etapa for confirmada, mantendo a confirmação de resposta antes do envio.
- [x] Atualizar o texto definitivo da segunda mensagem (aroma da Fio de Gala + convite secreto para a Super Live de Natal em 20/12 às 14h) no sistema e nas Regras.

## Cashback no fechamento do PDV
- [x] Consultar cashbacks válidos do cliente sem depender das permissões do painel de mensagens.
- [x] Exibir pop-up obrigatório antes do pagamento com valor, validade, compra mínima, progresso e valor faltante.
- [x] Oferecer a aplicação automática do desconto quando o mínimo for atingido, sem alterar o total antes da confirmação.
- [x] Registrar a decisão do vendedor e atribuir a venda de retorno à etiqueta Cashback e ao responsável pela mensagem.
- [x] Impedir uso duplicado e preservar o benefício quando a venda não for atribuída ao cashback.
- [x] Adicionar testes das regras e do fluxo na tela, verificar o PDV no navegador e salvar as alterações.

## Grupo VIP
- [x] Corrigir e verificar o menu e o acesso aos painéis Black e Grupo VIP para usuários autorizados a enviar mensagens.
- [x] Criar o painel Grupo VIP com lista de clientes por período de compras, mensagem de convite com as vantagens e o link, e controle de convite enviado.
- [x] Liberar acesso por usuário e loja e testar as regras da lista.
- [x] Conferir o painel no navegador.

## Avisos inativos de cashback
- [x] Permitir inativar e reabrir avisos, separando-os dos pendentes e do pop-up sem cancelar o benefício.
- [x] Testar o fluxo e verificar a tela.

## Avisos inativos de aniversário
- [x] Permitir inativar e reabrir o aviso anual, separando-o dos pendentes e do pop-up.
- [x] Testar a regra e verificar o fluxo na tela.
