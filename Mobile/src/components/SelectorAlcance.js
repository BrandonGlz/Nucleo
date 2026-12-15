import { useState } from 'react'
import { ScrollView } from 'react-native'
import { useTema } from '../context/TemaContext'
import { enLinea } from '../utils/convertir'
import { haceCuanto } from '../utils/formato'
import { HojaInferior } from './HojaInferior'
import { BuscadorOpciones, CampoSelector, FilaOpcion, filtrarOpciones, SinResultados, T, UMBRAL_BUSQUEDA } from './ui'

const nombre = (alcance, area, dispositivo) =>
  alcance === 'AREA' ? `Área: ${area?.nombre ?? 'sin elegir'}` : alcance === 'ORGANIZACION' ? 'Toda la organización' : `Dispositivo: ${dispositivo?.nombre ?? 'sin elegir'}`

// Selector único de Nico: hoja inferior con Dispositivos, Áreas y Toda la organización. La elegida lleva
// check; con más de 8 opciones en total aparece un buscador (por nombre, sin acentos).
export function SelectorAlcance({ dispositivos, areas, alcance, area, valor, onElegir, puedeOrganizacion }) {
  const { c } = useTema()
  const [abierto, setAbierto] = useState(false)
  const [buscar, setBuscar] = useState('')
  const actual = nombre(alcance, area, dispositivos.find((d) => d.num === valor))
  const conBusqueda = dispositivos.length + areas.length + (puedeOrganizacion ? 1 : 0) > UMBRAL_BUSQUEDA
  const verDispositivos = conBusqueda ? filtrarOpciones(dispositivos, buscar, (d) => [d.nombre]) : dispositivos
  const verAreas = conBusqueda ? filtrarOpciones(areas, buscar, (a) => [a.nombre]) : areas
  const verOrganizacion = puedeOrganizacion && (!conBusqueda || filtrarOpciones([0], buscar, () => ['Toda la organización']).length > 0)
  const cerrar = () => {
    setAbierto(false)
    setBuscar('')
  }
  const elegir = (datos) => {
    onElegir(datos)
    cerrar()
  }
  return (
    <>
      <CampoSelector
        icono={alcance === 'DISPOSITIVO' ? 'cpu' : 'map-pin'}
        etiqueta="Alcance"
        valor={actual}
        onPress={() => setAbierto(true)}
        accessibilityLabel={`${actual}. Cambiar alcance`}
      />
      <HojaInferior
        visible={abierto}
        titulo="¿Sobre qué preguntas?"
        etiquetaCerrar="Cerrar selector de alcance"
        onCerrar={cerrar}
        maxHeight="80%"
        paddingHorizontal={0}
        gap={8}
        asaMargin={6}
        evitarTeclado={conBusqueda}
        tituloStyle={{ paddingHorizontal: 20, paddingBottom: 8 }}
      >
        {conBusqueda ? <BuscadorOpciones valor={buscar} onCambiar={setBuscar} placeholder="Buscar dispositivo o área…" /> : null}
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }} keyboardShouldPersistTaps="handled">
          {verDispositivos.length + verAreas.length === 0 && !verOrganizacion ? <SinResultados /> : null}
          {verDispositivos.length > 0 && (
            <T mayus color={c.textMuted} style={{ paddingHorizontal: 4 }}>Dispositivos</T>
          )}
          {verDispositivos.map((d) => (
            <Opcion
              key={`d-${d.num}`}
              icono="cpu"
              titulo={d.nombre}
              detalle={enLinea(d) ? 'En línea' : `Sin conexión · ${haceCuanto(d.ultima_conexion).toLowerCase()}`}
              activo={alcance === 'DISPOSITIVO' && d.num === valor}
              onPress={() => elegir({ alcance: 'DISPOSITIVO', dispositivo: d.num, area: d.area })}
            />
          ))}
          {verAreas.length > 0 && <T mayus color={c.textMuted} style={{ paddingHorizontal: 4, marginTop: 8 }}>Áreas</T>}
          {verAreas.map((a) => (
            <Opcion
              key={`a-${a.num}`}
              icono="map-pin"
              titulo={a.nombre}
              detalle={`${a.tipo_area_nombre ? `Tipo: ${a.tipo_area_nombre}${a.tipo_area_global ? ' (global)' : ''}` : 'Sin tipo'} · ${a.puente_nico ? 'Con ESP de Nico' : 'Sin ESP de Nico asignado'}`}
              descripcion={a.descripcion || undefined}
              activo={alcance === 'AREA' && a.num === area?.num}
              onPress={() => elegir({ alcance: 'AREA', area: a.num, dispositivo: a.puente_nico ?? valor })}
            />
          ))}
          {verOrganizacion && (
            <>
              <T mayus color={c.textMuted} style={{ paddingHorizontal: 4, marginTop: 8 }}>Organización</T>
              <Opcion
                icono="building-2"
                titulo="Toda la organización"
                detalle="Suma las áreas a tu alcance"
                activo={alcance === 'ORGANIZACION'}
                onPress={() => elegir({ alcance: 'ORGANIZACION', area: null, dispositivo: valor })}
              />
            </>
          )}
        </ScrollView>
      </HojaInferior>
    </>
  )
}

function Opcion({ icono, titulo, detalle, descripcion, activo, onPress }) {
  const { c } = useTema()
  return (
    <FilaOpcion icono={icono} activo={activo} onPress={onPress}>
      <T peso={700} size={15} numberOfLines={1}>{titulo}</T>
      <T size={12} color={c.textMuted} numberOfLines={1}>{detalle}</T>
      {descripcion ? <T size={11} lh={15} color={c.textMuted} numberOfLines={2}>{descripcion}</T> : null}
    </FilaOpcion>
  )
}
