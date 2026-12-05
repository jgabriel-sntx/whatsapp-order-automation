import json
from decimal import Decimal

from django.contrib.auth.models import Permission
from django.test import TestCase
from django.urls import reverse

from sistema.models import Cadastro, Categoria, Cliente, Empresa, Pedido, Produto
from sistema.views import PERMISSOES_EMPRESA

TOKEN = "token-de-teste-da-pizzaria"
OUTRO_TOKEN = "token-de-teste-da-lanchonete"
TELEFONE = "5511999999999"


def criar_empresa(username, token):
    empresa = Empresa(username=username, nome=username.title(), telefone="1", endereco="Rua 1")
    empresa.set_password("Senha-Forte-2026")
    empresa.token_bot = token
    empresa.save()
    empresa.user_permissions.set(
        Permission.objects.filter(content_type__app_label="sistema", codename__in=PERMISSOES_EMPRESA)
    )
    return empresa


class ApiBase(TestCase):
    def setUp(self):
        self.empresa = criar_empresa("pizzaria", TOKEN)
        self.categoria = Categoria.objects.create(empresa=self.empresa, nome="Pizzas")
        self.calabresa = Produto.objects.create(
            categoria=self.categoria, nome="Calabresa", preco=Decimal("40.00")
        )
        self.antiga = Produto.objects.create(
            categoria=self.categoria, nome="Antiga", preco=Decimal("10.00"), ativo=False
        )
        self.cabecalho = {"HTTP_AUTHORIZATION": f"Bearer {TOKEN}"}

    def get(self, nome, **dados):
        return self.client.get(reverse(nome), dados, **self.cabecalho)

    def post(self, nome, corpo, args=None, cabecalho=None):
        return self.client.post(
            reverse(nome, args=args),
            data=json.dumps(corpo),
            content_type="application/json",
            **(self.cabecalho if cabecalho is None else cabecalho),
        )

    def novo_pedido(self, itens=None, telefone=TELEFONE):
        itens = itens or [{"produto_id": self.calabresa.pk, "quantidade": 2}]
        return self.post("api_pedidos", {"telefone": telefone, "itens": itens})


class AutenticacaoApiTest(ApiBase):
    def test_sem_token_recebe_401(self):
        self.assertEqual(self.client.get(reverse("api_catalogo")).status_code, 401)

    def test_token_errado_recebe_401(self):
        resposta = self.client.get(reverse("api_catalogo"), HTTP_AUTHORIZATION="Bearer errado")
        self.assertEqual(resposta.status_code, 401)

    def test_empresa_sem_token_nao_autentica_com_cabecalho_vazio(self):
        sem_token = Empresa(username="semtoken", nome="S", telefone="1", endereco="R")
        sem_token.set_password("Senha-Forte-2026")
        sem_token.save()
        resposta = self.client.get(reverse("api_catalogo"), HTTP_AUTHORIZATION="Bearer ")
        self.assertEqual(resposta.status_code, 401)

    def test_metodo_errado_recebe_405(self):
        self.assertEqual(self.post("api_catalogo", {}).status_code, 405)


class CatalogoApiTest(ApiBase):
    def test_lista_so_produtos_ativos_da_empresa(self):
        outra = criar_empresa("lanchonete", OUTRO_TOKEN)
        categoria = Categoria.objects.create(empresa=outra, nome="Lanches")
        Produto.objects.create(categoria=categoria, nome="X-Burger", preco=Decimal("20"))
        resposta = self.get("api_catalogo")
        self.assertEqual(resposta.status_code, 200)
        corpo = resposta.json()
        self.assertEqual(corpo["empresa"]["nome"], "Pizzaria")
        nomes = [p["nome"] for c in corpo["categorias"] for p in c["produtos"]]
        self.assertEqual(nomes, ["Calabresa"])
        self.assertEqual(corpo["categorias"][0]["produtos"][0]["preco"], "40.00")


class ClienteApiTest(ApiBase):
    def test_cria_cliente_com_cadastro(self):
        resposta = self.post("api_cliente", {"telefone": "+55 (11) 99999-9999", "nome": "Maria"})
        self.assertEqual(resposta.status_code, 201)
        cliente = Cliente.objects.get(telefone=TELEFONE)
        self.assertEqual(cliente.nome, "Maria")
        self.assertTrue(Cadastro.objects.filter(empresa=self.empresa, cliente=cliente).exists())

    def test_mesmo_telefone_nao_duplica(self):
        self.post("api_cliente", {"telefone": TELEFONE, "nome": "Maria"})
        resposta = self.post("api_cliente", {"telefone": TELEFONE, "endereco": "Rua A, 1"})
        self.assertEqual(resposta.status_code, 200)
        self.assertEqual(Cliente.objects.filter(telefone=TELEFONE).count(), 1)
        self.assertEqual(Cliente.objects.get(telefone=TELEFONE).endereco, "Rua A, 1")

    def test_telefone_invalido_e_json_invalido(self):
        self.assertEqual(self.post("api_cliente", {"telefone": "123"}).status_code, 400)
        resposta = self.client.post(
            reverse("api_cliente"), data="não é json", content_type="application/json", **self.cabecalho
        )
        self.assertEqual(resposta.status_code, 400)


class PedidosApiTest(ApiBase):
    def test_cria_pedido_com_total_calculado_no_servidor(self):
        resposta = self.novo_pedido()
        self.assertEqual(resposta.status_code, 201)
        pedido = resposta.json()["pedido"]
        self.assertEqual(pedido["total"], "80.00")
        self.assertEqual(pedido["status"], "pendente")
        self.assertEqual(pedido["itens"][0]["produto"], "Calabresa")
        self.assertTrue(Cliente.objects.filter(telefone=TELEFONE, empresa=self.empresa).exists())

    def test_itens_repetidos_somam_a_quantidade(self):
        item = {"produto_id": self.calabresa.pk, "quantidade": 1}
        resposta = self.novo_pedido([item, item, item])
        self.assertEqual(resposta.json()["pedido"]["itens"][0]["quantidade"], 3)

    def test_recusa_produto_inativo_ou_de_outra_empresa(self):
        outra = criar_empresa("lanchonete", OUTRO_TOKEN)
        categoria = Categoria.objects.create(empresa=outra, nome="Lanches")
        alheio = Produto.objects.create(categoria=categoria, nome="X-Burger", preco=Decimal("20"))
        for produto in (self.antiga, alheio):
            resposta = self.novo_pedido([{"produto_id": produto.pk, "quantidade": 1}])
            self.assertEqual(resposta.status_code, 400, produto.nome)
        self.assertEqual(Pedido.objects.count(), 0)

    def test_recusa_quantidade_invalida_e_lista_vazia(self):
        self.assertEqual(
            self.novo_pedido([{"produto_id": self.calabresa.pk, "quantidade": 0}]).status_code, 400
        )
        self.assertEqual(
            self.novo_pedido([{"produto_id": self.calabresa.pk, "quantidade": 51}]).status_code, 400
        )
        self.assertEqual(self.post("api_pedidos", {"telefone": TELEFONE, "itens": []}).status_code, 400)

    def test_lista_so_pedidos_do_telefone(self):
        self.novo_pedido()
        self.novo_pedido(telefone="5511888888888")
        resposta = self.get("api_pedidos", telefone=TELEFONE)
        self.assertEqual(resposta.status_code, 200)
        self.assertEqual(len(resposta.json()["pedidos"]), 1)

    def test_cancela_pedido_pendente(self):
        pedido_id = self.novo_pedido().json()["pedido"]["id"]
        resposta = self.post("api_pedido_cancelar", {"telefone": TELEFONE}, args=[pedido_id])
        self.assertEqual(resposta.status_code, 200)
        self.assertEqual(Pedido.objects.get(pk=pedido_id).status, "cancelado")

    def test_nao_cancela_pedido_confirmado_nem_de_outro_telefone(self):
        pedido_id = self.novo_pedido().json()["pedido"]["id"]
        resposta = self.post("api_pedido_cancelar", {"telefone": "5511777777777"}, args=[pedido_id])
        self.assertEqual(resposta.status_code, 404)
        Pedido.objects.get(pk=pedido_id).confirmar()
        resposta = self.post("api_pedido_cancelar", {"telefone": TELEFONE}, args=[pedido_id])
        self.assertEqual(resposta.status_code, 409)

    def test_empresa_nao_cancela_pedido_de_outra(self):
        pedido_id = self.novo_pedido().json()["pedido"]["id"]
        criar_empresa("lanchonete", OUTRO_TOKEN)
        resposta = self.post(
            "api_pedido_cancelar",
            {"telefone": TELEFONE},
            args=[pedido_id],
            cabecalho={"HTTP_AUTHORIZATION": f"Bearer {OUTRO_TOKEN}"},
        )
        self.assertEqual(resposta.status_code, 404)


class TelaDoTokenTest(TestCase):
    def setUp(self):
        self.empresa = criar_empresa("pizzaria", TOKEN)

    def test_visitante_vai_para_o_login(self):
        resposta = self.client.get(reverse("bot_config"))
        self.assertEqual(resposta.status_code, 302)

    def test_empresa_ve_o_token_e_gera_outro(self):
        self.client.force_login(self.empresa)
        resposta = self.client.get(reverse("bot_config"))
        self.assertContains(resposta, TOKEN)
        resposta = self.client.post(reverse("bot_config"))
        self.assertRedirects(resposta, reverse("bot_config"), fetch_redirect_response=False)
        novo = Empresa.objects.get(pk=self.empresa.pk).token_bot
        self.assertNotEqual(novo, TOKEN)
        self.assertGreaterEqual(len(novo), 32)
