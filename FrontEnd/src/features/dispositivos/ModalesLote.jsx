import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { Alert, Avatar, Button, Icon, Skeleton, Tabs } from '../../design-system/componentes/index.js'
import { aviso } from '../../components/confirmacion'
import { Select } from '../../components/Desplegable'
import { ElegidosLote } from '../../components/ElegidosLote'
import { EstadoError } from '../../components/EstadoError'
import { Modal } from '../../components/Modal'
import { asignarEncargadosDispositivos, moverDispositivos, useUsuariosCat } from '../../hooks/useCatalogos'
import { nombreCompleto, ROL } from '../../utils/convertir'
import { fotoDe } from '../../utils/foto'
import { contar, enumerar, mensajeError, textoOmitidos } from '../../utils/lote'

const nucleos = (n) => contar(n, 'núcleo', 'núcleos')
const distintos = (valores) => [...new Set(valores)]
const comoElegidos = (dispositivos) =>
  dispositivos.map((d) => ({
    num: d.num,
    nombre: d.nombre,
    detalle: d.codigo_mqtt,
    figura: (
      <span className="ui-lote__figura">
        <Icon name="cpu" size={13} />
      </span>
    ),
  }))

// Envío común de las dos ventanas: bloquea el botón, avisa el resultado y muestra el error en la ventana.
function useEnvioLote(terminado) {
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const enviar = async (pedir, mensaje) => {
    setEnviando(true)
    setError('')
    try {
      const r = await pedir()
      aviso(`${mensaje(r)}${textoOmitidos(r.omitidos)}`)
      terminado()
    } catch (e) {
      setError(mensajeError(e, 'No se pudo guardar. No cambió ningún núcleo; intenta de nuevo.'))
      setEnviando(false)
    }
  }
  return { enviando, error, enviar }
}

// Mueve los núcleos elegidos a otra área. Antes de confirmar dice qué encargados dejan de serlo.
export function MoverDeArea({ dispositivos, areas, cerrar, terminado }) {
  const [destino, setDestino] = useState('')
  const { enviando, error, enviar } = useEnvioLote(terminado)
  const usuariosCat = useUsuariosCat()
  const nombreArea = (num) => areas.find((a) => a.num === num)?.nombre ?? 'Sin área'
  const origenes = distintos(dispositivos.map((d) => d.area))
  const area = areas.find((a) => a.num === Number(destino))
  const mueven = area ? dispositivos.filter((d) => d.area !== area.num) : []
  const yaEstan = dispositivos.length - mueven.length
  const deDonde = enumerar(distintos(mueven.map((d) => nombreArea(d.area))))
  // Solo conserva su puesto quien ya es del área nueva (un cambio de área reciente de la persona).
  const areaDe = (num) => usuariosCat.datos?.find((u) => u.num === num)?.area
  const pierden = (d) => (d.encargados ?? []).filter((e) => areaDe(e.num) !== area?.num)
  const salen = distintos(mueven.flatMap((d) => pierden(d).map((e) => e.nombre)))
  const sinNadie = mueven.filter((d) => d.encargados?.length && pierden(d).length === d.encargados.length)
  const puentes = mueven.filter((d) => areas.some((a) => a.puente_nico === d.num))
  const toman = [
    area?.tipo && `los umbrales del tipo «${area.tipo_area_nombre}» (los personalizados se conservan)`,
    area?.puente_nico && `el ESP de Nico de ${area.nombre}`,
  ].filter(Boolean)

  return (
    <Modal
      titulo={`Mover ${nucleos(dispositivos.length)} de área`}
      sub={`Hoy ${dispositivos.length === 1 ? 'está' : 'están'} en ${enumerar(origenes.map(nombreArea))}`}
      cerrar={cerrar}
      cerrarConEscape
      acciones={
        <Button
          icon="map-pin"
          disabled={!mueven.length || enviando}
          onClick={() =>
            enviar(
              () => moverDispositivos(mueven.map((d) => d.num), area.num),
              (r) => `${nucleos(r.hechos.length)} ${r.hechos.length === 1 ? 'movido' : 'movidos'} a ${area.nombre}.`,
            )
          }
        >
          {enviando ? 'Moviendo…' : `Mover ${nucleos(area ? mueven.length : dispositivos.length)}`}
        </Button>
      }
    >
      <div className="ui-lote">
        {error && <p className="ui-lote__error" role="alert">{error}</p>}
        <ElegidosLote titulo="Núcleos elegidos" items={comoElegidos(dispositivos)} />
        <Select
          label="Área nueva"
          icon="map-pin"
          placeholder="Elige un área"
          value={destino}
          onChange={(e) => setDestino(e.target.value)}
          options={areas
            .filter((a) => origenes.length > 1 || a.num !== origenes[0])
            .map((a) => ({ value: String(a.num), label: a.nombre }))}
        />
        {area && (
          <p className="ui-lote__resumen">
            <ArrowRight size={16} aria-hidden="true" />
            <span>
              De <strong>{deDonde}</strong> a <strong>{area.nombre}</strong>
              {toman.length > 0 && ` · toman ${toman.join(' y ')}`}
              {yaEstan > 0 && ` · ${nucleos(yaEstan)} ya ${yaEstan === 1 ? 'está' : 'están'} ahí y no ${yaEstan === 1 ? 'cambia' : 'cambian'}`}
            </span>
          </p>
        )}
        {salen.length > 0 && (
          <Alert
            level="warning"
            title={
              sinNadie.length
                ? `${nucleos(sinNadie.length)} ${sinNadie.length === 1 ? 'se queda' : 'se quedan'} sin encargados`
                : 'Cambian los encargados'
            }
          >
            {`${enumerar(salen)} no ${salen.length === 1 ? 'es' : 'son'} de ${area.nombre} y ${salen.length === 1 ? 'deja' : 'dejan'} de estar a cargo. Después puedes asignar a los de ${area.nombre}.`}
          </Alert>
        )}
        {puentes.length > 0 && (
          <p className="ui-lote__nota">
            {enumerar(puentes.map((d) => `${d.nombre} es el ESP de Nico de ${nombreArea(d.area)}`))}: esa área se
            queda sin él hasta que elijas otro en Organización.
          </p>
        )}
      </div>
    </Modal>
  )
}

const MODOS = [
  { id: 'agregar', label: 'Agregar' },
  { id: 'reemplazar', label: 'Reemplazar' },
]

// Asigna encargados a los núcleos elegidos. Un encargado es del área de su núcleo, así que solo hay
// candidatos cuando todos los elegidos son de la misma área.
export function AsignarEncargados({ dispositivos, areas, cerrar, terminado }) {
  const [modo, setModo] = useState('agregar')
  const [elegidos, setElegidos] = useState([])
  const { enviando, error, enviar } = useEnvioLote(terminado)
  const usuariosCat = useUsuariosCat()
  const nombreArea = (num) => areas.find((a) => a.num === num)?.nombre ?? 'Sin área'
  const origenes = distintos(dispositivos.map((d) => d.area))
  const mismaArea = origenes.length === 1
  const candidatos = mismaArea
    ? (usuariosCat.datos ?? []).filter(
        (u) => ['OPER', 'SUPER'].includes(u.rol) && u.estado_usuario === 'ACT' && u.area === origenes[0],
      )
    : []
  const conEncargados = dispositivos.filter((d) => d.encargados?.length)
  const salen = distintos(
    conEncargados.flatMap((d) => d.encargados.filter((e) => !elegidos.includes(e.num)).map((e) => e.nombre)),
  )
  const alternar = (num) =>
    setElegidos(elegidos.includes(num) ? elegidos.filter((n) => n !== num) : [...elegidos, num])
  const yaTienen =
    conEncargados.length === 0
      ? 'ninguno tiene encargados'
      : conEncargados.length === 1
        ? `${conEncargados[0].nombre} ya tiene a ${enumerar(conEncargados[0].encargados.map((e) => e.nombre))}`
        : `${conEncargados.length} ya tienen encargados`

  return (
    <Modal
      titulo={`Asignar encargados a ${nucleos(dispositivos.length)}`}
      sub={`${enumerar(origenes.map(nombreArea))} · ${yaTienen}`}
      cerrar={cerrar}
      cerrarConEscape
      acciones={
        <Button
          icon="users"
          disabled={!elegidos.length || enviando}
          onClick={() =>
            enviar(
              () => asignarEncargadosDispositivos(dispositivos.map((d) => d.num), elegidos, modo),
              (r) => `Encargados guardados en ${nucleos(r.hechos.length)}.`,
            )
          }
        >
          {enviando ? 'Guardando…' : `Asignar a ${nucleos(dispositivos.length)}`}
        </Button>
      }
    >
      <div className="ui-lote">
        {error && <p className="ui-lote__error" role="alert">{error}</p>}
        <ElegidosLote titulo="Núcleos elegidos" items={comoElegidos(dispositivos)} />
        {!mismaArea ? (
          <Alert level="warning" title="Los núcleos son de áreas distintas">
            Un encargado debe ser del área de su núcleo, así que nadie sirve para todos. Elige núcleos de una misma
            área.
          </Alert>
        ) : usuariosCat.estado === 'error' ? (
          <EstadoError reintentar={usuariosCat.reintentar} />
        ) : (
          <>
            <div className="ui-lote__grupo">
              <p className="ui-lote__titulo">Con los que ya tienen</p>
              <Tabs size="sm" ariaLabel="Con los que ya tienen" items={MODOS} value={modo} onChange={setModo} />
            </div>
            <fieldset className="ui-lote__grupo" aria-busy={!usuariosCat.datos || undefined}>
              <legend className="ui-lote__titulo">Encargados</legend>
              {!usuariosCat.datos ? (
                <div className="ui-lote__personas" aria-label="Cargando">
                  <Skeleton width="100%" height={52} />
                  <Skeleton width="100%" height={52} />
                </div>
              ) : candidatos.length ? (
                <ul className="ui-lote__personas">
                  {candidatos.map((u) => (
                    <li key={u.num}>
                      <label className="ui-lote__persona">
                        <input type="checkbox" checked={elegidos.includes(u.num)} onChange={() => alternar(u.num)} />
                        <Avatar name={nombreCompleto(u)} src={fotoDe(u)} size={28} />
                        <span>
                          <strong title={nombreCompleto(u)}>{nombreCompleto(u)}</strong>
                          <small>{ROL[u.rol]}</small>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="ui-lote__nota">No hay operadores ni supervisores activos en {nombreArea(origenes[0])}.</p>
              )}
            </fieldset>
            <p className="ui-lote__nota">
              {modo === 'reemplazar' && elegidos.length > 0 && salen.length > 0
                ? `${enumerar(salen)} ${salen.length === 1 ? 'deja' : 'dejan'} de estar a cargo de estos núcleos.`
                : `Reciben las alertas y avisos de ${dispositivos.length === 1 ? 'este núcleo' : `los ${dispositivos.length} núcleos`}. Solo aparecen operadores y supervisores activos de ${nombreArea(origenes[0])}.`}
            </p>
          </>
        )}
      </div>
    </Modal>
  )
}
