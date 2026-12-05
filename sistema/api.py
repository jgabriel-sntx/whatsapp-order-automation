import json
import re
from functools import wraps

from django.db import transaction
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from .models import Cadastro, Categoria, Cliente, Empresa, ItemPedido, Pedido, Produto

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


# =============================================================================
# PEDIDOS
# =============================================================================

MAX_ITENS_POR_PEDIDO = 30
MAX_QUANTIDADE_POR_ITEM = 50


def dados_pedido(pedido):
    itens = [
        {
            "produto_id": item.produto_id,
            "produto": item.produto.nome,
            "quantidade": item.quantidade,
            "subtotal": f"{item.calcular_subtotal():.2f}",
        }
        for item in pedido.itens.select_related("produto")
    ]
    return {
        "id": pedido.pk,
        "status": pedido.status,
        "status_texto": pedido.get_status_display(),
        "criado_em": pedido.criado_em.isoformat(),
        "itens": itens,
        "total": f"{pedido.calcular_total():.2f}",
    }


# Confere a lista de itens e junta repetidos. Devolve ({produto_id: qtd}, None)
# ou (None, "mensagem de erro").
def validar_itens(itens):
    if not isinstance(itens, list) or not itens:
        return None, "Informe pelo menos um item."
    if len(itens) > MAX_ITENS_POR_PEDIDO:
        return None, f"No máximo {MAX_ITENS_POR_PEDIDO} itens por pedido."
    quantidades = {}
    for item in itens:
        try:
            produto_id = int(item["produto_id"])
            quantidade = int(item["quantidade"])
        except (KeyError, TypeError, ValueError):
            return None, "Cada item precisa de produto_id e quantidade numéricos."
        if not 1 <= quantidade <= MAX_QUANTIDADE_POR_ITEM:
            return None, f"A quantidade deve ficar entre 1 e {MAX_QUANTIDADE_POR_ITEM}."
        quantidades[produto_id] = quantidades.get(produto_id, 0) + quantidade
    return quantidades, None


# GET lista os últimos pedidos do cliente (?telefone=...); POST cria um pedido.
@require_http_methods(["GET", "POST"])
@bot_autenticado
def api_pedidos(request):
    if request.method == "GET":
        return listar_pedidos(request)
    return criar_pedido(request)


def listar_pedidos(request):
    telefone = normalizar_telefone(request.GET.get("telefone"))
    if telefone is None:
        return erro("Telefone inválido.")
    pedidos = (
        Pedido.objects.filter(cliente__empresa=request.empresa, cliente__telefone=telefone)
        .order_by("-criado_em")[:5]
    )
    return JsonResponse({"pedidos": [dados_pedido(pedido) for pedido in pedidos]})


# O preço vem sempre do banco, nunca do bot: o bot só diz produto e quantidade.
def criar_pedido(request):
    dados = corpo_json(request)
    if dados is None:
        return erro("Corpo da requisição deve ser um JSON.")
    telefone = normalizar_telefone(dados.get("telefone"))
    if telefone is None:
        return erro("Telefone inválido.")
    quantidades, mensagem = validar_itens(dados.get("itens"))
    if quantidades is None:
        return erro(mensagem)
    produtos = Produto.objects.filter(
        categoria__empresa=request.empresa, ativo=True, pk__in=quantidades.keys()
    )
    if produtos.count() != len(quantidades):
        faltando = sorted(set(quantidades) - {produto.pk for produto in produtos})
        return erro(f"Produto(s) indisponível(is): {faltando}.")
    with transaction.atomic():
        cliente, _ = obter_ou_criar_cliente(
            request.empresa,
            telefone,
            nome=str(dados.get("nome") or "").strip(),
            endereco=str(dados.get("endereco") or "").strip(),
        )
        pedido = Pedido.objects.create(cliente=cliente)
        for produto in produtos:
            ItemPedido.objects.create(
                pedido=pedido, produto=produto, quantidade=quantidades[produto.pk]
            )
    return JsonResponse({"pedido": dados_pedido(pedido)}, status=201)


# Só cancela pedido pendente e do próprio cliente (confere o telefone).
@require_POST
@bot_autenticado
def api_pedido_cancelar(request, pk):
    dados = corpo_json(request)
    if dados is None:
        return erro("Corpo da requisição deve ser um JSON.")
    telefone = normalizar_telefone(dados.get("telefone"))
    if telefone is None:
        return erro("Telefone inválido.")
    pedido = Pedido.objects.filter(
        pk=pk, cliente__empresa=request.empresa, cliente__telefone=telefone
    ).first()
    if pedido is None:
        return erro("Pedido não encontrado.", status=404)
    if pedido.status != "pendente":
        return erro(
            f"Só é possível cancelar pedidos pendentes (este está {pedido.get_status_display().lower()}).",
            status=409,
        )
    pedido.cancelar()
    return JsonResponse({"pedido": dados_pedido(pedido)})
