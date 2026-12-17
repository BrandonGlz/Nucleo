import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Badge, Button, Card, Icon, Input, Skeleton, Tabs, ThresholdSlider } from '../../design-system/componentes/index.js'
import { Select } from '../../components/Desplegable'
import { EsqueletoGrafica } from '../../components/Esqueleto'
import { GraficaAjustable } from '../../components/GraficaAjustable'
import { EstadoError } from '../../components/EstadoError'
import { aviso as avisar } from '../../components/confirmacion'
import { Pantalla } from '../../components/Pantalla'
import { useSesion } from '../../context/SesionContext'
import { useDatos } from '../../hooks/useDatos'
import {
  guardarUmbral as guardarUmbralCat,
  useDispositivosCat,
  useUmbralesCat,
  volverUmbralAlTipo,
} from '../../hooks/useCatalogos'
import { useUltimasLecturas } from '../panel/ultimasLecturas'
import { nivelLectura, nombreCorto, pagina, puedeEditar, RANGO_FISICO, rangoUmbral, UNIDAD, VARIABLE } from '../../utils/convertir'
import { avisoUltima, haceCuanto, hora, num, puntoSerie } from '../../utils/formato'
import { cargarSeries, cargarUsuarios, VARIABLES } from './datos'
import './umbrales.css'

const LIMITES = ['peligro_min', 'advertencia_min', 'advertencia_max', 'peligro_max']
const ETIQUETA = { peligro_min: 'Peligro mín', advertencia_min: 'Advertencia mín', advertencia_max: 'Advertencia máx', peligro_max: 'Peligro máx' }
const ESCALA = { TEMP: [0, 40, 0.5], HUM: [0, 100, 1], AIRE: [0, 3000, 50] }

// Silueta de la barra del equipo (título, subtítulo, selector y acciones) mientras llegan las
// consultas de la primera vista: el nombre del dispositivo y sus umbrales aparecen juntos.
function EsqueletoCabeceraUmbrales() {
  return (
    <div
      className="nc-card__head ui-filtros ui-umbrales-barra ui-umbrales-cabeza"
      aria-busy="true"
      aria-label="Cargando umbrales del equipo"
    >
      <div className="ui-umbrales-cabeza__titulo">
        <h3 className="nc-card__title">Rangos del equipo</h3>
        <p className="nc-card__sub">
          <Skeleton width="58%" height={12} />
        </p>
      </div>
      <div className="ui-umbrales-cabeza__controles ui-umbrales-cabeza__controles--esqueleto" aria-hidden="true">
        <Skeleton width={300} height="var(--control-alto-sm)" className="ui-esqueleto-control ui-umbrales-cabeza__selector" />
        <div className="ui-umbrales-barra__acciones ui-umbrales-barra__acciones--esqueleto">
          <Skeleton width={84} height="var(--control-alto-sm)" className="ui-esqueleto-control" />
          <Skeleton width={128} height="var(--control-alto-sm)" className="ui-esqueleto-control" />
        </div>
      </div>
    </div>
  )
}

// Silueta de la pantalla cargada: tres tarjetas de variables y la vista previa.
function EsqueletoUmbrales() {
  return (
    <div className="ui-umbrales-cuerpo">
      <div className="ui-rejilla-umbrales" aria-busy="true" aria-label="Cargando umbrales">
        {[0, 1, 2].map((i) => (
          <div key={i} className="ui-umbral">
            <div className="nc-threshold ui-esqueleto-threshold">
              <div className="ui-esqueleto-lineas">
                <Skeleton width="44%" height={14} />
                <Skeleton width="70%" height={22} />
              </div>
              <Skeleton height={26} />
              <div className="ui-esqueleto-alertas-badges">
                <Skeleton width="24%" height={10} />
                <Skeleton width="24%" height={10} />
              </div>
            </div>
            <div className="ui-umbral__adv">
              <Skeleton height={63} />
              <Skeleton height={63} />
            </div>
          </div>
        ))}
      </div>
      <Card className="nc-grow ui-umbrales-vista">
        <div className="nc-card__head ui-umbrales-vista__cabeza">
          <div className="ui-umbrales-vista__titulo">
            <h3 className="nc-card__title">Vista previa</h3>
            <p className="nc-card__sub ui-umbrales-vista__sub">
              <Skeleton width="58%" height={12} />
            </p>
          </div>
          <Skeleton width={250} height={36} className="ui-umbrales-vista__tabs-esqueleto" />
        </div>
        <EsqueletoGrafica alto={120} />
        <div className="ui-umbrales-vista__pie">
          <Skeleton width="64%" height={14} />
        </div>
      </Card>
    </div>
  )
}

const ordenValido = (u) => {
  const [a, b, c, d] = LIMITES.map((k) => (u?.[k] === '' || u?.[k] == null ? NaN : Number(u[k])))
  return [a, b, c, d].every(Number.isFinite) && a <= b && b < c && c <= d
}

// Serie de ejemplo para dispositivos que aún no tienen lecturas: sigue los límites que se están
// escribiendo y deja picos claros fuera de la banda, para que la vista previa siga siendo útil.
function serieEjemplo(variable, u) {
  const [min, max] = ESCALA[variable]
  const rango = max - min
  const valido = ordenValido(u)
  const aMin = valido ? Number(u.advertencia_min) : min + rango * 0.3
  const aMax = valido ? Number(u.advertencia_max) : min + rango * 0.7
  const pMin = valido ? Number(u.peligro_min) : min + rango * 0.1
  const pMax = valido ? Number(u.peligro_max) : min + rango * 0.9
  const centro = (aMin + aMax) / 2
  const ancho = Math.max(aMax - aMin, rango * 0.06)
  const ahora = Date.now()
  return Array.from({ length: 24 }, (_, i) => {
    let valor = centro + Math.sin(i * 0.55) * ancho * 0.18
    if (i === 7) valor = aMax + (pMax - aMax) * 0.6 + ancho * 0.05
    else if (i === 16) valor = aMax + (pMax - aMax) * 0.35
    else if (i === 12) valor = aMin - (aMin - pMin) * 0.55
    return {
      periodo: new Date(ahora - (23 - i) * 3600000).toISOString(),
      promedio: Number(valor.toFixed(2)),
      muestras: 1,
    }
  })
}

// Cuántos puntos de la serie quedarían fuera de la advertencia con los límites del borrador.
function resumenDe(puntos, u, ejemplo) {
  if (!ordenValido(u)) {
    return { tono: 'alerta', icono: 'triangle-alert', texto: 'Revisa el orden de los límites.' }
  }
  const aMin = Number(u.advertencia_min)
  const aMax = Number(u.advertencia_max)
  const fuera = puntos.filter((p) => {
    const valor = Number(p.promedio)
    return valor < aMin || valor > aMax
  }).length
  const donde = ejemplo ? 'del ejemplo' : 'de las últimas 24 h'
  if (!fuera) {
    return { tono: 'ok', icono: 'circle-check', texto: `Con estos valores, ninguna lectura ${donde} habría generado alerta.` }
  }
  return {
    tono: 'alerta',
    icono: 'triangle-alert',
    texto: `Con estos valores, ${fuera} ${fuera === 1 ? 'lectura' : 'lecturas'} ${donde} ${fuera === 1 ? 'habría' : 'habrían'} generado alerta.`,
  }
}

export function UmbralesPage() {
  const { rol, organizacion } = useSesion()
  const editable = puedeEditar(rol)
  const [params, setParams] = useSearchParams()
  const lista = useDispositivosCat()
  const umbralesCat = useUmbralesCat()
  // Las últimas lecturas son las mismas de toda la sesión (clave compartida `ultimas-lecturas`): no
  // se pide otra vez ni hace falta esperar dos vueltas para pedir las series del dispositivo.
  const lecturasQ = useUltimasLecturas({ cadaMs: null, enVivo: false })
  const dispositivos = useMemo(() => pagina(lista.datos), [lista.datos])
  // Sin ?dispositivo= se muestra el primero del alcance del usuario (sigue cargando mientras llega la lista).
  const disp = params.get('dispositivo') || String(dispositivos[0]?.num ?? '')
  const lecturasDisp = useMemo(
    () => (lecturasQ.datos ?? []).filter((l) => l.dispositivo === Number(disp)),
    [lecturasQ.datos, disp],
  )
  const lecturasListas = Boolean(lecturasQ.datos)
  // Las series dependen de las últimas lecturas (para el rango con datos) y del dispositivo;
  // cambian con `disp` o cuando llegan las lecturas por primera vez, no en cada refresco de fondo.
  const equipo = useDatos(
    () => (disp && lecturasListas ? cargarSeries(disp, lecturasDisp) : new Promise(() => {})),
    [disp, lecturasListas],
    { clave: 'umbrales-equipo' },
  )
  const usuariosQ = useDatos(() => cargarUsuarios(rol), [rol], { clave: 'umbrales-usuarios' })
  const fuentes = [lista, umbralesCat, lecturasQ, equipo, usuariosQ]
  const conError = fuentes.some((q) => q.estado === 'error')
  const cargando = fuentes.some((q) => q.estado === 'cargando' && !q.datos)
  const estado = conError ? 'error' : cargando ? 'cargando' : 'listo'
  // La barra del equipo es esqueleto solo en la primera vista; al cambiar de dispositivo se queda el
  // selector real (con el foco) y solo el cuerpo vuelve a su esqueleto.
  const [primeraVistaLista, setPrimeraVistaLista] = useState(false)
  if (estado === 'listo' && !primeraVistaLista) setPrimeraVistaLista(true)
  const reintentar = () => {
    for (const q of fuentes) if (q.estado === 'error') q.reintentar()
  }
  const umbralesDispositivo = useMemo(
    () => pagina(umbralesCat.datos).filter((u) => u.dispositivo === Number(disp)),
    [umbralesCat.datos, disp],
  )
  const datos = useMemo(() => {
    if (estado !== 'listo' || !equipo.datos || !usuariosQ.datos) return null
    return {
      umbrales: umbralesDispositivo,
      lecturas: lecturasDisp,
      series: equipo.datos.series,
      usuarios: usuariosQ.datos.usuarios,
    }
  }, [estado, umbralesDispositivo, lecturasDisp, equipo.datos, usuariosQ.datos])
  const reemplazarUmbrales = (nuevos) =>
    umbralesCat.actualizar((raw) => {
      const actuales = pagina(raw).map((u) => nuevos.find((n) => n.num === u.num) ?? u)
      return Array.isArray(raw) ? actuales : { ...(raw ?? {}), results: actuales }
    })
  const [borrador, setBorrador] = useState({})
  const [volviendo, setVolviendo] = useState(null)
  // La vista previa sigue a la última tarjeta tocada; las pestañas permiten cambiarla a mano.
  const [vista, setVista] = useState('TEMP')
  // Cuando llegan umbrales nuevos (otro dispositivo o después de guardar) el borrador se reinicia.
  const [base, setBase] = useState(null)
  if (datos && datos !== base) {
    setBase(datos)
    setBorrador(Object.fromEntries(datos.umbrales.map((u) => [u.variable, { ...u }])))
  }

  const uVista = borrador[vista]
  const serieVista = datos?.series?.[vista]
  const esEjemplo = Boolean(datos) && !serieVista?.puntos?.length
  const ejemplo = useMemo(() => serieEjemplo(vista, uVista), [vista, uVista])
  const puntosVista = esEjemplo ? ejemplo : (serieVista?.puntos ?? [])
  const resumen = resumenDe(puntosVista, uVista, esEjemplo)
  // Las líneas de peligro dependen solo de sus dos valores: siguen visibles mientras se edita la
  // advertencia aunque esa quede incompleta.
  const peligrosCompletos = Boolean(uVista) &&
    ['peligro_min', 'peligro_max'].every((k) => uVista[k] !== '' && uVista[k] != null && Number.isFinite(Number(uVista[k])))
  const enOrden = ordenValido(uVista)
  const umbralPeligro = peligrosCompletos ? { min: Number(uVista.peligro_min), max: Number(uVista.peligro_max) } : undefined
  const bandaAdvertencia = enOrden
    ? [{ min: Number(uVista.advertencia_min), max: Number(uVista.advertencia_max), color: 'var(--chart-warn)', opacidad: 0.3 }]
    : []
  const fueraDeRango = enOrden
    ? { min: Number(uVista.advertencia_min), max: Number(uVista.advertencia_max) }
    : undefined
  const rangoAdvertencia = enOrden
    ? `${Number(uVista.advertencia_min)}–${Number(uVista.advertencia_max)} ${UNIDAD[vista]}`
    : '—'

  const actual = dispositivos.find((d) => d.num === Number(disp))
  const cambiados = datos ? datos.umbrales.filter((u) => LIMITES.some((k) => Number(borrador[u.variable]?.[k]) !== Number(u[k]))) : []
  const invalidos = Object.values(borrador).filter((u) => !ordenValido(u))
  const ultimo = datos?.umbrales.reduce((a, b) => (a && a.fecha_actualizacion > b.fecha_actualizacion ? a : b), null)
  const autor = datos?.usuarios.find((u) => u.num === ultimo?.configurado_por)
  const lectura = (v) => datos?.lecturas.find((l) => l.variable === v)

  const cambiar = (variable, cambios) => {
    setBorrador((b) => ({ ...b, [variable]: { ...b[variable], ...cambios } }))
  }
  const guardar = async () => {
    try {
      const nuevos = await Promise.all(
        cambiados.map((u) => guardarUmbralCat(u.num, Object.fromEntries(LIMITES.map((k) => [k, Number(borrador[u.variable][k]).toFixed(2)])))),
      )
      reemplazarUmbrales(nuevos)
      // El aviso flota (Toast): la barra no cambia de alto al guardar ni al fallar.
      avisar('Umbral guardado.')
    } catch {
      avisar('No se pudo guardar el umbral. Revisa los valores.', { tipo: 'error' })
    }
  }

  // «Volver a los del tipo»: el backend devuelve el umbral con sus cuatro límites del tipo.
  const volverAlTipo = async (variable) => {
    const umbral = datos?.umbrales.find((u) => u.variable === variable)
    if (!umbral?.puede_volver || volviendo) return
    setVolviendo(variable)
    try {
      const nuevo = await volverUmbralAlTipo(umbral.num)
      reemplazarUmbrales([nuevo])
      setBorrador((b) => ({ ...b, [variable]: { ...nuevo } }))
      avisar('Umbral devuelto a los del tipo.')
    } catch {
      avisar('No se pudo volver a los del tipo. Intenta de nuevo.', { tipo: 'error' })
    } finally {
      setVolviendo(null)
    }
  }

  // Un umbral personalizado (o que se va a guardar como tal) frente a uno que sigue al tipo.
  const origenDe = (u) => {
    if (!u) return ''
    if (u.personalizado) return 'Personalizado'
    if (!u.tipo_area_nombre || !u.puede_volver) return 'Personalizado'
    if (cambiados.some((c) => c.variable === u.variable)) return 'Personalizado al guardar'
    return `Del tipo «${u.tipo_area_nombre}»`
  }
  const tituloOrigen = (u) => {
    if (!u) return ''
    if (u.personalizado) {
      return u.tipo_area_nombre
        ? 'Ajustado a mano: no cambia al editar el tipo del área.'
        : 'Ajustado a mano: el área de este equipo no tiene tipo.'
    }
    if (!u.tipo_area_nombre) {
      return 'El área de este equipo no tiene tipo; este umbral es propio del equipo.'
    }
    if (!u.puede_volver) {
      return 'El tipo del área ya no define rangos para esta variable; este umbral es propio del equipo.'
    }
    return `Los rangos vienen del tipo de área «${u.tipo_area_nombre}»; se actualizan cuando cambia el tipo.`
  }

  const hum = lectura('HUM')
  const uHum = borrador.HUM
  const nivelHum = hum && uHum ? nivelLectura(hum.valor, uHum) : 'normal'
  const cifras = datos
    ? {
        principal: {
          etiqueta: `Humedad actual · ${actual?.nombre ?? ''}`,
          valor: num(hum?.valor, 0),
          unidad: '%HR',
          tonoUnidad: nivelHum !== 'normal' ? 'peligro' : undefined,
          tonoSub: nivelHum !== 'normal' ? 'peligro' : 'verde',
          sub: nivelHum === 'critical' ? `Supera el máximo de ${Number(uHum.peligro_max)} %HR · umbral por dispositivo` : `En rango · ${rangoUmbral(uHum, '%HR')}`,
        },
        cifras: [
          ...['TEMP', 'AIRE'].map((v) => ({
            etiqueta: VARIABLE[v].corta,
            valor: num(lectura(v)?.valor, VARIABLE[v].decimales),
            unidad: UNIDAD[v],
            sub: `Umbral ${rangoUmbral(borrador[v], UNIDAD[v])}`,
            tono: nivelLectura(lectura(v)?.valor, borrador[v]) === 'normal' ? 'verde' : 'peligro',
          })),
          { etiqueta: 'Último cambio', valor: ultimo ? hora(ultimo.fecha_actualizacion) : '—', sub: autor ? `Por ${nombreCorto(autor)}` : haceCuanto(ultimo?.fecha_actualizacion) },
        ],
      }
    : {
        cargando: true,
        principal: { etiqueta: 'Umbrales', valor: '—', tonoValor: 'apagado', sub: '—' },
        cifras: [
          { etiqueta: 'Temperatura', valor: '—', unidad: '°C', sub: '—' },
          { etiqueta: 'Aire', valor: '—', unidad: 'ppm', sub: '—' },
          { etiqueta: 'Último cambio', valor: '—', sub: '—' },
        ],
      }

  return (
    <Pantalla eyebrow={`${organizacion} · rango permitido por dispositivo`} titulo="Umbrales" cifras={cifras}>
      <Card className="nc-grow ui-umbrales-panel">
        {estado === 'cargando' && !primeraVistaLista && <EsqueletoCabeceraUmbrales />}
        {(estado === 'listo' || primeraVistaLista) && (
          // Barra del equipo en el encabezado de la tarjeta (estándar 2026-12-02): título y
          // subtítulo a la izquierda, selector y acciones a la derecha.
          <div className="nc-card__head ui-filtros ui-umbrales-barra ui-umbrales-cabeza">
            <div className="ui-umbrales-cabeza__titulo">
              <h3 className="nc-card__title">Rangos del equipo</h3>
              <p className="nc-card__sub">
                Aplica a {actual?.nombre ?? '…'}
                {ultimo ? (
                  <>
                    {' · '}último cambio {autor ? `por ${nombreCorto(autor)} ` : ''}· {haceCuanto(ultimo.fecha_actualizacion)}
                  </>
                ) : (
                  ' · personalizado o del tipo del área'
                )}
              </p>
            </div>
            <div className="ui-umbrales-cabeza__controles">
              <Select
                size="sm"
                icon="cpu"
                ariaLabel="Dispositivo"
                title="Elegir dispositivo"
                value={disp}
                disabled={!dispositivos.length}
                onChange={(e) => setParams({ dispositivo: e.target.value })}
                options={
                  dispositivos.length
                    ? dispositivos.map((d) => ({ value: String(d.num), label: `${d.nombre} · ${d.codigo_mqtt}` }))
                    : [{ value: '', label: 'Cargando dispositivo…' }]
                }
              />
              {editable ? (
                <div className="ui-umbrales-barra__acciones">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!cambiados.length}
                    onClick={() => setBorrador(Object.fromEntries((datos?.umbrales ?? []).map((u) => [u.variable, { ...u }])))}
                  >
                    Cancelar
                  </Button>
                  <Button size="sm" disabled={!cambiados.length || invalidos.length > 0} onClick={guardar}>
                    Guardar umbral
                  </Button>
                </div>
              ) : (
                <span className="ui-umbrales-barra__solo" title="Solo lectura: solo administradores y supervisores pueden editar los umbrales">
                  <span aria-hidden="true">
                    <Badge tone="neutral" icon="lock">
                      Solo lectura
                    </Badge>
                  </span>
                  <span className="ui-sr-only">Solo lectura: solo administradores y supervisores pueden editar los umbrales</span>
                </span>
              )}
            </div>
          </div>
        )}
        {estado === 'error' && <EstadoError reintentar={reintentar} />}
        {estado === 'cargando' && <EsqueletoUmbrales />}
        {estado === 'listo' && (
          <div className="ui-umbrales-cuerpo">
            <div className="ui-rejilla-umbrales">
              {VARIABLES.map((v) => {
                const u = borrador[v]
                if (!u) return null
                const [min, max, step] = ESCALA[v]
                const malo = !ordenValido(u)
                return (
                  <div
                    key={v}
                    className={`ui-umbral${v === vista ? ' is-activo' : ''}`}
                    onPointerDownCapture={() => setVista(v)}
                    onFocusCapture={() => setVista(v)}
                  >
                    <ThresholdSlider
                      label={VARIABLE[v].etiqueta}
                      icon={VARIABLE[v].icono}
                      unit={UNIDAD[v]}
                      min={min}
                      max={max}
                      limitMin={RANGO_FISICO[v][0]}
                      limitMax={RANGO_FISICO[v][1]}
                      step={step}
                      value={[Number(u.peligro_min), Number(u.peligro_max)]}
                      onChange={([a, b]) => cambiar(v, { peligro_min: a, peligro_max: b })}
                      current={Number(lectura(v)?.valor)}
                      disabled={!editable}
                    />
                    {!editable && (
                      <div className="ui-umbral__adv ui-umbral__adv--texto">
                        <span className="ui-muted">Advertencia</span>
                        <strong className="ui-num">
                          {Number(u.advertencia_min)} – {Number(u.advertencia_max)} {UNIDAD[v]}
                        </strong>
                      </div>
                    )}
                    {editable && (
                      <>
                        <div className="ui-umbral__adv">
                          {['advertencia_min', 'advertencia_max'].map((k) => (
                            <Input
                              key={k}
                              label={ETIQUETA[k]}
                              type="number"
                              value={u[k] === '' ? '' : String(Number(u[k]))}
                              suffix={UNIDAD[v]}
                              disabled={!editable}
                              onChange={(e) => cambiar(v, { [k]: e.target.value })}
                              state={malo ? 'error' : undefined}
                              aria-invalid={malo || undefined}
                              aria-describedby={malo ? `error-${v}` : undefined}
                            />
                          ))}
                        </div>
                        {/* El aviso vive en el relleno inferior de la tarjeta: no cambia su alto. */}
                        <span
                          id={`error-${v}`}
                          className="ui-umbral__error"
                          role="alert"
                          title="El mínimo debe ser menor o igual que la advertencia mínima, y la advertencia máxima menor o igual que el máximo."
                        >
                          {malo ? 'Límites fuera de orden.' : ''}
                        </span>
                      </>
                    )}
                    {/* Origen del umbral: del tipo del área o personalizado, con «Volver a los del tipo». */}
                    {!malo && (
                      <div className="ui-umbral__origen">
                        <span className="ui-umbral__origen-texto" title={tituloOrigen(u)}>
                          {origenDe(u)}
                        </span>
                        {editable && u.personalizado && u.puede_volver && (
                          <button
                            type="button"
                            className="ui-link"
                            disabled={Boolean(volviendo)}
                            title={`Volver a los rangos del tipo «${u.tipo_area_nombre}»; se descartan los cambios sin guardar de esta variable.`}
                            onClick={() => volverAlTipo(v)}
                          >
                            {volviendo === v ? 'Volviendo…' : 'Volver a los del tipo'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
            <Card className="nc-grow ui-umbrales-vista">
              <div className="nc-card__head ui-umbrales-vista__cabeza">
                <div className="ui-umbrales-vista__titulo">
                  <h3 className="nc-card__title">Vista previa</h3>
                  <p className="nc-card__sub ui-umbrales-vista__sub">
                    <span>
                      {VARIABLE[vista].etiqueta} · últimas 24 h · Advertencia {rangoAdvertencia}
                    </span>
                    {esEjemplo ? (
                      <Badge tone="warning">Ejemplo</Badge>
                    ) : (
                      serieVista?.ultima && <span className="ui-aviso-ultima">{avisoUltima(serieVista.ultima)}</span>
                    )}
                  </p>
                </div>
                <Tabs
                  size="sm"
                  className="ui-umbrales-vista__tabs"
                  value={vista}
                  onChange={setVista}
                  items={VARIABLES.map((v) => ({ id: v, label: VARIABLE[v].corta }))}
                />
              </div>
              <GraficaAjustable
                data={puntosVista.map((p) => puntoSerie(p))}
                vacio="Este dispositivo aún no tiene lecturas guardadas"
                unit={UNIDAD[vista]}
                decimals={VARIABLE[vista].decimales}
                threshold={umbralPeligro}
                bandas={bandaAdvertencia}
                fueraDeRango={fueraDeRango}
                tooltip={false}
                minimo={100}
                label={`Vista previa de ${VARIABLE[vista].etiqueta}`}
              />
              <div className="ui-umbrales-vista__pie">
                <span className={`ui-umbrales-vista__resumen is-${resumen.tono}`} role="status">
                  <Icon name={resumen.icono} size={16} />
                  {resumen.texto}
                </span>
              </div>
            </Card>
          </div>
        )}
      </Card>
    </Pantalla>
  )
}
