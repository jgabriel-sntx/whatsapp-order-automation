// Funções puras para ler as mensagens do Baileys (fáceis de testar sem WhatsApp).

// Texto da mensagem, inclusive quando vem dentro de "mensagem temporária".
export function extrairTexto(message) {
  if (!message) return null;
  const m = message.ephemeralMessage?.message ?? message.viewOnceMessage?.message ?? message;
  return m.conversation ?? m.extendedTextMessage?.text ?? null;
}

// Ignora o que não é conversa com cliente: mensagens do próprio bot, grupos,
// status, listas de transmissão e canais.
export function deveIgnorar(key) {
  if (!key || key.fromMe) return true;
  const jid = key.remoteJid ?? '';
  return (
    jid === 'status@broadcast' ||
    jid.endsWith('@g.us') ||
    jid.endsWith('@broadcast') ||
    jid.endsWith('@newsletter')
  );
}

const somenteDigitosDoJid = (jid) => jid.split('@')[0].split(':')[0].replace(/\D/g, '');

// O Baileys 7 pode entregar o cliente como LID ("123@lid") em vez do telefone.
// Quando isso acontece, o telefone real costuma vir em remoteJidAlt.
// Responde sempre para o jid original; o telefone serve para identificar o cliente.
export function identificarCliente(key) {
  const jid = key.remoteJid;
  const jidTelefone = [jid, key.remoteJidAlt].find(
    (candidato) => typeof candidato === 'string' && candidato.endsWith('@s.whatsapp.net'),
  );
  if (jidTelefone) {
    return { jid, telefone: somenteDigitosDoJid(jidTelefone), ehLid: false };
  }
  return { jid, telefone: somenteDigitosDoJid(jid ?? ''), ehLid: true };
}
