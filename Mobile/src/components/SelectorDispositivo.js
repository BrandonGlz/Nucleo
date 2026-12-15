import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useTema } from '../context/TemaContext'
import { enLinea } from '../utils/convertir'
import { haceCuanto } from '../utils/formato'
import { HojaInferior } from './HojaInferior'
import { BuscadorOpciones, CampoSelector, FilaOpcion, filtrarOpciones, Icon, SinResultados, T, UMBRAL_BUSQUEDA } from './ui'

// Hoja que sube desde abajo con los dispositivos: nombre, si está en línea, su última conexión y el
// área con su tipo y descripción. Usa la misma animación de HojaInferior; la elegida lleva check y,
// con más de 8 dispositivos, aparece un buscador (por nombre o área, sin acentos).
export function HojaDispositivos({ visible, dispositivos, areas = [], valor, titulo = 'Elige un dispositivo', onElegir, onCerrar }) {
  const { c } = useTema()
  const [buscar, setBuscar] = useState('')
  const lista = dispositivos.filter(Boolean)
  const conBusqueda = lista.length > UMBRAL_BUSQUEDA
  const areaDe = (d) => areas.find((a) => a?.num === d.area) ?? null
  const visibles = conBusqueda ? filtrarOpciones(lista, buscar, (d) => [d.nombre, areaDe(d)?.nombre]) : lista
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
      {conBusqueda ? <BuscadorOpciones valor={buscar} onCambiar={setBuscar} placeholder="Buscar dispositivo…" /> : null}
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }} keyboardShouldPersistTaps="handled">
        {visibles.length === 0 ? <SinResultados /> : null}
        {visibles.map((d) => {
          const activo = d.num === valor
          const vivo = enLinea(d)
          const area = areaDe(d)
          return (
            <FilaOpcion
              key={d.num}
              icono="cpu"
              activo={activo}
              onPress={() => {
                onElegir(d.num)
                cerrar()
              }}
            >
              <T peso={700} size={15} numberOfLines={1}>
                {d.nombre}
              </T>
              <View style={s.fila6}>
                {vivo ? (
                  <View style={[s.punto, { backgroundColor: c.success }]} />
                ) : (
                  <Icon name="wifi-off" size={12} color={c.textMuted} />
                )}
                <T size={12} color={c.textMuted} numberOfLines={1} style={{ flex: 1 }}>
                  {vivo ? 'En línea' : `Sin conexión · ${haceCuanto(d.ultima_conexion).toLowerCase()}`}
                </T>
              </View>
              {area ? (
                <T size={12} color={c.textMuted} numberOfLines={1}>
                  {`${area.nombre} · Tipo: ${area.tipo_area_nombre || 'sin tipo'}${area.tipo_area_global ? ' (global)' : ''}`}
                </T>
              ) : null}
              {area?.descripcion ? (
                <T size={11} lh={15} color={c.textMuted} numberOfLines={2}>
                  {area.descripcion}
                </T>
              ) : null}
            </FilaOpcion>
          )
        })}
      </ScrollView>
    </HojaInferior>
  )
}

// Campo tipo «select»: muestra el dispositivo elegido y abre la hoja al tocarlo.
// `children(abrir)` permite usar otro disparador (por ejemplo, la pastilla del Inicio).
export function SelectorDispositivo({ dispositivos, areas = [], valor, onElegir, etiqueta = 'Dispositivo', children }) {
  const [abierto, setAbierto] = useState(false)
  const actual = dispositivos.find((d) => d?.num === valor)
  const abrir = () => setAbierto(true)
  return (
    <>
      {children ? (
        children(abrir)
      ) : (
        <CampoSelector
          icono="cpu"
          etiqueta={etiqueta}
          valor={actual?.nombre ?? 'Elige un dispositivo'}
          onPress={abrir}
          accessibilityLabel={`${etiqueta}: ${actual?.nombre ?? 'sin elegir'}. Cambiar`}
        />
      )}
      <HojaDispositivos visible={abierto} dispositivos={dispositivos} areas={areas} valor={valor} onElegir={onElegir} onCerrar={() => setAbierto(false)} />
    </>
  )
}

const s = StyleSheet.create({
  fila6: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  punto: { width: 7, height: 7, borderRadius: 4 },
})
