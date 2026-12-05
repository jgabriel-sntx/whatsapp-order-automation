from django.views.defaults import permission_denied

from .models import Empresa


# Quem não é Empresa (por exemplo, o superusuário criado só para o /admin)
# não tem request.user.empresa. Em vez de dar erro 500 nas telas do sistema,
# mostra a página 403.
class EmpresaObrigatoriaMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        return self.get_response(request)

    def process_exception(self, request, exception):
        if isinstance(exception, Empresa.DoesNotExist):
            return permission_denied(request, exception)
        return None
