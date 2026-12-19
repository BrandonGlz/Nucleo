import { useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Alert, Avatar, Badge, Button, Card, Icon, IconButton, IconCircle, Input, Skeleton, StatusBadge,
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
import { invalidar, useDatos } from '../../hooks/useDatos'
import {
  actualizarArea,
  actualizarOrganizacion,
  actualizarTipoArea,
  archivarTipoArea,
  cambiarAreaDispositivo,
  crearArea,
  crearTipoArea,
  duplicarTipoArea,
  eliminarArea,
  quitarLogoOrganizacion,
  subirLogoOrganizacion,
  useAreasCat,
  useDispositivosCat,
  useOrganizacionCat,
} from '../../hooks/useCatalogos'
import * as dispositivosApi from '../../services/dispositivos'
import * as organizacionesApi from '../../services/organizaciones'
import { ESTADO_DISPOSITIVO, ROL, nombreCompleto, pagina } from '../../utils/convertir'
import { fotoDe, logoDe } from '../../utils/foto'
import { cargarUsuariosTipos, conUsuariosDe } from './datos'
import { DuplicarTipo, EditorTipo, TiposTab } from './TiposArea'
import { primerErrorDe } from './tiposArea'
import './areas.css'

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
// Los encargados vienen con el dispositivo (nombre, foto y rol): no hace falta cruzar con /usuarios/.
const encargadosDe = (dispositivo) => dispositivo.encargados ?? []
const nombresDeEncargados = (dispositivo) =>
  encargadosDe(dispositivo)
    .map((e) => e.nombre)
    .filter(Boolean)
    .join(', ')
const ESTADO_ORGANIZACION = { ACTIVA: 'Activa', SUSPENDIDA: 'Suspendida', BAJA: 'De baja' }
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
      guardado(await actualizarOrganizacion(org.num, f))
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
          <label className="ui-org-casilla">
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
          ? actualizarArea(area.num, {
              ...datos,
              ...(aplicarPersonalizados ? { aplicar_personalizados: true } : {}),
            })
          : crearArea(datos)),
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
      await eliminarArea(area.num)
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
      guardada(await subirLogoOrganizacion(org.num, archivo))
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
      guardada(await quitarLogoOrganizacion(org.num))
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
      const nuevo = await actualizarOrganizacion(org.num, { color_reporte: valor })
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

const tituloSinEncargados = (n) => `${plural(n, 'núcleo', 'núcleos')} sin encargados`
const SIN_ENCARGADOS = 'Sus alertas solo llegan a supervisores y administradores'

// Lo que falta configurar en las áreas. Solo se listan las excepciones; cada una lleva a la pestaña
// donde se resuelve. No repite la lista de la pestaña Áreas.
function pendientesDe(areas) {
  const nombres = (lista) => lista.map((area) => area.nombre).join(' · ')
  const sinTipo = areas.filter((area) => !area.tipo)
  const sinSupervisor = areas.filter((area) => !area.supervisor_nombre)
  const sinEsp = areas.filter((area) => !area.puente_nico)
  return [
    { id: 'tipo', icono: 'layout-grid', lista: sinTipo, texto: 'sin tipo de área', pestana: 'areas' },
    { id: 'supervisor', icono: 'user-x', lista: sinSupervisor, texto: 'sin supervisor', pestana: 'areas' },
    { id: 'esp', icono: 'sparkles', lista: sinEsp, texto: 'sin ESP de Nico', pestana: 'nucleos' },
  ]
    .filter((p) => p.lista.length)
    .map((p) => ({ ...p, titulo: `${plural(p.lista.length, 'área', 'áreas')} ${p.texto}`, detalle: nombres(p.lista) }))
}

// Pestaña Empresa: ficha de la empresa en dos columnas y, debajo, lo que falta configurar en las
// áreas. La marca de los reportes va en su propia tarjeta, a la derecha.
function DatosEmpresa({ org, areas, irA, sinEncargados, asignarEncargados }) {
  if (!org) return <p className="ui-muted">No hay datos de la organización.</p>
  const calle = [org.dir_calle, org.dir_numero].filter(Boolean).join(' ')
  const filas = [
    { icono: 'building-2', etiqueta: 'Nombre', valor: org.nombre, ancha: true },
    { icono: 'map-pin', etiqueta: 'Calle y número', valor: calle },
    { icono: 'map-pinned', etiqueta: 'Colonia', valor: org.dir_colonia },
    { icono: 'map', etiqueta: 'Ciudad', valor: org.ciudad },
    { icono: 'phone', etiqueta: 'Teléfono', valor: org.telefono },
  ]
  const pendientes = pendientesDe(areas)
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
            <div key={f.etiqueta} className={f.ancha ? 'ui-org-datos__fila ui-org-datos__fila--ancha' : 'ui-org-datos__fila'}>
              <dt>
                <Icon name={f.icono} size={14} />
                {f.etiqueta}
              </dt>
              <dd className={f.valor ? undefined : 'ui-muted'} title={f.valor || undefined}>
                {f.valor || 'Sin registrar'}
              </dd>
            </div>
          ))}
        </dl>
        {(areas.length > 0 || sinEncargados > 0) && (
          <section className="ui-org-pendientes" aria-labelledby="org-pendientes">
            <h4 id="org-pendientes" className="ui-org-pendientes__titulo">Configuración de las áreas</h4>
            {pendientes.length || sinEncargados ? (
              <ul className="ui-org-pendientes__lista">
                {sinEncargados > 0 && (
                  <li className="ui-org-pendientes__fila">
                    <Icon name="users" size={16} className="ui-org-pendientes__icono" />
                    <span className="ui-org-pendientes__texto">
                      <strong>{tituloSinEncargados(sinEncargados)}</strong>
                      <span>{SIN_ENCARGADOS}</span>
                    </span>
                    <Button variant="secondary" size="sm" icon="users" onClick={asignarEncargados}>
                      Asignar encargados
                    </Button>
                  </li>
                )}
                {pendientes.map((p) => (
                  <li key={p.id}>
                    <button type="button" className="ui-org-pendientes__item" onClick={() => irA(p.pestana)}>
                      <Icon name={p.icono} size={16} className="ui-org-pendientes__icono" />
                      <span className="ui-org-pendientes__texto">
                        <strong>{p.titulo}</strong>
                        <span title={p.detalle}>{p.detalle}</span>
                      </span>
                      <Icon name="chevron-right" size={16} className="ui-org-pendientes__flecha" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="ui-org-pendientes__ok">
                <Icon name="circle-check" size={16} />
                Todas las áreas tienen tipo, supervisor y ESP de Nico.
              </p>
            )}
          </section>
        )}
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
      <dl className="ui-org-datos__lista">
        <div className="ui-org-datos__fila ui-org-datos__fila--pie">
          <dt>
            <Icon name="image" size={14} />
            Logo
          </dt>
          <dd className={org.logo_url ? undefined : 'ui-muted'}>
            {org.logo_url ? <img className="ui-org-marca__logo" src={logoDe(org)} alt={`Logo de ${org.nombre}`} /> : 'Sin logo'}
          </dd>
        </div>
        <div className="ui-org-datos__fila ui-org-datos__fila--pie">
          <dt>
            <Icon name="palette" size={14} />
            Color
          </dt>
          <dd>
            <span className="ui-org-marca__color">
              <span className="ui-org-marca__muestra" style={{ background: org.color_reporte || VERDE_MARCA }} aria-hidden />
              <span className="ui-org-marca__nombre" title={org.color_reporte || 'Verde de Núcleo'}>
                {org.color_reporte || 'Verde de Núcleo'}
              </span>
            </span>
          </dd>
        </div>
      </dl>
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

// Pestaña Áreas: una tarjeta por área. Arriba el nombre con tipo y conteos en una línea; abajo, con
// separadores, quién la supervisa y qué ESP de Nico la atiende.
function TarjetasAreas({ datos, editable, editar, eliminar, rol, agregarNucleos, sinEncargados, asignarEncargados }) {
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
            Sus supervisores reciben las alertas de sus núcleos por correo
          </p>
        </div>
      </div>
      {sinEncargados > 0 && (
        <Alert
          level="warning"
          className="ui-org-aviso"
          title={tituloSinEncargados(sinEncargados)}
          action={
            <Button variant="secondary" size="sm" icon="users" onClick={asignarEncargados}>
              Asignar encargados
            </Button>
          }
        >
          {SIN_ENCARGADOS}.
        </Alert>
      )}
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
              const tipo = area.tipo_area_nombre
                ? `${area.tipo_area_nombre}${area.tipo_area_global ? ' · Núcleo' : ''}`
                : 'Sin tipo'
              return (
                <article key={area.num} className="ui-area-card">
                  <div className="ui-area-card__cabeza">
                    <div className="ui-area-card__titulo">
                      <strong title={area.nombre}>{area.nombre}</strong>
                      <span className="ui-area-card__meta">
                        <span
                          className={area.tipo_area_nombre ? 'ui-area-card__tipo' : 'ui-area-card__tipo ui-muted'}
                          title={area.tipo_area_nombre ? `Tipo de área: ${tipo}` : 'Sin tipo de área'}
                        >
                          <Icon name="layout-grid" size={14} />
                          <span>{tipo}</span>
                        </span>
                        <span className="ui-num">{plural(dispositivos, 'núcleo', 'núcleos')}</span>
                        <span className="ui-num">{plural(usuarios, 'usuario', 'usuarios')}</span>
                      </span>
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
                  {area.descripcion && (
                    <p className="ui-areas__descripcion" title={area.descripcion}>{area.descripcion}</p>
                  )}
                  <dl className="ui-area-card__datos">
                    <div className="ui-area-card__fila">
                      <dt>Supervisor</dt>
                      <dd>
                        {supervisorNombre ? (
                          <span className="ui-area-card__persona">
                            <Avatar name={supervisorNombre} src={supervisor ? fotoDe(supervisor) : undefined} size={24} />
                            <strong title={supervisorNombre}>{supervisorNombre}</strong>
                          </span>
                        ) : (
                          <span className="ui-muted">Sin supervisor</span>
                        )}
                      </dd>
                    </div>
                    <div className="ui-area-card__fila">
                      <dt>ESP de Nico</dt>
                      <dd>
                        {puenteNombre ? (
                          <span className="ui-area-card__persona">
                            <strong title={puenteNombre}>{puenteNombre}</strong>
                            {estado ? <StatusBadge status={estado.status} label={estado.label} /> : null}
                          </span>
                        ) : (
                          <span className="ui-muted">Sin asignar</span>
                        )}
                      </dd>
                    </div>
                  </dl>
                  {editable && (
                    <div className="ui-area-card__pie">
                      <Button
                        variant="secondary"
                        size="sm"
                        icon="plus"
                        aria-label={`Agregar núcleos a ${area.nombre}`}
                        onClick={() => agregarNucleos(area)}
                      >
                        Agregar núcleos
                      </Button>
                    </div>
                  )}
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

const encargadosCandidatos = (usuarios, area) =>
  usuarios.filter(
    (u) => ['OPER', 'SUPER'].includes(u.rol) && u.estado_usuario === 'ACT' && u.area === area,
  )

// Resumen de encargados en la fila de un núcleo: hasta tres avatares y los nombres (con title).
function EncargadosResumen({ dispositivo }) {
  const encargados = encargadosDe(dispositivo)
  const nombres = nombresDeEncargados(dispositivo)
  if (!encargados.length) {
    return (
      <span className="ui-nucleos__texto ui-muted" title="Sin encargados">
        Sin encargados
      </span>
    )
  }
  return (
    <span className="ui-nucleos__encargados-texto" title={nombres}>
      <span className="ui-encargados__avatares" aria-hidden="true">
        {encargados.slice(0, 3).map((e) => (
          <Avatar key={e.num} name={e.nombre} src={fotoDe(e)} size={22} />
        ))}
      </span>
      <span className="ui-nucleos__texto">{nombres}</span>
    </span>
  )
}

// Selector múltiple de OPER y SUPER activos del área (checklist con avatares y rol).
function SelectorEncargados({ usuarios, area, valor, onChange }) {
  const activos = encargadosCandidatos(usuarios, area)
  const extras = valor
    .filter((num) => !activos.some((u) => u.num === num))
    .map((num) => {
      const u = usuarios.find((x) => x.num === num)
      return u
        ? { num: u.num, nombre: nombreCompleto(u), rol: u.rol, foto_url: u.foto_url, inactivo: true }
        : { num, nombre: 'Usuario', rol: 'OPER', foto_url: null, inactivo: true }
    })
  const opciones = [
    ...activos.map((u) => ({
      num: u.num,
      nombre: nombreCompleto(u),
      rol: u.rol,
      foto_url: u.foto_url,
      inactivo: false,
    })),
    ...extras,
  ]
  const alternar = (num) =>
    onChange(valor.includes(num) ? valor.filter((n) => n !== num) : [...valor, num])
  return (
    <fieldset className="ui-encargados-selector">
      <legend>Encargados</legend>
      {opciones.length ? (
        <ul className="ui-encargados-selector__lista">
          {opciones.map((persona) => (
            <li key={persona.num}>
              <label className="ui-org-casilla ui-encargados-opcion">
                <input
                  type="checkbox"
                  checked={valor.includes(persona.num)}
                  onChange={() => alternar(persona.num)}
                />
                <Avatar name={persona.nombre} src={fotoDe(persona)} size={28} />
                <span className="ui-encargados-opcion__texto">
                  <strong>{persona.nombre}</strong>
                  <small>
                    {ROL[persona.rol] ?? persona.rol}
                    {persona.inactivo ? ' · no disponible en esta área' : ''}
                  </small>
                </span>
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ui-asignar__nota">No hay operadores ni supervisores activos en esta área.</p>
      )}
      <p className="ui-asignar__nota">
        Reciben las alertas y avisos del núcleo.
      </p>
    </fieldset>
  )
}

// Modal «Agregar núcleos» de la tarjeta de un área: buscador y casillas de los ESP de la organización.
function AgregarNucleos({ area, datos, cerrar, agregar }) {
  const [busqueda, setBusqueda] = useState('')
  const [seleccion, setSeleccion] = useState([])
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const areasPorNum = useMemo(
    () => new Map(datos.areas.map((a) => [a.num, a])),
    [datos.areas],
  )
  const dispositivos = useMemo(() => {
    const texto = sinAcentos(busqueda.trim())
    return [...datos.dispositivos]
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
      .filter((d) => {
        if (!texto) return true
        const nombreArea = areasPorNum.get(d.area)?.nombre ?? ''
        return sinAcentos(
          [d.nombre, d.codigo_mqtt, nombreArea, nombresDeEncargados(d)].join(' '),
        ).includes(texto)
      })
  }, [datos.dispositivos, areasPorNum, busqueda])
  const alternar = (num) =>
    setSeleccion((actual) =>
      actual.includes(num) ? actual.filter((n) => n !== num) : [...actual, num],
    )
  const enviar = async () => {
    setEnviando(true)
    setError('')
    try {
      await agregar(area, seleccion)
      cerrar()
    } catch (e) {
      setError(e?.datos?.dispositivos?.[0] ?? 'No se pudieron agregar los núcleos. Intenta de nuevo.')
      setEnviando(false)
    }
  }
  return (
    <Modal
      titulo={`Agregar núcleos a ${area.nombre}`}
      sub="Elige los ESP de la organización que quieres en esta área."
      cerrar={cerrar}
      tamano="mediano"
      acciones={
        <Button
          icon="plus"
          disabled={!seleccion.length || enviando}
          onClick={enviar}
        >
          {enviando
            ? 'Agregando…'
            : seleccion.length
              ? `Agregar ${seleccion.length} ${seleccion.length === 1 ? 'núcleo' : 'núcleos'}`
              : 'Agregar núcleos'}
        </Button>
      }
    >
      <div className="ui-agregar-nucleos">
        <Buscador
          valor={busqueda}
          cambiar={setBusqueda}
          placeholder="Buscar núcleo, código o área…"
          ancho="100%"
          size="sm"
        />
        {error && (
          <p className="ui-agregar-nucleos__error" role="alert">
            {error}
          </p>
        )}
        {dispositivos.length ? (
          <ul className="ui-agregar-nucleos__lista">
            {dispositivos.map((dispositivo) => {
              const enArea = dispositivo.area === area.num
              const origen = areasPorNum.get(dispositivo.area)?.nombre || 'otra área'
              const marcado = enArea || seleccion.includes(dispositivo.num)
              return (
                <li key={dispositivo.num}>
                  <label className={`ui-agregar-nucleos__fila${enArea ? ' is-actual' : ''}`}>
                    <input
                      type="checkbox"
                      checked={marcado}
                      disabled={enArea}
                      onChange={() => alternar(dispositivo.num)}
                    />
                    <IconCircle name="cpu" size="sm" />
                    <span className="ui-agregar-nucleos__nombre">
                      <strong title={dispositivo.nombre}>{dispositivo.nombre}</strong>
                      <small title={dispositivo.codigo_mqtt}>{dispositivo.codigo_mqtt}</small>
                    </span>
                    <span className="ui-agregar-nucleos__nota">
                      {enArea ? 'Ya está en esta área' : `se moverá de ${origen}`}
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="ui-muted ui-agregar-nucleos__vacio">
            No hay núcleos que coincidan con la búsqueda.
          </p>
        )}
      </div>
    </Modal>
  )
}

// Modal para agregar, quitar o cambiar encargados de un núcleo.
function EncargadosNucleo({ dispositivo, datos, cerrar, guardar }) {
  const area = datos.areas.find((a) => a.num === dispositivo.area)
  const inicial = useMemo(
    () => encargadosDe(dispositivo).map((e) => e.num),
    [dispositivo],
  )
  const [valor, setValor] = useState(inicial)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const cambiado = valor.join(',') !== inicial.join(',')
  const enviar = async () => {
    setEnviando(true)
    setError('')
    try {
      await guardar(valor)
      cerrar()
    } catch (e) {
      setError(e?.datos?.encargados?.[0] ?? 'No se pudieron guardar los encargados. Intenta de nuevo.')
      setEnviando(false)
    }
  }
  return (
    <Modal
      titulo={`Encargados de ${dispositivo.nombre}`}
      sub={`${dispositivo.codigo_mqtt} · ${area?.nombre || 'Sin área'}`}
      cerrar={cerrar}
      tamano="mediano"
      acciones={
        <Button icon="circle-check" disabled={!cambiado || enviando} onClick={enviar}>
          {enviando ? 'Guardando…' : 'Guardar'}
        </Button>
      }
    >
      <div className="ui-asignar">
        {error && (
          <p className="ui-asignar__err" role="alert">
            {error}
          </p>
        )}
        <SelectorEncargados
          usuarios={datos.usuarios}
          area={dispositivo.area}
          valor={valor}
          onChange={setValor}
        />
      </div>
    </Modal>
  )
}

// Edición de un núcleo desde su fila. El ADMIN cambia área, encargados y ESP de Nico; el SUPER solo
// encargados y el ESP de Nico de sus áreas.
function AsignarNucleo({ dispositivo, datos, editable, puedePuente, puedeEncargados, cerrar, guardar }) {
  const encargadosOriginales = encargadosDe(dispositivo).map((e) => e.num)
  const [f, setF] = useState(() => {
    const area = datos.areas.find((a) => a.num === dispositivo.area)
    return {
      area: dispositivo.area,
      encargados: encargadosOriginales,
      esp: area?.puente_nico === dispositivo.num,
    }
  })
  const [enviando, setEnviando] = useState(false)
  const area = datos.areas.find((a) => a.num === f.area)
  const espActual = area?.puente_nico === dispositivo.num
  const puedeEsp = Boolean(dispositivo.puente_ia && area && puedePuente(area))
  const otroEsp = area?.puente_nico && !espActual ? area.puente_nico_nombre : ''

  const cambiarArea = (valor) => {
    const num = Number(valor)
    const destino = datos.areas.find((a) => a.num === num)
    const validos = new Set(encargadosCandidatos(datos.usuarios, num).map((u) => u.num))
    setF({
      area: num,
      encargados: num === dispositivo.area ? encargadosOriginales : f.encargados.filter((n) => validos.has(n)),
      esp: destino?.puente_nico === dispositivo.num,
    })
  }

  const cambios = {}
  if (editable && f.area !== dispositivo.area) cambios.area = f.area
  if (puedeEncargados && f.encargados.join(',') !== encargadosOriginales.join(',')) {
    cambios.encargados = f.encargados
  }
  if (puedeEsp && f.esp !== espActual) cambios.esp = f.esp
  const hayCambios = Object.keys(cambios).length > 0

  const enviar = async () => {
    setEnviando(true)
    await guardar(dispositivo, cambios)
  }

  const encargadosActuales = encargadosDe(dispositivo)
  const encargadosNombres = nombresDeEncargados(dispositivo)

  return (
    <Modal
      titulo={`Asignar ${dispositivo.nombre}`}
      sub={`${dispositivo.codigo_mqtt} · ${editable ? 'Área, encargados y ESP de Nico' : 'Encargados y ESP de Nico de tu área'}`}
      cerrar={cerrar}
      tamano="mediano"
      acciones={
        <Button icon="circle-check" disabled={!hayCambios || enviando} onClick={enviar}>
          {enviando ? 'Guardando…' : 'Guardar'}
        </Button>
      }
    >
      <div className="ui-asignar">
        {editable ? (
          <Desplegable
            label="Área"
            icon="map-pin"
            value={f.area}
            onChange={cambiarArea}
            options={datos.areas.map((a) => ({ value: a.num, label: a.nombre }))}
          />
        ) : (
          <dl className="ui-asignar__datos">
            <div>
              <dt>Área</dt>
              <dd>{area?.nombre || '—'}</dd>
            </div>
          </dl>
        )}
        {puedeEncargados ? (
          <SelectorEncargados
            usuarios={datos.usuarios}
            area={f.area}
            valor={f.encargados}
            onChange={(valor) => setF({ ...f, encargados: valor })}
          />
        ) : (
          <dl className="ui-asignar__datos">
            <div>
              <dt>Encargados</dt>
              <dd className={encargadosActuales.length ? undefined : 'ui-muted'}>
                {encargadosNombres || 'Sin encargados'}
              </dd>
            </div>
          </dl>
        )}
        {editable &&
          cambios.area !== undefined &&
          encargadosOriginales.some(
            (num) => !encargadosCandidatos(datos.usuarios, f.area).some((u) => u.num === num),
          ) && (
            <p className="ui-asignar__nota">
              Los encargados que no son del área nueva se quitan al mover el núcleo.
            </p>
          )}
        {puedeEsp ? (
          <label className="ui-org-casilla">
            <input type="checkbox" checked={f.esp} onChange={(e) => setF({ ...f, esp: e.target.checked })} />
            <span>
              ESP de Nico de {area.nombre}
              <small>
                {otroEsp
                  ? `Hoy lo es ${otroEsp}; este núcleo lo reemplaza.`
                  : 'Nico AI responde sobre esta área a través de este núcleo.'}
              </small>
            </span>
          </label>
        ) : (
          <p className="ui-asignar__nota">
            {dispositivo.puente_ia
              ? 'Solo el administrador o el supervisor del área eligen su ESP de Nico.'
              : 'Este núcleo no puede ser ESP de Nico.'}
          </p>
        )}
      </div>
    </Modal>
  )
}

// Pestaña Núcleos: lista en texto plano (dispositivo, área, encargados y estado) con controles
// para editar el núcleo y sus encargados. Los filtros van en el encabezado de la tarjeta.
function NucleosTab({
  datos, filtrados, areaFiltro, setAreaFiltro, soloSinEncargados, setSoloSinEncargados, busqueda, setBusqueda,
  puedeEditar, editar, puedeEncargados, editarEncargados, guardando,
}) {
  const areasPorNum = new Map(datos.areas.map((area) => [area.num, area]))
  const nombreArea = areaFiltro ? areasPorNum.get(Number(areaFiltro))?.nombre : 'Todas las áreas'
  // Sin nada que la cuenta pueda cambiar (ANALISTA, OPER, SUPER sin ESP posible) no hay columna de acción.
  const conAccion = datos.dispositivos.some(puedeEditar)
  return (
    <>
      <div className="nc-card__head ui-org-tabla__cabeza">
        <div>
          <h3 className="nc-card__title">Núcleos</h3>
          <p className="nc-card__sub">
            {filtrados.length} de {datos.dispositivos.length} · {nombreArea}
            {soloSinEncargados ? ' · sin encargados' : ''}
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
          <Desplegable
            size="sm"
            icon="users"
            ariaLabel="Encargados"
            title="Filtrar por encargados"
            value={soloSinEncargados ? 'sin' : ''}
            onChange={(valor) => setSoloSinEncargados(valor === 'sin')}
            options={[
              { value: '', label: 'Con y sin encargados' },
              { value: 'sin', label: 'Sin encargados' },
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
                <th className="ui-nucleos-col--encargados">Encargados</th>
                <th className="ui-nucleos-col--estado">Estado</th>
                {conAccion && <th className="ui-nucleos-col--accion" aria-label="Acciones" />}
              </tr>
            </thead>
            <tbody>
              {filtrados.map((dispositivo) => {
                const area = areasPorNum.get(dispositivo.area)
                const estado = estadoDeDispositivo(dispositivo.estado_dispositivo)
                const esEsp = area?.puente_nico === dispositivo.num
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
                    <td className="ui-nucleos-col--area">
                      {/* El ESP de Nico es del área: la marca «Nico» va junto a su nombre, solo en ese núcleo. */}
                      <span className="ui-nucleos__area">
                        <span className="ui-nucleos__texto" title={area?.nombre || undefined}>{area?.nombre || '—'}</span>
                        {esEsp && (
                          <span className="ui-nucleos__esp" title={`ESP de Nico de ${area.nombre}`}>
                            <Badge tone="accent" icon="sparkles">
                              <span aria-hidden="true">Nico</span>
                            </Badge>
                            <span className="ui-sr-only">ESP de Nico</span>
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="ui-nucleos-col--encargados">
                      <div className="ui-nucleos__encargados">
                        <EncargadosResumen dispositivo={dispositivo} />
                        {puedeEncargados(dispositivo) && (
                          <IconButton
                            variant="ghost"
                            size="sm"
                            icon="users"
                            label={`Editar encargados de ${dispositivo.nombre}`}
                            disabled={guardando === dispositivo.num}
                            onClick={() => editarEncargados(dispositivo)}
                          />
                        )}
                      </div>
                    </td>
                    <td className="ui-nucleos-col--estado">
                      <span className="ui-nucleos__estado" title={estado.label}>
                        <StatusBadge
                          status={estado.status}
                          label={<span className="ui-nucleos__estado-texto" aria-hidden="true">{estado.label}</span>}
                        />
                        <span className="ui-sr-only">{estado.label}</span>
                      </span>
                    </td>
                    {conAccion && (
                      <td className="ui-nucleos-col--accion">
                        {puedeEditar(dispositivo) && (
                          <IconButton
                            variant="ghost"
                            size="sm"
                            icon="pencil"
                            label={`Asignar ${dispositivo.nombre}`}
                            disabled={guardando === dispositivo.num}
                            onClick={() => editar(dispositivo)}
                          />
                        )}
                      </td>
                    )}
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
function EsqueletoOrganizacion({ pestana, conAgregarNucleos }) {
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
          etiquetas={['Dispositivo', 'Área', 'Encargados', 'Estado']}
          filas={6}
          anchos={['54%', '62%', '58%', '44%']}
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
                <span className="ui-esqueleto-lineas">
                  <Skeleton width="56%" height={15} />
                  <Skeleton width="82%" height={12} />
                </span>
              </div>
              <Skeleton width="70%" height={13} />
              <div className="ui-area-card__datos">
                {['Supervisor', 'ESP de Nico'].map((fila) => (
                  <div key={fila} className="ui-area-card__fila">
                    <Skeleton width={72} height={13} />
                    <Skeleton width="40%" height={24} />
                  </div>
                ))}
              </div>
              {conAgregarNucleos && (
                <div className="ui-area-card__pie">
                  <Skeleton width="100%" height={36} />
                </div>
              )}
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
        <div className="ui-tipos-md">
          <div className="ui-tipos-md__lista">
            {[0, 1, 2, 3].map((n) => (
              <span key={n} className="ui-esqueleto-lineas">
                <Skeleton width="70%" height={14} />
                <Skeleton width="45%" height={11} />
              </span>
            ))}
          </div>
          <div className="ui-tipos-md__detalle">
            <Skeleton width="100%" height={140} />
          </div>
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
          <div key={n} className={n === 0 ? 'ui-org-datos__fila ui-org-datos__fila--ancha' : 'ui-org-datos__fila'}>
            <Skeleton width={90} height={11} />
            <Skeleton width="60%" height={14} />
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
  const { rol, usuario, organizacion } = useSesion()
  const [searchParams, setSearchParams] = useSearchParams()
  const pestana = CLAVES_PESTANA.has(searchParams.get('pestana')) ? searchParams.get('pestana') : 'empresa'
  const editable = rol === 'ADMIN'
  const esSupervisor = rol === 'SUPER'
  const conUsuarios = conUsuariosDe(rol)
  const puedePuente = (area) => editable || (esSupervisor && usuario?.area === area.num)
  const puedeEncargados = (dispositivo) =>
    editable || (esSupervisor && usuario?.area === dispositivo.area)
  const orgCat = useOrganizacionCat()
  const areasCat = useAreasCat()
  const dispCat = useDispositivosCat()
  const ut = useDatos(() => cargarUsuariosTipos(conUsuarios), [conUsuarios], { clave: 'org-usuarios-tipos' })
  const fuentes = [orgCat, areasCat, dispCat, ut]
  const conError = fuentes.some((q) => q.estado === 'error')
  const cargando = fuentes.some((q) => q.estado === 'cargando' && !q.datos)
  const estado = conError ? 'error' : cargando ? 'cargando' : 'listo'
  const reintentar = () => {
    for (const q of fuentes) if (q.estado === 'error') q.reintentar()
  }
  const datos = useMemo(() => {
    if (estado !== 'listo') return null
    return {
      organizacion: pagina(orgCat.datos)[0] ?? null,
      areas: pagina(areasCat.datos),
      dispositivos: pagina(dispCat.datos),
      usuarios: ut.datos?.usuarios ?? [],
      tipos: ut.datos?.tipos ?? [],
    }
  }, [estado, orgCat.datos, areasCat.datos, dispCat.datos, ut.datos])
  const conLista = (raw, lista) =>
    Array.isArray(raw) ? lista : { ...(raw ?? {}), count: lista.length, results: lista }
  const actualizarAreas = (fn) => areasCat.actualizar((raw) => conLista(raw, fn(pagina(raw))))
  const actualizarDispositivos = (fn) => dispCat.actualizar((raw) => conLista(raw, fn(pagina(raw))))
  const actualizarOrganizacionLocal = (o) =>
    orgCat.actualizar((raw) => {
      const lista = pagina(raw)
      const actualizada = lista.some((x) => x.num === o.num)
        ? lista.map((x) => (x.num === o.num ? o : x))
        : [o, ...lista]
      return conLista(raw, actualizada)
    })
  const actualizarTipos = (fn) => ut.actualizar((x) => ({ ...x, tipos: fn(x.tipos ?? []) }))
  const [modal, setModal] = useState(null)
  const [guardando, setGuardando] = useState(null)
  const [busqueda, setBusqueda] = useState('')
  const [areaFiltro, setAreaFiltro] = useState('')
  const [soloSinEncargados, setSoloSinEncargados] = useState(false)
  const org = datos?.organizacion
  // La fila lleva «Asignar» si hay algo que la cuenta pueda cambiar: todo para el ADMIN; para el
  // SUPER de esa área, sus encargados (y el ESP de Nico si el núcleo puede serlo).
  const puedeEditarNucleo = (dispositivo) =>
    editable || (esSupervisor && usuario?.area === dispositivo.area)

  // El aviso flota (Toast) para que la pantalla no cambie de alto al guardar.
  const avisar = (texto, tono = 'neutral') => aviso(texto, tono === 'danger' ? { tipo: 'error' } : undefined)
  const invalidarTrasGuardar = () => {
    invalidar('org-')
    invalidar('cat-dispositivos')
    invalidar('cat-areas')
    invalidar('cat-umbrales')
    invalidar('dispositivo')
  }

  const cambiarPestana = (id) => {
    if (!CLAVES_PESTANA.has(id)) return
    const params = new URLSearchParams(searchParams)
    if (id === 'empresa') params.delete('pestana')
    else params.set('pestana', id)
    setSearchParams(params, { replace: true })
  }

  // Guarda lo elegido en «Asignar»: primero el área (si el núcleo era el ESP de Nico de la anterior,
  // esa área queda sin ESP), luego los encargados y al final el ESP de Nico de su área. Un solo
  // aviso cuenta todo; si un paso falla, lo ya guardado se conserva en pantalla.
  const guardarNucleo = async (dispositivo, cambios) => {
    setGuardando(dispositivo.num)
    let actual = dispositivo
    let areasNuevas = datos.areas
    const cambiadas = new Map()
    const reemplazar = (nueva) => {
      cambiadas.set(nueva.num, nueva)
      areasNuevas = areasNuevas.map((a) => (a.num === nueva.num ? nueva : a))
    }
    const partes = []
    let fallo = null
    try {
      if (cambios.area !== undefined && cambios.area !== actual.area) {
        const anterior = areasNuevas.find((a) => a.num === actual.area)
        const eraEsp = anterior?.puente_nico === actual.num
        const teniaEncargados = encargadosDe(actual).length > 0
        actual = await cambiarAreaDispositivo(actual.num, cambios.area)
        partes.push(`ahora está en ${areasNuevas.find((a) => a.num === cambios.area)?.nombre}`)
        if (teniaEncargados && !encargadosDe(actual).length) {
          partes.push('se quitaron los encargados de otra área')
        }
        if (eraEsp) {
          try {
            reemplazar(await actualizarArea(anterior.num, { puente_nico: null }))
            partes.push(`${anterior.nombre} quedó sin ESP de Nico`)
          } catch {
            fallo = `no se pudo quitar el ESP de Nico de ${anterior.nombre}`
          }
        }
      }
      if (cambios.encargados !== undefined) {
        const actuales = encargadosDe(actual).map((e) => e.num)
        if (cambios.encargados.join(',') !== actuales.join(',')) {
          actual = await dispositivosApi.cambiarEncargados(actual.num, cambios.encargados)
          const nuevos = encargadosDe(actual)
          partes.push(
            nuevos.length
              ? `encargados: ${nuevos.map((e) => e.nombre).join(', ')}`
              : 'se quitaron los encargados',
          )
        }
      }
      const area = areasNuevas.find((a) => a.num === actual.area)
      if (cambios.esp !== undefined && area && puedePuente(area) && cambios.esp !== (area.puente_nico === actual.num)) {
        reemplazar(await actualizarArea(area.num, { puente_nico: cambios.esp ? actual.num : null }))
        partes.push(cambios.esp ? `es el ESP de Nico de ${area.nombre}` : `${area.nombre} quedó sin ESP de Nico`)
      }
    } catch (e) {
      fallo = e.datos?.area?.[0] ?? e.datos?.encargados?.[0] ?? e.datos?.puente_nico?.[0] ?? 'no se pudo guardar todo; intenta de nuevo'
    } finally {
      const final = actual
      actualizarDispositivos((lista) => lista.map((d) => (d.num === final.num ? final : d)))
      if (cambiadas.size) actualizarAreas((lista) => lista.map((a) => cambiadas.get(a.num) ?? a))
      invalidarTrasGuardar()
      setGuardando(null)
      setModal(null)
    }
    const texto = [...partes, fallo].filter(Boolean).join('; ')
    if (texto) avisar(`${dispositivo.nombre}: ${texto}.`, fallo ? 'danger' : 'success')
  }

  // Cambia solo los encargados desde el modal de la lista de núcleos.
  const guardarEncargados = async (dispositivo, encargados) => {
    setGuardando(dispositivo.num)
    try {
      const actual = await dispositivosApi.cambiarEncargados(dispositivo.num, encargados)
      actualizarDispositivos((lista) => lista.map((d) => (d.num === actual.num ? actual : d)))
      invalidarTrasGuardar()
      const nombres = encargadosDe(actual).map((e) => e.nombre)
      avisar(
        `${dispositivo.nombre}: ${nombres.length ? `encargados: ${nombres.join(', ')}` : 'sin encargados'}.`,
        'success',
      )
      return actual
    } finally {
      setGuardando(null)
    }
  }

  // Mueve varios ESP a un área desde el modal de su tarjeta.
  const agregarNucleos = async (area, numeros) => {
    const respuesta = await organizacionesApi.asignarDispositivosArea(area.num, numeros)
    const porNum = new Map(respuesta.dispositivos.map((d) => [d.num, d]))
    actualizarDispositivos((lista) => lista.map((d) => porNum.get(d.num) ?? d))
    invalidarTrasGuardar()
    const n = numeros.length
    avisar(`${n} ${n === 1 ? 'núcleo agregado' : 'núcleos agregados'} a ${area.nombre}.`, 'success')
    return respuesta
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
        ? await actualizarTipoArea(actual.num, datosNuevos)
        : await crearTipoArea(datosNuevos)
      actualizarTipos((lista) =>
        actual
          ? lista.map((t) => (t.num === guardado.num ? guardado : t))
          : [...lista, guardado],
      )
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
      const copia = await duplicarTipoArea(modal.tipoArea.num, { nombre })
      actualizarTipos((lista) => [...lista, copia])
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
      await archivarTipoArea(tipo.num)
      actualizarTipos((lista) =>
        lista.map((t) => (t.num === tipo.num ? { ...t, activo: false } : t)),
      )
      avisar(`${tipo.nombre} archivado.`)
    } catch {
      avisar('No se pudo archivar el tipo. Intenta de nuevo.', 'danger')
    }
  }

  const restaurarTipo = async (tipo) => {
    try {
      const restaurado = await actualizarTipoArea(tipo.num, { activo: true })
      actualizarTipos((lista) =>
        lista.map((t) => (t.num === restaurado.num ? restaurado : t)),
      )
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
  // Núcleos sin encargados que esta cuenta puede asignar: todos para el ADMIN, los de su área para el SUPER.
  const sinEncargados = dispositivos.filter((d) => !encargadosDe(d).length && puedeEncargados(d)).length
  const asignarEncargados = () => {
    setSoloSinEncargados(true)
    setAreaFiltro(esSupervisor ? usuario.area : '')
    setBusqueda('')
    cambiarPestana('nucleos')
  }
  const activos = usuarios.filter((u) => u.estado_usuario === 'ACT').length
  const subtitulo = org
    ? [
        org.nombre,
        org.ciudad,
        ESTADO_ORGANIZACION[org.estado],
        conUsuarios && `${plural(usuarios.length, 'usuario', 'usuarios')}, ${plural(activos, 'activo', 'activos')}`,
      ]
        .filter(Boolean)
        .join(' · ')
    : organizacion

  const filtrados = dispositivos.filter((d) => {
    if (areaFiltro && d.area !== Number(areaFiltro)) return false
    if (soloSinEncargados && encargadosDe(d).length) return false
    if (!busqueda) return true
    const texto = sinAcentos(
      [d.nombre, d.codigo_mqtt, areas.find((a) => a.num === d.area)?.nombre, nombresDeEncargados(d)]
        .filter(Boolean)
        .join(' '),
    )
    return texto.includes(sinAcentos(busqueda))
  })

  // La acción del encabezado se pinta desde el esqueleto (con loading) para que su ancho no
  // desplace la cabecera al llegar los datos.
  const conAccion = listo || estado === 'cargando'
  const accion = conAccion
    ? pestana === 'areas' && editable
      ? (
          <Button icon="plus" loading={!listo} onClick={() => setModal({ tipo: 'area' })}>
            Agregar área
          </Button>
        )
      : pestana === 'tipos' && editable
        ? (
            <Button
              icon="plus"
              loading={!listo}
              onClick={() => setModal({ tipo: 'tipo-area', tipoArea: null })}
            >
              Agregar tipo
            </Button>
          )
        : pestana === 'empresa' && editable
          ? (
              <Button
                variant="secondary"
                icon="pencil"
                loading={!listo}
                onClick={() => setModal({ tipo: 'empresa' })}
              >
                Editar datos
              </Button>
            )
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
      eyebrow={subtitulo}
      titulo="Organización"
      acciones={accion}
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
          {!listo && <EsqueletoOrganizacion pestana={pestana} conAgregarNucleos={editable} />}
          {listo && pestana === 'empresa' && (
            <DatosEmpresa
              org={org}
              areas={datos.areas}
              irA={cambiarPestana}
              sinEncargados={sinEncargados}
              asignarEncargados={asignarEncargados}
            />
          )}
          {listo && pestana === 'areas' && (
            <TarjetasAreas
              datos={datos}
              editable={editable}
              rol={rol}
              editar={(area) => setModal({ tipo: 'area', area })}
              eliminar={(area) => setModal({ tipo: 'eliminar', area })}
              agregarNucleos={(area) => setModal({ tipo: 'agregar-nucleos', area })}
              sinEncargados={sinEncargados}
              asignarEncargados={asignarEncargados}
            />
          )}
          {listo && pestana === 'nucleos' && (
            <NucleosTab
              datos={datos}
              filtrados={filtrados}
              areaFiltro={areaFiltro}
              setAreaFiltro={setAreaFiltro}
              soloSinEncargados={soloSinEncargados}
              setSoloSinEncargados={setSoloSinEncargados}
              busqueda={busqueda}
              setBusqueda={setBusqueda}
              puedeEditar={puedeEditarNucleo}
              editar={(dispositivo) => setModal({ tipo: 'nucleo', dispositivo })}
              puedeEncargados={puedeEncargados}
              editarEncargados={(dispositivo) => setModal({ tipo: 'encargados', dispositivo })}
              guardando={guardando}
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
          actualizarOrg={(o) => actualizarOrganizacionLocal(o)}
          guardado={(o) => {
            actualizarOrganizacionLocal(o)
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
            actualizarAreas((lista) =>
              lista.some((y) => y.num === a.num) ? lista.map((y) => (y.num === a.num ? a : y)) : [...lista, a],
            )
            setModal(null)
            cambiarPestana('areas')
            const base = modal.area ? `${a.nombre} guardada.` : `${a.nombre} agregada.`
            const cambioTipo = (a.tipo ?? null) !== (modal.area?.tipo ?? null)
            avisar(herencia && cambioTipo ? `${base} ${textoHerencia(herencia)}` : base)
            // Los contadores de «Tipos» (áreas y núcleos) cambian al asignar el tipo.
            if (cambioTipo) {
              organizacionesApi
                .tiposArea()
                .then((t) => actualizarTipos(() => pagina(t)))
                .catch(() => {})
            }
          }}
        />
      )}
      {modal?.tipo === 'nucleo' && (
        <AsignarNucleo
          dispositivo={modal.dispositivo}
          datos={datos}
          editable={editable}
          puedePuente={puedePuente}
          puedeEncargados={puedeEncargados(modal.dispositivo)}
          cerrar={() => setModal(null)}
          guardar={guardarNucleo}
        />
      )}
      {modal?.tipo === 'encargados' && (
        <EncargadosNucleo
          dispositivo={modal.dispositivo}
          datos={datos}
          cerrar={() => setModal(null)}
          guardar={(numeros) => guardarEncargados(modal.dispositivo, numeros)}
        />
      )}
      {modal?.tipo === 'agregar-nucleos' && (
        <AgregarNucleos
          area={modal.area}
          datos={datos}
          cerrar={() => setModal(null)}
          agregar={agregarNucleos}
        />
      )}
      {modal?.tipo === 'eliminar' && (
        <EliminarArea
          area={modal.area}
          cerrar={() => setModal(null)}
          eliminada={(num) => {
            actualizarAreas((lista) => lista.filter((a) => a.num !== num))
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
