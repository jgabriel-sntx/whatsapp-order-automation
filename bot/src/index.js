import { GoogleGenAI } from '@google/genai';
import pino from 'pino';

import { criarAtendimento } from './atendimento.js';
import { carregarConfig } from './config.js';
import { criarApi } from './django.js';
import { criarIA } from './gemini.js';
import { criarHistorico } from './historico.js';
import { criarLimitador } from './limitador.js';
import { iniciarWhatsApp } from './whatsapp.js';

let config;
try {
  config = carregarConfig();
} catch (e) {
  console.error(e.message);
  process.exit(1);
}

const log = pino({ level: config.logLevel });
const api = criarApi({ url: config.apiUrl, token: config.apiToken });

// Confere a API e o token já na partida, para falhar logo se algo estiver errado.
try {
  const { empresa } = await api.catalogo();
  log.info(`API do Django ok. Atendendo pela empresa "${empresa.nome}".`);
} catch (e) {
  log.fatal(`Não consegui usar a API do Django em ${config.apiUrl}: ${e.message}`);
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey: config.geminiKey });
let whatsapp = null;

const atender = criarAtendimento({
  api,
  conversar: criarIA({ ai, modelo: config.geminiModel }),
  historico: criarHistorico({ max: config.historicoMax, ttlMs: config.historicoTtlMin * 60_000 }),
  limitador: criarLimitador({ max: config.limiteMsgPorMinuto, janelaMs: 60_000 }),
  pausaMs: config.pausaHumanoMin * 60_000,
  log,
  aoTransferir: async ({ telefone, nome, motivo }) => {
    log.info(`Atendente humano pedido por ${telefone} (${nome}): ${motivo}`);
    if (config.numeroDono && whatsapp) {
      await whatsapp.enviarParaNumero(
        config.numeroDono,
        `🔔 Cliente pediu atendente\nNome: ${nome || '(sem nome)'}\nTelefone: ${telefone}\nMotivo: ${motivo || '(não informado)'}`,
      );
    }
  },
});

whatsapp = await iniciarWhatsApp({ authDir: config.authDir, aoMensagem: atender, log });
