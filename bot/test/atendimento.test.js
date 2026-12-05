import assert from 'node:assert/strict';
import { test } from 'node:test';

import { criarAtendimento, MSG_ATENDENTE, MSG_ERRO, MSG_NAO_TEXTO, MSG_RETOMADO } from '../src/atendimento.js';
import { criarHistorico } from '../src/historico.js';

const catalogo = {
  empresa: { nome: 'Pizzaria' },
  categorias: [{ nome: 'Pizzas', produtos: [{ id: 1, nome: 'Calabresa', descricao: '', preco: '40.00' }] }],
};

function montar(opcoes = {}) {
  const chamadas = { ia: 0, transferencias: [] };
  let agora = 0;
  const atendimento = criarAtendimento({
    api: {
      catalogo: async () => catalogo,
      listarPedidos: async () => [],
    },
    conversar: async ({ mensagens }) => {
      chamadas.ia += 1;
      chamadas.ultimasMensagens = mensagens;
      return { texto: 'resposta da IA', novos: [{ role: 'model', parts: [{ text: 'resposta da IA' }] }] };
    },
    historico: criarHistorico(),
    limitador: { tentar: () => true },
    pausaMs: 1000,
    aoTransferir: async (info) => chamadas.transferencias.push(info),
    agora: () => agora,
    log: { error() {} },
    ...opcoes,
  });
  return { atendimento, chamadas, avancar: (ms) => (agora += ms) };
}
const msg = (texto) => ({ telefone: '5511999999999', nome: 'Maria', texto });

test('cardápio sai por regra, sem chamar a IA', async () => {
  const { atendimento, chamadas } = montar();
  const [resposta] = await atendimento(msg('cardápio'));
  assert.match(resposta, /Calabresa/);
  assert.equal(chamadas.ia, 0);
});

test('frase livre vai para a IA e entra no histórico', async () => {
  const { atendimento, chamadas } = montar();
  assert.deepEqual(await atendimento(msg('quero uma calabresa')), ['resposta da IA']);
  assert.equal(chamadas.ia, 1);
  await atendimento(msg('e uma coca'));
  assert.equal(chamadas.ultimasMensagens.length, 3); // fala 1, resposta 1, fala 2
});

test('mensagem sem texto recebe aviso; limite estourado fica em silêncio', async () => {
  const { atendimento } = montar();
  assert.deepEqual(await atendimento({ telefone: '55119', nome: '', texto: null }), [MSG_NAO_TEXTO]);
  const { atendimento: limitado } = montar({ limitador: { tentar: () => false } });
  assert.deepEqual(await limitado(msg('oi')), []);
});

test('pedir atendente avisa o dono e pausa o bot até digitar "bot"', async () => {
  const { atendimento, chamadas, avancar } = montar();
  assert.deepEqual(await atendimento(msg('quero falar com um atendente')), [MSG_ATENDENTE]);
  assert.equal(chamadas.transferencias.length, 1);
  assert.deepEqual(await atendimento(msg('alguém aí?')), []);
  assert.equal(chamadas.ia, 0);
  assert.deepEqual(await atendimento(msg('bot')), [MSG_RETOMADO]);
  assert.deepEqual(await atendimento(msg('oi')), ['resposta da IA']);
  // a pausa também acaba sozinha
  await atendimento(msg('atendente'));
  avancar(2000);
  assert.deepEqual(await atendimento(msg('oi de novo')), ['resposta da IA']);
});

test('falha na IA vira mensagem de erro amigável', async () => {
  const { atendimento } = montar({
    conversar: async () => {
      throw new Error('quota excedida');
    },
  });
  assert.deepEqual(await atendimento(msg('quero pizza')), [MSG_ERRO]);
});

test('falha ao avisar o atendente não impede a resposta ao cliente', async () => {
  const { atendimento } = montar({
    aoTransferir: async () => {
      throw new Error('sem rede');
    },
  });
  assert.deepEqual(await atendimento(msg('atendente')), [MSG_ATENDENTE]);
});
