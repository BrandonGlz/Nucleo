from django.contrib.auth import authenticate
from django.contrib.auth.models import update_last_login
from django.db import transaction
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.auditoria.models import RegistroAuditoria
from apps.auditoria.servicios import registrar
from apps.avisos import servicios as avisos
from apps.usuarios import seguridad
from apps.usuarios.models import Sesion, TelefonoPush, Usuario
from apps.usuarios.serializers import (
    CambiarPasswordSerializer,
    CierreSesionSerializer,
    LoginSerializer,
    LoteUsuariosSerializer,
    TelefonoSerializer,
    UsuarioSerializer,
)
from common import roles
from common.autenticacion import (
    cerrar_sesion,
    cerrar_sesiones,
    crear_sesion,
    es_cliente_web,
    poner_cookie_sesion,
    quitar_cookie_sesion,
)
from common.lotes import buscar_todos
from common.permissions import PermisoPorRol
from common.red import LimitePorIP
from common.scoping import usuarios_gestionables

Accion = RegistroAuditoria.Accion


class LoginView(APIView):
    """Inicia sesión con correo y contraseña y devuelve el token de la API.

    Con la verificación en dos pasos activa hace falta además ``codigo`` (de la app de
    autenticación o de recuperación); sin él responde 401 con ``requiere_codigo``.
    ``configurar_segundo_factor`` avisa que el rol la exige y la cuenta aún no la tiene.
    """

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [LimitePorIP]
    throttle_scope = "login"

    def _rechazo(self, request, correo, motivo, detalle, **extra):
        conocido = Usuario.objects.filter(correo__iexact=correo).first()
        registrar(
            Accion.LOGIN_FALLIDO,
            usuario=conocido,
            correo=correo,
            request=request,
            descripcion=motivo,
        )
        return Response({"detail": detalle, **extra}, status=status.HTTP_401_UNAUTHORIZED)

    def post(self, request):
        entrada = LoginSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        datos = entrada.validated_data
        usuario = authenticate(request, correo=datos["correo"], password=datos["password"])
        if usuario is None:
            return self._rechazo(
                request,
                datos["correo"],
                "Correo o contraseña incorrectos, o cuenta inactiva",
                "Correo o contraseña incorrectos, o la cuenta no está activa.",
            )
        factor = seguridad.segundo_factor_activo(usuario)
        if factor is not None:
            codigo = datos.get("codigo", "")
            if not codigo:
                return Response(
                    {
                        "detail": "Escribe el código de tu app de autenticación.",
                        "requiere_codigo": True,
                    },
                    status=status.HTTP_401_UNAUTHORIZED,
                )
            if seguridad.verificar_codigo(factor, codigo) is None:
                return self._rechazo(
                    request,
                    datos["correo"],
                    "Código de verificación incorrecto",
                    "El código no es válido.",
                    requiere_codigo=True,
                )
        sesion, clave = crear_sesion(usuario, request)
        update_last_login(None, usuario)
        if "token_expo" in datos:
            # Un teléfono pertenece a una sola persona y a la sesión que lo registró: si
            # cambia de usuario o de sesión, se reasigna; al cerrar esa sesión la FK lo borra.
            TelefonoPush.objects.update_or_create(
                token_expo=datos["token_expo"],
                defaults={
                    "usuario": usuario,
                    "plataforma": datos["plataforma"],
                    "sesion": sesion,
                },
            )
        registrar(
            Accion.LOGIN,
            usuario=usuario,
            request=request,
            descripcion="Con verificación en dos pasos" if factor else "",
        )
        cuerpo = {
            "token": clave,
            "usuario": UsuarioSerializer(usuario, context={"request": request}).data,
            "configurar_segundo_factor": factor is None and seguridad.es_obligatorio(usuario),
        }
        if es_cliente_web(request):
            # La web recibe la sesión en una cookie HttpOnly y nunca ve el token.
            del cuerpo["token"]
            return poner_cookie_sesion(Response(cuerpo), clave)
        return Response(cuerpo)


class LogoutView(APIView):
    """Cierra la sesión actual (solo este navegador o teléfono) y, si la app lo envía, quita el
    teléfono de los push."""

    def post(self, request):
        entrada = CierreSesionSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        token_expo = entrada.validated_data.get("token_expo")
        if token_expo:
            TelefonoPush.objects.filter(usuario=request.user, token_expo=token_expo).delete()
        if isinstance(request.auth, Sesion):
            cerrar_sesion(request.auth)
        registrar(Accion.LOGOUT)
        return quitar_cookie_sesion(Response(status=status.HTTP_204_NO_CONTENT))


class TelefonoView(APIView):
    """Activa (``POST``) o desactiva (``DELETE``) los push en el teléfono de la sesión.

    Lo usa el interruptor «Notificaciones push» del perfil de la app sin cerrar sesión.
    """

    def post(self, request):
        entrada = TelefonoSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        datos = entrada.validated_data
        if "plataforma" not in datos:
            raise ValidationError({"plataforma": "Indique la plataforma del teléfono."})
        TelefonoPush.objects.update_or_create(
            token_expo=datos["token_expo"],
            defaults={
                "usuario": request.user,
                "plataforma": datos["plataforma"],
                "sesion": request.auth if isinstance(request.auth, Sesion) else None,
            },
        )
        return Response(status=status.HTTP_204_NO_CONTENT)

    def delete(self, request):
        entrada = TelefonoSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        TelefonoPush.objects.filter(
            usuario=request.user, token_expo=entrada.validated_data["token_expo"]
        ).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(APIView):
    """Datos del usuario autenticado."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(UsuarioSerializer(request.user, context={"request": request}).data)


class CambiarPasswordView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        entrada = CambiarPasswordSerializer(data=request.data, context={"request": request})
        entrada.is_valid(raise_exception=True)
        if not request.user.check_password(entrada.validated_data["password_actual"]):
            return Response(
                {"password_actual": ["La contraseña actual no es correcta."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
        request.user.set_password(entrada.validated_data["password_nueva"])
        request.user.debe_cambiar_password = False
        request.user.save(update_fields=["password", "debe_cambiar_password"])
        cerrar_sesiones(request.user)
        return quitar_cookie_sesion(Response(status=status.HTTP_204_NO_CONTENT))


class UsuarioViewSet(viewsets.ModelViewSet):
    """Alta, consulta, edición y baja de usuarios.

    El administrador gestiona toda su organización; el supervisor, solo a los
    operadores de su área. La baja marca la cuenta como inactiva.
    """

    serializer_class = UsuarioSerializer
    permission_classes = [PermisoPorRol]
    roles_lectura = (roles.ADMIN, roles.SUPERVISOR)
    roles_escritura = (roles.ADMIN, roles.SUPERVISOR)
    roles_acciones = {"lote": (roles.ADMIN,)}

    def get_queryset(self):
        return usuarios_gestionables(self.request.user).select_related("rol", "estado_usuario")

    def perform_create(self, serializer):
        usuario = serializer.save()
        avisos.usuario_alta(usuario, self.request.user)

    def perform_update(self, serializer):
        antes = serializer.instance
        rol, area, estado = antes.rol_id, antes.area_id, antes.estado_usuario_id
        cambia_password = "password" in serializer.validated_data
        usuario = serializer.save()
        # Una cuenta que se desactiva/bloquea o cuya contraseña cambia no puede conservar sus
        # sesiones (ni sus teléfonos de push): al reactivarla, la cookie anterior ya no sirve.
        if cambia_password or (
            usuario.estado_usuario_id != estado
            and usuario.estado_usuario_id in avisos.ESTADOS_BAJA
        ):
            cerrar_sesiones(usuario)
        actor = self.request.user
        if usuario.estado_usuario_id != estado:
            if usuario.estado_usuario_id in avisos.ESTADOS_BAJA:
                avisos.usuario_baja(usuario, actor)
            elif usuario.estado_usuario_id == roles.USUARIO_ACTIVO:
                avisos.usuario_reactivado(usuario, actor)
        avisos.usuario_cambio(usuario, rol, area, actor)

    def perform_destroy(self, instancia):
        anterior = instancia.estado_usuario_id
        instancia.estado_usuario_id = roles.USUARIO_INACTIVO
        instancia.save(update_fields=["estado_usuario"])
        cerrar_sesiones(instancia)
        if anterior != roles.USUARIO_INACTIVO:
            avisos.usuario_baja(instancia, self.request.user)

    @action(detail=False, methods=["post"])
    def lote(self, request):
        """Activa, desactiva o cambia de área a varias cuentas en una sola transacción.

        Cada cuenta pasa por la misma validación y los mismos efectos que su edición individual
        (cierre de sesiones, avisos y bitácora). Las que no se pueden cambiar se omiten con su
        motivo y las demás se guardan.
        """
        contexto = self.get_serializer_context()
        entrada = LoteUsuariosSerializer(data=request.data, context=contexto)
        entrada.is_valid(raise_exception=True)
        datos = entrada.validated_data
        cambiados, omitidos = [], []
        with transaction.atomic():
            for usuario in buscar_todos(
                usuarios_gestionables(request.user).select_related("rol", "estado_usuario"),
                datos["usuarios"],
                "usuarios",
                "Algún usuario no existe o no es de la organización.",
            ):
                motivo = self._motivo_para_omitir(usuario, datos)
                if motivo is None:
                    cambios = UsuarioSerializer(
                        usuario, data=self._cambios_de_lote(datos), partial=True, context=contexto
                    )
                    if cambios.is_valid():
                        self.perform_update(cambios)
                        cambiados.append(cambios.data)
                        continue
                    motivo = " ".join(str(m) for lista in cambios.errors.values() for m in lista)
                omitidos.append(
                    {"num": usuario.pk, "nombre": usuario.get_full_name(), "motivo": motivo}
                )
        return Response(
            {
                "accion": datos["accion"],
                "hechos": [usuario["num"] for usuario in cambiados],
                "omitidos": omitidos,
                "usuarios": cambiados,
            }
        )

    @staticmethod
    def _cambios_de_lote(datos):
        if datos["accion"] == LoteUsuariosSerializer.CAMBIAR_AREA:
            return {"area": datos["area"].pk if datos["area"] else None}
        activar = datos["accion"] == LoteUsuariosSerializer.ACTIVAR
        return {"estado_usuario": roles.USUARIO_ACTIVO if activar else roles.USUARIO_INACTIVO}

    def _motivo_para_omitir(self, usuario, datos):
        """Por qué esa cuenta queda fuera antes de validar el cambio, o ``None``."""
        accion = datos["accion"]
        if accion == LoteUsuariosSerializer.CAMBIAR_AREA:
            area = datos["area"]
            if usuario.area_id == (area.pk if area else None):
                return f"Ya está en {area.nombre}." if area else "Ya tiene todas las áreas."
            return None
        if accion == LoteUsuariosSerializer.ACTIVAR:
            activa = usuario.estado_usuario_id == roles.USUARIO_ACTIVO
            return "La cuenta ya está activa." if activa else None
        if usuario.pk == self.request.user.pk:
            return "No puedes desactivar tu propia cuenta."
        inactiva = usuario.estado_usuario_id == roles.USUARIO_INACTIVO
        return "La cuenta ya está inactiva." if inactiva else None
