// Cliente HTTP da API do Django (sistema/api.py). Não conhece WhatsApp nem IA.

export class ErroApi extends Error {
  constructor(mensagem, status) {
    super(mensagem);
    this.name = 'ErroApi';
    this.status = status;
  }
}

export function criarApi({ url, token, fetchFn = globalThis.fetch, agora = Date.now, cacheMs = 60_000 }) {
  let cacheCatalogo = null;

  async function chamar(metodo, caminho, corpo) {
    let resposta;
    try {
      resposta = await fetchFn(`${url}${caminho}`, {
        method: metodo,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (e) {
      throw new ErroApi(`Não consegui falar com o sistema (${e.message}).`, 0);
    }
    let dados = {};
    try {
      dados = await resposta.json();
    } catch {
      // resposta sem JSON: segue com objeto vazio
    }
    if (!resposta.ok) {
      throw new ErroApi(dados.erro || `Erro ${resposta.status} no sistema.`, resposta.status);
    }
    return dados;
  }

  return {
    // Catálogo muda pouco: fica 1 minuto em cache para não chamar a API a cada mensagem.
    async catalogo({ forcar = false } = {}) {
      if (!forcar && cacheCatalogo && agora() - cacheCatalogo.em < cacheMs) {
        return cacheCatalogo.dados;
      }
      const dados = await chamar('GET', '/catalogo/');
      cacheCatalogo = { dados, em: agora() };
      return dados;
    },

    garantirCliente({ telefone, nome, endereco }) {
      return chamar('POST', '/cliente/', { telefone, nome, endereco });
    },

    async criarPedido({ telefone, nome, endereco, itens }) {
      const dados = await chamar('POST', '/pedidos/', { telefone, nome, endereco, itens });
      return dados.pedido;
    },

    async listarPedidos(telefone) {
      const dados = await chamar('GET', `/pedidos/?telefone=${encodeURIComponent(telefone)}`);
      return dados.pedidos;
    },

    async cancelarPedido({ telefone, pedidoId }) {
      const dados = await chamar('POST', `/pedidos/${Number(pedidoId)}/cancelar/`, { telefone });
      return dados.pedido;
    },
  };
}
