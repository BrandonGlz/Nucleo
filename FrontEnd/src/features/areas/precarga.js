import {
  precargarAreas,
  precargarDispositivos,
  precargarOrganizacion,
} from '../../hooks/useCatalogos'
import { precargar as precargarDatos } from '../../hooks/useDatos'
import { cargarUsuariosTipos, conUsuariosDe } from './datos'

export function precargar(usuario) {
  const conUsuarios = conUsuariosDe(usuario?.rol)
  return Promise.all([
    precargarOrganizacion(usuario),
    precargarAreas(usuario),
    precargarDispositivos(usuario),
    precargarDatos(
      'org-usuarios-tipos',
      () => cargarUsuariosTipos(conUsuarios),
      [conUsuarios],
      { usuario },
    ),
  ])
}
