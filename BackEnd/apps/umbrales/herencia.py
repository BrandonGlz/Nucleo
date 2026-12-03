"""Herencia de los rangos del tipo de área a los umbrales de sus dispositivos.

Una sola función arma el plan y lo aplica: la usan las cuatro puertas (asignar o cambiar el
tipo de un área, editar los rangos de un tipo, mover un dispositivo de área y dar de alta un
dispositivo) y también la vista previa que avisa cuántos núcleos cambian. Los umbrales con
``personalizado=True`` nunca se sobrescriben; «Volver a los del tipo» los fuerza con
``forzar=True``.
"""

from apps.dispositivos.services import publicar_configuracion_al_confirmar
from apps.umbrales.models import Umbral

LIMITES = ("peligro_min", "advertencia_min", "advertencia_max", "peligro_max")


def rangos_del_tipo(tipo, variables=None):
    """Rangos del tipo por variable (dict ``variable_id -> rango``)."""
    consulta = tipo.rangos.all()
    if variables is not None:
        consulta = consulta.filter(variable_id__in=variables)
    return {rango.variable_id: rango for rango in consulta}


def cambios_de_tipo(
    area, *, tipo=None, rangos=None, dispositivos=None, variables=None, forzar=False
):
    """Calcula, sin escribir, lo que cambiaría el tipo en los dispositivos del área.

    Devuelve ``{cambios, dispositivos, personalizados}``: ``cambios`` son las parejas
    ``(umbral o None, rango, dispositivo)`` que hay que crear o actualizar, ``dispositivos``
    los equipos con al menos un cambio y ``personalizados`` los umbrales que se conservan.
    """
    tipo = tipo if tipo is not None else area.tipo
    if tipo is None:
        return {"cambios": [], "dispositivos": [], "personalizados": 0}
    if rangos is None:
        rangos = rangos_del_tipo(tipo, variables)
    if not rangos:
        return {"cambios": [], "dispositivos": [], "personalizados": 0}

    equipos = list(area.dispositivos.all() if dispositivos is None else dispositivos)
    existentes = {
        (umbral.dispositivo_id, umbral.variable_id): umbral
        for umbral in Umbral.objects.filter(
            dispositivo__in=equipos, variable_id__in=list(rangos)
        )
    }
    cambios = []
    tocados = {}
    personalizados = 0
    for dispositivo in equipos:
        for variable, rango in rangos.items():
            umbral = existentes.get((dispositivo.num, variable))
            if umbral is not None and umbral.personalizado and not forzar:
                personalizados += 1
                continue
            if (
                umbral is not None
                and all(getattr(umbral, campo) == getattr(rango, campo) for campo in LIMITES)
                and not (forzar and umbral.personalizado)
            ):
                continue
            cambios.append((umbral, rango, dispositivo))
            tocados[dispositivo.num] = dispositivo
    return {
        "cambios": cambios,
        "dispositivos": list(tocados.values()),
        "personalizados": personalizados,
    }


def aplicar_tipo_area(
    area, usuario, *, tipo=None, rangos=None, dispositivos=None, variables=None, forzar=False
):
    """Aplica los rangos del tipo del área a sus umbrales no personalizados.

    Crea los que falten, actualiza los que no coinciden y publica la configuración de cada
    equipo tocado por el mismo camino que un cambio manual. Devuelve el mismo resumen de
    ``cambios_de_tipo`` con ``umbrales`` en lugar de la lista de cambios.
    """
    plan = cambios_de_tipo(
        area,
        tipo=tipo,
        rangos=rangos,
        dispositivos=dispositivos,
        variables=variables,
        forzar=forzar,
    )
    for umbral, rango, dispositivo in plan["cambios"]:
        limites = {campo: getattr(rango, campo) for campo in LIMITES}
        if umbral is None:
            Umbral.objects.create(
                dispositivo=dispositivo,
                variable_id=rango.variable_id,
                configurado_por=usuario,
                personalizado=False,
                **limites,
            )
        else:
            for campo, valor in limites.items():
                setattr(umbral, campo, valor)
            umbral.personalizado = False
            umbral.configurado_por = usuario
            umbral.save()
    for dispositivo in plan["dispositivos"]:
        publicar_configuracion_al_confirmar(dispositivo)
    return {
        "dispositivos": plan["dispositivos"],
        "umbrales": len(plan["cambios"]),
        "personalizados": plan["personalizados"],
    }


def resumen_de_alcance(areas, *, tipo, rangos=None):
    """Cuenta áreas, dispositivos, umbrales y personalizados de un tipo (solo lectura)."""
    total = {"areas": 0, "dispositivos": 0, "umbrales": 0, "personalizados": 0}
    vistos = set()
    for area in areas:
        plan = cambios_de_tipo(area, tipo=tipo, rangos=rangos)
        total["areas"] += 1 if plan["cambios"] else 0
        total["umbrales"] += len(plan["cambios"])
        total["personalizados"] += plan["personalizados"]
        for dispositivo in plan["dispositivos"]:
            if dispositivo.num in vistos:
                continue
            vistos.add(dispositivo.num)
            total["dispositivos"] += 1
    return total
