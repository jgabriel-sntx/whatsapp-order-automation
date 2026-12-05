// Limite de mensagens por cliente numa janela de tempo (anti-spam e controle
// do gasto com a IA). Janela deslizante, só na memória.
export function criarLimitador({ max = 15, janelaMs = 60_000, agora = Date.now } = {}) {
  const registros = new Map();

  return {
    // true se a mensagem pode ser atendida; false se o cliente passou do limite.
    tentar(chave) {
      const t = agora();
      const recentes = (registros.get(chave) ?? []).filter((momento) => t - momento < janelaMs);
      if (recentes.length >= max) {
        registros.set(chave, recentes);
        return false;
      }
      recentes.push(t);
      registros.set(chave, recentes);
      return true;
    },
  };
}
