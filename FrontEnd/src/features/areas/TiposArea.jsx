import { useRef, useState } from 'react'
import {
  Badge, Button, Icon, IconCircle, Input, ThresholdSlider,
} from '../../design-system/componentes/index.js'
import { CONSULTA_MOVIL } from '../../hooks/useMenuMovil'
import { MenuAcciones } from '../../components/MenuAcciones'
import { Modal } from '../../components/Modal'
import { RANGO_FISICO, VARIABLE } from '../../utils/convertir'
import {
  errorDeRango, ESCALA_TIPO, LIMITES_TIPO, numeroTipo, UNIDAD_TIPO, VARIABLES_TIPO,
} from './tiposArea'

// Punto de partida de un tipo nuevo: los rangos de Oficina del catálogo de Núcleo.
const BASE = {
  TEMP: { peligro_min: 18, advertencia_min: 20, advertencia_max: 26, peligro_max: 28 },
  HUM: { peligro_min: 30, advertencia_min: 35, advertencia_max: 60, peligro_max: 65 },
  AIRE: { peligro_min: 0, advertencia_min: 0, advertencia_max: 900, peligro_max: 1000 },
}

const texto = (valor) => (valor === '' || valor == null ? '' : numeroTipo(valor))

function rangoDe(plantilla, variable) {
  return plantilla?.rangos?.find((r) => r.variable === variable)
}

function borradorDe(tipo, plantilla) {
  return Object.fromEntries(
    VARIABLES_TIPO.map((variable) => {
      const rango = rangoDe(tipo, variable) ?? rangoDe(plantilla, variable) ?? BASE[variable]
      return [
        variable,
        {
          peligro_min: texto(rango.peligro_min),
          advertencia_min: texto(rango.advertencia_min),
          advertencia_max: texto(rango.advertencia_max),
          peligro_max: texto(rango.peligro_max),
        },
      ]
    }),
  )
}

const cuentaDe = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`
const usoDe = (tipo) =>
  `${cuentaDe(tipo.areas_count ?? 0, 'área', 'áreas')} · ${cuentaDe(tipo.dispositivos_count ?? 0, 'núcleo', 'núcleos')}`

function TablaRangos({ rangos }) {
  const porVariable = Object.fromEntries((rangos ?? []).map((r) => [r.variable, r]))
  const intervalo = (rango, min, max, variable) =>
    rango ? `${numeroTipo(rango[min])}–${numeroTipo(rango[max])} ${UNIDAD_TIPO[variable]}` : '—'
  return (
    <table className="ui-tipos-md__rangos">
      <caption className="ui-sr-only">Rangos por variable</caption>
      <thead>
        <tr>
          <th scope="col" className="ui-tipos-md__col-variable">Variable</th>
          <th scope="col" className="ui-tipos-md__col-rango">
            <span className="ui-tipos-md__nivel ui-tipos-md__nivel--advertencia">Advertencia</span>
          </th>
          <th scope="col" className="ui-tipos-md__col-rango">
            <span className="ui-tipos-md__nivel ui-tipos-md__nivel--peligro">Peligro</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {VARIABLES_TIPO.map((variable) => {
          const rango = porVariable[variable]
          return (
            <tr key={variable}>
              <th scope="row" className="ui-tipos-md__col-variable">
                <span className="ui-tipos-md__variable">
                  <Icon name={VARIABLE[variable].icono} size={16} />
                  <span className="ui-tipos-md__variable-larga">{VARIABLE[variable].etiqueta}</span>
                  <span className="ui-tipos-md__variable-corta">{VARIABLE[variable].corta}</span>
                </span>
              </th>
              <td className="ui-tipos-md__col-rango">
                {intervalo(rango, 'advertencia_min', 'advertencia_max', variable)}
              </td>
              <td className="ui-tipos-md__col-rango">
                {intervalo(rango, 'peligro_min', 'peligro_max', variable)}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function FilaTipo({ tipo, elegido, onElegir }) {
  return (
    <button
      type="button"
      className={`ui-tipos-md__fila${elegido ? ' is-selected' : ''}`}
      aria-pressed={elegido}
      onClick={() => onElegir(tipo)}
    >
      <IconCircle name={tipo.global ? 'book-open' : 'layout-grid'} size="sm" tone={elegido ? 'accent' : 'neutral'} />
      <span className="ui-tipos-md__fila-texto">
        <strong title={tipo.nombre}>{tipo.nombre}</strong>
        <span>{usoDe(tipo)}</span>
      </span>
    </button>
  )
}

function GrupoTipos({ titulo, tipos, elegido, onElegir, children }) {
  return (
    <section className="ui-tipos-md__grupo" aria-label={titulo}>
      <h4 className="ui-tipos-md__grupo-titulo">{titulo}</h4>
      {tipos.map((tipo) => (
        <FilaTipo key={tipo.num} tipo={tipo} elegido={elegido?.num === tipo.num} onElegir={onElegir} />
      ))}
      {children}
    </section>
  )
}

function DetalleTipo({ tipo, editable, onEditar, onDuplicar, onArchivar, onRestaurar }) {
  const propio = !tipo.global
  return (
    <div className="ui-tipos-md__detalle-cuerpo">
      <div className="ui-tipos-md__cabeza">
        <div className="ui-tipos-md__titulo">
          <h4 title={tipo.nombre}>{tipo.nombre}</h4>
          <div className="ui-tipos-md__meta">
            <span className="ui-num">{usoDe(tipo)}</span>
            {tipo.global && (
              <Badge tone="neutral" icon="lock">
                Catálogo · solo lectura
              </Badge>
            )}
            {propio && !tipo.activo && <Badge tone="warning">Archivado</Badge>}
          </div>
        </div>
        {editable && (
          <div className="ui-tipos-md__acciones">
            {propio && tipo.activo && (
              <Button variant="secondary" size="sm" icon="pencil" onClick={() => onEditar(tipo)}>
                Editar
              </Button>
            )}
            <Button variant="secondary" size="sm" icon="copy" onClick={() => onDuplicar(tipo)}>
              Duplicar
            </Button>
            {/* Archivar es la acción que se lleva el tipo: va en el menú «⋯», en rojo, como en Áreas. */}
            {propio && tipo.activo && (
              <MenuAcciones
                label={`Más opciones de ${tipo.nombre}`}
                items={[{ label: 'Archivar tipo', icon: 'trash-2', peligro: true, onClick: () => onArchivar(tipo) }]}
              />
            )}
            {propio && !tipo.activo && (
              <Button variant="secondary" size="sm" icon="archive-restore" onClick={() => onRestaurar(tipo)}>
                Restaurar
              </Button>
            )}
          </div>
        )}
      </div>
      <p className={`ui-tipos-md__desc${tipo.descripcion ? '' : ' is-vacio'}`}>
        {tipo.descripcion || 'Sin descripción.'}
      </p>
      <TablaRangos rangos={tipo.rangos} />
    </div>
  )
}

export function TiposTab({ tipos, editable, onEditar, onDuplicar, onArchivar, onRestaurar }) {
  const activos = tipos.filter((tipo) => tipo.activo)
  const propios = activos.filter((tipo) => !tipo.global)
  const globales = activos.filter((tipo) => tipo.global)
  const archivados = tipos.filter((tipo) => !tipo.global && !tipo.activo)
  const orden = [...propios, ...globales, ...archivados]

  // Un tipo propio recién agregado (duplicado o nuevo) queda elegido para verlo enseguida.
  const nums = tipos.map((tipo) => tipo.num).join(',')
  const [vistos, setVistos] = useState(nums)
  const [elegidoNum, setElegidoNum] = useState(null)
  if (vistos !== nums) {
    const antes = new Set(vistos.split(','))
    const nuevo = tipos.find((tipo) => !tipo.global && !antes.has(String(tipo.num)))
    setVistos(nums)
    if (nuevo) setElegidoNum(nuevo.num)
  }
  const elegido = orden.find((tipo) => tipo.num === elegidoNum) ?? orden[0] ?? null

  const detalle = useRef(null)
  const elegir = (tipo) => {
    setElegidoNum(tipo.num)
    // En el celular el detalle queda debajo de la lista: se lleva a la vista (como en Alertas).
    if (window.matchMedia?.(CONSULTA_MOVIL).matches) {
      requestAnimationFrame(() => detalle.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }
  }
  const acciones = { editable, onEditar, onDuplicar, onArchivar, onRestaurar }
  const base = globales.find((tipo) => tipo.num === elegido?.num) ?? globales[0]

  return (
    <div className="ui-tipos-md">
      <nav className="ui-tipos-md__lista" aria-label="Tipos de área">
        <GrupoTipos titulo="De tu organización" tipos={propios} elegido={elegido} onElegir={elegir}>
          {propios.length === 0 && (
            <div className="ui-tipos-md__vacio">
              <span>Aún no hay tipos propios.</span>
              {editable && base && (
                <Button variant="ghost" size="sm" icon="copy" onClick={() => onDuplicar(base)}>
                  Duplicar del catálogo
                </Button>
              )}
            </div>
          )}
        </GrupoTipos>
        <GrupoTipos titulo="Catálogo de Núcleo" tipos={globales} elegido={elegido} onElegir={elegir} />
        {archivados.length > 0 && (
          <GrupoTipos titulo="Archivados" tipos={archivados} elegido={elegido} onElegir={elegir} />
        )}
      </nav>
      <section className="ui-tipos-md__detalle" ref={detalle} aria-label="Detalle del tipo">
        {elegido ? (
          <DetalleTipo key={elegido.num} tipo={elegido} {...acciones} />
        ) : (
          <p className="ui-muted ui-tipos-md__desc">No hay tipos de área.</p>
        )}
      </section>
    </div>
  )
}

export function EditorTipo({ tipo, plantilla, cerrar, guardar }) {
  const [f, setF] = useState(() => ({
    nombre: tipo?.nombre ?? '',
    descripcion: tipo?.descripcion ?? '',
    rangos: borradorDe(tipo, plantilla),
  }))
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const errores = Object.fromEntries(
    VARIABLES_TIPO.map((variable) => [variable, errorDeRango(variable, f.rangos[variable])]),
  )
  const invalidos = Object.values(errores).some(Boolean)
  const listo = Boolean(f.nombre.trim()) && !invalidos && !enviando

  const cambiar = (variable, cambios) =>
    setF((actual) => ({
      ...actual,
      rangos: { ...actual.rangos, [variable]: { ...actual.rangos[variable], ...cambios } },
    }))

  const enviar = async () => {
    if (!listo) return
    setEnviando(true)
    setError('')
    const rangos = VARIABLES_TIPO.map((variable) => ({
      variable,
      ...Object.fromEntries(
        LIMITES_TIPO.map((k) => [k, Number(f.rangos[variable][k]).toFixed(2)]),
      ),
    }))
    const resultado = await guardar({
      nombre: f.nombre.trim(),
      descripcion: f.descripcion.trim() || null,
      rangos,
    })
    if (!resultado.guardado) {
      setEnviando(false)
      if (resultado.error) setError(resultado.error)
    }
  }

  return (
    <Modal
      titulo={tipo ? `Editar ${tipo.nombre}` : 'Nuevo tipo de área'}
      sub="Los núcleos de las áreas con este tipo heredan sus rangos; los umbrales ajustados a mano se conservan."
      cerrar={cerrar}
      tamano="grande"
      acciones={
        <Button icon="circle-check" disabled={!listo} onClick={enviar}>
          {tipo ? 'Guardar tipo' : 'Agregar tipo'}
        </Button>
      }
    >
      <div className="ui-grid-2">
        <Input
          label="Nombre"
          icon="layout-grid"
          value={f.nombre}
          maxLength={60}
          onChange={(e) => setF({ ...f, nombre: e.target.value })}
          error={error || undefined}
        />
        <Input
          label="Descripción"
          placeholder="Para qué espacios sirve"
          value={f.descripcion}
          maxLength={200}
          onChange={(e) => setF({ ...f, descripcion: e.target.value })}
        />
      </div>
      <div className="ui-rejilla-umbrales ui-tipos-editor">
        {VARIABLES_TIPO.map((variable) => {
          const rango = f.rangos[variable]
          const malo = Boolean(errores[variable])
          const [min, max, step] = ESCALA_TIPO[variable]
          return (
            <div key={variable} className="ui-umbral">
              <ThresholdSlider
                label={VARIABLE[variable].etiqueta}
                icon={VARIABLE[variable].icono}
                unit={UNIDAD_TIPO[variable]}
                min={min}
                max={max}
                limitMin={RANGO_FISICO[variable][0]}
                limitMax={RANGO_FISICO[variable][1]}
                step={step}
                value={[Number(rango.peligro_min), Number(rango.peligro_max)]}
                onChange={([a, b]) => cambiar(variable, { peligro_min: a, peligro_max: b })}
              />
              <div className="ui-umbral__adv">
                {['advertencia_min', 'advertencia_max'].map((k) => (
                  <Input
                    key={k}
                    label={k === 'advertencia_min' ? 'Advertencia mín' : 'Advertencia máx'}
                    type="number"
                    value={rango[k]}
                    suffix={UNIDAD_TIPO[variable]}
                    onChange={(e) => cambiar(variable, { [k]: e.target.value })}
                    state={malo ? 'error' : undefined}
                    aria-invalid={malo || undefined}
                    aria-describedby={malo ? `error-tipo-${variable}` : undefined}
                  />
                ))}
              </div>
              <span
                id={`error-tipo-${variable}`}
                className="ui-umbral__error"
                role="alert"
                title="El peligro mínimo debe ser menor o igual que la advertencia mínima, y la advertencia máxima menor o igual que el peligro máximo."
              >
                {errores[variable]}
              </span>
            </div>
          )
        })}
      </div>
    </Modal>
  )
}

export function DuplicarTipo({ tipo, cerrar, duplicar }) {
  const [nombre, setNombre] = useState(tipo.nombre)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const enviar = async () => {
    if (!nombre.trim() || enviando) return
    setEnviando(true)
    setError('')
    const resultado = await duplicar({ nombre: nombre.trim() })
    if (!resultado.guardado) {
      setEnviando(false)
      if (resultado.error) setError(resultado.error)
    }
  }
  return (
    <Modal
      titulo={`Duplicar ${tipo.nombre}`}
      sub={
        tipo.global
          ? 'Se copia como tipo propio de la organización para que puedas ajustarlo.'
          : 'Se copia como otro tipo propio con los mismos rangos.'
      }
      cerrar={cerrar}
      tamano="chico"
      acciones={
        <Button icon="plus" disabled={!nombre.trim() || enviando} onClick={enviar}>
          Duplicar
        </Button>
      }
    >
      <Input
        label="Nombre del nuevo tipo"
        icon="layout-grid"
        value={nombre}
        maxLength={60}
        autoFocus
        onChange={(e) => setNombre(e.target.value)}
        error={error || undefined}
      />
    </Modal>
  )
}
