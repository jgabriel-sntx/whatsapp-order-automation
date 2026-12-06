import assert from 'node:assert/strict';
import { test } from 'node:test';

import { carregarConfig } from '../src/config.js';

const base = { DJANGO_API_TOKEN: 'tok', GEMINI_API_KEY: 'chave' };

test('usa valores padrão e tira a barra final da URL', () => {
  const c = carregarConfig({ ...base, DJANGO_API_URL: 'http://x/api/bot/' });
  assert.equal(c.apiUrl, 'http://x/api/bot');
  assert.equal(c.geminiModel, 'gemini-flash-latest');
  assert.equal(c.limiteMsgPorMinuto, 15);
});

test('recusa token ausente ou ainda com o texto do exemplo', () => {
  assert.throws(() => carregarConfig({ GEMINI_API_KEY: 'chave' }), /DJANGO_API_TOKEN/);
  assert.throws(() => carregarConfig({ ...base, GEMINI_API_KEY: 'cole-sua-chave-aqui' }), /GEMINI_API_KEY/);
});

test('número inválido dá erro claro e o número do dono fica só com dígitos', () => {
  assert.throws(() => carregarConfig({ ...base, LIMITE_MSG_POR_MINUTO: 'abc' }), /LIMITE_MSG_POR_MINUTO/);
  assert.equal(carregarConfig({ ...base, NUMERO_DONO: '+55 (11) 99999-9999' }).numeroDono, '5511999999999');
});
