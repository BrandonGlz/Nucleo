import { useEffect, useMemo, useRef, useState } from 'react'
import { Skeleton, Toggle } from '../../design-system/componentes/index.js'
import { Buscador } from '../../components/Buscador'
import { claseDe, coincide } from '../../components/miniaturas'
import { MiniaturaEsqueleto, RejillaMiniaturas, TarjetaMiniatura } from '../../components/TarjetaMiniatura'
import { fechaLarga } from '../../utils/formato'
import { MiniaturaTablero } from './MiniaturaTablero'

// Acciones del «⋯» de un tablero. Las plantillas de Núcleo solo se duplican.
function accionesDe(tablero, puedeEditar, alAccion) {
  const accion = (id, label, icon, extra) => ({ label, icon, onClick: () => alAccion(id, tablero), ...extra })
  if (tablero.es_plantilla) return puedeEditar ? [accion('duplicar', 'Duplicar para editar', 'copy')] : []
  if (!tablero.activo) {
    return [
      puedeEditar && accion('restaurar', 'Restaurar', 'archive-restore'),
      accion('envios', 'Historial de envíos', 'send'),
    ].filter(Boolean)
  }
  return [
    puedeEditar && accion('personalizar', 'Personalizar', 'sliders-horizontal'),
    puedeEditar && accion('duplicar', 'Duplicar', 'copy'),
    accion('envios', 'Historial de envíos', 'send'),
    accion('actualizar', 'Actualizar ahora', 'refresh-cw'),
    puedeEditar && accion('predeterminar', tablero.predeterminado ? 'Ya es el predeterminado' : 'Hacer predeterminado', 'star', { disabled: tablero.predeterminado }),
    puedeEditar && accion('archivar', 'Archivar', 'circle-x', { peligro: true }),
  ].filter(Boolean)
}

const nombreCorto = (nombre) => String(nombre || '').split(' ').slice(0, 2).join(' ')
// El año solo se escribe cuando no es el actual: así autor y fecha caben en la tarjeta.
const fechaCorta = (iso) => fechaLarga(iso).replace(` ${new Date().getFullYear()}`, '')
function detalleDe(tablero) {
  if (tablero.es_plantilla) {
    const n = tablero.conf?.paginas?.length ?? 0
    return `Núcleo · ${n} ${n === 1 ? 'página' : 'páginas'}`
  }
  return [nombreCorto(tablero.creado_por_nombre), tablero.fecha_creacion && fechaCorta(tablero.fecha_creacion)].filter(Boolean).join(' · ')
}

function Grupo({ titulo, cuenta, nota, children }) {
  return (
    <section className="ui-tableros__grupo" aria-label={`${titulo} (${cuenta})`}>
      <h2 className="ui-tableros__grupo-titulo">
        <span className="ui-eyebrow">{titulo}</span>
        <span className="ui-tableros__cuenta">{cuenta}</span>
        {nota && <span className="ui-tableros__nota">{nota}</span>}
      </h2>
      {children}
    </section>
  )
}

const NOTA_SISTEMA = 'Plantillas de solo lectura'

// Inicio de Analítica: los tableros de la organización y las plantillas de Núcleo, en tarjetas con miniatura.
export function CuadriculaTableros({ tableros, archivados, alAlternarArchivados, alAbrir, alAcercar, alAccion, puedeEditar, saliendo }) {
  const [busqueda, setBusqueda] = useState('')
  const espera = useRef(0)
  useEffect(() => () => clearTimeout(espera.current), [])
  const { propios, sistema } = useMemo(() => {
    const visibles = tableros.filter((t) =>
      coincide(busqueda, claseDe({ esPlantilla: t.es_plantilla, activo: t.activo }), t.nombre, t.descripcion, detalleDe(t)),
    )
    return { propios: visibles.filter((t) => !t.es_plantilla), sistema: visibles.filter((t) => t.es_plantilla) }
  }, [tableros, busqueda])

  const tarjetas = (lista) => (
    <RejillaMiniaturas grande>
      {lista.map((t) => (
        <TarjetaMiniatura
          key={t.num}
          nombre={t.nombre}
          descripcion={t.descripcion}
          miniatura={<MiniaturaTablero tablero={t} />}
          clase={claseDe({ esPlantilla: t.es_plantilla, activo: t.activo })}
          detalle={detalleDe(t)}
          predeterminado={t.predeterminado}
          acciones={accionesDe(t, puedeEditar, alAccion)}
          alAbrir={() => alAbrir(t)}
          alAcercar={() => {
            clearTimeout(espera.current)
            espera.current = setTimeout(() => alAcercar(t), 120)
          }}
          alAlejar={() => clearTimeout(espera.current)}
        />
      ))}
    </RejillaMiniaturas>
  )

  return (
    <div className={`ui-tableros${saliendo ? ' is-saliendo' : ''}`}>
      <div className="ui-tableros__cabeza">
        <span className="ui-eyebrow">Tableros</span>
        <Buscador size="sm" valor={busqueda} cambiar={setBusqueda} placeholder="Buscar…" ancho="100%" />
        <Toggle label="Ver archivados" checked={archivados} onChange={alAlternarArchivados} />
      </div>
      <div className="ui-tableros__grupos nc-scroll">
        {busqueda && !propios.length && !sistema.length ? (
          <p className="ui-muted ui-tableros__vacio" role="status">Ningún tablero coincide con «{busqueda}».</p>
        ) : (
          <>
            {(propios.length > 0 || !busqueda) && (
              <Grupo titulo="Propios" cuenta={propios.length}>
                {propios.length ? tarjetas(propios) : (
                  <p className="ui-muted ui-tableros__vacio">
                    {puedeEditar ? 'Aún no hay tableros propios: crea uno o duplica una plantilla de Núcleo.' : 'Cuando tu organización cree uno, aparecerá aquí.'}
                  </p>
                )}
              </Grupo>
            )}
            {sistema.length > 0 && (
              <Grupo titulo="De Núcleo" cuenta={sistema.length} nota={puedeEditar ? `${NOTA_SISTEMA}: duplícalas para personalizarlas` : NOTA_SISTEMA}>
                {tarjetas(sistema)}
              </Grupo>
            )}
          </>
        )}
      </div>
    </div>
  )
}

// Silueta de la cuadrícula: la cabeza, el grupo propio y las cuatro plantillas de Núcleo.
export function EsqueletoTableros({ puedeEditar }) {
  const grupo = (cuantas, conMenu) => (
    <div className="ui-tableros__grupo">
      <div className="ui-tableros__grupo-titulo"><Skeleton width={92} height={11} /></div>
      <RejillaMiniaturas grande>
        {Array.from({ length: cuantas }, (_, i) => <MiniaturaEsqueleto key={i} conMenu={conMenu} />)}
      </RejillaMiniaturas>
    </div>
  )
  return (
    <div className="ui-tableros">
      <div className="ui-tableros__cabeza">
        <Skeleton width={70} height={11} />
        <Skeleton className="ui-tableros__esq-buscador" height={36} />
        <Skeleton width={142} height={20} />
      </div>
      <div className="ui-tableros__grupos">
        {grupo(2, true)}
        {grupo(4, puedeEditar)}
      </div>
    </div>
  )
}
