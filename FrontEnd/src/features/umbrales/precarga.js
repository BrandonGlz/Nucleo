import { precargarDispositivos, precargarUmbrales } from '../../hooks/useCatalogos'
import { precargar as precargarDatos } from '../../hooks/useDatos'
import { pagina } from '../../utils/convertir'
import { precargarUltimasLecturas } from '../panel/ultimasLecturas'
import { cargarSeries, cargarUsuarios } from './datos'

// Precarga lo que usa Umbrales al abrir: catálogos, últimas lecturas compartidas y usuarios, y la
// segunda consulta (`umbrales-equipo`) encadenada al primer dispositivo del alcance con las mismas
// claves y deps que la pantalla. Al compartir `ultimas-lecturas` con Panel/Histórico no hace falta
// otra vuelta para conocer las lecturas recientes.
export function precargar(usuario) {
  const disp = precargarDispositivos(usuario)
  const lecturas = precargarUltimasLecturas(usuario)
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
