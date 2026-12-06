import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ErroApi } from '../src/django.js';
import { criarExecutor, declaracoes } from '../src/ferramentas.js';
import { criarIA, MSG_SEM_RESPOSTA } from '../src/gemini.js';

// Gemini falso: devolve as respostas prontas, na ordem, e guarda o que recebeu.
function aiFalso(...respostas) {
  const pedidos = [];
  return {
    pedidos,
    ai: {
      models: {
        async generateContent(args) {
          pedidos.push(structuredClone(args));
          return respostas.shift();
        },
      },
    },
  };
}
const texto = (t) => ({ text: t, functionCalls: undefined, candidates: [{ content: { role: 'model', parts: [{ text: t }] } }] });
const chamada = (name, args) => ({
  text: undefined,
  functionCalls: [{ name, args }],
  candidates: [{ content: { role: 'model', parts: [{ functionCall: { name, args } }] } }],
});

test('resposta em texto volta direto', async () => {
  const { ai } = aiFalso(texto('Olá! Como posso ajudar?'));
  const conversar = criarIA({ ai, modelo: 'm' });
  const r = await conversar({
    sistema: 's',
    mensagens: [{ role: 'user', parts: [{ text: 'oi' }] }],
    executar: async () => ({}),
  });
  assert.equal(r.texto, 'Olá! Como posso ajudar?');
  assert.equal(r.novos.length, 1);
});

test('executa a ferramenta pedida e devolve o resultado ao modelo', async () => {
  const { ai, pedidos } = aiFalso(chamada('ver_catalogo', {}), texto('Temos Calabresa por R$ 40,00.'));
  const conversar = criarIA({ ai, modelo: 'm' });
  const executadas = [];
  const r = await conversar({
    sistema: 's',
    mensagens: [{ role: 'user', parts: [{ text: 'o que tem?' }] }],
    executar: async (nome, args) => {
      executadas.push([nome, args]);
      return { categorias: [{ nome: 'Pizzas' }] };
    },
  });
  assert.deepEqual(executadas, [['ver_catalogo', {}]]);
  assert.equal(r.texto, 'Temos Calabresa por R$ 40,00.');
  assert.equal(r.novos.length, 3);
  const segundaChamada = pedidos[1].contents.at(-1);
  assert.equal(segundaChamada.role, 'user');
  assert.equal(segundaChamada.parts[0].functionResponse.name, 'ver_catalogo');
  assert.deepEqual(segundaChamada.parts[0].functionResponse.response.result.categorias[0].nome, 'Pizzas');
  assert.equal(pedidos[0].config.tools[0].functionDeclarations.length, declaracoes.length);
});

test('desiste depois de muitas rodadas de ferramenta', async () => {
  const { ai } = aiFalso(...Array.from({ length: 3 }, () => chamada('ver_catalogo', {})));
  const conversar = criarIA({ ai, modelo: 'm', maxRodadas: 3 });
  const r = await conversar({
    sistema: 's',
    mensagens: [{ role: 'user', parts: [{ text: 'oi' }] }],
    executar: async () => ({}),
  });
  assert.equal(r.texto, MSG_SEM_RESPOSTA);
});

test('texto vazio do modelo vira mensagem padrão', async () => {
  const { ai } = aiFalso(texto('  '));
  const r = await criarIA({ ai, modelo: 'm' })({
    sistema: 's',
    mensagens: [{ role: 'user', parts: [{ text: 'oi' }] }],
    executar: async () => ({}),
  });
  assert.equal(r.texto, MSG_SEM_RESPOSTA);
});

// ---- executor das ferramentas ----

function apiFalsa(sobrescrever = {}) {
  return {
    catalogo: async () => ({ categorias: [] }),
    criarPedido: async (dados) => ({ id: 9, total: '80.00', recebido: dados }),
    listarPedidos: async () => [{ id: 1 }],
    cancelarPedido: async ({ pedidoId }) => ({ id: pedidoId, status: 'cancelado' }),
    ...sobrescrever,
  };
}

test('fazer_pedido usa o telefone da conversa, nunca um vindo da IA', async () => {
  const executar = criarExecutor({
    api: apiFalsa(),
    telefone: '5511999999999',
    nomeCliente: 'Maria',
    aoTransferir: async () => {},
  });
  const r = await executar('fazer_pedido', {
    telefone: '5500000000000',
    endereco: 'Rua A, 1',
    itens: [{ produto_id: 1, quantidade: 2, preco: '0.01' }],
  });
  assert.equal(r.ok, true);
  assert.equal(r.pedido.recebido.telefone, '5511999999999');
  assert.deepEqual(r.pedido.recebido.itens, [{ produto_id: 1, quantidade: 2 }]);
});

test('erro da API vira { erro } para o modelo explicar', async () => {
  const executar = criarExecutor({
    api: apiFalsa({
      cancelarPedido: async () => {
        throw new ErroApi('Só é possível cancelar pedidos pendentes.', 409);
      },
    }),
    telefone: '5511999999999',
    nomeCliente: '',
    aoTransferir: async () => {},
  });
  const r = await executar('cancelar_pedido', { pedido_id: 3 });
  assert.match(r.erro, /pendentes/);
});

test('chamar_atendente avisa e ferramenta desconhecida não quebra', async () => {
  let motivo = null;
  const executar = criarExecutor({
    api: apiFalsa(),
    telefone: '5511999999999',
    nomeCliente: '',
    aoTransferir: async (m) => {
      motivo = m;
    },
  });
  assert.equal((await executar('chamar_atendente', { motivo: 'reclamação' })).ok, true);
  assert.equal(motivo, 'reclamação');
  assert.match((await executar('apagar_tudo', {})).erro, /desconhecida/);
});

test('erro inesperado (não é ErroApi) sobe para o tratamento geral', async () => {
  const executar = criarExecutor({
    api: apiFalsa({
      listarPedidos: async () => {
        throw new TypeError('bug');
      },
    }),
    telefone: '5511999999999',
    nomeCliente: '',
    aoTransferir: async () => {},
  });
  await assert.rejects(executar('consultar_pedidos', {}), TypeError);
});
