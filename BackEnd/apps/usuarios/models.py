"""Modelo de usuario de Núcleo (tabla ``usuario``)."""

from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q
from django.db.models.functions import Now

from common import roles
from common.cifrado import CampoCifrado
from common.validadores import validar_correo


class UsuarioManager(BaseUserManager):
    use_in_migrations = False

    def create_user(self, correo, password=None, **campos):
        if not correo:
            raise ValueError("El correo es obligatorio.")
        # Valores por defecto solo si no llegan ni el objeto ni el id (si no, el id pisa al objeto).
        if "estado_usuario" not in campos:
            campos.setdefault("estado_usuario_id", roles.USUARIO_ACTIVO)
        if "rol" not in campos:
            campos.setdefault("rol_id", roles.OPERADOR)
        usuario = self.model(correo=self.normalize_email(correo), **campos)
        usuario.set_password(password)
        usuario.save(using=self._db)
        return usuario

    def create_superuser(self, correo, password=None, **campos):
        """Crea un administrador de plataforma: el único rol sin organización."""
        campos["rol_id"] = roles.ADMIN_PLATAFORMA
        campos["organizacion"] = None
        campos["area"] = None
        return self.create_user(correo, password, **campos)


class Usuario(AbstractBaseUser):
    """Persona que accede a la aplicación web o móvil.

    Sirve como modelo de usuario de Django. No usa ``PermissionsMixin``: los
    permisos salen del rol (``rol_codigo``) y no hay tablas de grupos propias. Solo el
    administrador de plataforma, que pertenece al equipo de Núcleo, no tiene organización.
    """

    num = models.AutoField(primary_key=True)
    organizacion = models.ForeignKey(
        "organizaciones.Organizacion",
        on_delete=models.PROTECT,
        db_column="organizacion_num",
        related_name="usuarios",
        null=True,
        blank=True,
    )
    area = models.ForeignKey(
        "organizaciones.Area",
        on_delete=models.PROTECT,
        db_column="area_num",
        related_name="usuarios",
        null=True,
        blank=True,
    )
    rol = models.ForeignKey(
        "catalogos.Rol",
        on_delete=models.PROTECT,
        db_column="rol_codigo",
        related_name="usuarios",
    )
    estado_usuario = models.ForeignKey(
        "catalogos.EstadoUsuario",
        on_delete=models.PROTECT,
        db_column="estado_usuario_codigo",
        related_name="usuarios",
        default=roles.USUARIO_ACTIVO,
    )
    nombre = models.CharField(max_length=60)
    primer_apellido = models.CharField(max_length=60)
    segundo_apellido = models.CharField(max_length=60, null=True, blank=True)
    correo = models.EmailField(max_length=150, unique=True, validators=[validar_correo])
    # Dato personal: se guarda cifrado (common/cifrado.py); el serializador limita a 15 caracteres.
    telefono = CampoCifrado(null=True, blank=True)
    # Un operador usa el agente IA en la app solo si un administrador o supervisor se lo
    # permite; los demás roles siempre lo tienen.
    acceso_agente = models.BooleanField(db_default=False, default=False)
    # Cuenta creada con contraseña temporal: la web pide cambiarla al entrar.
    debe_cambiar_password = models.BooleanField(db_default=False, default=False)
    # Foto de perfil: ruta relativa a MEDIA_ROOT («fotos/<aleatorio>.webp», 256×256). La sube y la
    # quita solo la propia persona (apps/usuarios/fotos.py).
    foto = models.CharField(max_length=100, null=True, blank=True)
    last_login = models.DateTimeField(db_column="ultimo_acceso", null=True, blank=True)
    fecha_registro = models.DateTimeField(db_default=Now(), editable=False)

    objects = UsuarioManager()

    USERNAME_FIELD = "correo"
    EMAIL_FIELD = "correo"
    REQUIRED_FIELDS = ["nombre", "primer_apellido"]

    class Meta:
        db_table = "usuario"
        ordering = ["primer_apellido", "nombre"]
        verbose_name = "usuario"
        verbose_name_plural = "usuarios"
        indexes = [
            models.Index(fields=["organizacion", "area"], name="idx_usuario_organizacion"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(rol=roles.ADMIN_PLATAFORMA, organizacion__isnull=True)
                    | (~Q(rol=roles.ADMIN_PLATAFORMA) & Q(organizacion__isnull=False))
                ),
                name="ck_usuario_adminplat_sin_organizacion",
            ),
        ]

    def __str__(self):
        return f"{self.get_full_name()} <{self.correo}>"

    def clean(self):
        super().clean()
        if self.rol_id == roles.ADMIN_PLATAFORMA:
            if self.organizacion_id or self.area_id:
                raise ValidationError(
                    {"organizacion": "El administrador de plataforma no tiene organización."}
                )
            return
        if not self.organizacion_id:
            raise ValidationError({"organizacion": "Este rol requiere una organización."})
        if (
            self.area_id
            and self.organizacion_id
            and self.area.organizacion_id != self.organizacion_id
        ):
            raise ValidationError(
                {"area": "El área debe pertenecer a la organización del usuario."}
            )
        if self.rol_id in (roles.SUPERVISOR, roles.OPERADOR) and not self.area_id:
            raise ValidationError({"area": "Los supervisores y operadores requieren un área."})

    def get_full_name(self):
        partes = [self.nombre, self.primer_apellido, self.segundo_apellido]
        return " ".join(p for p in partes if p)

    def get_short_name(self):
        return self.nombre

    # --- Estado y permisos derivados del catálogo y del rol ---------------------------------

    @property
    def is_active(self):
        """Cuenta activa de una organización activa (o del equipo de Núcleo)."""
        if self.estado_usuario_id != roles.USUARIO_ACTIVO:
            return False
        return self.organizacion_id is None or self.organizacion.esta_activa

    @property
    def is_staff(self):
        return self.is_active and self.rol_id == roles.ADMIN_PLATAFORMA

    @property
    def is_superuser(self):
        return self.is_staff

    def has_perm(self, perm, obj=None):
        return self.is_staff

    def has_module_perms(self, app_label):
        return self.is_staff

    def tiene_rol(self, *codigos):
        return self.rol_id in codigos

    @property
    def puede_usar_agente(self):
        return self.rol_id != roles.OPERADOR or self.acceso_agente


class TelefonoPush(models.Model):
    """Teléfono registrado para recibir notificaciones push con Expo.

    El token se registra al iniciar sesión en la app y queda ligado a esa ``Sesion``: al
    cerrarla, por cualquier camino (logout, consola o caducidad), la FK en cascada borra el
    teléfono y ningún otro. Un usuario puede tener varios teléfonos (uno por sesión). Los
    teléfonos anteriores a esta liga pueden quedar con ``sesion`` nula; se conservan hasta el
    siguiente inicio de sesión o hasta cerrar todas las sesiones.
    """

    class Plataforma(models.TextChoices):
        ANDROID = "ANDROID", "Android"
        IOS = "IOS", "iOS"

    num = models.AutoField(primary_key=True)
    usuario = models.ForeignKey(
        Usuario,
        on_delete=models.CASCADE,
        db_column="usuario_num",
        related_name="telefonos_push",
    )
    sesion = models.ForeignKey(
        "Sesion",
        on_delete=models.CASCADE,
        db_column="sesion_num",
        related_name="telefonos_push",
        null=True,
        blank=True,
    )
    token_expo = models.CharField(max_length=255, unique=True)
    plataforma = models.CharField(max_length=10, choices=Plataforma.choices)
    fecha_registro = models.DateTimeField(db_default=Now(), editable=False)

    class Meta:
        db_table = "telefono_push"
        ordering = ["usuario", "num"]
        verbose_name = "teléfono push"
        verbose_name_plural = "teléfonos push"
        constraints = [
            models.CheckConstraint(
                condition=Q(plataforma__in=["ANDROID", "IOS"]),
                name="ck_telefono_push_plataforma",
            ),
        ]

    def __str__(self):
        return f"{self.plataforma} · usuario {self.usuario_id}"


class SegundoFactor(models.Model):
    """Verificación en dos pasos (TOTP) de un usuario.

    ``secreto`` va cifrado. Mientras ``activo`` es falso, la configuración está pendiente de
    confirmar con un primer código. ``ultimo_paso`` evita reutilizar un código ya aceptado y
    ``codigos_recuperacion`` guarda el SHA-256 de los códigos de un solo uso que quedan.
    """

    num = models.AutoField(primary_key=True)
    usuario = models.OneToOneField(
        Usuario,
        on_delete=models.CASCADE,
        db_column="usuario_num",
        related_name="segundo_factor",
    )
    secreto = CampoCifrado()
    activo = models.BooleanField(db_default=False, default=False)
    ultimo_paso = models.BigIntegerField(null=True, blank=True)
    codigos_recuperacion = models.JSONField(default=list, blank=True)
    fecha_activacion = models.DateTimeField(null=True, blank=True)
    fecha_registro = models.DateTimeField(db_default=Now(), editable=False)

    class Meta:
        db_table = "segundo_factor"
        verbose_name = "verificación en dos pasos"
        verbose_name_plural = "verificaciones en dos pasos"

    def __str__(self):
        return f"2FA usuario {self.usuario_id} ({'activa' if self.activo else 'pendiente'})"


class Sesion(models.Model):
    """Una sesión abierta en un navegador o un teléfono (common/autenticacion.py).

    Cada inicio de sesión crea una; así se puede ver dónde está conectada cada persona y cerrar
    una sola sin afectar las demás. Solo se guarda el SHA-256 de la clave: quien lea la base no
    puede usarla para entrar.
    """

    class Cliente(models.TextChoices):
        WEB = "web", "Web"
        APP = "app", "App"

    num = models.BigAutoField(primary_key=True)
    usuario = models.ForeignKey(
        Usuario, on_delete=models.CASCADE, db_column="usuario_num", related_name="sesiones"
    )
    clave_hash = models.CharField(max_length=64, unique=True)
    cliente = models.CharField(max_length=3, choices=Cliente.choices, blank=True, default="")
    agente = models.CharField(max_length=200, blank=True, default="")
    ip = models.GenericIPAddressField(null=True, blank=True)
    creada = models.DateTimeField(db_default=Now(), editable=False)
    ultimo_uso = models.DateTimeField(db_default=Now())

    class Meta:
        db_table = "sesion"
        ordering = ["-ultimo_uso"]
        verbose_name = "sesión"
        verbose_name_plural = "sesiones"
        indexes = [models.Index(fields=["usuario"], name="idx_sesion_usuario")]

    def __str__(self):
        return f"{self.usuario_id} · {self.cliente or '—'} · {self.ultimo_uso:%Y-%m-%d %H:%M}"


class SolicitudAcceso(models.Model):
    """Solicitud de una persona sin cuenta para entrar a su organización y área.

    La pide desde la pantalla de acceso; un administrador de la organización (o de la
    plataforma) la aprueba creando la cuenta con contraseña temporal, o la rechaza.
    """

    class Estado(models.TextChoices):
        PENDIENTE = "PENDIENTE", "Pendiente"
        APROBADA = "APROBADA", "Aprobada"
        RECHAZADA = "RECHAZADA", "Rechazada"

    num = models.AutoField(primary_key=True)
    organizacion = models.ForeignKey(
        "organizaciones.Organizacion",
        on_delete=models.CASCADE,
        db_column="organizacion_num",
        related_name="solicitudes_acceso",
    )
    area = models.ForeignKey(
        "organizaciones.Area",
        on_delete=models.SET_NULL,
        db_column="area_num",
        related_name="solicitudes_acceso",
        null=True,
        blank=True,
    )
    nombre = models.CharField(max_length=60)
    primer_apellido = models.CharField(max_length=60)
    segundo_apellido = models.CharField(max_length=60, blank=True, default="")
    correo = models.EmailField(max_length=150, validators=[validar_correo])
    estado = models.CharField(max_length=10, choices=Estado.choices, default=Estado.PENDIENTE)
    ip = models.GenericIPAddressField(null=True, blank=True)
    fecha_solicitud = models.DateTimeField(db_default=Now(), editable=False)
    atendida_por = models.ForeignKey(
        Usuario,
        on_delete=models.SET_NULL,
        db_column="atendida_por_num",
        related_name="solicitudes_atendidas",
        null=True,
        blank=True,
    )
    fecha_atencion = models.DateTimeField(null=True, blank=True)
    usuario_creado = models.ForeignKey(
        Usuario,
        on_delete=models.SET_NULL,
        db_column="usuario_creado_num",
        related_name="+",
        null=True,
        blank=True,
    )

    class Meta:
        db_table = "solicitud_acceso"
        ordering = ["-fecha_solicitud"]
        verbose_name = "solicitud de acceso"
        verbose_name_plural = "solicitudes de acceso"

    def __str__(self):
        return f"{self.nombre} {self.primer_apellido} <{self.correo}> ({self.estado})"
