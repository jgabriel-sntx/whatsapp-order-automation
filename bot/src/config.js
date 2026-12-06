// Lê as variáveis de ambiente (arquivo bot/.env) e valida o que é obrigatório.

function obrigatoria(env, nome) {
  const valor = (env[nome] ?? '').trim();
  if (!valor || valor.startsWith('cole-')) {
    throw new Error(`Variável ${nome} não definida. Veja bot/.env.example.`);
  }
  return valor;
}

function numero(env, nome, padrao) {
  const bruto = env[nome];
  if (bruto === undefined || bruto === '') return padrao;
  const valor = Number(bruto);
  if (!Number.isFinite(valor) || valor <= 0) {
    throw new Error(`Variável ${nome} precisa ser um número maior que zero.`);
  }
  return valor;
}

export function carregarConfig(env = process.env) {
  return {
    apiUrl: (env.DJANGO_API_URL || 'http://127.0.0.1:8000/api/bot').replace(/\/+$/, ''),
    apiToken: obrigatoria(env, 'DJANGO_API_TOKEN'),
    geminiKey: obrigatoria(env, 'GEMINI_API_KEY'),
    geminiModel: env.GEMINI_MODEL || 'gemini-flash-latest',
    numeroDono: (env.NUMERO_DONO || '').replace(/\D/g, ''),
    limiteMsgPorMinuto: numero(env, 'LIMITE_MSG_POR_MINUTO', 15),
    pausaHumanoMin: numero(env, 'PAUSA_HUMANO_MIN', 30),
    historicoMax: 20,
    historicoTtlMin: 60,
    authDir: env.AUTH_DIR || 'auth_info',
    logLevel: env.LOG_LEVEL || 'info',
  };
}
