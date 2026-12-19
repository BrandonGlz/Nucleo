import { useEffect, useRef, useState } from 'react'
import { Button, Icon, Toggle } from '../../design-system/componentes/index.js'
import { Buscador } from '../../components/Buscador'
import { claseDe, coincide } from '../../components/miniaturas'
import { MiniaturaEsqueleto, RejillaMiniaturas, TarjetaMiniatura } from '../../components/TarjetaMiniatura'
import { useDatos } from '../../hooks/useDatos'
import * as formatosApi from '../../services/formatos'
import { MiniaturaFormato } from './MiniaturaFormato'
import { formatosOrdenados, prepararFormato } from './personalizacion'

const detalleDe = (f) =>
  f.esPlantilla
    ? 'Núcleo'
    : [String(f.creado_por_nombre || '').split(' ').slice(0, 2).join(' '), `Versión ${f.version ?? 1}`].filter(Boolean).join(' · ')
const coincideFormato = (busqueda) => (f) => coincide(busqueda, claseDe(f), f.nombre, detalleDe(f))

// Los archivados solo se piden al activar su interruptor; la clave comparte prefijo con el catálogo
// de formatos para que guardar o archivar también los refresque.
function Archivados({ busqueda }) {
  const { datos, estado, reintentar } = useDatos(
    () => formatosApi.lista({ archivados: true }).then((lista) => lista.filter((f) => f.activo === false)),
    [],
    { clave: 'cat-formatos-reporte-archivados' },
  )
  if (estado === 'error') {
    return (
      <p className="ui-muted ui-formatos__vacio" role="status">
        No se pudieron cargar los archivados.{' '}
        <button type="button" className="ui-link" onClick={reintentar}>Reintentar</button>
      </p>
    )
  }
  if (!datos) {
    return (
      <RejillaMiniaturas aria-busy="true">
        {[0, 1, 2].map((i) => <MiniaturaEsqueleto key={i} />)}
      </RejillaMiniaturas>
    )
  }
  const visibles = datos.filter(coincideFormato(busqueda))
  if (!visibles.length) {
    return <p className="ui-muted ui-formatos__vacio">{busqueda ? 'Ningún formato archivado coincide.' : 'No hay formatos archivados.'}</p>
  }
  return (
    <RejillaMiniaturas>
      {visibles.map((f) => (
        <TarjetaMiniatura key={f.num} nombre={f.nombre} miniatura={<MiniaturaFormato formato={prepararFormato(f)} />} clase="archivado" detalle={detalleDe(f)} />
      ))}
    </RejillaMiniaturas>
  )
}

// Panel flotante del selector «Formato»: elegir una tarjeta cambia el formato del reporte abierto; la
// gestión de cada formato vive en su «⋯». `boton` es el control que lo abre (un clic en él no cuenta como fuera).
export function PanelFormatos({ id, formatos, actual, accionesDe, alElegir, alNuevo, boton, cerrar, saliendo, puedeEditar }) {
  const [busqueda, setBusqueda] = useState('')
  const [archivados, setArchivados] = useState(false)
  const panel = useRef(null)
  useEffect(() => {
    panel.current?.focus({ preventScroll: true })
  }, [])
  useEffect(() => {
    const fuera = (e) => {
      if (!panel.current?.contains(e.target) && !boton.current?.contains(e.target)) cerrar()
    }
    const escape = (e) => {
      // Con el «⋯» de una tarjeta abierto, Escape solo cierra ese menú.
      if (e.key !== 'Escape' || panel.current?.querySelector('[role="menu"]')) return
      cerrar()
      boton.current?.focus({ preventScroll: true })
    }
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', fuera)
      document.removeEventListener('keydown', escape)
    }
  }, [boton, cerrar])
  const visibles = formatosOrdenados(formatos).filter(coincideFormato(busqueda))
  return (
    <div ref={panel} id={id} className={`ui-formatos${saliendo ? ' is-saliendo' : ''}`} role="dialog" aria-label="Formatos de reporte" tabIndex={-1}>
      <div className="ui-formatos__cabeza">
        <strong>Formatos</strong>
        <Buscador size="sm" valor={busqueda} cambiar={setBusqueda} placeholder="Buscar…" ancho="100%" />
        <Toggle label="Archivados" checked={archivados} onChange={setArchivados} />
        {puedeEditar && <Button size="sm" icon="plus" onClick={alNuevo}>Nuevo formato</Button>}
      </div>
      <div className="ui-formatos__lista nc-scroll">
        {visibles.length ? (
          <RejillaMiniaturas>
            {visibles.map((f) => (
              <TarjetaMiniatura
                key={f.id}
                nombre={f.nombre}
                miniatura={<MiniaturaFormato formato={f} />}
                clase={claseDe(f)}
                detalle={detalleDe(f)}
                predeterminado={f.predeterminado}
                seleccionada={f.id === actual.id}
                acciones={accionesDe(f)}
                alAbrir={() => alElegir(f)}
              />
            ))}
          </RejillaMiniaturas>
        ) : (
          <p className="ui-muted ui-formatos__vacio" role="status">Ningún formato coincide con «{busqueda}».</p>
        )}
        {archivados && (
          <section className="ui-formatos__archivados" aria-label="Formatos archivados">
            <h3 className="ui-eyebrow">Archivados</h3>
            <Archivados busqueda={busqueda} />
          </section>
        )}
      </div>
      <p className="ui-formatos__pie">
        <Icon name="lock" size={14} />
        <span>
          {puedeEditar && 'Los de Sistema son de Núcleo: duplícalos para personalizarlos. '}Elegir uno cambia el formato del reporte abierto.
        </span>
      </p>
    </div>
  )
}
