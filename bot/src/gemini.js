import { declaracoes } from './ferramentas.js';

export const MSG_SEM_RESPOSTA =
  'Desculpe, não consegui concluir agora. Digite *atendente* para falar com uma pessoa.';

// Conversa com o Gemini usando function calling manual: o modelo pede uma
// ferramenta, o bot executa e devolve o resultado, até o modelo responder em
// texto. "ai" é um GoogleGenAI (injetado, para poder testar sem internet).
//
// Devolve { texto, novos }: "novos" são os conteúdos desta rodada (resposta do
// modelo e resultados das ferramentas) que devem entrar no histórico.
export function criarIA({ ai, modelo, maxRodadas = 5 }) {
  return async function conversar({ sistema, mensagens, executar }) {
    const conteudos = [...mensagens];
    const novos = [];

    for (let rodada = 0; rodada < maxRodadas; rodada += 1) {
      const resposta = await ai.models.generateContent({
        model: modelo,
        contents: conteudos,
        config: {
          systemInstruction: sistema,
          tools: [{ functionDeclarations: declaracoes }],
        },
      });

      const chamadas = resposta.functionCalls ?? [];
      // Guarda o conteúdo do modelo exatamente como veio (os modelos novos exigem isso).
      const doModelo =
        resposta.candidates?.[0]?.content ??
        (chamadas.length
          ? { role: 'model', parts: chamadas.map((c) => ({ functionCall: c })) }
          : { role: 'model', parts: [{ text: resposta.text ?? '' }] });
      conteudos.push(doModelo);
      novos.push(doModelo);

      if (chamadas.length === 0) {
        const texto = (resposta.text ?? '').trim();
        return { texto: texto || MSG_SEM_RESPOSTA, novos };
      }

      const partes = [];
      for (const chamada of chamadas) {
        const resultado = await executar(chamada.name, chamada.args ?? {});
        partes.push({
          functionResponse: {
            name: chamada.name,
            ...(chamada.id ? { id: chamada.id } : {}),
            response: { result: resultado },
          },
        });
      }
      const devolucao = { role: 'user', parts: partes };
      conteudos.push(devolucao);
      novos.push(devolucao);
    }

    return { texto: MSG_SEM_RESPOSTA, novos };
  };
}
