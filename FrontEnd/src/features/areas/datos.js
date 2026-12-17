import * as organizacionesApi from '../../services/organizaciones'
import * as usuariosApi from '../../services/usuarios'
import { pagina } from '../../utils/convertir'

export const conUsuariosDe = (rol) => ['ADMIN', 'SUPER'].includes(rol)

// Usuarios y tipos de área no son catálogos compartidos: viajan juntos en la consulta de la
// pantalla de Organización (los usuarios solo se piden si el rol puede verlos).
export async function cargarUsuariosTipos(conUsuarios) {
  const [u, t] = await Promise.all([
    conUsuarios ? usuariosApi.lista() : Promise.resolve({ results: [] }),
    organizacionesApi.tiposArea(),
  ])
  return { usuarios: pagina(u), tipos: pagina(t) }
}
