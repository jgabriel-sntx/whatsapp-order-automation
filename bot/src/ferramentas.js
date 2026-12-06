import { ErroApi } from './django.js';

// Ferramentas (function calling) que o Gemini pode chamar. O telefone do cliente
// NUNCA é argumento: vem da conversa, então a IA não consegue agir em nome de
// outro número. Preço também nunca vem da IA: a API calcula com o banco.

export const declaracoes = [
  {
    name: 'ver_catalogo',
    description: 'Lista as categorias e os produtos ativos da empresa, com id e preço. Use antes de montar qualquer pedido.',
    parametersJsonSchema: { type: 'object', properties: {} },
  },
  {
    name: 'fazer_pedido',
    description:
      'Registra o pedido do cliente. Só chame depois de o cliente confirmar claramente os itens, as quantidades e o endereço.',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        itens: {
          type: 'array',
          description: 'Itens do pedido.',
          items: {
            type: 'object',
            properties: {
              produto_id: { type: 'integer', description: 'Id do produto, como veio em ver_catalogo.' },
              quantidade: { type: 'integer', description: 'Quantidade, de 1 a 50.' },
            },
            required: ['produto_id', 'quantidade'],
          },
        },
        endereco: { type: 'string', description: 'Endereço de entrega informado pelo cliente.' },
      },
      required: ['itens'],
    },
  },
  {
    name: 'consultar_pedidos',
    description: 'Mostra os últimos pedidos do cliente com o status de cada um.',
    parametersJsonSchema: { type: 'object', properties: {} },
  },
  {
    name: 'cancelar_pedido',
    description: 'Cancela um pedido do cliente. Só funciona se o pedido ainda estiver pendente.',
    parametersJsonSchema: {
      type: 'object',
      properties: { pedido_id: { type: 'integer', description: 'Número do pedido.' } },
      required: ['pedido_id'],
    },
  },
  {
    name: 'chamar_atendente',
    description: 'Passa a conversa para uma pessoa da empresa. Use quando o cliente pedir ou quando você não conseguir resolver.',
    parametersJsonSchema: {
      type: 'object',
      properties: { motivo: { type: 'string', description: 'Resumo curto do motivo.' } },
    },
  },
];

// Cria o executor de uma conversa. Erros da API viram { erro } para o modelo
// explicar ao cliente; qualquer outro erro sobe e cai no tratamento geral.
export function criarExecutor({ api, telefone, nomeCliente, aoTransferir }) {
  const ferramentas = {
    ver_catalogo: async () => api.catalogo(),

    fazer_pedido: async ({ itens, endereco }) => {
      if (!Array.isArray(itens) || itens.length === 0) return { erro: 'Informe pelo menos um item.' };
      const pedido = await api.criarPedido({
        telefone,
        nome: nomeCliente,
        endereco: typeof endereco === 'string' ? endereco : '',
        itens: itens.map((i) => ({ produto_id: i.produto_id, quantidade: i.quantidade })),
      });
      return { ok: true, pedido };
    },

    consultar_pedidos: async () => ({ pedidos: await api.listarPedidos(telefone) }),

    cancelar_pedido: async ({ pedido_id: pedidoId }) => ({
      ok: true,
      pedido: await api.cancelarPedido({ telefone, pedidoId }),
    }),

    chamar_atendente: async ({ motivo } = {}) => {
      await aoTransferir(typeof motivo === 'string' ? motivo : '');
      return { ok: true, aviso: 'Um atendente foi avisado e vai continuar a conversa.' };
    },
  };

  return async function executar(nome, args) {
    const ferramenta = ferramentas[nome];
    if (!ferramenta) return { erro: `Ferramenta desconhecida: ${nome}.` };
    try {
      return await ferramenta(args ?? {});
    } catch (e) {
      if (e instanceof ErroApi) return { erro: e.message };
      throw e;
    }
  };
}
