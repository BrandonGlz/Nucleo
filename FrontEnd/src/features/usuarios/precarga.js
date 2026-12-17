import {
  precargarAreas,
  precargarDispositivos,
  precargarOrganizacion,
} from '../../hooks/useCatalogos'
import { precargar as precargarDatos } from '../../hooks/useDatos'
import * as usuariosApi from '../../services/usuarios'
import { pagina } from '../../utils/convertir'

export function precargar(usuario) {
  return Promise.all([
    precargarAreas(usuario),
    precargarDispositivos(usuario),
    precargarOrganizacion(usuario),
    precargarDatos('usuarios', () => usuariosApi.lista().then(pagina), [], { usuario }),
  ])
}
