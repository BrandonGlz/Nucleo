import {
  precargarAreas,
  precargarDispositivos,
  precargarOrganizacion,
  precargarUsuarios,
} from '../../hooks/useCatalogos'

export function precargar(usuario) {
  return Promise.all([
    precargarAreas(usuario),
    precargarDispositivos(usuario),
    precargarOrganizacion(usuario),
    precargarUsuarios(usuario),
  ])
}
