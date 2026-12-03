import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useTema } from '../context/TemaContext'
import { radius } from '../theme'
import { enLinea } from '../utils/convertir'
import { haceCuanto } from '../utils/formato'
import { HojaInferior } from './HojaInferior'
import { Icon, IconCircle, T } from './ui'

// Hoja que sube desde abajo con los dispositivos: nombre, si está en línea y su última conexión.
// Usa la misma animación de HojaInferior; aquí solo cambian el alto máximo y los rellenos.
export function HojaDispositivos({ visible, dispositivos, valor, titulo = 'Elige un dispositivo', onElegir, onCerrar }) {
  const { c } = useTema()
  return (
    <HojaInferior
      visible={visible}
      titulo={titulo}
      onCerrar={onCerrar}
      maxHeight="70%"
      paddingHorizontal={0}
      gap={8}
      asaMargin={6}
      tituloStyle={{ paddingHorizontal: 20, paddingBottom: 8 }}
    >
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
        {dispositivos.map((d) => {
          const activo = d.num === valor
          const vivo = enLinea(d)
          return (
            <Pressable
              key={d.num}
              accessibilityRole="button"
              accessibilityState={{ selected: activo }}
              onPress={() => {
                onElegir(d.num)
                onCerrar()
              }}
              style={({ pressed }) => [
                s.opcion,
                { backgroundColor: c.surface, borderColor: activo ? c.accent : c.border },
                pressed && { opacity: 0.8 },
              ]}
            >
              <IconCircle name="cpu" size="sm" tone={activo ? 'accent' : 'neutral'} />
              <View style={{ flex: 1, gap: 2 }}>
                <T peso={700} size={15}>
                  {d.nombre}
                </T>
                <View style={s.fila6}>
                  {vivo ? (
                    <View style={[s.punto, { backgroundColor: c.success }]} />
                  ) : (
                    <Icon name="wifi-off" size={12} color={c.textMuted} />
                  )}
                  <T size={12} color={c.textMuted}>
                    {vivo ? 'En línea' : `Sin conexión · ${haceCuanto(d.ultima_conexion).toLowerCase()}`}
                  </T>
                </View>
              </View>
              {activo && <Icon name="circle-check" size={20} color={c.accent} />}
            </Pressable>
          )
        })}
      </ScrollView>
    </HojaInferior>
  )
}

// Campo tipo «select»: muestra el dispositivo elegido y abre la hoja al tocarlo.
// `children(abrir)` permite usar otro disparador (por ejemplo, la pastilla del Inicio).
export function SelectorDispositivo({ dispositivos, valor, onElegir, etiqueta = 'Dispositivo', children }) {
  const [abierto, setAbierto] = useState(false)
  const actual = dispositivos.find((d) => d.num === valor)
  const abrir = () => setAbierto(true)
  return (
    <>
      {children ? children(abrir) : (
        <Pressable
          onPress={abrir}
          accessibilityRole="button"
          accessibilityLabel={`${etiqueta}: ${actual?.nombre ?? 'sin elegir'}. Cambiar`}
          style={({ pressed }) => [s.campo, pressed && { opacity: 0.85 }]}
        >
          <Icon name="cpu" size={18} color="#2BC47A" />
          <View style={{ flex: 1 }}>
            <T size={11} color="rgba(243,245,242,0.55)" mayus>
              {etiqueta}
            </T>
            <T peso={700} size={15} numberOfLines={1}>
              {actual?.nombre ?? 'Elige un dispositivo'}
            </T>
          </View>
          <Icon name="chevron-down" size={20} color="rgba(243,245,242,0.7)" />
        </Pressable>
      )}
      <HojaDispositivos visible={abierto} dispositivos={dispositivos} valor={valor} onElegir={onElegir} onCerrar={() => setAbierto(false)} />
    </>
  )
}

const s = StyleSheet.create({
  opcion: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 18, borderWidth: 1.5 },
  fila6: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  punto: { width: 7, height: 7, borderRadius: 4 },
  campo: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 10, paddingHorizontal: 16, borderRadius: radius.full, backgroundColor: 'rgba(243,245,242,0.08)' },
})
