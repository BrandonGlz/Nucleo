"""Piezas comunes de las acciones por lote (``POST /dispositivos/lote/`` y ``/usuarios/lote/``)."""

from rest_framework import serializers

# Una petición por lote es una sola transacción: el tope evita que bloquee la base demasiado tiempo.
MAXIMO_POR_LOTE = 200


class ListaDeNumeros(serializers.ListField):
    """Lista de números de registro sin repetidos, en el orden en que llegaron."""

    child = serializers.IntegerField(min_value=1)

    def __init__(self, **kwargs):
        kwargs.setdefault("allow_empty", False)
        kwargs.setdefault("max_length", MAXIMO_POR_LOTE)
        super().__init__(**kwargs)
        self.error_messages["empty"] = "Elige al menos un elemento."
        self.error_messages["max_length"] = "Elige {max_length} elementos como máximo."

    def to_internal_value(self, datos):
        if isinstance(datos, list) and any(isinstance(valor, bool) for valor in datos):
            raise serializers.ValidationError("Envía números válidos.")
        return list(dict.fromkeys(super().to_internal_value(datos)))


def buscar_todos(consulta, nums, campo, mensaje):
    """Registros de ``consulta`` (ya acotada al alcance) en el orden pedido, o 400 si falta alguno.

    Los bloquea hasta terminar la transacción, siempre en el mismo orden para que dos lotes a la
    vez no se esperen entre sí.
    """
    encontrados = {
        fila.pk: fila
        for fila in consulta.filter(pk__in=nums).order_by("pk").select_for_update(of=("self",))
    }
    if len(encontrados) != len(nums):
        raise serializers.ValidationError({campo: [mensaje]})
    return [encontrados[num] for num in nums]
