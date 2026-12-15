// Tokens del sistema de diseño de Núcleo (Docs/Mockups/fuente/estilos/colors.css, typography.css
// y spacing.css) con los mismos nombres en camelCase. Los colores dependen del tema; el resto no.
export const colors = {
  light: {
    background: '#EAECE6', surface: '#FFFFFF', surfaceElevated: '#FFFFFF', surfaceMuted: '#F3F4F0',
    border: '#DEE1D8', borderStrong: '#7D8279',
    textPrimary: '#121413', textSecondary: '#4A4F4B', textMuted: '#62675F',
    // accentContrast: texto e íconos sobre el verde (≥4.5:1; el blanco daba 2.3:1), igual que la web.
    // accentThumb: la perilla del interruptor encendido (no es texto).
    accent: '#2BC47A', accentHover: '#4BD08F', accentSoft: '#DFF5EA', accentContrast: '#0B4128', accentThumb: '#FFFFFF',
    success: '#0F7A45', successSoft: '#E3F4E8', warning: '#9A5B00', warningSoft: '#FDF0D5',
    danger: '#C4291C', dangerSoft: '#FDE6E3', dangerContrast: '#FFFFFF', offline: '#62675F', offlineSoft: '#ECEDEA',
    sidebar: '#121413', sidebarText: '#F3F5F2', sidebarTextMuted: '#9DA39E', sidebarHover: '#23262A',
    focusRing: '#0F6E3F', chartLine: '#1E9A5E', chartArea: '#2BC47A', chartGrid: '#E6E9E2',
    chartOk: '#2FA96B', chartWarn: '#E8A33A', chartDanger: '#E0605A',
    chartSeries: ['#1E9A5E', '#2F6DB3', '#B36A00', '#7B4DA8', '#0E7C86', '#A33C5C'],
    logoColor: '#2BC47A',
    // Controles (Input, selectores, Chip, Tabs, botones secundarios): borde y fondo comunes, como
    // --control-borde / --control-fondo de la web. skelBrillo: el brillo que cruza los esqueletos.
    controlBorde: '#969C91', controlFondo: '#F3F4F0', skelBrillo: 'rgba(255,255,255,0.7)',
    // Modo claro 60-30-10: las selecciones, las gráficas y los íconos neutros llevan el verde.
    seleccion: '#0F7A45', seleccionTexto: '#FFFFFF', cuentaSeleccion: '#FFFFFF', cuentaSeleccionTexto: '#0F7A45',
    grafica: '#1E9A5E', iconoNeutro: '#DFF5EA', iconoNeutroTexto: '#0F7A45',
  },
  dark: {
    background: '#0E0F0F', surface: '#1A1C1C', surfaceElevated: '#232626', surfaceMuted: '#202323',
    border: '#2C302F', borderStrong: '#6B716E',
    textPrimary: '#F3F5F2', textSecondary: '#B4BAB6', textMuted: '#8C928E',
    accent: '#2BC47A', accentHover: '#4BD08F', accentSoft: '#10291D', accentContrast: '#0B4128', accentThumb: '#FFFFFF',
    success: '#3DD68C', successSoft: '#16301F', warning: '#F5B53D', warningSoft: '#33280F',
    danger: '#FF6B5E', dangerSoft: '#3A1916', dangerContrast: '#1A0B09', offline: '#8C928E', offlineSoft: '#262928',
    sidebar: '#141616', sidebarText: '#F3F5F2', sidebarTextMuted: '#8C928E', sidebarHover: '#1F2222',
    focusRing: '#2BC47A', chartLine: '#2BC47A', chartArea: '#2BC47A', chartGrid: '#272B2A',
    chartOk: '#3DD68C', chartWarn: '#F5B53D', chartDanger: '#FF6B5E',
    chartSeries: ['#2BC47A', '#6BA8F0', '#F5B53D', '#C79BF2', '#45C7D1', '#F18FA8'],
    logoColor: '#2BC47A',
    controlBorde: '#575E5A', controlFondo: '#202323', skelBrillo: 'rgba(255,255,255,0.055)',
    seleccion: '#F3F5F2', seleccionTexto: '#1A1C1C', cuentaSeleccion: '#2BC47A', cuentaSeleccionTexto: '#0B4128',
    grafica: '#2BC47A', iconoNeutro: '#202323', iconoNeutroTexto: '#B4BAB6',
  },
}

// Colores fijos del diseño móvil: zona oscura, verde y tinta de los mosaicos.
export const marca = { tinta: '#121413', verde: '#2BC47A', claro: '#F3F5F2', tenue: '#9DA39E' }

export const space = [4, 8, 12, 16, 20, 24, 32, 40, 48, 64]
export const radius = { xs: 8, sm: 12, md: 16, lg: 24, xl: 28, full: 999 }

// Controles de formulario y de barra: una sola altura, borde y letra para todos (cápsula).
// alto: campos, selectores, pestañas y botones normales; altoSm: chips, pestañas compactas y botones
// pequeños. El área táctil siempre llega a `toque` (hitSlop cuando el control es más bajo).
export const control = { alto: 44, altoSm: 36, toque: 44, relleno: 3, borde: 1, letra: 14, letraSm: 13, peso: 600 }

// Duraciones de movimiento en ms (las mismas de la web: --mov-rapido / base / lento). Las curvas
// viven en components/ui/mov.js porque dependen de react-native.
export const mov = { rapido: 140, base: 220, lento: 320 }

// Sombra de lo que flota (hojas, menús): igual en claro y oscuro, con elevation en Android.
export const sombraFlota = { shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 24, shadowOffset: { width: 0, height: -6 }, elevation: 16 }

// Color con transparencia a partir de un #RRGGBB.
export const conAlfa = (hex, a) => {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`
}

// Plus Jakarta Sans por peso (los nombres de familia de @expo-google-fonts/plus-jakarta-sans).
export const font = {
  400: 'PlusJakartaSans_400Regular',
  500: 'PlusJakartaSans_500Medium',
  600: 'PlusJakartaSans_600SemiBold',
  700: 'PlusJakartaSans_700Bold',
  800: 'PlusJakartaSans_800ExtraBold',
}
