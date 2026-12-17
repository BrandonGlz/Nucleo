import { precargarDispositivos, precargarUmbrales } from '../../hooks/useCatalogos'
import { precargar as precargarDatos } from '../../hooks/useDatos'
import * as dispositivosApi from '../../services/dispositivos'
import { pagina } from '../../utils/convertir'
import { cargarSeries, cargarUsuarios } from './datos'

export function precargar(usuario) {
  const disp = precargarDispositivos(usuario)
  const lecturas = precargarDatos(
    'umbrales-lecturas',
    () => dispositivosApi.ultimasLecturasAlcance(),
    [],
    { usuario },
  )
  const equipo = Promise.all([
    disp.then((lista) => String(pagina(lista)[0]?.num ?? '')),
    lecturas,
  ]).then(([dispTexto, todas]) => {
    if (!dispTexto) return undefined
    const lecturasDisp = (todas ?? []).filter((l) => l.dispositivo === Number(dispTexto))
    return precargarDatos(
      'umbrales-equipo',
      () => cargarSeries(dispTexto, lecturasDisp),
      [dispTexto, true],
      { usuario },
    )
  })
  return Promise.all([
    disp,
    precargarUmbrales(usuario),
    lecturas,
    precargarDatos(
      'umbrales-usuarios',
      () => cargarUsuarios(usuario?.rol),
      [usuario?.rol],
      { usuario },
    ),
    equipo,
  ])
}
