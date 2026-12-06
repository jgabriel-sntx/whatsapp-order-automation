import assert from 'node:assert/strict';
import { test } from 'node:test';

import { criarApi, ErroApi } from '../src/django.js';

// fetch falso: devolve as respostas na ordem e guarda as chamadas feitas.
function fetchFalso(...respostas) {
  const chamadas = [];
  const fn = async (url, opcoes) => {
    chamadas.push({ url, opcoes });
    const r = respostas.shift();
    if (r instanceof Error) throw r;
    return { ok: r.status < 400, status: r.status, json: async () => r.corpo };
  };
  return { fn, chamadas };
}

test('envia o token e devolve o catálogo', async () => {
  const { fn, chamadas } = fetchFalso({ status: 200, corpo: { categorias: [] } });
  const api = criarApi({ url: 'http://x/api/bot', token: 'abc', fetchFn: fn });
  const dados = await api.catalogo();
  assert.deepEqual(dados, { categorias: [] });
  assert.equal(chamadas[0].url, 'http://x/api/bot/catalogo/');
  assert.equal(chamadas[0].opcoes.headers.Authorization, 'Bearer abc');
});

test('guarda o catálogo em cache por um tempo', async () => {
  const { fn, chamadas } = fetchFalso(
    { status: 200, corpo: { n: 1 } },
    { status: 200, corpo: { n: 2 } },
  );
  let agora = 0;
  const api = criarApi({ url: 'http://x', token: 't', fetchFn: fn, agora: () => agora, cacheMs: 1000 });
  assert.equal((await api.catalogo()).n, 1);
  agora = 500;
  assert.equal((await api.catalogo()).n, 1);
  assert.equal(chamadas.length, 1);
  agora = 1500;
  assert.equal((await api.catalogo()).n, 2);
});

test('transforma erro da API em ErroApi com a mensagem do sistema', async () => {
  const { fn } = fetchFalso({ status: 409, corpo: { erro: 'Só é possível cancelar pedidos pendentes.' } });
  const api = criarApi({ url: 'http://x', token: 't', fetchFn: fn });
  await assert.rejects(
    api.cancelarPedido({ telefone: '5511999999999', pedidoId: 3 }),
    (e) => e instanceof ErroApi && e.status === 409 && /pendentes/.test(e.message),
  );
});

test('erro de rede vira ErroApi com status 0', async () => {
  const { fn } = fetchFalso(new Error('ECONNREFUSED'));
  const api = criarApi({ url: 'http://x', token: 't', fetchFn: fn });
  await assert.rejects(api.listarPedidos('5511999999999'), (e) => e instanceof ErroApi && e.status === 0);
});

test('criarPedido manda telefone e itens e devolve o pedido', async () => {
  const { fn, chamadas } = fetchFalso({ status: 201, corpo: { pedido: { id: 7, total: '20.00' } } });
  const api = criarApi({ url: 'http://x', token: 't', fetchFn: fn });
  const pedido = await api.criarPedido({
    telefone: '5511999999999',
    nome: 'Maria',
    endereco: 'Rua A, 1',
    itens: [{ produto_id: 1, quantidade: 2 }],
  });
  assert.equal(pedido.id, 7);
  const corpo = JSON.parse(chamadas[0].opcoes.body);
  assert.equal(corpo.telefone, '5511999999999');
  assert.deepEqual(corpo.itens, [{ produto_id: 1, quantidade: 2 }]);
});
