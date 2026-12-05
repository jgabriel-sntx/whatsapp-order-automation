import assert from 'node:assert/strict';
import { test } from 'node:test';

import { criarLimitador } from '../src/limitador.js';
import { deveIgnorar, extrairTexto, identificarCliente } from '../src/mensagem.js';

test('extrai texto simples, de resposta e de mensagem temporária', () => {
  assert.equal(extrairTexto({ conversation: 'oi' }), 'oi');
  assert.equal(extrairTexto({ extendedTextMessage: { text: 'olá' } }), 'olá');
  assert.equal(extrairTexto({ ephemeralMessage: { message: { conversation: 'temporária' } } }), 'temporária');
  assert.equal(extrairTexto({ imageMessage: {} }), null);
  assert.equal(extrairTexto(undefined), null);
});

test('ignora mensagens do próprio bot, grupos, status e canais', () => {
  assert.equal(deveIgnorar({ fromMe: true, remoteJid: '5511@s.whatsapp.net' }), true);
  assert.equal(deveIgnorar({ remoteJid: '123@g.us' }), true);
  assert.equal(deveIgnorar({ remoteJid: 'status@broadcast' }), true);
  assert.equal(deveIgnorar({ remoteJid: '123@newsletter' }), true);
  assert.equal(deveIgnorar({ remoteJid: '5511999999999@s.whatsapp.net' }), false);
});

test('identifica o telefone pelo jid normal', () => {
  const c = identificarCliente({ remoteJid: '5511999999999@s.whatsapp.net' });
  assert.deepEqual(c, { jid: '5511999999999@s.whatsapp.net', telefone: '5511999999999', ehLid: false });
});

test('com LID, usa o telefone de remoteJidAlt mas responde para o jid original', () => {
  const c = identificarCliente({
    remoteJid: '98765432101234@lid',
    remoteJidAlt: '5511988887777:12@s.whatsapp.net',
  });
  assert.equal(c.jid, '98765432101234@lid');
  assert.equal(c.telefone, '5511988887777');
  assert.equal(c.ehLid, false);
});

test('LID sem telefone usa o número do LID e avisa com ehLid', () => {
  const c = identificarCliente({ remoteJid: '98765432101234@lid' });
  assert.equal(c.telefone, '98765432101234');
  assert.equal(c.ehLid, true);
});

test('limitador bloqueia o excesso e libera depois da janela', () => {
  let agora = 0;
  const l = criarLimitador({ max: 2, janelaMs: 1000, agora: () => agora });
  assert.equal(l.tentar('a'), true);
  assert.equal(l.tentar('a'), true);
  assert.equal(l.tentar('a'), false);
  assert.equal(l.tentar('b'), true); // cada cliente tem o seu limite
  agora = 1500;
  assert.equal(l.tentar('a'), true);
});
