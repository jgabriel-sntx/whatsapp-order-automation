from decimal import Decimal

from django.contrib.auth.models import Permission, User
from django.test import TestCase
from django.urls import reverse

from sistema.models import Cadastro, Categoria, Cliente, Empresa, ItemPedido, Pedido, Produto
from sistema.views import PERMISSOES_EMPRESA

SENHA = "Senha-Forte-2026"


def criar_empresa(username, com_permissoes=True):
    empresa = Empresa(username=username, nome=username.title(), telefone="1", endereco="Rua 1")
    empresa.set_password(SENHA)
    empresa.save()
    if com_permissoes:
        empresa.user_permissions.set(
            Permission.objects.filter(
                content_type__app_label="sistema", codename__in=PERMISSOES_EMPRESA
            )
        )
    return empresa


def criar_dados(empresa):
    categoria = Categoria.objects.create(empresa=empresa, nome="Pizzas")
    produto = Produto.objects.create(categoria=categoria, nome="Calabresa", preco=Decimal("10"))
    cliente = Cliente.objects.create(nome="Maria", telefone="1", endereco="Rua X")
    Cadastro.objects.create(empresa=empresa, cliente=cliente)
    pedido = Pedido.objects.create(cliente=cliente)
    item = ItemPedido.objects.create(pedido=pedido, produto=produto, quantidade=2)
    return categoria, produto, cliente, pedido, item


class LoginLogoutTest(TestCase):
    def setUp(self):
        self.empresa = criar_empresa("pizzaria")

    def test_tela_de_login_abre(self):
        self.assertEqual(self.client.get(reverse("login")).status_code, 200)

    def test_login_valido_vai_para_o_inicio(self):
        resposta = self.client.post(reverse("login"), {"username": "pizzaria", "password": SENHA})
        self.assertRedirects(resposta, reverse("index"), fetch_redirect_response=False)

    def test_login_invalido_continua_na_tela(self):
        resposta = self.client.post(reverse("login"), {"username": "pizzaria", "password": "errada"})
        self.assertEqual(resposta.status_code, 200)

    def test_next_do_mesmo_site_e_respeitado(self):
        resposta = self.client.post(
            reverse("login"),
            {"username": "pizzaria", "password": SENHA, "next": reverse("produto_list")},
        )
        self.assertRedirects(resposta, reverse("produto_list"), fetch_redirect_response=False)

    def test_next_de_outro_site_e_ignorado(self):
        resposta = self.client.post(
            reverse("login"),
            {"username": "pizzaria", "password": SENHA, "next": "https://site-malicioso.com/"},
        )
        self.assertRedirects(resposta, reverse("index"), fetch_redirect_response=False)

    def test_logout_so_aceita_post(self):
        self.client.force_login(self.empresa)
        self.assertEqual(self.client.get(reverse("logout")).status_code, 405)

    def test_logout_encerra_a_sessao(self):
        self.client.force_login(self.empresa)
        resposta = self.client.post(reverse("logout"))
        self.assertRedirects(resposta, reverse("login"), fetch_redirect_response=False)
        resposta = self.client.get(reverse("index"))
        self.assertEqual(resposta.status_code, 302)


class CadastroEmpresaTest(TestCase):
    def test_cadastro_cria_empresa_com_permissoes(self):
        resposta = self.client.post(
            reverse("empresa_create"),
            {
                "username": "padaria",
                "password1": SENHA,
                "password2": SENHA,
                "nome": "Padaria",
                "telefone": "11999999999",
                "endereco": "Rua das Flores, 10",
            },
        )
        self.assertRedirects(resposta, reverse("login"), fetch_redirect_response=False)
        empresa = Empresa.objects.get(username="padaria")
        self.assertTrue(empresa.has_perm("sistema.add_produto"))
        self.assertTrue(empresa.has_perm("sistema.view_pedido"))


class AcessoTest(TestCase):
    def setUp(self):
        self.empresa = criar_empresa("pizzaria")

    def test_visitante_vai_para_o_login(self):
        resposta = self.client.get(reverse("produto_list"))
        esperado = reverse("login") + "?next=" + reverse("produto_list")
        self.assertRedirects(resposta, esperado, fetch_redirect_response=False)

    def test_empresa_abre_todas_as_listas(self):
        self.client.force_login(self.empresa)
        for nome in [
            "index", "empresa_list", "categoria_list", "produto_list",
            "cliente_list", "pedido_list", "itempedido_list",
        ]:
            self.assertEqual(self.client.get(reverse(nome)).status_code, 200, nome)

    def test_usuario_sem_permissao_recebe_403(self):
        sem_permissao = criar_empresa("semperm", com_permissoes=False)
        self.client.force_login(sem_permissao)
        self.assertEqual(self.client.get(reverse("produto_create")).status_code, 403)

    def test_superusuario_sem_empresa_recebe_403(self):
        admin = User.objects.create_superuser("admin", "a@a.com", SENHA)
        self.client.force_login(admin)
        self.assertEqual(self.client.get(reverse("produto_list")).status_code, 403)


class EscopoPorEmpresaTest(TestCase):
    def setUp(self):
        self.empresa = criar_empresa("pizzaria")
        self.outra = criar_empresa("lanchonete")
        self.categoria, self.produto, self.cliente, self.pedido, self.item = criar_dados(self.outra)
        self.client.force_login(self.empresa)

    def test_detalhes_de_outra_empresa_dao_404(self):
        for nome, objeto in [
            ("categoria_detail", self.categoria),
            ("produto_detail", self.produto),
            ("cliente_detail", self.cliente),
            ("pedido_detail", self.pedido),
            ("itempedido_detail", self.item),
        ]:
            self.assertEqual(self.client.get(reverse(nome, args=[objeto.pk])).status_code, 404, nome)

    def test_lista_nao_mostra_dados_de_outra_empresa(self):
        resposta = self.client.get(reverse("produto_list"))
        self.assertNotContains(resposta, "Calabresa")

    def test_nao_exclui_registro_de_outra_empresa(self):
        resposta = self.client.post(reverse("produto_delete", args=[self.produto.pk]))
        self.assertEqual(resposta.status_code, 404)
        self.assertTrue(Produto.objects.filter(pk=self.produto.pk).exists())


class CrudTest(TestCase):
    def setUp(self):
        self.empresa = criar_empresa("pizzaria")
        self.categoria, self.produto, self.cliente, self.pedido, self.item = criar_dados(self.empresa)
        self.client.force_login(self.empresa)

    def test_categoria_nova_fica_na_empresa_logada(self):
        resposta = self.client.post(
            reverse("categoria_create"), {"nome": "Bebidas", "descricao": "", "ativo": "on"}
        )
        categoria = Categoria.objects.get(nome="Bebidas")
        self.assertEqual(categoria.empresa.pk, self.empresa.pk)
        self.assertRedirects(
            resposta, reverse("categoria_detail", args=[categoria.pk]), fetch_redirect_response=False
        )

    def test_cliente_novo_gera_cadastro(self):
        self.client.post(
            reverse("cliente_create"),
            {"nome": "João", "telefone": "2", "endereco": "Rua Y", "observacoes": ""},
        )
        cliente = Cliente.objects.get(nome="João")
        self.assertTrue(Cadastro.objects.filter(empresa=self.empresa, cliente=cliente).exists())

    def test_produto_com_item_de_pedido_nao_e_excluido(self):
        resposta = self.client.post(reverse("produto_delete", args=[self.produto.pk]))
        self.assertRedirects(
            resposta, reverse("produto_detail", args=[self.produto.pk]), fetch_redirect_response=False
        )
        self.assertTrue(Produto.objects.filter(pk=self.produto.pk).exists())

    def test_item_de_pedido_finalizado_nao_pode_ser_alterado(self):
        self.pedido.finalizar()
        resposta = self.client.post(
            reverse("itempedido_update", args=[self.item.pk]),
            {"pedido": self.pedido.pk, "produto": self.produto.pk, "quantidade": 5},
        )
        self.assertRedirects(
            resposta, reverse("itempedido_detail", args=[self.item.pk]), fetch_redirect_response=False
        )
        self.item.refresh_from_db()
        self.assertEqual(self.item.quantidade, 2)

    def test_inicio_mostra_os_numeros_da_empresa(self):
        resposta = self.client.get(reverse("index"))
        self.assertEqual(resposta.context["total_produtos"], 1)
        self.assertEqual(resposta.context["total_pedidos"], 1)
        self.assertEqual(resposta.context["total_pendentes"], 1)
