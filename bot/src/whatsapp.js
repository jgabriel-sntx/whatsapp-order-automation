import makeWASocket, { DisconnectReason, useMultiFileAuthState } from '@whiskeysockets/baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';

import { deveIgnorar, extrairTexto, identificarCliente } from './mensagem.js';

const espera = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// "Digitando..." proporcional ao tamanho do texto, entre 0,8 s e 3 s.
const tempoDigitando = (texto) => Math.min(3000, 800 + texto.length * 15);

// Conecta ao WhatsApp (Baileys), mostra o QR na primeira vez, reconecta sozinho
// e entrega cada mensagem de cliente para aoMensagem({ telefone, nome, texto }),
// que devolve a lista de textos a responder. As mensagens de um mesmo cliente
// são tratadas uma de cada vez, na ordem em que chegaram.
export async function iniciarWhatsApp({ authDir, aoMensagem, log }) {
  const { state, saveCreds } = await useMultiFileAuthState(authDir);
  const filas = new Map();
  let socketAtual = null;
  let tentativas = 0;

  async function tratar(socket, msg) {
    const { jid, telefone, ehLid } = identificarCliente(msg.key);
    if (ehLid) log.warn(`Cliente sem telefone visível (LID): usando ${telefone} como identificador.`);
    await socket.readMessages([msg.key]);
    const textos = await aoMensagem({
      telefone,
      nome: msg.pushName ?? '',
      texto: extrairTexto(msg.message),
    });
    for (const texto of textos) {
      await socket.sendPresenceUpdate('composing', jid);
      await espera(tempoDigitando(texto));
      await socket.sendMessage(jid, { text: texto });
    }
    if (textos.length > 0) await socket.sendPresenceUpdate('paused', jid);
  }

  function conectar() {
    const socket = makeWASocket({
      auth: state,
      logger: pino({ level: 'warn' }),
      markOnlineOnConnect: false,
    });
    socketAtual = socket;

    socket.ev.on('creds.update', saveCreds);

    socket.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
      if (qr) {
        log.info('Escaneie o QR code abaixo: WhatsApp > Aparelhos conectados > Conectar um aparelho.');
        qrcode.generate(qr, { small: true });
      }
      if (connection === 'open') {
        tentativas = 0;
        log.info('WhatsApp conectado. O bot está atendendo.');
      }
      if (connection === 'close') {
        const codigo = lastDisconnect?.error?.output?.statusCode;
        if (codigo === DisconnectReason.loggedOut) {
          log.fatal(`Sessão encerrada pelo WhatsApp. Apague a pasta "${authDir}" e rode de novo para ler o QR.`);
          process.exit(1);
        }
        tentativas += 1;
        const atraso = Math.min(30_000, 2000 * 2 ** Math.min(tentativas, 4));
        log.warn(`Conexão fechada (código ${codigo ?? 'desconhecido'}). Reconectando em ${atraso / 1000}s.`);
        setTimeout(conectar, atraso);
      }
    });

    socket.ev.on('messages.upsert', ({ messages, type }) => {
      if (type !== 'notify') return;
      for (const msg of messages) {
        if (!msg.message || deveIgnorar(msg.key)) continue;
        const chave = msg.key.remoteJid;
        const anterior = filas.get(chave) ?? Promise.resolve();
        const proxima = anterior
          .then(() => tratar(socket, msg))
          .catch((e) => log.error(`Erro ao tratar mensagem de ${chave}: ${e.message}`));
        filas.set(chave, proxima);
        proxima.finally(() => {
          if (filas.get(chave) === proxima) filas.delete(chave);
        });
      }
    });
  }

  conectar();

  return {
    // Usado para avisar o dono da empresa (por exemplo, pedido de atendente).
    async enviarParaNumero(numero, texto) {
      if (!socketAtual) throw new Error('WhatsApp ainda não conectou.');
      await socketAtual.sendMessage(`${numero}@s.whatsapp.net`, { text: texto });
    },
  };
}
