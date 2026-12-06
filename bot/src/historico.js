// Memória da conversa de cada cliente, no formato "contents" do Gemini
// ({ role: 'user' | 'model', parts: [...] }). Fica só na memória do bot.

// Começa sempre numa mensagem de texto do cliente. Assim nunca sobra uma
// resposta de ferramenta sem a chamada que a originou.
function comecaNumaFalaDoCliente(conteudo) {
  return conteudo.role === 'user' && conteudo.parts?.some((parte) => typeof parte.text === 'string');
}

export function criarHistorico({ max = 20, ttlMs = 60 * 60 * 1000, agora = Date.now } = {}) {
  const conversas = new Map();

  function conversa(chave) {
    const atual = conversas.get(chave);
    if (atual && agora() - atual.ultimo > ttlMs) {
      conversas.delete(chave);
      return null;
    }
    return atual ?? null;
  }

  return {
    obter(chave) {
      return [...(conversa(chave)?.conteudos ?? [])];
    },

    adicionar(chave, ...novos) {
      const existente = conversa(chave) ?? { conteudos: [], ultimo: 0 };
      existente.conteudos.push(...novos);
      while (
        existente.conteudos.length > max ||
        (existente.conteudos.length > 0 && !comecaNumaFalaDoCliente(existente.conteudos[0]))
      ) {
        existente.conteudos.shift();
      }
      existente.ultimo = agora();
      conversas.set(chave, existente);
    },

    limpar(chave) {
      conversas.delete(chave);
    },
  };
}
