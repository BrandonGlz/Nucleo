import { useState } from 'react'
import {
  Button, Icon, IconCircle, Input, ThresholdSlider,
} from '../../design-system/componentes/index.js'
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

function tablaDeRangos(rangos) {
  const porVariable = Object.fromEntries((rangos ?? []).map((r) => [r.variable, r]))
  return (
    <table className="ui-tipo-rangos">
      <caption className="ui-sr-only">Rangos por variable</caption>
      <thead>
        <tr>
          <th scope="col">Variable</th>
          <th scope="col">Advertencia</th>
          <th scope="col">Peligro</th>
        </tr>
      </thead>
      <tbody>
        {VARIABLES_TIPO.map((variable) => {
          const rango = porVariable[variable]
          return (
            <tr key={variable}>
              <th scope="row" title={VARIABLE[variable].etiqueta}>
                <Icon name={VARIABLE[variable].icono} size={14} />
                <span>{VARIABLE[variable].corta}</span>
              </th>
              <td>
                {rango
                  ? `${numeroTipo(rango.advertencia_min)}–${numeroTipo(rango.advertencia_max)} ${UNIDAD_TIPO[variable]}`
                  : '—'}
              </td>
              <td>
                {rango
                  ? `${numeroTipo(rango.peligro_min)}–${numeroTipo(rango.peligro_max)} ${UNIDAD_TIPO[variable]}`
                  : '—'}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function TarjetaTipo({ tipo, editable, onEditar, onDuplicar, onArchivar, onRestaurar }) {
  const acciones = [
    editable && !tipo.global && tipo.activo
      ? { label: 'Editar tipo', icon: 'pencil', onClick: () => onEditar(tipo) }
      : null,
    { label: 'Duplicar como propio', icon: 'plus', onClick: () => onDuplicar(tipo) },
    editable && !tipo.global && tipo.activo
      ? { label: 'Archivar tipo', icon: 'x', peligro: true, onClick: () => onArchivar(tipo) }
      : null,
    editable && !tipo.global && !tipo.activo
      ? { label: 'Restaurar tipo', icon: 'archive-restore', onClick: () => onRestaurar(tipo) }
      : null,
  ].filter(Boolean)
  return (
    <article className="ui-tipo-card">
      <div className="ui-tipo-card__cabeza">
        <IconCircle name="layout-grid" size="sm" tone="neutral" />
        <div className="ui-tipo-card__titulo">
          <strong title={tipo.nombre}>{tipo.nombre}</strong>
          <span className="ui-tipo-card__cuenta">
            {tipo.areas_count} {tipo.areas_count === 1 ? 'área' : 'áreas'} ·{' '}
            {tipo.dispositivos_count} {tipo.dispositivos_count === 1 ? 'núcleo' : 'núcleos'}
          </span>
        </div>
        {editable && acciones.length > 0 && (
          <MenuAcciones label={`Opciones de ${tipo.nombre}`} items={acciones} />
        )}
      </div>
      {tipo.descripcion && <p className="ui-tipo-card__desc">{tipo.descripcion}</p>}
      {tablaDeRangos(tipo.rangos)}
    </article>
  )
}

function Grupo({ titulo, sub, tipos, ...resto }) {
  return (
    <section className="ui-tipos__grupo" aria-label={titulo}>
      <div className="ui-tipos__grupo-cabeza">
        <h4>{titulo}</h4>
        {sub && <p className="ui-muted">{sub}</p>}
      </div>
      <div className="ui-tipos__rejilla">
        {tipos.map((tipo) => (
          <TarjetaTipo key={tipo.num} tipo={tipo} {...resto} />
        ))}
      </div>
    </section>
  )
}

export function TiposTab({ tipos, editable, onEditar, onDuplicar, onArchivar, onRestaurar }) {
  const activos = tipos.filter((tipo) => tipo.activo)
  const propios = activos.filter((tipo) => !tipo.global)
  const globales = activos.filter((tipo) => tipo.global)
  const archivados = tipos.filter((tipo) => !tipo.global && !tipo.activo)
  const acciones = { editable, onEditar, onDuplicar, onArchivar, onRestaurar }
  return (
    <div className="ui-tipos">
      {propios.length > 0 && (
        <Grupo
          titulo="Propios de la organización"
          sub="Solo el administrador los edita; sus áreas heredan estos rangos."
          tipos={propios}
          {...acciones}
        />
      )}
      {propios.length === 0 && editable && (
        <p className="ui-muted ui-tipos__vacio">
          Aún no hay tipos propios. Duplica uno del catálogo de Núcleo para ajustarlo.
        </p>
      )}
      <Grupo
        titulo="Catálogo de Núcleo"
        sub="Solo lectura; duplica uno para ajustarlo a tu organización."
        tipos={globales}
        {...acciones}
      />
      {archivados.length > 0 && (
        <Grupo
          titulo="Archivados"
          sub="No aparecen al elegir el tipo de un área; las que ya lo usan lo conservan."
          tipos={archivados}
          {...acciones}
        />
      )}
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
