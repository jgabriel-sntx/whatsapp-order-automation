# Bot de WhatsApp (Baileys + Gemini)

Atendente virtual que conversa com os clientes da empresa pelo WhatsApp. Ele mostra o cardápio,
anota pedidos, consulta e cancela pedidos e chama uma pessoa quando precisa. Tudo é gravado no
sistema Django pela API (`/api/bot/`), então os pedidos aparecem no painel.

```
Cliente no WhatsApp
      │  mensagem
      ▼
 Baileys (src/whatsapp.js) ──► atendimento (src/atendimento.js)
                                   │  regras: cardápio, pedidos, ajuda, atendente (sem IA)
                                   │  o resto ──► Gemini Flash (src/gemini.js) com ferramentas
                                   ▼
                          API do Django (src/django.js ──► sistema/api.py)
                          catálogo, clientes e pedidos no banco
```

**Atendimento híbrido:** mensagens curtas e conhecidas (`cardápio`, `meus pedidos`, `atendente`,
`ajuda`) são respondidas por regras, sem gastar IA. Frases livres ("quero duas calabresas") vão para
o Gemini, que usa ferramentas para ver o catálogo, fazer, consultar e cancelar pedidos.

## O que você precisa

- **Node.js 22 ou superior** (`node -v`).
- O sistema Django rodando e migrado (`python manage.py migrate`; há uma migration nova, a `0003`).
- Uma **chave da API do Gemini**: <https://aistudio.google.com/apikey>.
- Um **número de WhatsApp dedicado ao bot** e o celular com ele para ler o QR code.

## Como rodar

1. **Gere o token da empresa.** Rode o Django (`python manage.py runserver`), entre com a empresa e abra
   o menu **Bot do WhatsApp**. Clique em *Gerar token* e copie as duas linhas que a tela mostra.
2. **Instale as dependências do bot:**

   ```bash
   cd bot
   npm install
   ```

3. **Configure o `.env`:** copie `.env.example` para `.env` e preencha `DJANGO_API_TOKEN`
   (token do passo 1) e `GEMINI_API_KEY`.
4. **Ligue o bot:**

   ```bash
   npm start
   ```

5. **Leia o QR code** que aparece no terminal: no celular, WhatsApp → *Aparelhos conectados* →
   *Conectar um aparelho*. Na primeira vez só precisa fazer isso; a sessão fica salva em `bot/auth_info/`.
6. Do **celular de um cliente**, mande uma mensagem para o número do bot. Exemplos: `cardápio`,
   `quero duas calabresas`, `meus pedidos`, `atendente`.

## O que o cliente pode fazer

| Mensagem | O que acontece |
| --- | --- |
| `cardápio` ou `menu` | Lista categorias, produtos e preços (por regra, sem IA) |
| `meus pedidos` | Mostra os últimos pedidos e o status de cada um |
| `quero 2 calabresas` (frase livre) | O Gemini monta o pedido, pergunta o endereço, confirma e registra |
| `cancela o pedido 7` | Cancela, se o pedido ainda estiver pendente |
| `atendente` | Avisa o dono (`NUMERO_DONO`) e o bot fica calado por `PAUSA_HUMANO_MIN` minutos |
| `bot` | Depois de pedir atendente, devolve a conversa ao bot |

## Segurança

- O **preço nunca vem da IA**: o bot só informa produto e quantidade, e a API calcula o total com o banco.
- O **telefone do cliente nunca é argumento das ferramentas**: vem da conversa, então a IA não age
  em nome de outro número.
- A API só aceita pedidos com o **token da empresa** e só enxerga os dados dela.
- `bot/.env` e `bot/auth_info/` ficam fora do GitHub (`bot/.gitignore`). Quem tem a pasta `auth_info/`
  controla o WhatsApp do bot, e quem tem o token usa a API da empresa. Se vazar, gere um token novo
  no painel e apague `auth_info/`.
- Limite de mensagens por cliente (`LIMITE_MSG_POR_MINUTO`) para evitar spam e gasto com a IA.

## Limites e cuidados

- O Baileys **não é oficial**: ele usa o protocolo do WhatsApp Web. Use um número dedicado, não faça
  envio em massa e só responda a quem escreveu primeiro, para reduzir o risco de bloqueio do número.
- Um bot atende **uma empresa** (a do token). Para outra empresa, rode outra cópia com outro `.env` e outro `AUTH_DIR`.
- O histórico das conversas fica na **memória**: reiniciar o bot zera o contexto (os pedidos já gravados ficam no banco).
- O modelo padrão é `gemini-flash-latest` (sempre o Flash mais novo). Para fixar um modelo, mude `GEMINI_MODEL`.
- Só mensagens de texto são atendidas (áudio, imagem e figurinha recebem um aviso).

## Estrutura

```
bot/
  src/index.js          liga tudo
  src/whatsapp.js       Baileys: QR, reconexão, fila por cliente, "digitando..."
  src/mensagem.js       lê mensagens do Baileys (texto, grupos, LID)
  src/atendimento.js    regras + IA + pausa para atendente humano
  src/regras.js         roteador por regras
  src/texto.js          textos prontos (cardápio, pedidos, ajuda)
  src/gemini.js         conversa com o Gemini (function calling)
  src/ferramentas.js    ferramentas que o Gemini pode chamar
  src/prompt.js         instrução de sistema do atendente
  src/historico.js      memória de cada conversa
  src/limitador.js      limite de mensagens por minuto
  src/django.js         cliente HTTP da API do Django
  src/config.js         variáveis de ambiente
  test/                 testes automáticos (node:test)
```

## Testes

```bash
cd bot
npm test
```

Os testes cobrem a lógica sem precisar de internet, do WhatsApp nem do Gemini (usam versões falsas).
A conexão real com o WhatsApp e com o Gemini só se testa ligando o bot.

## Problemas comuns

- **`Variável DJANGO_API_TOKEN não definida`:** preencha o `bot/.env` (o exemplo traz textos que começam com `cole-`).
- **`Não consegui usar a API do Django`:** o Django precisa estar rodando em `DJANGO_API_URL`, com a migration `0003` aplicada e o token certo.
- **O QR não aparece ou expirou:** reinicie com `npm start`; um novo QR é gerado.
- **`Sessão encerrada pelo WhatsApp`:** apague a pasta `bot/auth_info/` e leia o QR de novo.
- **Erro do Gemini (quota, chave ou modelo):** confira `GEMINI_API_KEY` e `GEMINI_MODEL`. O cliente recebe uma mensagem de desculpas e o erro aparece no terminal.
- **O bot não responde a um cliente:** ele pode estar em pausa (o cliente pediu atendente). Peça para digitar `bot`.
