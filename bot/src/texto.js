// Funções puras de texto: normalização e mensagens montadas sem IA.

// Minúsculas, sem acento e sem pontuação: "Cardápio?!" vira "cardapio".
export function normalizar(texto) {
  return String(texto ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// "12.50" -> "R$ 12,50"
export function formatarPreco(valor) {
  return `R$ ${Number(valor).toFixed(2).replace('.', ',')}`;
}

export function formatarCardapio(catalogo) {
  const nome = catalogo?.empresa?.nome ?? 'nossa loja';
  const categorias = catalogo?.categorias ?? [];
  if (categorias.length === 0) {
    return `O cardápio de ${nome} ainda não foi cadastrado.`;
  }
  const linhas = [`*Cardápio de ${nome}*`];
  for (const categoria of categorias) {
    linhas.push('', `*${categoria.nome}*`);
    for (const produto of categoria.produtos) {
      const descricao = produto.descricao ? ` (${produto.descricao})` : '';
      linhas.push(`• ${produto.nome}${descricao} — ${formatarPreco(produto.preco)}`);
    }
  }
  linhas.push('', 'Para pedir, é só me dizer o que você quer 😊');
  return linhas.join('\n');
}

export function formatarPedidos(pedidos) {
  if (!pedidos || pedidos.length === 0) {
    return 'Você ainda não tem pedidos por aqui.';
  }
  const blocos = pedidos.map((pedido) => {
    const itens = pedido.itens.map((item) => `${item.quantidade}x ${item.produto}`).join('\n');
    return `*Pedido #${pedido.id}* — ${pedido.status_texto}\n${itens}\nTotal: ${formatarPreco(pedido.total)}`;
  });
  return ['*Seus últimos pedidos*', ...blocos].join('\n\n');
}

export const TEXTO_AJUDA = [
  '*Como posso ajudar?*',
  '• *cardápio*: ver produtos e preços',
  '• *meus pedidos*: acompanhar seus pedidos',
  '• *atendente*: falar com uma pessoa',
  '',
  'Ou me diga o que você quer pedir, que eu anoto tudo 😊',
].join('\n');
    