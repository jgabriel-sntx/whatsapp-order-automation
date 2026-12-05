from django.urls import path

from . import api, views

urlpatterns = [
    path("", views.index, name="index"),

    # Autenticação (FBV com django.contrib.auth).
    path("entrar/", views.login_view, name="login"),
    path("sair/", views.logout_view, name="logout"),

    # API JSON do bot de WhatsApp (autenticada por token, veja sistema/api.py).
    path("api/bot/catalogo/", api.api_catalogo, name="api_catalogo"),
    path("api/bot/cliente/", api.api_cliente, name="api_cliente"),
    path("api/bot/pedidos/", api.api_pedidos, name="api_pedidos"),
    path("api/bot/pedidos/<int:pk>/cancelar/", api.api_pedido_cancelar, name="api_pedido_cancelar"),

    # Empresa: CRUD completo.
    path("empresas/", views.empresa_list, name="empresa_list"),
    path("empresas/nova/", views.empresa_create, name="empresa_create"),
    path("empresas/<int:pk>/", views.empresa_detail, name="empresa_detail"),
    path("empresas/<int:pk>/editar/", views.empresa_update, name="empresa_update"),
    path("empresas/<int:pk>/excluir/", views.empresa_delete, name="empresa_delete"),

    # Categoria: CRUD completo.
    path("categorias/", views.categoria_list, name="categoria_list"),
    path("categorias/nova/", views.categoria_create, name="categoria_create"),
    path("categorias/<int:pk>/", views.categoria_detail, name="categoria_detail"),
    path("categorias/<int:pk>/editar/", views.categoria_update, name="categoria_update"),
    path("categorias/<int:pk>/excluir/", views.categoria_delete, name="categoria_delete"),
    
    # Cliente: CRUD completo.
    path("clientes/", views.cliente_list, name="cliente_list"),
    path("clientes/novo/", views.cliente_create, name="cliente_create"),
    path("clientes/<int:pk>/", views.cliente_detail, name="cliente_detail"),
    path("clientes/<int:pk>/editar/", views.cliente_update, name="cliente_update"),
    path("clientes/<int:pk>/excluir/", views.cliente_delete, name="cliente_delete"),

    # Produto: CRUD completo.
    path("produtos/", views.produto_list, name="produto_list"),
    path("produtos/novo/", views.produto_create, name="produto_create"),
    path("produtos/<int:pk>/", views.produto_detail, name="produto_detail"),
    path("produtos/<int:pk>/editar/", views.produto_update, name="produto_update"),
    path("produtos/<int:pk>/excluir/", views.produto_delete, name="produto_delete"),

    # Pedido: CRUD completo.
    path("pedidos/", views.pedido_list, name="pedido_list"),
    path("pedidos/novo/", views.pedido_create, name="pedido_create"),
    path("pedidos/<int:pk>/", views.pedido_detail, name="pedido_detail"),
    path("pedidos/<int:pk>/editar/", views.pedido_update, name="pedido_update"),
    path("pedidos/<int:pk>/excluir/", views.pedido_delete, name="pedido_delete"),

    # ItemPedido: CRUD completo.
    path("itens-pedido/", views.itempedido_list, name="itempedido_list"),
    path("itens-pedido/novo/", views.itempedido_create, name="itempedido_create"),
    path("itens-pedido/<int:pk>/", views.itempedido_detail, name="itempedido_detail"),
    path("itens-pedido/<int:pk>/editar/", views.itempedido_update, name="itempedido_update"),
    path("itens-pedido/<int:pk>/excluir/", views.itempedido_delete, name="itempedido_delete"),

]