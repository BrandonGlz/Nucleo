import { useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { Alerta } from '../../components/Alerta'
import { EstadoError } from '../../components/EstadoError'
import { HojaInferior } from '../../components/HojaInferior'
import { Avatar, BuscadorOpciones, Button, Icon, Skeleton, SinResultados, T, filtrarOpciones } from '../../components/ui'
import { useSesion } from '../../context/SesionContext'
import { useTema } from '../../context/TemaContext'
import { invalidar, useDatos } from '../../hooks/useDatos'
import { fuenteFoto } from '../../services/auth'
import * as dispositivosApi from '../../services/dispositivos'
import * as usuariosApi from '../../services/usuarios'
import { nombreCompleto, pagina, ROL } from '../../utils/convertir'
import { CLAVES_DATOS } from '../../utils/claveDatos.mjs'
import { encargadosDe } from '../../utils/encargados.mjs'

const primero = (v) => (Array.isArray(v) ? v[0] : v)
const ROLES_ENCARGADO = ['OPER', 'SUPER']

// Hoja inferior para agregar, quitar o cambiar encargados. Solo la abren ADMIN y SUPER del área;
// el selector es múltiple, con buscador sin acentos y la lista de OPER/SUPER activos del área.
export function HojaEncargados({ visible, dispositivo, onCerrar, alGuardar }) {
  const [guardando, setGuardando] = useState(false)
  const cerrar = () => {
    if (!guardando) onCerrar()
  }
  return (
    <HojaInferior
      visible={visible}
      titulo="Encargados"
      onCerrar={cerrar}
      etiquetaCerrar="Cerrar encargados"
      maxHeight="85%"
      paddingHorizontal={0}
      gap={8}
      asaMargin={6}
      evitarTeclado
      tituloStyle={{ paddingHorizontal: 20, paddingBottom: 4 }}
    >
      <ContenidoEncargados
        dispositivo={dispositivo}
        onCerrar={onCerrar}
        alGuardar={alGuardar}
        alCambiarGuardando={setGuardando}
      />
    </HojaInferior>
  )
}

function ContenidoEncargados({ dispositivo, onCerrar, alGuardar, alCambiarGuardando }) {
  const { c } = useTema()
  const { usuario } = useSesion()
  const d = dispositivo
  // /usuarios/ no filtra por rol ni área: se filtra aquí. Al ADMIN le llega toda la organización; al
  // SUPER, solo los operadores de su área (él mismo se agrega abajo como candidato).
  const usuarios = useDatos(() => usuariosApi.lista().then(pagina), [usuario?.num], {
    clave: CLAVES_DATOS.usuarios,
  })
  const [seleccion, setSeleccion] = useState(() => encargadosDe(d).map((e) => e.num))
  const [buscar, setBuscar] = useState('')
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const inicial = useMemo(() => encargadosDe(d).map((e) => e.num), [d])
  const cambiado = seleccion.join(',') !== inicial.join(',')

  const opciones = useMemo(() => {
    const lista = usuarios.datos ?? []
    // El SUPER no se ve a sí mismo en /usuarios/; puede ser encargado de los equipos de su área.
    const todos = usuario?.rol === 'SUPER' && !lista.some((u) => u.num === usuario.num) ? [...lista, usuario] : lista
    const activos = todos
      .filter((u) => ROLES_ENCARGADO.includes(u.rol) && (u.estado_usuario ?? 'ACT') === 'ACT' && u.area === d.area)
      .map((u) => ({
        num: u.num,
        nombre: nombreCompleto(u),
        foto_url: u.foto_url ?? null,
        rol: u.rol,
        noDisponible: false,
      }))
    // Los encargados actuales que no vinieron en la lista (p. ej. otro SUPER, que /usuarios/ no le
    // devuelve a un SUPER, o alguien que quedó fuera del área) se conservan visibles para poder quitarlos.
    const extras = encargadosDe(d)
      .filter((e) => !activos.some((u) => u.num === e.num))
      .map((e) => {
        const u = todos.find((x) => x.num === e.num)
        const noDisponible = Boolean(
          u && (u.estado_usuario !== 'ACT' || u.area !== d.area || !ROLES_ENCARGADO.includes(u.rol)),
        )
        return {
          num: e.num,
          nombre: e.nombre ?? (u ? nombreCompleto(u) : 'Usuario'),
          foto_url: e.foto_url ?? u?.foto_url ?? null,
          rol: e.rol ?? u?.rol ?? 'OPER',
          noDisponible,
        }
      })
    const unicos = [...activos, ...extras]
    return unicos.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  }, [usuarios.datos, d, usuario])

  const visibles = useMemo(
    () => filtrarOpciones(opciones, buscar, (o) => [o.nombre, ROL[o.rol] ?? o.rol]),
    [opciones, buscar],
  )

  const alternar = (num) => {
    setError('')
    setSeleccion((actual) => (actual.includes(num) ? actual.filter((n) => n !== num) : [...actual, num]))
  }

  const guardar = async () => {
    if (!cambiado || guardando) return
    setGuardando(true)
    setError('')
    alCambiarGuardando?.(true)
    try {
      await dispositivosApi.cambiarEncargados(d.num, seleccion)
      // El dispositivo vive en `operador` (Panel, Histórico, Alertas y Perfil lo leen de ahí); también
      // se refrescan las consultas del Panel, del perfil y la lista de usuarios.
      invalidar(CLAVES_DATOS.operador)
      invalidar('panel')
      invalidar(CLAVES_DATOS.perfilExtra)
      invalidar(CLAVES_DATOS.usuarios)
      onCerrar()
      alGuardar?.()
    } catch (e) {
      // El mensaje de la API se muestra tal cual (400 de validación de encargados).
      setError(
        primero(e?.datos?.encargados) ||
          primero(e?.datos?.detail) ||
          primero(e?.datos?.non_field_errors) ||
          'No se pudieron guardar los encargados. Intenta de nuevo.',
      )
    } finally {
      setGuardando(false)
      alCambiarGuardando?.(false)
    }
  }

  const cargando = usuarios.estado === 'cargando' && !usuarios.datos
  const errorLista = usuarios.estado === 'error'
  const rolDe = (o) => `${ROL[o.rol] ?? o.rol}${o.noDisponible ? ' · no disponible en esta área' : ''}`

  return (
    <>
      <View style={{ paddingHorizontal: 20, gap: 2 }}>
        <T size={13} color={c.textSecondary} numberOfLines={2}>
          {`${d.nombre} · ${d.codigo_mqtt}`}
        </T>
        <T size={11} lh={15} color={c.textMuted}>
          Reciben las alertas y avisos del dispositivo.
        </T>
      </View>
      {error ? <View style={{ paddingHorizontal: 16 }}><Alerta tono="danger" titulo={error} /></View> : null}
      <BuscadorOpciones valor={buscar} onCambiar={setBuscar} placeholder="Buscar encargado…" />
      {errorLista ? (
        <View style={{ paddingHorizontal: 16 }}>
          <EstadoError mensaje="No se pudo cargar la lista de usuarios." onReintentar={usuarios.reintentar} />
        </View>
      ) : (
        <ScrollView
          style={{ flexGrow: 0 }}
          contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingBottom: 4 }}
          keyboardShouldPersistTaps="handled"
        >
          {cargando
            ? [0, 1, 2, 3].map((i) => (
                <View key={i} style={[s.fila, { backgroundColor: c.surface, borderColor: c.border }]} accessibilityLabel="Cargando usuario">
                  <Skeleton width={32} height={32} round />
                  <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                    <Skeleton width="58%" height={19} />
                    <Skeleton width="38%" height={17} />
                  </View>
                  <Skeleton width={22} height={22} round />
                </View>
              ))
            : visibles.map((o) => {
                const activo = seleccion.includes(o.num)
                return (
                  <Pressable
                    key={o.num}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: activo }}
                    accessibilityLabel={`${o.nombre}, ${rolDe(o)}`}
                    onPress={() => alternar(o.num)}
                    style={({ pressed }) => [
                      s.fila,
                      { backgroundColor: activo ? c.accentSoft : c.surface, borderColor: c.border },
                      pressed && { opacity: 0.7 },
                    ]}
                  >
                    <Avatar name={o.nombre} size={32} foto={fuenteFoto(o.foto_url)} />
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <T peso={700} size={14} lh={19} numberOfLines={1}>
                        {o.nombre}
                      </T>
                      <T size={12} lh={17} color={c.textMuted} numberOfLines={1}>
                        {rolDe(o)}
                      </T>
                    </View>
                    {activo ? (
                      <Icon name="check" size={20} color={c.success} />
                    ) : (
                      <View style={[s.casilla, { borderColor: c.controlBorde }]} />
                    )}
                  </Pressable>
                )
              })}
          {!cargando && !visibles.length ? (
            <SinResultados
              texto={
                opciones.length
                  ? 'Ningún encargado coincide con la búsqueda.'
                  : 'No hay operadores ni supervisores activos en esta área.'
              }
            />
          ) : null}
        </ScrollView>
      )}
      <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 16 }}>
        <View style={{ flex: 1 }}>
          <Button variant="secondary" size="lg" block onPress={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
        </View>
        <View style={{ flex: 1 }}>
          <Button size="lg" icon="check" block onPress={guardar} disabled={!cambiado || guardando} loading={guardando}>
            {guardando ? 'Guardando…' : 'Guardar'}
          </Button>
        </View>
      </View>
    </>
  )
}

const s = StyleSheet.create({
  fila: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 18, borderWidth: 1, minHeight: 60 },
  casilla: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5 },
})
