import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { Alerta } from '../../components/Alerta'
import { Cabecera } from '../../components/Cabecera'
import { EstadoError } from '../../components/EstadoError'
import { HojaInferior } from '../../components/HojaInferior'
import { Pantalla } from '../../components/Pantalla'
import { Aparece, Badge, Button, IconCircle, Skeleton, T } from '../../components/ui'
import { useTema } from '../../context/TemaContext'
import { invalidar, useDatos } from '../../hooks/useDatos'
import * as auth from '../../services/auth'
import { haceCuanto } from '../../utils/formato'
import { CLAVES_DATOS } from '../../utils/claveDatos.mjs'
import { colors } from '../../theme'

// Sesiones abiertas de la cuenta (como «Sesiones» en la web): dónde está conectada y desde
// cuándo. Las demás se pueden cerrar desde aquí; la de este teléfono se cierra en «Cerrar sesión».
// La confirmación es una hoja propia: en la web Alert.alert no muestra nada.
export function SesionesScreen({ navigation }) {
  const { c } = useTema()
  const { estado, datos, reintentar } = useDatos(() => auth.sesiones(), [], { clave: CLAVES_DATOS.sesiones })
  const [cerrando, setCerrando] = useState(null)
  const [confirmar, setConfirmar] = useState(null)
  // La última sesión elegida se conserva mientras la hoja sale (280 ms), para que el texto no
  // cambie a «Teléfono tendrá que volver a entrar» al vaciar `confirmar`.
  const [ultima, setUltima] = useState(null)
  const [aviso, setAviso] = useState(null)
  const nombreDe = (x) => x?.agente || (x?.cliente === 'web' ? 'Navegador' : 'Teléfono')
  const sesion = confirmar ?? ultima

  const abrir = (x) => {
    setAviso(null)
    setUltima(x)
    setConfirmar(x)
  }

  const cerrarHoja = () => {
    if (cerrando != null) return
    setAviso(null)
    setConfirmar(null)
  }

  const cerrar = (x) => {
    setCerrando(x.num)
    setAviso(null)
    auth
      .cerrarSesion(x.num)
      .then(() => {
        setConfirmar(null)
        invalidar(CLAVES_DATOS.sesiones)
      })
      .catch(() => setAviso('No se pudo cerrar. Revisa tu conexión e inténtalo de nuevo.'))
      .finally(() => setCerrando(null))
  }

  const zona = (
    <>
      <Cabecera titulo="Sesiones abiertas" onVolver={() => navigation.goBack()} />
      <T size={13} lh={19} color={colors.dark.textSecondary}>
        Dónde está abierta tu cuenta. Si no reconoces una, ciérrala y cambia tu contraseña.
      </T>
    </>
  )

  return (
    <Pantalla zona={zona} pestanas={false} compacta onRecargar={reintentar}>
      {estado === 'error' ? (
        <EstadoError onReintentar={reintentar} />
      ) : !datos ? (
        [0, 1].map((i) => <Skeleton key={i} height={92} style={{ borderRadius: 22 }} />)
      ) : (
        datos.map((x, i) => (
          <Aparece key={x.num} indice={i}>
            <View style={[s.tarjeta, { backgroundColor: c.surface }]}>
              <View style={s.fila}>
                <IconCircle name={x.cliente === 'web' ? 'monitor' : 'smartphone'} size="sm" tone={x.actual ? 'success' : 'neutral'} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <T peso={700} size={14} numberOfLines={1}>
                    {nombreDe(x)}
                  </T>
                  <T size={12} color={c.textMuted}>
                    {`${x.ip ?? 'IP desconocida'} · ${x.actual ? 'activa ahora' : `usada ${haceCuanto(x.ultimo_uso)}`}`}
                  </T>
                </View>
                {x.actual && <Badge tone="success">Este teléfono</Badge>}
              </View>
              {!x.actual && (
                <Button
                  variant="secondary"
                  size="sm"
                  icon="log-out"
                  disabled={cerrando === x.num}
                  onPress={() => abrir(x)}
                >
                  {cerrando === x.num ? 'Cerrando…' : 'Cerrar esta sesión'}
                </Button>
              )}
            </View>
          </Aparece>
        ))
      )}
      <HojaInferior
        visible={!!confirmar}
        titulo="¿Cerrar esta sesión?"
        onCerrar={cerrarHoja}
        etiquetaCerrar="Cerrar confirmación"
      >
        <T size={13} lh={19} color={c.textSecondary}>
          {`${nombreDe(sesion)} tendrá que volver a entrar.`}
        </T>
        {aviso ? <Alerta tono="danger" titulo={aviso} /> : null}
        <View style={s.botones}>
          <Button variant="secondary" size="lg" block disabled={cerrando != null} onPress={cerrarHoja}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            size="lg"
            icon="log-out"
            block
            disabled={!confirmar || cerrando != null}
            onPress={() => confirmar && cerrar(confirmar)}
          >
            {cerrando != null ? 'Cerrando…' : 'Cerrar sesión'}
          </Button>
        </View>
      </HojaInferior>
    </Pantalla>
  )
}

const s = StyleSheet.create({
  tarjeta: { gap: 12, padding: 14, borderRadius: 22 },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  botones: { gap: 10 },
})
