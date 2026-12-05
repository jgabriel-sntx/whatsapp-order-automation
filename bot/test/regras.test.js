import assert from 'node:assert/strict';
import { test } from 'node:test';

import { rotear } from '../regras.js';
import { formatarCardapio, formatarPedidos, formatarPreco, normalizar } from '../texto.js';

test('normalizar tira acento, pontuação e maiúsculas', () => {
  assert.equal(normalizar('  Cardápio?! '), 'cardapio');
  assert.equal(normalizar(null), '');
});

test('mensagens curtas conhecidas são resolvidas por regra', () => {
  assert.equal(rotear('Cardápio'), 'cardapio');
  assert.equal(rotear('ver menu'), 'cardapio');
  assert.equal(rotear('meus pedidos'), 'pedidos');
  assert.equal(rotear('Quero falar com um atendente'), 'atendente');
  assert.equal(rotear('ajuda'), 'ajuda');
  assert.equal(rotear('bot'), 'retomar');
});

test('pedido em frase vai para a IA, mesmo citando "menu"', () => {
  assert.equal(rotear('quero 2 pizzas do menu'), 'ia');
  assert.equal(rotear('oi, tudo bem?'), 'ia');
  assert.equal(rotear('quero duas calabresas e uma coca'), 'ia');
  assert.equal(rotear(''), 'ia');
});

test('formatarPreco usa vírgula', () => {
  assert.equal(formatarPreco('12.5'), 'R$ 12,50');
});

test('formatarCardapio lista categorias e produtos', () => {
  const texto = formatarCardapio({
    empresa: { nome: 'Pizzaria' },
    categorias: [
      { nome: 'Pizzas', produtos: [{ nome: 'Calabresa', descricao: 'com cebola', preco: '40.00' }] },
    ],
  });
  assert.match(texto, /\*Cardápio de Pizzaria\*/);
  assert.match(texto, /• Calabresa \(com cebola\) — R\$ 40,00/);
});

test('cardápio vazio e pedidos vazios têm mensagem própria', () => {
  assert.match(formatarCardapio({ empresa: { nome: 'X' }, categorias: [] }), /ainda não foi cadastrado/);
  assert.match(formatarPedidos([]), /ainda não tem pedidos/);
});

test('formatarPedidos mostra itens, status e total', () => {
  const texto = formatarPedidos([
    { id: 7, status_texto: 'Pendente', total: '80.00', itens: [{ quantidade: 2, produto: 'Calabresa' }] },
  ]);
  assert.match(texto, /\*Pedido #7\* — Pendente/);
  assert.match(texto, /2x Calabresa/);
  assert.match(texto, /Total: R\$ 80,00/);
});
