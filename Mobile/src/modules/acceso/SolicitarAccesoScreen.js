import { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { useTema } from '../../context/TemaContext'
import { Alerta } from '../../components/Alerta'
import { HojaInferior } from '../../components/HojaInferior'
import { Aparece, BuscadorOpciones, Button, CampoSelector, FilaOpcion, filtrarOpciones, Icon, Input, SinResultados, T, UMBRAL_BUSQUEDA } from '../../components/ui'
import * as solicitudes from '../../services/solicitudes'
import { MarcoAcceso } from './MarcoAcceso'

const VACIO = { organizacion: '', area: '', nombre: '', primer_apellido: '', segundo_apellido: '', correo: '', sitio: '' }

// Sin sesión: la persona pide una cuenta para su organización y área, igual que /solicitar-acceso
// en la web. Nico avisa por correo a los administradores, que la dan de alta desde la web.
export function SolicitarAccesoScreen({ navigation }) {
  const [orgs, setOrgs] = useState(null)
  const [f, setF] = useState(VACIO)
  const [errores, setErrores] = useState({})
  const [estado, setEstado] = useState('inicio')
  const [aviso, setAviso] = useState(null)
  // Qué lista muestra la hoja y si está abierta: al cerrar se conserva la lista mientras la hoja baja.
  const [hoja, setHoja] = useState('organizacion')
  const [hojaAbierta, setHojaAbierta] = useState(false)
  const abrirHoja = (cual) => {
    setHoja(cual)
    setHojaAbierta(true)
  }

  useEffect(() => {
    solicitudes
      .opciones()
      .then(setOrgs)
      .catch(() => {
        setOrgs([])
        setAviso('No pudimos cargar las organizaciones. Intenta de nuevo en unos minutos.')
      })
  }, [])

  const org = orgs?.find((o) => String(o.num) === f.organizacion)
  const area = org?.areas.find((a) => String(a.num) === f.area)
  const campo = (k) => (valor) => {
    setF((prev) => ({ ...prev, [k]: valor, ...(k === 'organizacion' && valor !== prev.organizacion ? { area: '' } : {}) }))
    setErrores((prev) => ({ ...prev, [k]: undefined }))
  }
  const volver = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Acceso'))

  const validar = () => {
    const e = {}
    if (!f.organizacion) e.organizacion = 'Elige tu organización.'
    if (!f.area) e.area = 'Elige tu área.'
    if (!f.nombre.trim()) e.nombre = 'Escribe tu nombre.'
    if (!f.primer_apellido.trim()) e.primer_apellido = 'Escribe tu primer apellido.'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.correo.trim())) e.correo = 'Escribe un correo válido.'
    setErrores(e)
    return !Object.keys(e).length
  }

  const enviar = async () => {
    setAviso(null)
    if (!validar()) return
    setEstado('enviando')
    try {
      await solicitudes.solicitar({ ...f, organizacion: Number(f.organizacion), area: Number(f.area), correo: f.correo.trim() })
      setEstado('enviada')
    } catch (err) {
      setEstado('inicio')
      if (err.status === 429) setAviso('Ya enviaste varias solicitudes. Espera una hora e intenta de nuevo.')
      else if (err.status === 400 && err.datos) {
        const e = Object.fromEntries(Object.entries(err.datos).map(([k, v]) => [k, [].concat(v).join(' ')]))
        setErrores(e)
        // Errores que no son de un campo del formulario (non_field_errors, detail).
        const otros = Object.entries(e).filter(([k]) => !(k in VACIO) || k === 'sitio').map(([, v]) => v)
        if (otros.length) setAviso(otros.join(' '))
      } else setAviso('No pudimos conectar con Núcleo. Intenta de nuevo en unos minutos.')
    }
  }

  if (estado === 'enviada') {
    return (
      <MarcoAcceso>
        <Encabezado
          titulo="Solicitud enviada"
          texto={`Nico le avisó al administrador de ${org?.nombre ?? 'tu organización'}. Cuando apruebe tu cuenta, te llegará a ${f.correo.trim()} un correo de bienvenida con tus credenciales.`}
        />
        <Button size="lg" variant="secondary" icon="log-in" block onPress={volver}>
          Volver a iniciar sesión
        </Button>
      </MarcoAcceso>
    )
  }

  return (
    <MarcoAcceso>
      <Encabezado
        titulo="Solicita tu acceso"
        texto="Elige tu organización y tu área y escribe tus datos. El administrador revisará tu solicitud."
      />
      {aviso && (
        <Aparece key={aviso}>
          <Alerta tono="danger" titulo={aviso} />
        </Aparece>
      )}
      <View style={{ gap: 16 }}>
        <Selector
          label="Organización"
          icon="building-2"
          valor={org?.nombre}
          vacio={orgs ? 'Elige una organización' : 'Cargando…'}
          disabled={!orgs?.length}
          error={errores.organizacion}
          onPress={() => abrirHoja('organizacion')}
        />
        <Selector
          label="Área"
          icon="map-pin"
          valor={area?.nombre}
          vacio={org ? 'Elige un área' : 'Primero la organización'}
          disabled={!org}
          error={errores.area}
          onPress={() => abrirHoja('area')}
        />
        <Input label="Nombre" value={f.nombre} onChangeText={campo('nombre')} autoComplete="given-name" autoCapitalize="words" error={errores.nombre} />
        <Input
          label="Primer apellido"
          value={f.primer_apellido}
          onChangeText={campo('primer_apellido')}
          autoComplete="family-name"
          autoCapitalize="words"
          error={errores.primer_apellido}
        />
        <Input
          label="Segundo apellido (opcional)"
          value={f.segundo_apellido}
          onChangeText={campo('segundo_apellido')}
          autoCapitalize="words"
          error={errores.segundo_apellido}
        />
        <Input
          label="Correo"
          icon="mail"
          value={f.correo}
          onChangeText={campo('correo')}
          placeholder="nombre@empresa.mx"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          onSubmitEditing={enviar}
          error={errores.correo}
        />
        {/* Campo trampa para bots, como en la web: invisible y fuera del alcance de los lectores de pantalla. */}
        <TextInput
          value={f.sitio}
          onChangeText={campo('sitio')}
          autoComplete="off"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={s.trampa}
        />
      </View>
      <Button size="lg" icon="send" block disabled={!orgs} loading={estado === 'enviando'} onPress={enviar}>
        Enviar solicitud
      </Button>
      <Pressable accessibilityRole="link" hitSlop={8} style={({ pressed }) => [{ paddingVertical: 13 }, pressed && { opacity: 0.6 }]} onPress={volver}>
        <T peso={600} size={14}>
          Volver a iniciar sesión
        </T>
      </Pressable>
      <HojaOpciones
        visible={hojaAbierta}
        titulo={hoja === 'area' ? 'Elige tu área' : 'Elige tu organización'}
        opciones={(hoja === 'area' ? org?.areas : orgs) ?? []}
        valor={hoja === 'area' ? f.area : f.organizacion}
        icono={hoja === 'area' ? 'map-pin' : 'building-2'}
        onElegir={(num) => campo(hoja)(String(num))}
        onCerrar={() => setHojaAbierta(false)}
      />
    </MarcoAcceso>
  )
}

function Encabezado({ titulo, texto }) {
  const { c } = useTema()
  return (
    <Aparece style={{ gap: 8 }}>
      <T peso={700} size={30} lh={36} style={{ letterSpacing: -0.75 }}>
        {titulo}
      </T>
      <T size={15} lh={24} color={c.textSecondary}>
        {texto}
      </T>
    </Aparece>
  )
}

// Campo tipo «select» con el mismo aspecto que Input: etiqueta arriba, CampoSelector con los tokens
// de control y el error debajo, como los campos de texto de esta pantalla.
function Selector({ label, icon, valor, vacio, disabled, error, onPress }) {
  const { c } = useTema()
  return (
    <View style={{ gap: 6 }}>
      <T peso={600} size={13} lh={18} color={c.textSecondary}>
        {label}
      </T>
      <CampoSelector
        tono="hoja"
        icono={icon}
        valor={valor ?? vacio}
        vacio={!valor}
        disabled={disabled}
        error={error}
        onPress={onPress}
        accessibilityLabel={`${label}: ${valor ?? vacio}`}
      />
      {error ? (
        <View style={s.fila6}>
          <Icon name="circle-x" size={14} color={c.danger} />
          <T size={12} lh={16} color={c.danger} style={{ flex: 1 }}>
            {error}
          </T>
        </View>
      ) : null}
    </View>
  )
}

// Hoja con las opciones (HojaInferior + FilaOpcion, como los selectores de dispositivo y alcance): la
// elegida lleva check y, con más de 8 opciones, aparece un buscador sin acentos.
function HojaOpciones({ visible, titulo, opciones, valor, icono, onElegir, onCerrar }) {
  const [buscar, setBuscar] = useState('')
  const conBusqueda = opciones.length > UMBRAL_BUSQUEDA
  const visibles = conBusqueda ? filtrarOpciones(opciones, buscar, (o) => [o.nombre]) : opciones
  const cerrar = () => {
    setBuscar('')
    onCerrar()
  }
  return (
    <HojaInferior
      visible={visible}
      titulo={titulo}
      onCerrar={cerrar}
      maxHeight="70%"
      paddingHorizontal={0}
      gap={8}
      asaMargin={6}
      evitarTeclado={conBusqueda}
      tituloStyle={{ paddingHorizontal: 20, paddingBottom: 8 }}
    >
      {conBusqueda ? <BuscadorOpciones valor={buscar} onCambiar={setBuscar} placeholder="Buscar…" /> : null}
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }} keyboardShouldPersistTaps="handled">
        {visibles.map((o) => (
          <FilaOpcion
            key={o.num}
            icono={icono}
            activo={String(o.num) === valor}
            onPress={() => {
              onElegir(o.num)
              cerrar()
            }}
          >
            <T peso={700} size={15} numberOfLines={1}>
              {o.nombre}
            </T>
          </FilaOpcion>
        ))}
        {!visibles.length ? <SinResultados texto={opciones.length ? 'Sin resultados' : 'No hay opciones disponibles.'} /> : null}
      </ScrollView>
    </HojaInferior>
  )
}

const s = StyleSheet.create({
  fila6: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  trampa: { position: 'absolute', left: -9999, width: 1, height: 1, opacity: 0 },
})
