import { normalizar } from './texto.js';

// Parte "por regras" do atendimento híbrido: mensagens curtas e conhecidas são
// resolvidas direto (rápido e sem gastar IA). O resto vai para o Gemini.
//
// Devolve: 'retomar' | 'atendente' | 'cardapio' | 'pedidos' | 'ajuda' | 'ia'
export function rotear(texto) {
  const n = normalizar(texto);
  if (!n) return 'ia';
  const palavras = n.split(' ').length;

  if (['bot', 'voltar', 'voltar ao bot', 'retomar'].includes(n)) return 'retomar';
  if (palavras <= 5 && /\b(atendente|humano|pessoa)\b/.test(n)) return 'atendente';
  if (palavras <= 3 && /\b(cardapio|menu|catalogo|produtos)\b/.test(n)) return 'cardapio';
  if (['meus pedidos', 'meu pedido', 'pedidos', 'status', 'status do pedido', 'acompanhar pedido'].includes(n)) {
    return 'pedidos';
  }
  if (['ajuda', 'help', 'comandos', 'opcoes'].includes(n)) return 'ajuda';
  return 'ia';
}
