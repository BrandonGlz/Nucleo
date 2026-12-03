import { useState } from 'react'
import { Avatar, Badge, Button, Card, EmptyState, Icon, Skeleton } from '../../design-system/componentes/index.js'
import { Buscador } from '../../components/Buscador'
import { Select } from '../../components/Desplegable'
import { Pantalla } from '../../components/Pantalla'
import { useDatos } from '../../hooks/useDatos'
import * as adminApi from '../../services/admin'
import { pagina, ROL } from '../../utils/convertir'
import { esHoy, haceCuanto } from '../../utils/formato'
import { fecha, useAviso } from '../../consola/utilidades'
import { CLIENTE } from '../catalogos'
import { Confirmar, ErrorCarga, FiltroOrganizacion, Recorte } from '../comunes'
import { useDiferido, useOrganizaciones } from '../utilidades'
import { fotoDe } from '../../utils/foto'

const CLIENTES = [
  { value: '', label: 'Web y app' },
  { value: 'web', label: 'Solo web' },
  { value: 'app', label: 'Solo app' },
]

// Sesiones abiertas en navegadores y celulares de todas las organizaciones. La sesión con la que
// se ve la consola se marca y no se cierra desde aquí (para eso está «Cerrar sesión» del avatar).
export default function SesionesAdmin() {
  const organizaciones = useOrganizaciones()
  const [organizacion, setOrganizacion] = useState('')
  const [cliente, setCliente] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const q = useDiferido(busqueda.trim())
  const { estado, datos, error, reintentar, actualizar } = useDatos(
    () => adminApi.sesiones({ organizacion, cliente, q }),
    [organizacion, cliente, q],
    { clave: 'admin-sesiones' },
  )
  const [cerrando, setCerrando] = useState(null)
  const [aviso, avisar] = useAviso()
  const sesiones = pagina(datos)
  const hayFiltros = organizacion || cliente || q
  const personas = new Set(sesiones.map((s) => s.usuario.num)).size

  const cifras = datos
    ? {
        principal: { etiqueta: 'Sesiones abiertas', valor: datos.count ?? sesiones.length, unidad: 'ahora', sub: `${personas} persona${personas === 1 ? '' : 's'}` },
        cifras: [
          { etiqueta: 'En la web', valor: sesiones.filter((s) => s.cliente === 'web').length, tono: 'verde' },
          { etiqueta: 'En la app', valor: sesiones.filter((s) => s.cliente === 'app').length },
          { etiqueta: 'Usadas hoy', valor: sesiones.filter((s) => esHoy(s.ultimo_uso)).length },
        ],
      }
    : { principal: { etiqueta: 'Sesiones abiertas', valor: '—', tonoValor: 'apagado' } }

  const barraFiltros = (
    <div className="ui-admin-filtros ui-barra-tabla">
      <FiltroOrganizacion organizaciones={organizaciones} value={organizacion} onChange={setOrganizacion} />
      <Select size="sm" ariaLabel="Desde" value={cliente} options={CLIENTES} onChange={(e) => setCliente(e.target.value)} />
      <div style={{ flex: 1 }} />
      {aviso}
      <Buscador size="sm" valor={busqueda} cambiar={setBusqueda} placeholder="Buscar por persona, correo o IP…" />
    </div>
  )

  return (
    <Pantalla eyebrow="Navegadores y celulares con la sesión iniciada" titulo="Sesiones abiertas" cifras={cifras}>
      {estado === 'error' && <ErrorCarga error={error} reintentar={reintentar} />}
      {estado === 'cargando' && <Skeleton variant="card" />}
      {estado === 'listo' && !sesiones.length && (
        <Card className="nc-grow">
          {barraFiltros}
          <div className="ui-centro">
            <EmptyState
              icon="monitor-smartphone"
              title={hayFiltros ? 'Ninguna sesión coincide' : 'No hay sesiones abiertas'}
              message={hayFiltros ? 'Prueba con otros filtros.' : 'Nadie tiene la sesión iniciada ahora.'}
            />
          </div>
        </Card>
      )}
      {estado === 'listo' && sesiones.length > 0 && (
        <Card className="nc-grow">
          {barraFiltros}
          <div className="nc-table-wrap nc-scroll">
            <table className="nc-table ui-tabla-tarjetas ui-admin-tabla ui-admin-tabla--sesiones">
              <thead>
                <tr>
                  <th className="ui-admin-col--persona">Persona</th>
                  <th className="ui-admin-col--org">Organización</th>
                  <th className="ui-admin-col--equipo">Equipo</th>
                  <th className="ui-admin-col--ip">IP</th>
                  <th className="ui-admin-col--abierta">Abierta</th>
                  <th className="ui-admin-col--ultimo">Último uso</th>
                  <th className="ui-admin-col--accion" />
                </tr>
              </thead>
              <tbody>
                {sesiones.map((s) => (
                  <tr key={s.id} className={s.actual ? 'ui-admin-actual' : undefined}>
                    <td
                      style={{ paddingTop: 12, paddingBottom: 12 }}
                      className="ui-admin-col--persona"
                      title={[s.usuario.nombre_completo, s.usuario.correo, s.usuario.organizacion?.nombre ?? 'Plataforma'].filter(Boolean).join(' · ')}
                    >
                      <div className="nc-table__device">
                        <Avatar name={s.usuario.nombre_completo} src={fotoDe(s.usuario)} size={36} />
                        <div>
                          <strong>{s.usuario.nombre_completo}</strong>
                          <span>{s.usuario.correo}</span>
                          {/* En la columna angosta la organización se muestra aquí, bajo el correo. */}
                          <span className="ui-admin-tabla__org">
                            {s.usuario.organizacion?.nombre ?? 'Plataforma'}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="ui-admin-col--org">
                      <div className="ui-titulo-fila">
                        <strong className="ui-admin-celda" title={s.usuario.organizacion?.nombre ?? 'Plataforma'}>{s.usuario.organizacion?.nombre ?? 'Plataforma'}</strong>
                        <span title={ROL[s.usuario.rol] ?? s.usuario.rol}>{ROL[s.usuario.rol] ?? s.usuario.rol}</span>
                      </div>
                    </td>
                    <td className="ui-admin-col--equipo">
                      <span className="ui-admin-equipo">
                        <Icon name={CLIENTE[s.cliente]?.icon ?? 'layout-grid'} size={16} />
                        <span className="ui-admin-equipo__texto" title={s.dispositivo || CLIENTE[s.cliente]?.label || s.cliente}>
                          {s.dispositivo || CLIENTE[s.cliente]?.label || s.cliente}
                        </span>
                        {s.actual && <Badge tone="accent">Esta sesión</Badge>}
                      </span>
                    </td>
                    <td className="ui-admin-mono ui-admin-col--ip">{s.ip || '—'}</td>
                    <td className="ui-admin-col--abierta">{fecha(s.creada)}</td>
                    <td className="ui-admin-col--ultimo">{haceCuanto(s.ultimo_uso)}</td>
                    <td style={{ textAlign: 'right' }} className="ui-admin-col--accion">
                      {s.actual ? (
                        <span className="ui-muted ui-consola-cuenta" title="Para salir usa «Cerrar sesión» en el menú de tu avatar">
                          Con la que estás aquí
                        </span>
                      ) : (
                        <Button
                          variant="secondary"
                          size="sm"
                          icon="log-out"
                          aria-label={`Cerrar sesión de ${s.usuario.nombre_completo}`}
                          title="Cerrar sesión"
                          onClick={() => setCerrando(s)}
                        >
                          Cerrar
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Recorte datos={datos} mostrados={sesiones.length} />
          </div>
        </Card>
      )}
      {cerrando && (
        <Confirmar
          titulo="Cerrar sesión"
          mensaje={`${cerrando.usuario.nombre_completo} tendrá que volver a entrar en ${cerrando.dispositivo || 'ese equipo'} (${cerrando.ip || 'IP desconocida'}).`}
          boton="Cerrar sesión"
          icono="log-out"
          peligro
          cerrar={() => setCerrando(null)}
          hacer={async () => {
            await adminApi.cerrarSesion(cerrando.id)
            actualizar((d) => ({ ...d, count: (d.count ?? 1) - 1, results: pagina(d).filter((x) => x.id !== cerrando.id) }))
            avisar('Sesión cerrada.')
          }}
        />
      )}
    </Pantalla>
  )
}
