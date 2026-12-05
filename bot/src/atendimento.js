import { criarExecutor } from './ferramentas.js';
import { montarPrompt } from './prompt.js';
import { rotear } from './regras.js';
import { formatarCardapio, formatarPedidos, TEXTO_AJUDA } from './texto.js';

export const MSG_NAO_TEXTO = 'Por enquanto só entendo mensagens de texto 🙂 Pode escrever o que você precisa?';
export const MSG_ERRO =
  'Desculpe, tive um problema aqui. Tente de novo em instantes ou digite *atendente* para falar com uma pessoa.';
export const MSG_ATENDENTE =
  'Certo! Avisei um atendente, ele vai continuar a conversa por aqui. Se quiser voltar a falar comigo, digite *bot*.';
export const MSG_RETOMADO = 'Pronto, voltei! Como posso ajudar? 😊';

const MAX_CARACTERES = 2000;

// Orquestra o atendimento híbrido. Recebe a mensagem de um cliente e devolve a
// lista de textos a enviar. Não conhece o WhatsApp: só recebe e devolve texto.
//   1. limite de mensagens por minuto (anti-spam e anti-custo);
//   2. conversa pausada porque o cliente pediu um atendente humano;
//   3. regras (cardápio, pedidos, ajuda, atendente) sem gastar IA;
//   4. o resto vai para o Gemini, com histórico e ferramentas.
export function criarAtendimento({
  api,
  conversar,
  historico,
  limitador,
  pausaMs,
  aoTransferir = async () => {},
  agora = Date.now,
  log = console,
}) {
  const pausados = new Map();

  async function transferir({ telefone, nome, motivo }) {
    pausados.set(telefone, agora() + pausaMs);
    try {
      await aoTransferir({ telefone, nome, motivo });
    } catch (e) {
      log.error?.(`Falha ao avisar o atendente: ${e.message}`);
    }
  }

  async function responderComIA({ telefone, nome, texto }) {
    const catalogo = await api.catalogo();
    const sistema = montarPrompt({ empresa: catalogo.empresa, nomeCliente: nome, agora: new Date(agora()) });
    const fala = { role: 'user', parts: [{ text: texto.slice(0, MAX_CARACTERES) }] };
    const executar = criarExecutor({
      api,
      telefone,
      nomeCliente: nome,
      aoTransferir: (motivo) => transferir({ telefone, nome, motivo }),
    });
    const resultado = await conversar({
      sistema,
      mensagens: [...historico.obter(telefone), fala],
      executar,
    });
    historico.adicionar(telefone, fala, ...resultado.novos);
    return [resultado.texto];
  }

  return async function atender({ telefone, nome = '', texto }) {
    if (!limitador.tentar(telefone)) return [];

    const ate = pausados.get(telefone);
    const pausado = Boolean(ate) && agora() < ate;
    if (ate && !pausado) pausados.delete(telefone);

    if (!texto || !texto.trim()) return pausado ? [] : [MSG_NAO_TEXTO];

    const rota = rotear(texto);
    if (rota === 'retomar') {
      pausados.delete(telefone);
      return [MSG_RETOMADO];
    }
    if (pausado) return []; // um humano está atendendo: o bot fica calado

    try {
      switch (rota) {
        case 'atendente':
          await transferir({ telefone, nome, motivo: texto.slice(0, 200) });
          return [MSG_ATENDENTE];
        case 'cardapio':
          return [formatarCardapio(await api.catalogo())];
        case 'pedidos':
          return [formatarPedidos(await api.listarPedidos(telefone))];
        case 'ajuda':
          return [TEXTO_AJUDA];
        default:
          return await responderComIA({ telefone, nome, texto });
      }
    } catch (e) {
      log.error?.(`Erro ao atender ${telefone}: ${e.message}`);
      return [MSG_ERRO];
    }
  };
}
