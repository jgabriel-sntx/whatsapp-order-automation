# whatsapp-order-automation

Sistema de pedidos via WhatsApp em Django com gestão de catálogo, estoque e clientes, utilizando processamento híbrido por regras e IA.

Trabalho final da disciplina **Práticas de Software Web II (PSW II)**, feito em trio.

## Sumário

- [O que o sistema faz](#o-que-o-sistema-faz)
- [Tecnologias](#tecnologias)
- [Diagrama de classes](#diagrama-de-classes)
- [Como rodar o projeto](#como-rodar-o-projeto)
- [Variáveis de ambiente](#variáveis-de-ambiente)
- [Autenticação e permissões](#autenticação-e-permissões)
- [Telas e rotas](#telas-e-rotas)
- [Bot de WhatsApp](#bot-de-whatsapp)
- [Testes](#testes)
- [Estrutura de pastas](#estrutura-de-pastas)
- [Problemas comuns](#problemas-comuns)
- [Equipe](#equipe)

## O que o sistema faz

Cada **empresa** se cadastra, faz login e gerencia o próprio catálogo e os pedidos dos seus clientes:

| Módulo (CRUD completo + tela de detalhes) | O que guarda |
| --- | --- |
| Empresa | Dados da empresa e instruções de atendimento |
| Categoria | Agrupa os produtos da empresa |
| Produto | Nome, descrição, preço, imagem e se está ativo |
| Cliente | Dados do cliente (um cliente pode ser de várias empresas) |
| Pedido | Cliente, status (pendente, confirmado, finalizado, cancelado) e total |
| Item do pedido | Produto e quantidade de cada pedido |

Regras principais:

- Uma empresa só enxerga os próprios dados: abrir o registro de outra empresa devolve 404.
- Produto, categoria e cliente com pedidos não podem ser excluídos (a tela avisa o motivo).
- Pedido cancelado ou finalizado não aceita itens novos e não volta para outro status.
- Itens de pedido só aceitam produtos ativos.

## Tecnologias

- Python 3.12 ou superior e Django 6 (só **Function-Based Views**, nenhuma CBV)
- `django.contrib.auth` para login, logout e permissões
- Kaiadmin (Bootstrap 5) para a interface, com mensagens de feedback (`django.contrib.messages`)
- SQLite como banco de dados
- Node.js 22, [Baileys](https://github.com/WhiskeySockets/Baileys) e Gemini Flash no bot de WhatsApp (pasta `bot/`)

## Diagrama de classes

![Diagrama de classes](diagrama/whatsapp-order-automation-uml-v7.png)

Arquivo: [`diagrama/whatsapp-order-automation-uml-v7.png`](diagrama/whatsapp-order-automation-uml-v7.png).
O código-fonte do diagrama é o [`diagrama/diagrama.dot`](diagrama/diagrama.dot) (Graphviz).

Relacionamentos: **N:N** entre Empresa e Cliente (pela tabela `Cadastro`) e vários **1:N**
(Empresa → Categoria, Categoria → Produto, Cliente → Pedido, Pedido → ItemPedido, Produto → ItemPedido).

## Como rodar o projeto

### 1. Clonar

```bash
git clone https://github.com/jgabriel-sntx/whatsapp-order-automation.git
cd whatsapp-order-automation
```

### 2. Criar e ativar o ambiente virtual

Windows (PowerShell):

```powershell
python -m venv venv
venv\Scripts\Activate.ps1
```

Linux ou macOS:

```bash
python3 -m venv venv
source venv/bin/activate
```

### 3. Instalar as dependências

```bash
pip install -r requirements.txt
```

### 4. Criar o banco de dados

```bash
python manage.py migrate
```

### 5. Criar o superusuário inicial (para o painel `/admin/`)

```bash
python manage.py createsuperuser
```

> O superusuário serve para o painel `/admin/`. As telas do sistema são das **empresas**:
> para testar, cadastre uma empresa em `/empresas/nova/` (link "Cadastrar empresa" no topo) e entre com ela.

### 6. Rodar o servidor

```bash
python manage.py runserver
```

Abra <http://127.0.0.1:8000/>. Sem login, o sistema leva para a tela de entrada.

## Variáveis de ambiente

Todas são opcionais em desenvolvimento (veja o exemplo em [`.env.example`](.env.example)).
O Django **não lê** o arquivo `.env` sozinho: defina as variáveis no terminal antes do `runserver`.

| Variável | Para que serve | Padrão |
| --- | --- | --- |
| `DJANGO_SECRET_KEY` | Chave secreta do Django | chave de desenvolvimento |
| `DJANGO_DEBUG` | `True` ou `False` | `True` |
| `DJANGO_ALLOWED_HOSTS` | Hosts permitidos, separados por vírgula | vazio |

Exemplo no Linux: `export DJANGO_DEBUG=False`. No PowerShell: `$env:DJANGO_DEBUG="False"`.

## Autenticação e permissões

- Login e logout são FBVs que usam `AuthenticationForm` e `login()` / `logout()` do `django.contrib.auth`.
- O logout só aceita `POST` (botão "Sair" no menu do topo).
- Todas as telas, menos entrar e cadastrar empresa, usam `@login_required` e `@permission_required`.
- Ao se cadastrar, a empresa recebe as permissões nativas do Django (`view`, `add`, `change` e `delete`)
  dos módulos acima. A lista fica em `PERMISSOES_EMPRESA`, em `sistema/views.py`.
- Sem permissão, a tela mostra a página **403**. Usuário que não é empresa (como o superusuário) também recebe 403 nas telas do sistema.

## Telas e rotas

| Rota | Tela |
| --- | --- |
| `/` | Início com resumo e últimos pedidos |
| `/entrar/` e `/sair/` | Login e logout |
| `/empresas/nova/` | Cadastro público de empresa |
| `/empresas/`, `/categorias/`, `/produtos/`, `/clientes/`, `/pedidos/`, `/itens-pedido/` | Listas |
| `/<módulo>/<id>/` | Detalhes |
| `/<módulo>/nova/` ou `/novo/` | Criar |
| `/<módulo>/<id>/editar/` e `/<módulo>/<id>/excluir/` | Editar e excluir |
| `/bot/` | Token para ligar o bot de WhatsApp |
| `/api/bot/...` | API JSON usada pelo bot (exige o token da empresa) |
| `/admin/` | Painel do Django |

## Bot de WhatsApp

Além do painel, a empresa tem um **atendente virtual no WhatsApp** (pasta [`bot/`](bot/)), feito com
**Baileys** e **Gemini Flash**. Ele mostra o cardápio, registra pedidos, consulta e cancela pedidos
e chama uma pessoa quando precisa. Os pedidos caem direto no painel.

1. No painel, abra **Bot do WhatsApp** e gere o token da empresa (rode `python manage.py migrate` antes).
2. Siga o passo a passo de [`bot/README.md`](bot/README.md) (Node 22, `npm install`, `.env`, `npm start`, QR code).

A comunicação é pela API JSON em `sistema/api.py` (rotas `/api/bot/catalogo/`, `/cliente/`,
`/pedidos/` e `/pedidos/<id>/cancelar/`), autenticada pelo token da empresa.

## Testes

```bash
python manage.py test
```

Os testes ficam em `sistema/tests/` e cobrem models, formulários, login/logout, permissões,
isolamento entre empresas, os fluxos principais dos CRUDs e a API do bot.
Os testes do bot ficam em `bot/test/` (`cd bot && npm test`).

## Estrutura de pastas

```
config/             configurações do projeto (settings, urls)
sistema/            app principal: models, forms, views, api (bot), urls, admin, middleware e tests
bot/                bot de WhatsApp em Node (Baileys + Gemini)
templates/          base.html, página inicial, 403 e uma pasta por módulo
static/kaiadmin/    arquivos do tema Kaiadmin
diagrama/           diagrama de classes (PNG e fonte .dot)
```

## Problemas comuns

- **Página sem estilo:** confira se a pasta `static/` está na raiz e se `STATICFILES_DIRS` está no `settings.py`.
- **Erro 403 ao entrar com o superusuário:** ele não é uma empresa. Cadastre uma empresa em `/empresas/nova/`.
- **`no such table`:** rode `python manage.py migrate`.
- **Imagem de produto não aparece:** use `DJANGO_DEBUG=True` (as imagens ficam em `media/`).

## Equipe

- João Gabriel Matos Amaral Santos
- Deyvid
- Augusto Vanutty
