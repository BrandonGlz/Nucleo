import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { Avatar, Button } from '../../design-system/componentes/index.js'
import { Select } from '../../components/Desplegable'
import { ElegidosLote } from '../../components/ElegidosLote'
import { Modal } from '../../components/Modal'
import { nombreCompleto, ROL } from '../../utils/convertir'
import { fotoDe } from '../../utils/foto'
import { contar, enumerar, mensajeError, textoOmitidos } from '../../utils/lote'

const personas = (n) => contar(n, 'persona', 'personas')
const TODAS = 'todas'

// Cambia de área a varias personas. `motivoFuera(usuario, area)` dice quién no puede y por qué.
export function CambiarDeArea({ usuarios, areas, conNucleos, motivoFuera, cerrar, guardar }) {
  const [destino, setDestino] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const area = destino === TODAS ? null : Number(destino)
  const nombre = destino === TODAS ? 'Todas las áreas' : areas.find((a) => a.num === area)?.nombre
  const fuera = destino
    ? usuarios.map((u) => ({ num: u.num, nombre: nombreCompleto(u), motivo: motivoFuera(u, area) })).filter((o) => o.motivo)
    : []
  const cambian = usuarios.length - fuera.length
  const nucleos = usuarios.filter((u) => conNucleos(u) && !fuera.some((o) => o.num === u.num))
  const enviar = async () => {
    setEnviando(true)
    setError('')
    try {
      await guardar(area, nombre)
    } catch (e) {
      setError(mensajeError(e, 'No se pudo guardar. No cambió ninguna cuenta; intenta de nuevo.'))
      setEnviando(false)
    }
  }
  return (
    <Modal
      titulo={`Cambiar de área a ${personas(usuarios.length)}`}
      sub="Verán los datos del área nueva desde su siguiente acción."
      cerrar={cerrar}
      cerrarConEscape
      acciones={
        <Button icon="map-pin" disabled={!destino || !cambian || enviando} onClick={enviar}>
          {enviando ? 'Guardando…' : `Cambiar a ${personas(destino ? cambian : usuarios.length)}`}
        </Button>
      }
    >
      <div className="ui-lote">
        {error && <p className="ui-lote__error" role="alert">{error}</p>}
        <ElegidosLote
          titulo="Personas elegidas"
          items={usuarios.map((u) => ({
            num: u.num,
            nombre: nombreCompleto(u),
            detalle: ROL[u.rol],
            figura: <Avatar name={nombreCompleto(u)} src={fotoDe(u)} size={22} />,
          }))}
        />
        <Select
          label="Área nueva"
          icon="map-pin"
          placeholder="Elige un área"
          value={destino}
          onChange={(e) => setDestino(e.target.value)}
          options={[
            ...areas.map((a) => ({ value: String(a.num), label: a.nombre })),
            { value: TODAS, label: 'Todas las áreas' },
          ]}
        />
        {destino && (
          <p className="ui-lote__resumen">
            <ArrowRight size={16} aria-hidden="true" />
            <span>
              <strong>{personas(cambian)}</strong> {cambian === 1 ? 'pasa' : 'pasan'} a <strong>{nombre}</strong>.
              {textoOmitidos(fuera, 'Quedan fuera')}
            </span>
          </p>
        )}
        {nucleos.length > 0 && destino && (
          <p className="ui-lote__nota">
            {enumerar(nucleos.map(nombreCompleto))} {nucleos.length === 1 ? 'sigue' : 'siguen'} a cargo de sus
            núcleos actuales; cámbialos en Dispositivos si ya no les tocan.
          </p>
        )}
      </div>
    </Modal>
  )
}
