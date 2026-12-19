import { useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Avatar, Badge, Button, Card, Icon, IconButton, Input,
} from '../../design-system/componentes/index.js'
import { BarraSeleccion, CasillaSeleccion } from '../../components/BarraSeleccion'
import { Buscador } from '../../components/Buscador'
import { Select } from '../../components/Desplegable'
import { EsqueletoTabla } from '../../components/Esqueleto'
import { EstadoError } from '../../components/EstadoError'
import { aviso as avisar, confirmar } from '../../components/confirmacion'
import { MenuAcciones } from '../../components/MenuAcciones'
import { PestanasAdaptables } from '../../components/PestanasAdaptables'
import { Pantalla } from '../../components/Pantalla'
import { useSesion } from '../../context/SesionContext'
import { invalidar } from '../../hooks/useDatos'
import {
  invalidarCatalogo,
  useAreasCat,
  useDispositivosCat,
  useOrganizacionCat,
  useUsuariosCat,
} from '../../hooks/useCatalogos'
import { useCierre } from '../../hooks/useSalida'
import { useSeleccion } from '../../hooks/useSeleccion'
import * as usuariosApi from '../../services/usuarios'
import { nombreCompleto, pagina, ROL, ROL_TONO } from '../../utils/convertir'
import { haceCuanto } from '../../utils/formato'
import { fotoDe } from '../../utils/foto'
import { contar, enumerar, mensajeError, textoOmitidos } from '../../utils/lote'
import { CambiarDeArea } from './CambiarDeArea'
import './usuarios.css'

const FILTROS = [
  ['todos', 'Todos'],
  ['ADMIN', 'Administradores'],
  ['SUPER', 'Supervisores'],
  ['ANALISTA', 'Analistas'],
  ['OPER', 'Operadores'],
]
const ROLES_ALTA = ['ADMIN', 'SUPER', 'ANALISTA', 'OPER']
const sinAcentos = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

// Alta y edición de un usuario. Con `usuario` edita; sin él, agrega.
function FormUsuario({ usuario, areas, roles, cerrar, guardado }) {
  const [saliendo, cerrarAnimado] = useCierre(cerrar)
  const [f, setF] = useState(() =>
    usuario
      ? { nombre: usuario.nombre, primer_apellido: usuario.primer_apellido, correo: usuario.correo, rol: usuario.rol, area: usuario.area == null ? '' : String(usuario.area) }
      : { nombre: '', primer_apellido: '', correo: '', password: '', rol: 'OPER', area: String(areas[0]?.num ?? '') },
  )
  const [error, setError] = useState(null)
  const [enviando, setEnviando] = useState(false)
  const campo = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const valido =
    f.nombre.trim() && f.primer_apellido.trim() && /.+@.+\..+/.test(f.correo) && (usuario || f.password.length >= 8)
  const enviar = async () => {
    setEnviando(true)
    setError(null)
    try {
      const cuerpo = { ...f, area: f.area ? Number(f.area) : null }
      guardado(await (usuario ? usuariosApi.actualizar(usuario.num, cuerpo) : usuariosApi.crear(cuerpo)))
    } catch (err) {
      // Mensajes del servidor por campo (correo no válido o ya registrado, contraseña insegura…).
      const d = err?.datos ?? {}
      const mensajes = Object.values(d).flat().filter((m) => typeof m === 'string')
      setError(mensajes.join(' ') || (usuario ? 'No se pudo guardar. Intenta de nuevo.' : 'No se pudo agregar. Intenta de nuevo.'))
      setEnviando(false)
    }
  }
  return (
    <div className={`ui-modal${saliendo ? ' is-saliendo' : ''}`} role="dialog" aria-modal="true" aria-label={usuario ? 'Editar usuario' : 'Agregar usuario'}>
      <div className="ui-modal__caja">
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16 }}>
          <div>
            <h2>{usuario ? `Editar a ${usuario.nombre}` : 'Agregar usuario'}</h2>
            <p className="ui-muted" style={{ margin: '4px 0 0', fontSize: 14, lineHeight: '22px' }}>
              {usuario
                ? 'Los cambios de rol y área aplican desde su siguiente acción.'
                : 'Comparte con la persona su contraseña inicial; podrá cambiarla desde su perfil.'}
            </p>
          </div>
          <IconButton icon="x" label="Cerrar" variant="ghost" onClick={cerrarAnimado} />
        </div>
        <div className="ui-grid-2">
          <Input label="Nombre" value={f.nombre} onChange={campo('nombre')} />
          <Input label="Primer apellido" value={f.primer_apellido} onChange={campo('primer_apellido')} />
        </div>
        <Input label="Correo" type="email" icon="mail" value={f.correo} onChange={campo('correo')} error={error ?? undefined} />
        {!usuario && (
          <Input
            label="Contraseña inicial"
            type="password"
            icon="key-round"
            value={f.password}
            onChange={campo('password')}
            hint="Al menos 8 caracteres."
          />
        )}
        <div className="ui-grid-2">
          <Select label="Rol" value={f.rol} onChange={campo('rol')} options={roles.map((r) => ({ value: r, label: ROL[r] }))} />
          <Select
            label="Área"
            icon="map-pin"
            value={f.area}
            onChange={campo('area')}
            options={[{ value: '', label: 'Todas las áreas' }, ...areas.map((a) => ({ value: String(a.num), label: a.nombre }))]}
          />
        </div>
        <p className="ui-muted" style={{ margin: 0, fontSize: 13, lineHeight: '20px' }}>
          Un operador solo ve el dispositivo que tiene asignado, desde la app móvil. El dispositivo se asigna desde su detalle.
        </p>
        <div className="ui-acciones ui-separado" style={{ paddingTop: 16 }}>
          <Button variant="ghost" onClick={cerrarAnimado}>
            Cancelar
          </Button>
          <Button icon={usuario ? 'circle-check' : 'plus'} disabled={!valido || enviando} onClick={enviar}>
            {usuario ? 'Guardar cambios' : 'Agregar usuario'}
          </Button>
        </div>
      </div>
    </div>
  )
}

export function UsuariosPage() {
  const { usuario: yo, rol } = useSesion()
  const usuariosQ = useUsuariosCat()
  const areasCat = useAreasCat()
  const dispCat = useDispositivosCat()
  const orgCat = useOrganizacionCat()
  const fuentes = [usuariosQ, areasCat, dispCat, orgCat]
  const conError = fuentes.some((q) => q.estado === 'error')
  const cargando = fuentes.some((q) => q.estado === 'cargando' && !q.datos)
  const estado = conError ? 'error' : cargando ? 'cargando' : 'listo'
  const reintentar = () => {
    for (const q of fuentes) if (q.estado === 'error') q.reintentar()
  }
  const datos = useMemo(() => {
    if (estado !== 'listo') return null
    return {
      usuarios: usuariosQ.datos ?? [],
      areas: pagina(areasCat.datos),
      dispositivos: pagina(dispCat.datos),
      organizacion: pagina(orgCat.datos)[0],
    }
  }, [estado, usuariosQ.datos, areasCat.datos, dispCat.datos, orgCat.datos])
  // Filtros en la URL (?rol=&q=): al volver de una edición o recargar, la lista queda igual.
  const [params, setParams] = useSearchParams()
  const filtro = FILTROS.some(([id]) => id === params.get('rol')) ? params.get('rol') : 'todos'
  const busqueda = params.get('q') ?? ''
  const cambiarParam = (clave, valor, vacio) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p)
        if (!valor || valor === vacio) n.delete(clave)
        else n.set(clave, valor)
        return n
      },
      { replace: true },
    )
  const setFiltro = (v) => cambiarParam('rol', v, 'todos')
  const setBusqueda = (v) => cambiarParam('q', v)
  const [modal, setModal] = useState(null)
  const usuarios = datos?.usuarios ?? []
  const activas = usuarios.filter((u) => u.estado_usuario === 'ACT').length
  const cuenta = (r) => usuarios.filter((u) => u.rol === r).length
  const texto = sinAcentos(busqueda.trim())
  const lista = usuarios.filter(
    (u) => (filtro === 'todos' || u.rol === filtro) && (!texto || sinAcentos(`${nombreCompleto(u)} ${u.correo}`).includes(texto)),
  )
  const org = datos?.organizacion?.nombre ?? ''
  // Un supervisor no puede dar ni quitar el rol de administrador; solo gestiona operadores.
  const roles = rol === 'ADMIN' ? ROLES_ALTA : ['OPER']

  const invalidarTrasUsuario = () => {
    invalidarCatalogo('areas')
    invalidar('org-usuarios')
  }
  const reemplazar = (u) => {
    usuariosQ.actualizar((lista = []) => lista.map((x) => (x.num === u.num ? u : x)))
    invalidarTrasUsuario()
  }
  const cambiar = async (u, cambios, mensaje) => {
    try {
      reemplazar(await usuariosApi.actualizar(u.num, cambios))
      avisar(mensaje)
    } catch {
      avisar(`No se pudo actualizar a ${nombreCompleto(u)}.`, { tipo: 'error' })
    }
  }
  const acciones = (u) => {
    const activo = u.estado_usuario === 'ACT'
    const propio = u.num === yo?.num
    const bloqueado = rol !== 'ADMIN' && u.rol === 'ADMIN'
    return [
      { label: 'Editar usuario', icon: 'pencil', disabled: bloqueado, onClick: () => setModal({ usuario: u }) },
      u.rol === 'OPER' && {
        label: u.acceso_agente ? 'Quitar Nico AI' : 'Permitir Nico AI',
        icon: 'sparkles',
        nota: 'En la app móvil',
        onClick: () =>
          cambiar(u, { acceso_agente: !u.acceso_agente }, u.acceso_agente ? `${u.nombre} ya no ve Nico AI.` : `${u.nombre} ya puede usar Nico AI.`),
      },
      { label: 'Copiar correo', icon: 'mail', onClick: () => navigator.clipboard?.writeText(u.correo).then(() => avisar('Correo copiado.')).catch(() => {}) },
      {
        label: activo ? 'Desactivar cuenta' : 'Reactivar cuenta',
        icon: activo ? 'user-x' : 'user-check',
        peligro: activo,
        disabled: propio || bloqueado,
        nota: propio ? 'No puedes desactivar tu propia cuenta' : undefined,
        onClick: () =>
          cambiar(u, { estado_usuario: activo ? 'INA' : 'ACT' }, activo ? `${nombreCompleto(u)} ya no puede entrar.` : `${nombreCompleto(u)} puede volver a entrar.`),
      },
    ]
  }

  // Selección de varias personas (solo ADMIN): la barra de acciones cubre los filtros mientras hay alguna.
  const esAdmin = rol === 'ADMIN'
  const seleccion = useSeleccion(esAdmin ? lista : [], `${filtro}|${texto}`)
  const casillaTodos = useRef(null)
  const quitarSeleccion = () => {
    seleccion.quitar()
    casillaTodos.current?.focus()
  }
  // Por qué una cuenta queda fuera de una acción por lote (las mismas reglas que aplica la API).
  const motivoFuera = (accion, u, area) => {
    if (accion === 'activar') return u.estado_usuario === 'ACT' ? 'ya está activa' : null
    if (accion === 'desactivar') {
      if (u.num === yo?.num) return 'es tu propia cuenta'
      return u.estado_usuario === 'INA' ? 'ya está inactiva' : null
    }
    if (u.area === area) return 'ya está ahí'
    return area === null && ['SUPER', 'OPER'].includes(u.rol) ? 'su rol requiere un área' : null
  }
  const enviarLote = async (accion, cuentas, extra, mensaje) => {
    const r = await usuariosApi.lote(accion, cuentas.map((u) => u.num), extra)
    const nuevos = new Map(r.usuarios.map((u) => [u.num, u]))
    usuariosQ.actualizar((todos = []) => todos.map((u) => nuevos.get(u.num) ?? u))
    invalidarTrasUsuario()
    seleccion.quitar()
    avisar(`${mensaje(r.hechos.length)}${textoOmitidos(r.omitidos)}`)
  }
  const cambiarEstadoLote = async (accion) => {
    const activar = accion === 'activar'
    const fuera = seleccion.elegidos
      .map((u) => ({ nombre: nombreCompleto(u), motivo: motivoFuera(accion, u) }))
      .filter((o) => o.motivo)
    const cambian = seleccion.elegidos.filter((u) => !motivoFuera(accion, u))
    const cuentas = contar(cambian.length, 'cuenta', 'cuentas')
    const nombres = enumerar(cambian.map(nombreCompleto))
    const ok = await confirmar({
      titulo: `${activar ? 'Activar' : 'Desactivar'} ${cuentas}`,
      mensaje: `${nombres} ${
        activar
          ? `${cambian.length === 1 ? 'puede' : 'pueden'} volver a entrar.`
          : `ya no ${cambian.length === 1 ? 'podrá' : 'podrán'} entrar y se ${cambian.length === 1 ? 'cierra su sesión' : 'cierran sus sesiones'}. Puedes activarlas después.`
      }${textoOmitidos(fuera, 'Quedan fuera')}`,
      confirmar: `${activar ? 'Activar' : 'Desactivar'} ${cuentas}`,
      peligro: !activar,
    })
    if (!ok) return
    try {
      await enviarLote(accion, cambian, {}, (n) =>
        `${contar(n, 'cuenta', 'cuentas')} ${activar ? 'activada' : 'desactivada'}${n === 1 ? '' : 's'}.`,
      )
    } catch (e) {
      avisar(mensajeError(e, 'No se pudo guardar. No cambió ninguna cuenta; intenta de nuevo.'), { tipo: 'error' })
    }
  }
  const accionEstado = (accion, label, icon) => {
    const motivos = seleccion.elegidos.map((u) => motivoFuera(accion, u))
    const puede = motivos.includes(null)
    return {
      id: accion,
      label,
      icon,
      disabled: !puede,
      title: puede ? label : `${label}: ${[...new Set(motivos)].join(' o ')}`,
      onClick: () => cambiarEstadoLote(accion),
    }
  }
  const accionesLote = [
    accionEstado('activar', 'Activar', 'user-check'),
    accionEstado('desactivar', 'Desactivar', 'user-x'),
    { id: 'area', label: 'Cambiar de área', icon: 'map-pin', onClick: () => setModal({ lote: seleccion.elegidos }) },
  ]

  return (
    <Pantalla
      eyebrow={datos ? `${org} · ${contar(usuarios.length, 'persona', 'personas')} · ${contar(activas, 'activa', 'activas')}` : 'Cargando usuarios…'}
      titulo="Usuarios"
      acciones={
        <Button icon="plus" disabled={!datos} onClick={() => setModal({})}>
          Agregar usuario
        </Button>
      }
    >
      {estado === 'error' && <EstadoError reintentar={reintentar} />}
      {estado === 'cargando' && (
        <Card className="nc-grow">
          <EsqueletoTabla
            etiquetas={['Nombre', 'Rol', 'Área', 'Dispositivo', 'Estado', 'Último acceso', '']}
            filas={9}
            anchos={['72%', 72, '64%', '60%', 70, '58%', '24%']}
            primera="avatar"
            pastillas={[1, 4]}
            casilla={rol === 'ADMIN' ? 'columna' : undefined}
          />
        </Card>
      )}
      {estado === 'listo' && (
        <Card className="nc-grow">
          <BarraSeleccion className="ui-barra-tabla" seleccion={seleccion} acciones={accionesLote} alQuitar={quitarSeleccion}>
            <div className="ui-filtros ui-usuarios__filtros">
              <PestanasAdaptables
                ariaLabel="Rol"
                value={filtro}
                onChange={setFiltro}
                items={FILTROS.map(([id, label]) => ({ id, label, count: id === 'todos' ? usuarios.length : cuenta(id) }))}
              />
              <div className="ui-usuarios__busqueda">
                <Buscador size="sm" valor={busqueda} cambiar={setBusqueda} placeholder="Buscar…" ancho="100%" />
              </div>
            </div>
          </BarraSeleccion>
          <div className="nc-table-wrap nc-scroll">
            <table className="nc-table ui-tabla-tarjetas ui-usuarios__tabla">
              <thead>
                <tr>
                  {esAdmin && (
                    <th className="ui-casilla-col">
                      <CasillaSeleccion
                        ref={casillaTodos}
                        marcada={seleccion.todos}
                        parcial={seleccion.parcial}
                        alCambiar={seleccion.alternarTodos}
                        etiqueta={`Elegir las ${lista.length} personas de la lista`}
                      />
                    </th>
                  )}
                  <th className="ui-usuarios__tabla__nombre">Nombre</th>
                  <th className="ui-usuarios__tabla__rol">Rol</th>
                  <th className="ui-usuarios__tabla__area">Área</th>
                  <th className="ui-usuarios__tabla__dispositivo">Dispositivo</th>
                  <th className="ui-usuarios__tabla__estado">Estado</th>
                  <th className="ui-usuarios__tabla__ultimo">Último acceso</th>
                  <th className="ui-usuarios__tabla__accion" />
                </tr>
              </thead>
              <tbody>
                {lista.map((u) => {
                  // Un usuario puede ser encargado de varios núcleos: se muestra el primero y cuántos más.
                  const suyos = datos.dispositivos.filter((d) => (d.encargados ?? []).some((e) => (e?.num ?? e) === u.num))
                  const textoDisp = suyos.length ? suyos[0].nombre + (suyos.length > 1 ? ` +${suyos.length - 1}` : '') : null
                  const area = datos.areas.find((a) => a.num === u.area)?.nombre ?? 'Todas las áreas'
                  const activo = u.estado_usuario === 'ACT'
                  return (
                    <tr key={u.num} className={seleccion.tiene(u.num) ? 'is-selected' : undefined}>
                      {esAdmin && (
                        <td className="ui-casilla-col">
                          <CasillaSeleccion
                            marcada={seleccion.tiene(u.num)}
                            alCambiar={() => seleccion.alternar(u.num)}
                            etiqueta={`Elegir a ${nombreCompleto(u)}`}
                          />
                        </td>
                      )}
                      <td className="ui-usuarios__tabla__nombre" style={{ paddingTop: 12, paddingBottom: 12 }}>
                        <div className="nc-table__device">
                          <Avatar name={nombreCompleto(u)} src={fotoDe(u)} size={36} />
                          <div>
                            <strong title={nombreCompleto(u)}>{nombreCompleto(u)}</strong>
                            <span title={u.correo}>{u.correo}</span>
                          </div>
                        </div>
                      </td>
                      <td className="ui-usuarios__tabla__rol">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <Badge tone={ROL_TONO[u.rol]}>{ROL[u.rol]}</Badge>
                          {u.rol === 'OPER' && u.acceso_agente && (
                            <span className="ui-etiqueta-ia" title="Puede usar Nico AI en la app">
                              <Icon name="sparkles" size={12} /> IA
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="ui-usuarios__tabla__area" title={area}>{area}</td>
                      <td className="ui-usuarios__tabla__dispositivo" title={suyos.length ? suyos.map((d) => d.nombre).join(', ') : 'Sin dispositivo'}>{textoDisp ?? '—'}</td>
                      <td className="ui-usuarios__tabla__estado">
                        <Badge tone={activo ? 'success' : 'offline'} dot>
                          {activo ? 'Activo' : u.estado_usuario === 'BLQ' ? 'Bloqueado' : 'Inactivo'}
                        </Badge>
                      </td>
                      <td className="ui-usuarios__tabla__ultimo" title={haceCuanto(u.ultimo_acceso)}>{haceCuanto(u.ultimo_acceso)}</td>
                      <td className="ui-usuarios__tabla__accion" style={{ textAlign: 'right' }}>
                        <MenuAcciones label={`Opciones de ${nombreCompleto(u)}`} items={acciones(u)} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {lista.length === 0 && (
              <p className="ui-muted" style={{ textAlign: 'center', padding: 32, margin: 0 }}>
                {busqueda ? `Nadie coincide con «${busqueda}».` : 'No hay usuarios con este rol.'}
              </p>
            )}
          </div>
        </Card>
      )}
      {modal?.lote && (
        <CambiarDeArea
          usuarios={modal.lote}
          areas={datos.areas}
          conNucleos={(u) => datos.dispositivos.some((d) => (d.encargados ?? []).some((e) => e.num === u.num))}
          motivoFuera={(u, area) => motivoFuera('cambiar_area', u, area)}
          cerrar={() => setModal(null)}
          guardar={async (area, nombre) => {
            await enviarLote('cambiar_area', modal.lote, { area }, (n) =>
              `${contar(n, 'persona cambió', 'personas cambiaron')} a ${nombre}.`,
            )
            setModal(null)
          }}
        />
      )}
      {modal && !modal.lote && (
        <FormUsuario
          usuario={modal.usuario}
          areas={datos.areas}
          roles={roles}
          cerrar={() => setModal(null)}
          guardado={(u) => {
            if (modal.usuario) {
              reemplazar(u)
            } else {
              usuariosQ.actualizar((lista = []) => [...lista, u])
              invalidarTrasUsuario()
            }
            avisar(modal.usuario ? `${nombreCompleto(u)} guardado.` : `${nombreCompleto(u)} agregado.`)
            setModal(null)
          }}
        />
      )}
    </Pantalla>
  )
}
