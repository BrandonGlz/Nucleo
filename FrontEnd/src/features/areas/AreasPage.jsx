import { useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Avatar, Badge, Button, Card, Icon, IconButton, IconCircle, Input, Skeleton, StatusBadge,
} from '../../design-system/componentes/index.js'
import { Buscador } from '../../components/Buscador'
import { aviso, confirmar } from '../../components/confirmacion'
import { Desplegable } from '../../components/Desplegable'
import { EsqueletoTabla } from '../../components/Esqueleto'
import { EstadoError } from '../../components/EstadoError'
import { MenuAcciones } from '../../components/MenuAcciones'
import { Modal } from '../../components/Modal'
import { Pantalla } from '../../components/Pantalla'
import { PestanasAdaptables } from '../../components/PestanasAdaptables'
import { useSesion } from '../../context/SesionContext'
import { useDatos } from '../../hooks/useDatos'
import * as dispositivosApi from '../../services/dispositivos'
import * as organizacionesApi from '../../services/organizaciones'
import * as usuariosApi from '../../services/usuarios'
import { ESTADO_DISPOSITIVO, enLinea, nombreCompleto, pagina } from '../../utils/convertir'
import { fotoDe, logoDe } from '../../utils/foto'
import { DuplicarTipo, EditorTipo, TiposTab } from './TiposArea'
import { primerErrorDe } from './tiposArea'
import './areas.css'

async function cargar(conUsuarios = true) {
  const [o, a, d, u, t] = await Promise.all([
    organizacionesApi.propia(),
    organizacionesApi.areas(),
    dispositivosApi.lista(),
    conUsuarios ? usuariosApi.lista() : Promise.resolve({ results: [] }),
    organizacionesApi.tiposArea(),
  ])
  return {
    organizacion: pagina(o)[0] ?? null,
    areas: pagina(a),
    dispositivos: pagina(d),
    usuarios: pagina(u),
    tipos: pagina(t),
  }
}

const PESTANAS = [
  { id: 'empresa', label: 'Empresa' },
  { id: 'areas', label: 'Áreas' },
  { id: 'nucleos', label: 'Núcleos' },
  { id: 'tipos', label: 'Tipos', title: 'Tipos de área' },
]
const CLAVES_PESTANA = new Set(PESTANAS.map((pestana) => pestana.id))
const sinAcentos = (texto) =>
  String(texto ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const estadoDeDispositivo = (codigo) =>
  ESTADO_DISPOSITIVO[codigo] ?? { status: 'offline', label: codigo || 'Sin conexión' }
const nombreDeOperador = (dispositivo, usuarios) => {
  if (dispositivo.operador_nombre) return dispositivo.operador_nombre
  const operador = usuarios.find((u) => u.num === dispositivo.operador)
  return operador ? nombreCompleto(operador) : dispositivo.operador ? 'Operador' : ''
}
const CAMPOS_EMPRESA = [
  ['nombre', 'Nombre de la empresa'],
  ['dir_calle', 'Calle'],
  ['dir_numero', 'Número'],
  ['dir_colonia', 'Colonia'],
  ['ciudad', 'Ciudad'],
  ['telefono', 'Teléfono'],
]

function EditarEmpresa({ org, cerrar, guardado, actualizarOrg, avisar }) {
  const [f, setF] = useState(() => Object.fromEntries(CAMPOS_EMPRESA.map(([k]) => [k, org[k] ?? ''])))
  const [error, setError] = useState(null)
  const [enviando, setEnviando] = useState(false)
  const enviar = async () => {
    setEnviando(true)
    setError(null)
    try {
      guardado(await organizacionesApi.actualizar(org.num, f))
    } catch {
      setError('No se pudo guardar. Revisa los datos e intenta de nuevo.')
      setEnviando(false)
    }
  }
  return (
    <Modal
      titulo="Datos de la empresa"
      sub="Aparecen en los reportes y en los correos de alerta."
      cerrar={cerrar}
      tamano="grande"
      acciones={
        <Button icon="circle-check" disabled={!f.nombre.trim() || enviando} onClick={enviar}>
          Guardar
        </Button>
      }
    >
      <div className="ui-empresa-form">
        <div className="ui-empresa-form__datos">
          <Input
            label="Nombre de la empresa"
            icon="building-2"
            value={f.nombre}
            onChange={(e) => setF({ ...f, nombre: e.target.value })}
            error={error ?? undefined}
          />
          <div className="ui-grid-2">
            {CAMPOS_EMPRESA.slice(1).map(([k, label]) => (
              <Input key={k} label={label} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
            ))}
          </div>
        </div>
        <div className="ui-empresa-form__marca">
          <MarcaReportes org={org} editable avisar={avisar} guardada={actualizarOrg} />
        </div>
      </div>
    </Modal>
  )
}

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`
const textoHerencia = ({ dispositivos, umbrales, personalizados }) => {
  const partes = []
  if (umbrales > 0) partes.push(`${plural(umbrales, 'umbral actualizado', 'umbrales actualizados')} en ${plural(dispositivos, 'núcleo', 'núcleos')}`)
  if (personalizados > 0) partes.push(plural(personalizados, 'personalizado conservado', 'personalizados conservados'))
  return partes.length ? `${partes.join(' · ')}.` : 'Sin cambios en los umbrales.'
}

// Diálogo previo a guardar un área con tipo nuevo: cuántos núcleos cambian y qué pasa con los
// umbrales personalizados (se conservan, salvo que se marque la casilla).
function AplicarTipoArea({ alcance, cerrar, aplicar, enviando }) {
  const [incluir, setIncluir] = useState(false)
  const { dispositivos, umbrales, personalizados } = alcance
  return (
    <Modal
      titulo="Aplicar el tipo al área"
      sub={`Tipo «${alcance.tipo_area_nombre}»`}
      cerrar={cerrar}
      tamano="chico"
      acciones={
        <Button icon="circle-check" disabled={enviando} onClick={() => aplicar(incluir)}>
          Aplicar tipo
        </Button>
      }
    >
      <div className="ui-aplicar-tipo">
        <p className="ui-aplicar-tipo__cifras">
          <strong>{umbrales === 0 ? 'Ningún umbral se actualiza' : plural(umbrales, 'umbral se actualiza', 'umbrales se actualizan')}</strong>
          {dispositivos > 0 && <> en {plural(dispositivos, 'núcleo', 'núcleos')}</>}
          {' · '}
          <strong>{personalizados === 0 ? 'ningún personalizado' : plural(personalizados, 'personalizado se conserva', 'personalizados se conservan')}</strong>
        </p>
        {personalizados > 0 && (
          <label className="ui-aplicar-tipo__casilla">
            <input type="checkbox" checked={incluir} onChange={(e) => setIncluir(e.target.checked)} />
            <span>
              Aplicar también a los {personalizados} personalizados
              <small>Volverán a heredar del tipo y perderán sus valores propios.</small>
            </span>
          </label>
        )}
      </div>
    </Modal>
  )
}

function EditarArea({ area, tipos, cerrar, guardada }) {
  const [f, setF] = useState({
    nombre: area?.nombre ?? '',
    descripcion: area?.descripcion ?? '',
    tipo: area?.tipo ?? '',
  })
  const [error, setError] = useState(null)
  const [enviando, setEnviando] = useState(false)
  const [alcance, setAlcance] = useState(null)
  const actuales = tipos.filter((t) => t.activo)
  const opcionesTipo = [
    { value: '', label: 'Sin tipo' },
    ...actuales
      .filter((t) => !t.global)
      .map((t) => ({ value: t.num, label: t.nombre })),
    ...actuales
      .filter((t) => t.global)
      .map((t) => ({ value: t.num, label: `${t.nombre} · Núcleo` })),
  ]
  // Un área puede conservar un tipo archivado: se muestra para no cambiarlo sin querer.
  const asignado = tipos.find((t) => t.num === area?.tipo)
  if (asignado && !asignado.activo) {
    opcionesTipo.push({ value: asignado.num, label: `${asignado.nombre} (archivado)` })
  }
  const guardar = async (aplicarPersonalizados = false) => {
    setEnviando(true)
    setError(null)
    const tipo = f.tipo === '' ? null : Number(f.tipo)
    const datos = { nombre: f.nombre.trim(), descripcion: f.descripcion.trim() || null, tipo }
    try {
      guardada(
        await (area
          ? organizacionesApi.actualizarArea(area.num, {
              ...datos,
              ...(aplicarPersonalizados ? { aplicar_personalizados: true } : {}),
            })
          : organizacionesApi.crearArea(datos)),
      )
    } catch (e) {
      setAlcance(null)
      setError(
        primerErrorDe(e.datos) ||
          'No se pudo guardar. Revisa que no exista otra área con ese nombre.',
      )
      setEnviando(false)
    }
  }
  const enviar = async () => {
    setEnviando(true)
    setError(null)
    const tipo = f.tipo === '' ? null : Number(f.tipo)
    const cambioTipo = area && tipo !== null && Number(tipo) !== Number(area.tipo ?? 0)
    if (cambioTipo) {
      try {
        const calculado = await organizacionesApi.alcanceAreaTipo(area.num, tipo)
        // Hay algo que decidir mientras el área tenga núcleos con umbrales del tipo o personalizados.
        if (calculado.dispositivos > 0 || calculado.personalizados > 0) {
          setAlcance(calculado)
          setEnviando(false)
          return
        }
      } catch {
        setError('No se pudo revisar cuántos núcleos cambian. Intenta de nuevo.')
        setEnviando(false)
        return
      }
    }
    await guardar()
  }
  return (
    <>
      <Modal
        titulo={area ? `Editar ${area.nombre}` : 'Agregar área'}
        sub="Cada dispositivo pertenece a un área; el tipo define los rangos que heredan sus umbrales."
        cerrar={cerrar}
        tamano="mediano"
        acciones={
          <Button icon={area ? 'circle-check' : 'plus'} disabled={!f.nombre.trim() || enviando} onClick={enviar}>
            {area ? 'Guardar' : 'Agregar área'}
          </Button>
        }
      >
        <div className="ui-grid-2">
          <Input
            label="Nombre"
            icon="map-pin"
            value={f.nombre}
            onChange={(e) => setF({ ...f, nombre: e.target.value })}
            error={error ?? undefined}
          />
          <Desplegable
            label="Tipo de área"
            icon="layout-grid"
            value={f.tipo}
            onChange={(valor) => setF({ ...f, tipo: valor })}
            options={opcionesTipo}
          />
        </div>
        <Input
          label="Descripción"
          placeholder="Zonas que cubre, separadas por ·"
          value={f.descripcion}
          maxLength={200}
          onChange={(e) => setF({ ...f, descripcion: e.target.value })}
        />
      </Modal>
      {alcance && (
        <AplicarTipoArea
          alcance={alcance}
          enviando={enviando}
          cerrar={() => setAlcance(null)}
          aplicar={guardar}
        />
      )}
    </>
  )
}

function EliminarArea({ area, cerrar, eliminada }) {
  const [error, setError] = useState(null)
  const [enviando, setEnviando] = useState(false)
  const enviar = async () => {
    setEnviando(true)
    try {
      await organizacionesApi.eliminarArea(area.num)
      eliminada(area.num)
    } catch (e) {
      setError(e.status === 409 ? 'El área todavía tiene dispositivos o usuarios.' : 'No se pudo eliminar. Intenta de nuevo.')
      setEnviando(false)
    }
  }
  return (
    <Modal
      titulo={`¿Eliminar ${area.nombre}?`}
      sub="Esta acción no se puede deshacer."
      cerrar={cerrar}
      tamano="chico"
      acciones={
        <Button variant="destructive" icon="trash-2" disabled={enviando} onClick={enviar}>
          Eliminar área
        </Button>
      }
    >
      {error && <p style={{ margin: 0, color: 'var(--danger)', fontSize: 14 }}>{error}</p>}
    </Modal>
  )
}

const VERDE_MARCA = '#2BC47A'
const LOGO_TIPOS = ['image/jpeg', 'image/png', 'image/webp']
const LOGO_MAXIMO = 2 * 1024 * 1024
const mensajeLogo = (err) => err?.datos?.logo?.[0] || err?.datos?.color_reporte?.[0] || 'No se pudo guardar. Intenta de nuevo.'

// Misma fórmula WCAG que el backend: luminancia relativa y contraste contra blanco.
function contrasteConBlanco(color) {
  const canales = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255)
  const lineales = canales.map((canal) =>
    canal <= 0.04045 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4,
  )
  const luminancia = 0.2126 * lineales[0] + 0.7152 * lineales[1] + 0.0722 * lineales[2]
  return 1.05 / (luminancia + 0.05)
}

// Sección «Marca en reportes»: logo y color de la organización, ambos opcionales. El logo se
// sirve por la API con sesión y el color tiñe títulos, barras y gráficas del PDF.
function MarcaReportes({ org, editable, guardada, avisar }) {
  const entrada = useRef(null)
  const [color, setColor] = useState(org.color_reporte || VERDE_MARCA)
  const [estado, setEstado] = useState(null) // 'logo' | 'quitar' | 'color' | null
  const [error, setError] = useState('')
  const ocupado = estado !== null
  const personalizado = Boolean(org.color_reporte)
  const colorActual = (org.color_reporte || VERDE_MARCA).toUpperCase()
  const bajoContraste = color.toUpperCase() !== VERDE_MARCA && contrasteConBlanco(color) < 3

  async function elegir(e) {
    const archivo = e.target.files?.[0]
    e.target.value = ''
    if (!archivo) return
    setError('')
    if (!LOGO_TIPOS.includes(archivo.type)) return setError('Elige una imagen PNG, JPEG o WebP.')
    if (archivo.size > LOGO_MAXIMO) return setError('El logo no puede pasar de 2 MB.')
    setEstado('logo')
    try {
      guardada(await organizacionesApi.subirLogo(org.num, archivo))
      avisar('Logo actualizado.')
    } catch (err) {
      setError(mensajeLogo(err))
    } finally {
      setEstado(null)
    }
  }

  async function quitar() {
    setError('')
    setEstado('quitar')
    try {
      guardada(await organizacionesApi.quitarLogo(org.num))
      avisar('Logo quitado.')
    } catch (err) {
      setError(mensajeLogo(err))
    } finally {
      setEstado(null)
    }
  }

  async function aplicar(valor) {
    if (valor && contrasteConBlanco(valor) < 3) {
      setError('Con este color el texto no se leería sobre blanco.')
      return
    }
    setError('')
    setEstado('color')
    try {
      const nuevo = await organizacionesApi.actualizar(org.num, { color_reporte: valor })
      guardada(nuevo)
      setColor(nuevo.color_reporte || VERDE_MARCA)
      avisar(valor ? 'Color de reportes actualizado.' : 'Color de reportes restablecido.')
    } catch (err) {
      setError(mensajeLogo(err))
    } finally {
      setEstado(null)
    }
  }

  return (
    <div className="ui-marca">
      <span className="ui-eyebrow">Marca en reportes</span>
      <div className="ui-marca__logo">
        {org.logo_url ? (
          <img src={logoDe(org)} alt={`Logo de ${org.nombre}`} />
        ) : (
          <span className="ui-marca__vacio">
            <IconCircle name="image" size="sm" />
            Sin logo
          </span>
        )}
      </div>
      <input
        ref={entrada}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={elegir}
      />
      {editable ? (
        <div className="ui-marca__acciones">
          <Button variant="secondary" size="sm" icon="image" disabled={ocupado} onClick={() => entrada.current?.click()}>
            {estado === 'logo' ? 'Subiendo…' : org.logo_url ? 'Cambiar logo' : 'Subir logo'}
          </Button>
          {org.logo_url && (
            <Button variant="ghost" size="sm" icon="trash-2" disabled={ocupado} onClick={quitar}>
              {estado === 'quitar' ? 'Quitando…' : 'Quitar logo'}
            </Button>
          )}
        </div>
      ) : (
        <p className="ui-muted" style={{ margin: 0, fontSize: 12 }}>
          Solo el administrador cambia el logo y el color.
        </p>
      )}
      <div className="ui-marca__color">
        <label htmlFor="color-reportes">Color de los reportes</label>
        <div className="ui-marca__fila">
          <input
            id="color-reportes"
            type="color"
            value={color}
            disabled={!editable || ocupado}
            onChange={(e) => setColor(e.target.value.toUpperCase())}
          />
          <code>{personalizado ? org.color_reporte : 'Verde de Núcleo'}</code>
          {editable && (
            <Button
              variant="secondary"
              disabled={ocupado || bajoContraste || color.toUpperCase() === colorActual}
              onClick={() => aplicar(color.toUpperCase())}
            >
              {estado === 'color' ? 'Aplicando…' : 'Aplicar color'}
            </Button>
          )}
        </div>
        {bajoContraste && (
          <span className="ui-marca__error" role="alert">
            Con este color el texto no se leería sobre blanco.
          </span>
        )}
        {editable && personalizado && (
          <button type="button" className="ui-link" disabled={ocupado} onClick={() => aplicar(null)}>
            Volver al verde de Núcleo
          </button>
        )}
      </div>
      {error && (
        <span className="ui-marca__error" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}

// Pestaña Empresa: datos de contacto y resumen de áreas a la izquierda; la marca de los reportes,
// con una hoja de muestra, a la derecha.
function DatosEmpresa({ org, datos, irAreas }) {
  if (!org) return <p className="ui-muted">No hay datos de la organización.</p>
  const calle = [org.dir_calle, org.dir_numero].filter(Boolean).join(' ')
  const filas = [
    { icono: 'building-2', etiqueta: 'Nombre', valor: org.nombre },
    { icono: 'map-pin', etiqueta: 'Calle y número', valor: calle },
    { icono: 'map-pinned', etiqueta: 'Colonia', valor: org.dir_colonia },
    { icono: 'map', etiqueta: 'Ciudad', valor: org.ciudad },
    { icono: 'phone', etiqueta: 'Teléfono', valor: org.telefono },
  ]
  return (
    <>
      <div className="nc-card__head">
        <div>
          <h3 className="nc-card__title">Datos de la empresa</h3>
          <p className="nc-card__sub">Aparecen en los reportes y en los correos de alerta</p>
        </div>
      </div>
      <div className="nc-scroll ui-org-datos__cuerpo">
        <dl className="ui-org-datos__lista">
          {filas.map((f) => (
            <div key={f.etiqueta} className="ui-org-datos__fila">
              <dt>
                <Icon name={f.icono} size={16} />
                {f.etiqueta}
              </dt>
              <dd className={f.valor ? undefined : 'ui-muted'}>{f.valor || 'Sin registrar'}</dd>
            </div>
          ))}
        </dl>
        <div className="ui-org-datos__areas">
          <div className="ui-org-datos__areas-cabeza">
            <span className="ui-eyebrow">Áreas</span>
            <button type="button" className="ui-link" onClick={irAreas}>
              Ver todas
            </button>
          </div>
          {datos.areas.length ? (
            datos.areas.map((area) => {
              const n = datos.dispositivos.filter((d) => d.area === area.num).length
              return (
                <button key={area.num} type="button" className="ui-item ui-item--boton ui-org-datos__area" onClick={irAreas}>
                  <IconCircle name="map-pin" size="sm" tone="neutral" />
                  <span className="ui-org-datos__area-texto">
                    <strong>{area.nombre}</strong>
                    <span>
                      {n} {n === 1 ? 'núcleo' : 'núcleos'}
                      {area.supervisor_nombre ? ` · ${area.supervisor_nombre}` : ''}
                    </span>
                  </span>
                  {area.puente_nico ? (
                    <Badge tone="accent" icon="sparkles">Nico</Badge>
                  ) : null}
                  <Icon name="chevron-right" size={16} className="ui-org-datos__flecha" />
                </button>
              )
            })
          ) : (
            <p className="ui-muted">Aún no hay áreas.</p>
          )}
        </div>
      </div>
    </>
  )
}

// Tarjeta «Marca en reportes», a la derecha de los datos de la empresa.
function MarcaEmpresa({ org, editable, editar }) {
  return (
    <Card className="nc-grow ui-org-marca">
      <div className="nc-card__head">
        <div>
          <h3 className="nc-card__title">Marca en reportes</h3>
          <p className="nc-card__sub">Logo y color con los que salen los PDF</p>
        </div>
        {editable && (
          <Button variant="secondary" size="sm" icon="palette" onClick={editar}>
            Cambiar
          </Button>
        )}
      </div>
      <HojaMuestra org={org} />
      <div className="ui-org-marca__datos">
        <div className="ui-dato">
          <span className="ui-eyebrow">Logo</span>
          {org.logo_url ? (
            <img className="ui-org-marca__logo" src={logoDe(org)} alt={`Logo de ${org.nombre}`} />
          ) : (
            <strong className="ui-muted">Sin logo</strong>
          )}
        </div>
        <div className="ui-dato">
          <span className="ui-eyebrow">Color</span>
          <strong className="ui-org-marca__color">
            <span style={{ background: org.color_reporte || VERDE_MARCA }} aria-hidden />
            {org.color_reporte || 'Verde de Núcleo'}
          </strong>
        </div>
      </div>
    </Card>
  )
}

// Portada en miniatura de un reporte con el logo y el color de la organización. La hoja siempre
// es blanca, como el PDF, también en modo oscuro.
function HojaMuestra({ org }) {
  const color = org.color_reporte || VERDE_MARCA
  const barras = [46, 72, 58, 88, 64, 78, 52]
  return (
    <div className="ui-org-hoja" aria-label="Muestra de un reporte con la marca" role="img" style={{ '--marca': color }}>
      <div className="ui-org-hoja__papel">
        <div className="ui-org-hoja__cabeza">
          {org.logo_url ? (
            <img src={logoDe(org)} alt="" />
          ) : (
            <span className="ui-org-hoja__inicial">{(org.nombre || '?').slice(0, 1)}</span>
          )}
          <span className="ui-org-hoja__empresa">{org.nombre}</span>
        </div>
        <span className="ui-org-hoja__titulo">Reporte de mediciones</span>
        <span className="ui-org-hoja__linea" style={{ width: '62%' }} />
        <span className="ui-org-hoja__linea" style={{ width: '44%' }} />
        <div className="ui-org-hoja__cifras">
          {[0, 1, 2].map((n) => (
            <span key={n}>
              <i />
              <b />
            </span>
          ))}
        </div>
        <div className="ui-org-hoja__barras">
          {barras.map((alto, i) => (
            <span key={i} style={{ height: `${alto}%` }} />
          ))}
        </div>
        <span className="ui-org-hoja__linea" style={{ width: '86%' }} />
        <span className="ui-org-hoja__linea" style={{ width: '70%' }} />
      </div>
    </div>
  )
}

// Pestaña Áreas: una tarjeta por área con supervisión, conteos y estado del ESP de Nico.
function TarjetasAreas({ datos, editable, editar, eliminar, rol }) {
  const cuentaDispositivos = (area) => {
    if (['ADMIN', 'SUPER', 'ANALISTA'].includes(rol)) {
      return datos.dispositivos.filter((d) => d.area === area.num).length
    }
    return area.dispositivos_count ?? datos.dispositivos.filter((d) => d.area === area.num).length
  }
  return (
    <>
      <div className="nc-card__head">
        <div>
          <h3 className="nc-card__title">Áreas</h3>
          <p className="nc-card__sub">
            {datos.areas.length} {datos.areas.length === 1 ? 'área' : 'áreas'} · sus supervisores reciben las alertas por correo
          </p>
        </div>
      </div>
      {datos.areas.length ? (
        <div className="nc-scroll">
          <div className="ui-areas-grid">
            {datos.areas.map((area) => {
              const supervisor = datos.usuarios.find((u) => u.area === area.num && u.rol === 'SUPER')
              const supervisorNombre = area.supervisor_nombre || (supervisor ? nombreCompleto(supervisor) : '')
              const dispositivos = cuentaDispositivos(area)
              const usuarios = area.usuarios_count ?? datos.usuarios.filter((u) => u.area === area.num).length
              const ocupada = dispositivos > 0 || usuarios > 0
              const puente = datos.dispositivos.find((d) => d.num === area.puente_nico)
              const puenteNombre = area.puente_nico_nombre || puente?.nombre || ''
              const estadoPuente = area.puente_nico_estado || puente?.estado_dispositivo
              const estado = estadoPuente ? estadoDeDispositivo(estadoPuente) : null
              return (
                <article key={area.num} className="ui-area-card">
                  <div className="ui-area-card__cabeza">
                    <IconCircle name="map-pin" size="sm" tone="neutral" />
                    <div className="ui-area-card__titulo">
                      <strong>{area.nombre}</strong>
                      <span
                        className="ui-area-card__tipo"
                        title={
                          area.tipo_area_nombre
                            ? `Tipo de área: ${area.tipo_area_nombre}${area.tipo_area_global ? ' (Núcleo)' : ''}`
                            : 'Sin tipo de área'
                        }
                      >
                        <Icon name="layout-grid" size={14} />
                        <span>
                          {area.tipo_area_nombre
                            ? `${area.tipo_area_nombre}${area.tipo_area_global ? ' · Núcleo' : ''}`
                            : 'Sin tipo'}
                        </span>
                      </span>
                      <span className="ui-areas__descripcion">{area.descripcion || 'Sin descripción'}</span>
                    </div>
                    {editable && (
                      <MenuAcciones
                        label={`Opciones de ${area.nombre}`}
                        items={[
                          { label: 'Editar área', icon: 'pencil', onClick: () => editar(area) },
                          {
                            label: 'Eliminar área',
                            icon: 'trash-2',
                            peligro: true,
                            disabled: ocupada,
                            nota: ocupada ? 'Mueve antes sus dispositivos y usuarios' : undefined,
                            onClick: () => eliminar(area),
                          },
                        ]}
                      />
                    )}
                  </div>
                  <div className="ui-area-card__cifras">
                    <div>
                      <strong className="ui-num">{dispositivos}</strong>
                      <span>{dispositivos === 1 ? 'Núcleo' : 'Núcleos'}</span>
                    </div>
                    <div>
                      <strong className="ui-num">{usuarios}</strong>
                      <span>{usuarios === 1 ? 'Usuario' : 'Usuarios'}</span>
                    </div>
                  </div>
                  <div className="ui-area-card__fila">
                    <span className="ui-eyebrow">Supervisor</span>
                    {supervisorNombre ? (
                      <span className="ui-area-card__persona">
                        <Avatar name={supervisorNombre} src={supervisor ? fotoDe(supervisor) : undefined} size={24} />
                        <strong>{supervisorNombre}</strong>
                      </span>
                    ) : (
                      <strong className="ui-muted">Sin supervisor</strong>
                    )}
                  </div>
                  <div className="ui-area-card__fila">
                    <span className="ui-eyebrow">ESP de Nico</span>
                    <span className="ui-area-card__persona">
                      <strong className={puenteNombre ? undefined : 'ui-muted'}>{puenteNombre || 'Sin asignar'}</strong>
                      {estado ? <StatusBadge status={estado.status} label={estado.label} /> : null}
                    </span>
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      ) : (
        <div className="ui-org-vacio">
          <IconCircle name="map-pin" size="md" tone="neutral" />
          <p className="ui-muted">Aún no hay áreas en la organización.</p>
        </div>
      )}
    </>
  )
}

// Pestaña Núcleos: dispositivos con su área, operador y ESP de Nico. Los filtros van en el encabezado
// de la tarjeta, a la derecha del título.
function NucleosTab({
  datos, filtrados, areaFiltro, setAreaFiltro, busqueda, setBusqueda,
  editable, puedePuente, mover, cambiarOperador, marcarEsp, guardando, guardandoEsp,
}) {
  const areasPorNum = new Map(datos.areas.map((area) => [area.num, area]))
  const operadoresDe = (area) =>
    datos.usuarios.filter(
      (u) => u.rol === 'OPER' && u.estado_usuario === 'ACT' && u.area === area,
    )
  const nombreArea = areaFiltro ? areasPorNum.get(Number(areaFiltro))?.nombre : 'Todas las áreas'
  return (
    <>
      <div className="nc-card__head ui-org-tabla__cabeza">
        <div>
          <h3 className="nc-card__title">Núcleos</h3>
          <p className="nc-card__sub">
            {filtrados.length} de {datos.dispositivos.length} · {nombreArea}
          </p>
        </div>
        {/* Los filtros de la tabla viven en su tarjeta (estándar 2026-12-02). */}
        <div className="ui-org-tabla__controles">
          <Desplegable
            size="sm"
            icon="map-pin"
            ariaLabel="Área"
            title="Filtrar por área"
            value={areaFiltro}
            onChange={setAreaFiltro}
            options={[
              { value: '', label: 'Todas las áreas' },
              ...datos.areas.map((area) => ({ value: area.num, label: area.nombre })),
            ]}
          />
          <Buscador valor={busqueda} cambiar={setBusqueda} placeholder="Buscar núcleo…" ancho="100%" size="sm" />
        </div>
      </div>
      {filtrados.length ? (
        <div className="nc-table-wrap nc-scroll ui-nucleos__tabla">
          <table className="nc-table ui-tabla-tarjetas">
            <thead>
              <tr>
                <th className="ui-nucleos-col--dispositivo">Dispositivo</th>
                <th className="ui-nucleos-col--area">Área</th>
                <th className="ui-nucleos-col--operador">Operador</th>
                <th className="ui-nucleos-col--esp">ESP de Nico</th>
                <th className="ui-nucleos-col--estado">Estado</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((dispositivo) => {
                const area = areasPorNum.get(dispositivo.area)
                const estado = estadoDeDispositivo(dispositivo.estado_dispositivo)
                const activos = operadoresDe(dispositivo.area)
                const opcionesOperador = [
                  { value: '', label: activos.length ? 'Sin operador' : 'Sin operadores activos' },
                  ...activos.map((u) => ({ value: u.num, label: nombreCompleto(u) })),
                ]
                if (dispositivo.operador && !activos.some((u) => u.num === dispositivo.operador)) {
                  opcionesOperador.push({
                    value: dispositivo.operador,
                    label: `${nombreDeOperador(dispositivo, datos.usuarios) || 'Operador'} (no activo)`,
                  })
                }
                const esEsp = area?.puente_nico === dispositivo.num
                const puedeEsp = Boolean(dispositivo.puente_ia && area && puedePuente(area))
                return (
                  <tr key={dispositivo.num}>
                    <td className="ui-nucleos-col--dispositivo">
                      <div className="nc-table__device">
                        <IconCircle name="cpu" size="sm" />
                        <div>
                          <strong title={dispositivo.nombre}>{dispositivo.nombre}</strong>
                          <span title={dispositivo.codigo_mqtt}>{dispositivo.codigo_mqtt}</span>
                        </div>
                      </div>
                    </td>
                    <td className="ui-nucleos-col--area" data-etiqueta="Área">
                      {editable ? (
                        <Desplegable
                          size="sm"
                          value={dispositivo.area}
                          title={area?.nombre || 'Área'}
                          disabled={guardando === dispositivo.num}
                          onChange={(valor) => Number(valor) !== dispositivo.area && mover(dispositivo, Number(valor))}
                          options={datos.areas.map((a) => ({ value: a.num, label: a.nombre }))}
                        />
                      ) : (
                        <span title={area?.nombre || '—'}>{area?.nombre || '—'}</span>
                      )}
                    </td>
                    <td className="ui-nucleos-col--operador" data-etiqueta="Operador">
                      {editable ? (
                        <Desplegable
                          size="sm"
                          value={dispositivo.operador ?? ''}
                          title={nombreDeOperador(dispositivo, datos.usuarios) || 'Sin operador'}
                          disabled={guardando === dispositivo.num}
                          onChange={(valor) => {
                            const numero = valor === '' ? null : Number(valor)
                            if (numero !== dispositivo.operador) cambiarOperador(dispositivo, numero)
                          }}
                          options={opcionesOperador}
                        />
                      ) : (
                        <span title={nombreDeOperador(dispositivo, datos.usuarios) || 'Sin operador'}>
                          {nombreDeOperador(dispositivo, datos.usuarios) || 'Sin operador'}
                        </span>
                      )}
                    </td>
                    <td className="ui-nucleos-col--esp" data-etiqueta="ESP de Nico">
                      {esEsp ? (
                        <div className="ui-nucleos__esp">
                          <span className="ui-nucleos__esp-chip" title="ESP de Nico">
                            <Badge tone="accent" icon="sparkles">
                              <span className="ui-nucleos__esp-texto" aria-hidden="true">ESP de Nico</span>
                            </Badge>
                            <span className="ui-sr-only">ESP de Nico</span>
                          </span>
                          {puedeEsp && (
                            <IconButton
                              variant="ghost"
                              size="sm"
                              icon="x"
                              label={`Quitar ESP de Nico de ${area.nombre}`}
                              disabled={guardandoEsp === area.num}
                              onClick={() => marcarEsp(dispositivo)}
                            />
                          )}
                        </div>
                      ) : puedeEsp ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          icon="sparkles"
                          className="ui-nucleos__marcar"
                          title="Marcar ESP"
                          aria-label="Marcar ESP"
                          disabled={guardandoEsp === area.num}
                          onClick={() => marcarEsp(dispositivo)}
                        >
                          Marcar ESP
                        </Button>
                      ) : (
                        <span className="ui-muted">—</span>
                      )}
                    </td>
                    <td className="ui-nucleos-col--estado" data-etiqueta="Estado">
                      <span className="ui-nucleos__estado" title={estado.label}>
                        <StatusBadge
                          status={estado.status}
                          label={<span className="ui-nucleos__estado-texto" aria-hidden="true">{estado.label}</span>}
                        />
                        <span className="ui-sr-only">{estado.label}</span>
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="ui-org-vacio">
          <IconCircle name="cpu" size="md" tone="neutral" />
          <p className="ui-muted">No hay núcleos que coincidan con el filtro.</p>
        </div>
      )}
    </>
  )
}

// Esqueleto con la forma de la pestaña pedida: el contenido de la tarjeta principal (la barra de
// secciones ya está arriba, en TarjetaSecciones).
function EsqueletoOrganizacion({ pestana }) {
  if (pestana === 'nucleos') {
    return (
      <>
        <div className="nc-card__head">
          <span className="ui-esqueleto-lineas">
            <Skeleton width={120} height={18} />
            <Skeleton width={160} height={12} />
          </span>
        </div>
        <EsqueletoTabla
          etiquetas={['Dispositivo', 'Área', 'Operador', 'ESP de Nico', 'Estado']}
          filas={6}
          anchos={['54%', '62%', '58%', '52%', '44%']}
          primera="doble"
        />
      </>
    )
  }
  if (pestana === 'areas') {
    return (
      <>
        <div className="nc-card__head">
          <span className="ui-esqueleto-lineas">
            <Skeleton width={90} height={18} />
            <Skeleton width={260} height={12} />
          </span>
        </div>
        <div className="ui-areas-grid">
          {[0, 1, 2].map((n) => (
            <div key={n} className="ui-area-card">
              <div className="ui-area-card__cabeza">
                <Skeleton variant="circle" width={32} />
                <span className="ui-esqueleto-lineas">
                  <Skeleton width="56%" height={14} />
                  <Skeleton width="82%" height={11} />
                </span>
              </div>
              <Skeleton width="100%" height={58} />
              <Skeleton width="70%" height={13} />
              <Skeleton width="60%" height={13} />
            </div>
          ))}
        </div>
      </>
    )
  }
  if (pestana === 'tipos') {
    return (
      <>
        <div className="nc-card__head">
          <span className="ui-esqueleto-lineas">
            <Skeleton width={150} height={18} />
            <Skeleton width={290} height={12} />
          </span>
        </div>
        <div className="ui-tipos__rejilla">
          {[0, 1, 2].map((n) => (
            <div key={n} className="ui-tipo-card">
              <div className="ui-tipo-card__cabeza">
                <Skeleton variant="circle" width={32} />
                <span className="ui-esqueleto-lineas">
                  <Skeleton width="55%" height={14} />
                  <Skeleton width="70%" height={11} />
                </span>
              </div>
              <Skeleton width="100%" height={76} />
            </div>
          ))}
        </div>
      </>
    )
  }
  return (
    <>
      <div className="nc-card__head">
        <span className="ui-esqueleto-lineas">
          <Skeleton width={180} height={18} />
          <Skeleton width={240} height={12} />
        </span>
      </div>
      <div className="ui-org-datos__lista">
        {[0, 1, 2, 3, 4].map((n) => (
          <div key={n} className="ui-org-datos__fila">
            <Skeleton width={110} height={13} />
            <Skeleton width="60%" height={13} />
          </div>
        ))}
      </div>
    </>
  )
}

function EsqueletoMarca() {
  return (
    <Card className="nc-grow" aria-busy="true" aria-label="Cargando marca en reportes">
      <div className="nc-card__head">
        <span className="ui-esqueleto-lineas">
          <Skeleton width={160} height={18} />
          <Skeleton width={200} height={12} />
        </span>
      </div>
      <div className="ui-org-hoja">
        <Skeleton width="100%" height="100%" />
      </div>
    </Card>
  )
}

// Primera tarjeta de cada pestaña, con las pestañas de sección en su fila superior y el título debajo.
// Es el mismo elemento en las cuatro pestañas: la barra no salta al cambiar y su pastilla se desliza.
// aparte: tarjetas que van al lado en la misma fila (Empresa: «Marca en reportes»).
function TarjetaSecciones({ barra, claseFila, claseTarjeta, aparte, children, ...resto }) {
  return (
    <div className={claseFila ? `ui-fila ${claseFila}` : 'ui-fila'}>
      <Card className={claseTarjeta ? `nc-grow ui-org-principal ${claseTarjeta}` : 'nc-grow ui-org-principal'} {...resto}>
        <div className="ui-org-secciones">{barra}</div>
        {children}
      </Card>
      {aparte}
    </div>
  )
}

const ICONO_PESTANA = { empresa: 'building-2', areas: 'map-pin', nucleos: 'cpu', tipos: 'layout-grid' }

export function AreasPage() {
  const { rol, usuario } = useSesion()
  const [searchParams, setSearchParams] = useSearchParams()
  const pestana = CLAVES_PESTANA.has(searchParams.get('pestana')) ? searchParams.get('pestana') : 'empresa'
  const editable = rol === 'ADMIN'
  const esSupervisor = rol === 'SUPER'
  const conUsuarios = ['ADMIN', 'SUPER'].includes(rol)
  const puedePuente = (area) => editable || (esSupervisor && usuario?.area === area.num)
  const { estado, datos, reintentar, actualizar } = useDatos(() => cargar(conUsuarios), [conUsuarios], { clave: 'org-areas' })
  const [modal, setModal] = useState(null)
  const [guardando, setGuardando] = useState(null)
  const [guardandoEsp, setGuardandoEsp] = useState(null)
  const [busqueda, setBusqueda] = useState('')
  const [areaFiltro, setAreaFiltro] = useState('')
  const org = datos?.organizacion

  // El aviso flota (Toast) para que la pantalla no cambie de alto al guardar.
  const avisar = (texto, tono = 'neutral') => aviso(texto, tono === 'danger' ? { tipo: 'error' } : undefined)

  const cambiarPestana = (id) => {
    if (!CLAVES_PESTANA.has(id)) return
    const params = new URLSearchParams(searchParams)
    if (id === 'empresa') params.delete('pestana')
    else params.set('pestana', id)
    setSearchParams(params, { replace: true })
  }

  const mover = async (dispositivo, area) => {
    const teniaOperador = Boolean(dispositivo.operador)
    const areaAnterior = datos.areas.find((a) => a.num === dispositivo.area)
    const eraEsp = areaAnterior?.puente_nico === dispositivo.num
    setGuardando(dispositivo.num)
    try {
      const nuevo = await dispositivosApi.cambiarArea(dispositivo.num, area)
      let areaLimpia = null
      if (eraEsp) {
        try {
          areaLimpia = await organizacionesApi.actualizarArea(areaAnterior.num, { puente_nico: null })
        } catch {
          // El dispositivo ya se movió; el aviso de abajo lo deja claro.
        }
      }
      actualizar((x) => ({
        ...x,
        dispositivos: x.dispositivos.map((d) => (d.num === nuevo.num ? nuevo : d)),
        areas: areaLimpia
          ? x.areas.map((a) => (a.num === areaLimpia.num ? areaLimpia : a))
          : x.areas,
      }))
      const destino = datos.areas.find((a) => a.num === area)?.nombre
      const avisoOperador =
        teniaOperador && !nuevo.operador ? '; se quitó el operador de otra área' : ''
      const avisoEsp = eraEsp
        ? areaLimpia
          ? `; ${areaAnterior.nombre} quedó sin ESP de Nico`
          : `; no se pudo quitar el ESP de Nico de ${areaAnterior.nombre}`
        : ''
      avisar(
        `${dispositivo.nombre} ahora está en ${destino}${avisoOperador}${avisoEsp}.`,
        eraEsp && !areaLimpia ? 'danger' : 'success',
      )
    } catch (e) {
      avisar(e.datos?.area?.[0] ?? `No se pudo mover ${dispositivo.nombre}. Intenta de nuevo.`, 'danger')
    } finally {
      setGuardando(null)
    }
  }

  const cambiarOperador = async (dispositivo, operador) => {
    setGuardando(dispositivo.num)
    try {
      const nuevo = await dispositivosApi.cambiarOperador(dispositivo.num, operador)
      actualizar((x) => ({
        ...x,
        dispositivos: x.dispositivos.map((d) => (d.num === nuevo.num ? nuevo : d)),
      }))
      avisar(
        operador
          ? `${nuevo.operador_nombre || 'El operador'} quedó asignado a ${dispositivo.nombre}.`
          : `Se quitó el operador de ${dispositivo.nombre}.`,
      )
    } catch (e) {
      avisar(e.datos?.operador?.[0] ?? 'No se pudo asignar el operador.', 'danger')
    } finally {
      setGuardando(null)
    }
  }

  const marcarEsp = async (dispositivo) => {
    const area = datos.areas.find((a) => a.num === dispositivo.area)
    if (!area || !puedePuente(area)) return
    const yaEs = area.puente_nico === dispositivo.num
    setGuardandoEsp(area.num)
    try {
      const nueva = await organizacionesApi.actualizarArea(area.num, {
        puente_nico: yaEs ? null : dispositivo.num,
      })
      actualizar((x) => ({
        ...x,
        areas: x.areas.map((a) => (a.num === nueva.num ? nueva : a)),
      }))
      avisar(
        yaEs
          ? `${area.nombre} quedó sin ESP de Nico.`
          : `${dispositivo.nombre} es el ESP de Nico de ${area.nombre}.`,
      )
    } catch (e) {
      avisar(e.datos?.puente_nico?.[0] ?? 'No se pudo guardar el ESP de Nico.', 'danger')
    } finally {
      setGuardandoEsp(null)
    }
  }

  // Guarda un tipo propio; antes avisa cuántos umbrales cambiarían si se editan sus rangos.
  const guardarTipo = async (datosNuevos) => {
    const actual = modal?.tipoArea
    if (actual) {
      try {
        const alcance = await organizacionesApi.alcanceTipoArea(actual.num, datosNuevos.rangos)
        if (alcance.dispositivos > 0) {
          const ok = await confirmar({
            titulo: 'Aplicar los nuevos rangos',
            mensaje:
              `Se actualizarán ${alcance.umbrales} ` +
              `${alcance.umbrales === 1 ? 'umbral' : 'umbrales'} en ${alcance.dispositivos} ` +
              `${alcance.dispositivos === 1 ? 'núcleo' : 'núcleos'} de ${alcance.areas} ` +
              `${alcance.areas === 1 ? 'área' : 'áreas'}; ${alcance.personalizados} ` +
              `${alcance.personalizados === 1 ? 'personalizado se conserva' : 'personalizados se conservan'}.`,
            confirmar: 'Aplicar rangos',
          })
          if (!ok) return { guardado: false, cancelado: true }
        }
      } catch {
        return {
          guardado: false,
          error: 'No se pudo revisar cuántos umbrales cambian. Intenta de nuevo.',
        }
      }
    }
    try {
      const guardado = actual
        ? await organizacionesApi.actualizarTipoArea(actual.num, datosNuevos)
        : await organizacionesApi.crearTipoArea(datosNuevos)
      actualizar((x) => ({
        ...x,
        tipos: actual
          ? x.tipos.map((t) => (t.num === guardado.num ? guardado : t))
          : [...x.tipos, guardado],
      }))
      setModal(null)
      avisar(actual ? `${guardado.nombre} guardado.` : `${guardado.nombre} agregado.`, 'success')
      return { guardado: true }
    } catch (e) {
      return {
        guardado: false,
        error: primerErrorDe(e.datos) || 'No se pudo guardar el tipo. Revisa los datos e intenta de nuevo.',
      }
    }
  }

  const duplicarTipo = async ({ nombre }) => {
    try {
      const copia = await organizacionesApi.duplicarTipoArea(modal.tipoArea.num, { nombre })
      actualizar((x) => ({ ...x, tipos: [...x.tipos, copia] }))
      setModal(null)
      avisar(`${copia.nombre} agregado como tipo propio.`, 'success')
      return { guardado: true }
    } catch (e) {
      return {
        guardado: false,
        error: primerErrorDe(e.datos) || 'No se pudo duplicar el tipo. Intenta de nuevo.',
      }
    }
  }

  const archivarTipo = async (tipo) => {
    const ok = await confirmar({
      titulo: 'Archivar tipo de área',
      mensaje:
        `¿Archivar «${tipo.nombre}»? Las áreas que ya lo usan lo conservan y sus umbrales no cambian; ` +
        'dejará de aparecer al elegir un tipo.',
      confirmar: 'Archivar',
      peligro: true,
    })
    if (!ok) return
    try {
      await organizacionesApi.archivarTipoArea(tipo.num)
      actualizar((x) => ({
        ...x,
        tipos: x.tipos.map((t) => (t.num === tipo.num ? { ...t, activo: false } : t)),
      }))
      avisar(`${tipo.nombre} archivado.`)
    } catch {
      avisar('No se pudo archivar el tipo. Intenta de nuevo.', 'danger')
    }
  }

  const restaurarTipo = async (tipo) => {
    try {
      const restaurado = await organizacionesApi.actualizarTipoArea(tipo.num, { activo: true })
      actualizar((x) => ({
        ...x,
        tipos: x.tipos.map((t) => (t.num === restaurado.num ? restaurado : t)),
      }))
      avisar(`${restaurado.nombre} restaurado.`)
    } catch {
      avisar('No se pudo restaurar el tipo. Intenta de nuevo.', 'danger')
    }
  }

  const listo = estado === 'listo' && datos
  const areas = datos?.areas ?? []
  const dispositivos = datos?.dispositivos ?? []
  const usuarios = datos?.usuarios ?? []
  const tipos = datos?.tipos ?? []
  const tiposActivos = tipos.filter((t) => t.activo)
  const enLineaTotal = dispositivos.filter(enLinea).length
  const conNico = areas.filter((a) => a.puente_nico).length
  const sinOperador = dispositivos.filter((d) => !d.operador).length
  const activos = usuarios.filter((u) => u.estado_usuario === 'ACT').length
  const activa = org?.estado === 'ACTIVA'

  const cifras = listo
    ? {
        principal: {
          etiqueta: 'Organización',
          titulo: org?.nombre ?? '—',
          sub: [org?.ciudad, activa ? 'Activa' : org?.estado].filter(Boolean).join(' · '),
          tonoSub: activa ? 'verde' : 'tenue',
        },
        cifras: [
          { etiqueta: 'Áreas', valor: areas.length, sub: `${conNico} con ESP de Nico` },
          { etiqueta: 'Núcleos', valor: dispositivos.length, sub: `${enLineaTotal} en línea`, tono: 'verde' },
          ...(conUsuarios ? [{ etiqueta: 'Usuarios', valor: usuarios.length, sub: `${activos} activos` }] : []),
          {
            etiqueta: 'Sin operador',
            valor: sinOperador,
            sub: sinOperador === 1 ? 'núcleo por asignar' : 'núcleos por asignar',
          },
        ],
      }
    : {
        principal: { etiqueta: 'Organización', titulo: '—', sub: '—', tonoSub: 'apagado' },
        cifras: ['Áreas', 'Núcleos', 'Sin operador'].map((etiqueta) => ({ etiqueta, valor: '—', tono: 'apagado' })),
      }

  const filtrados = dispositivos.filter((d) => {
    if (areaFiltro && d.area !== Number(areaFiltro)) return false
    if (!busqueda) return true
    const texto = sinAcentos(
      [d.nombre, d.codigo_mqtt, areas.find((a) => a.num === d.area)?.nombre, nombreDeOperador(d, usuarios)]
        .filter(Boolean)
        .join(' '),
    )
    return texto.includes(sinAcentos(busqueda))
  })

  const accion = listo
    ? pestana === 'areas' && editable
      ? <Button icon="plus" onClick={() => setModal({ tipo: 'area' })}>Agregar área</Button>
      : pestana === 'tipos' && editable
        ? <Button icon="plus" onClick={() => setModal({ tipo: 'tipo-area', tipoArea: null })}>Agregar tipo</Button>
        : pestana === 'empresa' && editable
          ? <Button variant="secondary" icon="pencil" onClick={() => setModal({ tipo: 'empresa' })}>Editar datos</Button>
          : undefined
    : undefined

  const cuenta = { areas: areas.length, nucleos: dispositivos.length, tipos: tiposActivos.length }
  // Pestañas de sección: van en la fila superior de la primera tarjeta (TarjetaSecciones), como en
  // Alertas; si no caben se vuelven un desplegable.
  const barra = (
    <PestanasAdaptables
      ariaLabel="Secciones"
      value={pestana}
      onChange={cambiarPestana}
      items={PESTANAS.map((p) => ({
        ...p,
        icon: ICONO_PESTANA[p.id],
        count: listo && p.id !== 'empresa' ? cuenta[p.id] : undefined,
      }))}
    />
  )

  return (
    <Pantalla
      eyebrow={org ? `${org.nombre} · Administración` : 'Administración'}
      titulo="Organización"
      acciones={accion}
      cifras={cifras}
    >
      {estado === 'error' ? (
        <EstadoError reintentar={reintentar} />
      ) : (
        <TarjetaSecciones
          barra={barra}
          claseFila={pestana === 'empresa' && (!listo || org) ? 'ui-org-empresa' : undefined}
          claseTarjeta={pestana === 'empresa' ? 'ui-org-datos' : undefined}
          aria-busy={listo ? undefined : 'true'}
          aparte={
            pestana === 'empresa'
              ? listo
                ? org && <MarcaEmpresa org={org} editable={editable} editar={() => setModal({ tipo: 'empresa' })} />
                : <EsqueletoMarca />
              : null
          }
        >
          {!listo && <EsqueletoOrganizacion pestana={pestana} />}
          {listo && pestana === 'empresa' && (
            <DatosEmpresa org={org} datos={datos} irAreas={() => cambiarPestana('areas')} />
          )}
          {listo && pestana === 'areas' && (
            <TarjetasAreas
              datos={datos}
              editable={editable}
              rol={rol}
              editar={(area) => setModal({ tipo: 'area', area })}
              eliminar={(area) => setModal({ tipo: 'eliminar', area })}
            />
          )}
          {listo && pestana === 'nucleos' && (
            <NucleosTab
              datos={datos}
              filtrados={filtrados}
              areaFiltro={areaFiltro}
              setAreaFiltro={setAreaFiltro}
              busqueda={busqueda}
              setBusqueda={setBusqueda}
              editable={editable}
              puedePuente={puedePuente}
              mover={mover}
              cambiarOperador={cambiarOperador}
              marcarEsp={marcarEsp}
              guardando={guardando}
              guardandoEsp={guardandoEsp}
            />
          )}
          {listo && pestana === 'tipos' && (
            <>
              <div className="nc-card__head">
                <div>
                  <h3 className="nc-card__title">Tipos de área</h3>
                  <p className="nc-card__sub">
                    {tiposActivos.length} {tiposActivos.length === 1 ? 'tipo' : 'tipos'} · los núcleos de un área heredan sus rangos
                  </p>
                </div>
              </div>
              <div className="nc-scroll ui-tipos-scroll">
                <TiposTab
                  tipos={tipos}
                  editable={editable}
                  onEditar={(tipo) => setModal({ tipo: 'tipo-area', tipoArea: tipo })}
                  onDuplicar={(tipo) => setModal({ tipo: 'duplicar-tipo', tipoArea: tipo })}
                  onArchivar={archivarTipo}
                  onRestaurar={restaurarTipo}
                />
              </div>
            </>
          )}
        </TarjetaSecciones>
      )}
      {modal?.tipo === 'empresa' && (
        <EditarEmpresa
          org={org}
          cerrar={() => setModal(null)}
          avisar={avisar}
          actualizarOrg={(o) => actualizar((x) => ({ ...x, organizacion: o }))}
          guardado={(o) => {
            actualizar((x) => ({ ...x, organizacion: o }))
            setModal(null)
            avisar('Datos de la empresa guardados.')
          }}
        />
      )}
      {modal?.tipo === 'area' && (
        <EditarArea
          area={modal.area}
          tipos={tipos}
          cerrar={() => setModal(null)}
          guardada={({ herencia, ...a }) => {
            actualizar((x) => ({
              ...x,
              areas: x.areas.some((y) => y.num === a.num) ? x.areas.map((y) => (y.num === a.num ? a : y)) : [...x.areas, a],
            }))
            setModal(null)
            cambiarPestana('areas')
            const base = modal.area ? `${a.nombre} guardada.` : `${a.nombre} agregada.`
            const cambioTipo = (a.tipo ?? null) !== (modal.area?.tipo ?? null)
            avisar(herencia && cambioTipo ? `${base} ${textoHerencia(herencia)}` : base)
            // Los contadores de «Tipos» (áreas y núcleos) cambian al asignar el tipo.
            if (cambioTipo) {
              organizacionesApi
                .tiposArea()
                .then((t) => actualizar((x) => ({ ...x, tipos: pagina(t) })))
                .catch(() => {})
            }
          }}
        />
      )}
      {modal?.tipo === 'eliminar' && (
        <EliminarArea
          area={modal.area}
          cerrar={() => setModal(null)}
          eliminada={(num) => {
            actualizar((x) => ({ ...x, areas: x.areas.filter((a) => a.num !== num) }))
            setModal(null)
            avisar(`${modal.area.nombre} eliminada.`)
          }}
        />
      )}
      {modal?.tipo === 'tipo-area' && (
        <EditorTipo
          tipo={modal.tipoArea}
          plantilla={tipos.find((t) => t.global && t.nombre === 'Oficina')}
          cerrar={() => setModal(null)}
          guardar={guardarTipo}
        />
      )}
      {modal?.tipo === 'duplicar-tipo' && (
        <DuplicarTipo
          tipo={modal.tipoArea}
          cerrar={() => setModal(null)}
          duplicar={duplicarTipo}
        />
      )}
    </Pantalla>
  )
}
