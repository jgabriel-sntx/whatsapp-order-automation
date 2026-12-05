import json
import re
from functools import wraps

from django.db import transaction
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST

from .models import Cadastro, Categoria, Cliente, Empresa, Produto

# API JSON usada pelo bot de WhatsApp (pasta bot/). Todas as rotas exigem o
# cabeçalho "Authorization: Bearer <token_bot da empresa>". Como o bot é um
# programa (não um navegador), as rotas não usam login por sessão nem CSRF.


def erro(mensagem, status=400):
    return JsonResponse({"erro": mensagem}, status=status)


# Descobre a empresa pelo token. Sem token válido, responde 401.
def bot_autenticado(view):
    @wraps(view)
    def wrapper(request, *args, **kwargs):
        esquema, _, token = request.headers.get("Authorization", "").partition(" ")
        empresa = None
        if esquema.lower() == "bearer" and token.strip():
            empresa = Empresa.objects.filter(token_bot=token.strip()).first()
        if empresa is None:
            return erro("Token inválido ou ausente.", status=401)
        request.empresa = empresa
        return view(request, *args, **kwargs)

    return csrf_exempt(wrapper)


def corpo_json(request):
    try:
        dados = json.loads(request.body or b"{}")
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None
    return dados if isinstance(dados, dict) else None


# Telefone só com dígitos (o WhatsApp manda 5511999999999). Aceita de 8 a 15.
def normalizar_telefone(valor):
    digitos = re.sub(r"\D", "", str(valor or ""))
    return digitos if 8 <= len(digitos) <= 15 else None


def dados_cliente(cliente, criado=False):
    return {
        "id": cliente.pk,
        "nome": cliente.nome,
        "telefone": cliente.telefone,
        "endereco": cliente.endereco,
        "criado": criado,
    }


# Acha o cliente da empresa pelo telefone ou cadastra um novo (com o Cadastro
# ligando à empresa). Devolve (cliente, criado).
def obter_ou_criar_cliente(empresa, telefone, nome="", endereco=""):
    cliente = Cliente.objects.filter(empresa=empresa, telefone=telefone).first()
    if cliente is None:
        with transaction.atomic():
            cliente = Cliente.objects.create(
                nome=(nome or f"Cliente {telefone[-4:]}")[:150],
                telefone=telefone,
                endereco=(endereco or "")[:255],
            )
            Cadastro.objects.create(empresa=empresa, cliente=cliente)
        return cliente, True
    campos = []
    if nome and cliente.nome != nome[:150]:
        cliente.nome = nome[:150]
        campos.append("nome")
    if endereco and cliente.endereco != endereco[:255]:
        cliente.endereco = endereco[:255]
        campos.append("endereco")
    if campos:
        cliente.save(update_fields=campos)
    return cliente, False


# Dados da empresa e catálogo (só categorias e produtos ativos) para o bot
# montar o cardápio e o prompt da IA.
@require_GET
@bot_autenticado
def api_catalogo(request):
    empresa = request.empresa
    categorias = []
    for categoria in Categoria.objects.filter(empresa=empresa, ativo=True).order_by("nome"):
        produtos = Produto.objects.filter(categoria=categoria, ativo=True).order_by("nome")
        if not produtos:
            continue
        categorias.append(
            {
                "id": categoria.pk,
                "nome": categoria.nome,
                "descricao": categoria.descricao,
                "produtos": [
                    {
                        "id": produto.pk,
                        "nome": produto.nome,
                        "descricao": produto.descricao,
                        "preco": f"{produto.preco:.2f}",
                    }
                    for produto in produtos
                ],
            }
        )
    return JsonResponse(
        {
            "empresa": {
                "nome": empresa.nome,
                "telefone": empresa.telefone,
                "endereco": empresa.endereco,
                "instrucoes_atendimento": empresa.instrucoes_atendimento,
            },
            "categorias": categorias,
        }
    )


# Cadastra (ou atualiza nome/endereço de) um cliente pelo telefone do WhatsApp.
@require_POST
@bot_autenticado
def api_cliente(request):
    dados = corpo_json(request)
    if dados is None:
        return erro("Corpo da requisição deve ser um JSON.")
    telefone = normalizar_telefone(dados.get("telefone"))
    if telefone is None:
        return erro("Telefone inválido.")
    cliente, criado = obter_ou_criar_cliente(
        request.empresa,
        telefone,
        nome=str(dados.get("nome") or "").strip(),
        endereco=str(dados.get("endereco") or "").strip(),
    )
    return JsonResponse(dados_cliente(cliente, criado), status=201 if criado else 200)
