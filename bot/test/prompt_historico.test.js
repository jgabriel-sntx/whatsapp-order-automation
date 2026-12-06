import assert from 'node:assert/strict';
import { test } from 'node:test';

import { criarHistorico } from '../src/historico.js';
import { montarPrompt } from '../src/prompt.js';

const fala = (texto) => ({ role: 'user', parts: [{ text: texto }] });
const resposta = (texto) => ({ role: 'model', parts: [{ text: texto }] });

test('prompt traz a empresa, as instruções do dono e as regras', () => {
  const prompt = montarPrompt({
    empresa: { nome: 'Pizzaria Boa', endereco: 'Rua 1', instrucoes_atendimento: 'Entregamos até 22h.' },
    nomeCliente: 'Maria',
    agora: new Date('2026-11-16T15:00:00Z'),
  });
  assert.match(prompt, /"Pizzaria Boa"/);
  assert.match(prompt, /Entregamos até 22h\./);
  assert.match(prompt, /16\/11\/2026/);
  assert.match(prompt, /"Maria"/);
  assert.match(prompt, /fazer_pedido/);
  assert.match(prompt, /nunca peça/);
});

test('prompt funciona sem dados opcionais', () => {
  const prompt = montarPrompt({});
  assert.match(prompt, /nossa loja/);
  assert.doesNotMatch(prompt, /Instruções do dono/);
});

test('histórico guarda e devolve cópia (não deixa mexer por fora)', () => {
  const h = criarHistorico();
  h.adicionar('a', fala('oi'), resposta('olá'));
  const lista = h.obter('a');
  lista.push(fala('intruso'));
  assert.equal(h.obter('a').length, 2);
  assert.deepEqual(h.obter('b'), []);
});

test('histórico corta o excesso e sempre começa numa fala do cliente', () => {
  const h = criarHistorico({ max: 3 });
  h.adicionar('a', fala('1'), resposta('r1'), fala('2'), resposta('r2'));
  const lista = h.obter('a');
  assert.equal(lista[0].role, 'user');
  assert.ok(lista.length <= 3);
  assert.equal(lista.at(-1).parts[0].text, 'r2');
});

test('não deixa uma resposta de ferramenta no começo', () => {
  const h = criarHistorico({ max: 4 });
  const chamada = { role: 'model', parts: [{ functionCall: { name: 'ver_catalogo', args: {} } }] };
  const retorno = { role: 'user', parts: [{ functionResponse: { name: 'ver_catalogo', response: {} } }] };
  h.adicionar('a', fala('oi'), resposta('olá'), fala('cardápio?'), chamada, retorno, resposta('aqui está'));
  const lista = h.obter('a');
  // Cortou no meio da ferramenta: descarta até a próxima fala de texto do cliente
  // (ou fica vazio), nunca começa por functionResponse.
  assert.ok(lista.length <= 4);
  assert.ok(lista.length === 0 || (lista[0].role === 'user' && typeof lista[0].parts[0].text === 'string'));
});

test('conversa expira depois do tempo limite e limpar apaga', () => {
  let agora = 0;
  const h = criarHistorico({ ttlMs: 1000, agora: () => agora });
  h.adicionar('a', fala('oi'));
  agora = 2000;
  assert.deepEqual(h.obter('a'), []);
  h.adicionar('b', fala('oi'));
  h.limpar('b');
  assert.deepEqual(h.obter('b'), []);
});
