import { useEffect, useState } from 'react'
import { Badge, Button, Icon, IconCircle } from '../../design-system/componentes/index.js'
import { Modal } from '../../components/Modal'
import * as analiticaApi from '../../services/analitica'
import { fechaLarga, hora } from '../../utils/formato'

export function ModalCorreoTablero({ tablero, paginas, alCerrar, alEnviar }) {
  const [usuarios, setUsuarios] = useState(null)
  const [destinatarios, setDestinatarios] = useState([])
  const [asunto, setAsunto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let vivo = true
    analiticaApi
      .destinatariosTablero()
      .then((r) => vivo && setUsuarios(r))
      .catch(() => vivo && setUsuarios([]))
    return () => {
      vivo = false
    }
  }, [])

  const alternar = (num) => {
    setError('')
    setDestinatarios((actual) => (actual.includes(num) ? actual.filter((n) => n !== num) : [...actual, num]))
  }

  const enviar = async () => {
    if (!destinatarios.length) {
      setError('Elige al menos un destinatario.')
      return
    }
    setEnviando(true)
    setError('')
    try {
      await alEnviar({ destinatarios, asunto: asunto.trim() })
    } catch (e) {
      // La API puede mandar cada error como texto o como lista: se toma el mensaje completo.
      const primero = (v) => (Array.isArray(v) ? v[0] : v)
      setError(primero(e?.datos?.detalle) || primero(e?.datos?.destinatarios) || primero(e?.datos?.asunto) || e?.message || 'No se pudo enviar el tablero.')
      setEnviando(false)
    }
  }

  return (
    <Modal
      titulo="Enviar por correo"
      sub={tablero?.nombre}
      tamano="mediano"
      cerrar={alCerrar}
      cerrarConEscape={!enviando}
      acciones={
        <Button icon="send" onClick={enviar} disabled={enviando || !destinatarios.length}>
          {enviando ? 'Enviando…' : 'Enviar'}
        </Button>
      }
    >
      <div className="ui-correo-tablero">
        <div className="ui-correo-tablero__aviso">
          <IconCircle icon="image" size="sm" tone="accent" />
          <p className="ui-muted">
            Se enviarán {paginas} {paginas === 1 ? 'imagen PNG' : 'imágenes PNG'}, una por página,
            con el encabezado del tablero.
          </p>
        </div>
        <fieldset className="ui-programacion__destinatarios">
          <legend>Destinatarios</legend>
          {usuarios === null ? (
            <p className="ui-muted">Cargando usuarios…</p>
          ) : usuarios.length ? (
            <div className="ui-programacion__lista">
              {usuarios.map((u) => (
                <label key={u.num} className="ui-programacion__usuario">
                  <input
                    type="checkbox"
                    checked={destinatarios.includes(u.num)}
                    onChange={() => alternar(u.num)}
                  />
                  <span>
                    {u.nombre} {u.primer_apellido}
                    <small>{u.correo}</small>
                  </span>
                </label>
              ))}
            </div>
          ) : (
            <p className="ui-muted">No hay usuarios activos para elegir.</p>
          )}
        </fieldset>
        <label className="nc-field">
          <span className="nc-field__label">Asunto (opcional)</span>
          <input
            className="nc-input"
            value={asunto}
            maxLength={200}
            placeholder={`Tablero «${tablero?.nombre || ''}»`}
            onChange={(e) => setAsunto(e.target.value)}
          />
        </label>
        {error && (
          <span className="ui-aviso ui-aviso--danger" role="alert">
            <Icon name="octagon-alert" size={16} />
            {error}
          </span>
        )}
      </div>
    </Modal>
  )
}

export function ModalEnviosTablero({ tablero, envios, cargando, error, alCerrar }) {
  return (
    <Modal
      titulo="Historial de envíos"
      sub={tablero?.nombre}
      tamano="mediano"
      cerrar={alCerrar}
      textoCancelar="Cerrar"
      acciones={null}
    >
      {cargando ? (
        <p className="ui-muted">Cargando envíos…</p>
      ) : error ? (
        <span className="ui-aviso ui-aviso--danger" role="alert">{error}</span>
      ) : envios?.length ? (
        <div className="ui-envios">
          {envios.map((envio) => (
            <div key={envio.num} className="ui-envios__fila">
              <div className="ui-envios__cuando">
                <strong>{fechaLarga(envio.fecha)}</strong>
                <span className="ui-muted">
                  {hora(envio.fecha)} · {envio.paginas} {envio.paginas === 1 ? 'página' : 'páginas'}
                </span>
              </div>
              <Badge tone="neutral">{envio.origen === 'MANUAL' ? 'Manual' : envio.origen}</Badge>
              <span className="ui-envios__a">
                {(envio.destinatarios ?? []).map((d) => d.nombre).join(', ') || 'Sin destinatarios'}
              </span>
              <Badge tone={envio.resultado === 'OK' ? 'success' : 'danger'}>
                {envio.resultado === 'OK' ? 'Enviado' : 'Falló'}
              </Badge>
              {envio.error && <span className="ui-envios__error">{envio.error}</span>}
            </div>
          ))}
        </div>
      ) : (
        <p className="ui-muted">Este tablero no se ha enviado.</p>
      )}
    </Modal>
  )
}
