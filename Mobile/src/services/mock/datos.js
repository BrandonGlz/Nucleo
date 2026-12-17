// Datos de ejemplo con la forma exacta del contrato (Context/api/contrato-api.md) y los nombres
// del modelo relacional. Salen de renderVals() de Docs/Mockups/fuente/pantallas/MobileScreen.dc.html:
// hay una cuenta de cada rol; los operadores Luis Ortega (encargado de Núcleo T-01 y T-02) y Diana Ríos (Núcleo L-07).
// Las fechas se calculan a partir del momento en que abre la app para que «hace 12 s» sea real.

const AHORA = Date.now()
export const hace = (seg) => new Date(AHORA - seg * 1000).toISOString()
const MIN = 60
const HORA = 3600
const DIA = 86400

export const UNIDAD = { TEMP: '°C', HUM: '%HR', AIRE: 'ppm' }

export const organizaciones = [
  {
    num: 1, nombre: 'Grupo Altamira', dir_calle: 'Blvd. Industrial', dir_numero: '1450',
    dir_colonia: 'Ciudad Industrial', ciudad: 'Tijuana', telefono: '6646231100',
    estado: 'ACTIVA', fecha_registro: '2026-08-01T16:00:00Z',
  },
]

export const areas = [
  { num: 1, organizacion: 1, nombre: 'Moldeo', descripcion: 'Línea 1 · Línea 2 · Línea 3 · Almacén', puente_nico: 1, tipo: 1, tipo_area_nombre: 'Producción', tipo_area_global: false },
  { num: 2, organizacion: 1, nombre: 'Laboratorio', descripcion: 'Sala limpia · Esclusa · Bodega fría · Control de calidad', puente_nico: 5, tipo: 2, tipo_area_nombre: 'Laboratorio', tipo_area_global: false },
  { num: 3, organizacion: 1, nombre: 'Guardería', descripcion: 'Aula 1 · Aula 3 · Comedor · Patio techado', puente_nico: null, tipo: 3, tipo_area_nombre: 'Aula o guardería', tipo_area_global: true },
]

const U = (num, area, rol, nombre, primer, segundo, estado = 'ACT') => ({
  num, organizacion: 1, area, rol, estado_usuario: estado, nombre, primer_apellido: primer,
  segundo_apellido: segundo, foto_url: null,
  correo: `${nombre}.${primer}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') + '@grupoaltamira.mx',
  telefono: '', ultimo_acceso: hace(2 * MIN), fecha_registro: '2026-08-02T16:00:00Z',
  // Los operadores usan el agente IA solo si un administrador o supervisor se lo permite.
  acceso_agente: rol !== 'OPER' || num === 6,
})
// Cuenta de plataforma: no tiene organización, así que no ve Alertas, Histórico, Nico AI ni Reportes.
const PLATAFORMA = {
  ...U(10, null, 'ADMINPLAT', 'Plataforma', 'Núcleo', 'Demo'),
  organizacion: null,
  correo: 'plataforma@nucleo.local',
}
// En modo simulado se entra con el correo de cualquiera de estas cuentas y cualquier contraseña.
export const usuarios = [
  PLATAFORMA,
  U(1, null, 'ADMIN', 'Andrés', 'Villalobos', 'Ruiz'),
  U(3, 1, 'SUPER', 'Mariana', 'Cruz', 'León'),
  U(5, null, 'ANALISTA', 'Karla', 'Méndez', 'Soto'),
  U(6, 1, 'OPER', 'Luis', 'Ortega', 'Paz'),
  U(7, 2, 'OPER', 'Diana', 'Ríos', 'Vega'),
  U(9, 1, 'OPER', 'Jorge', 'Ramírez', 'Luna', 'INA'),
]
// Cuenta con la que se entra si el correo no es de ninguna de las anteriores.
export const USUARIO_SESION = 6

const SENSORES = [
  ['DHT22', 'Temperatura y humedad'],
  ['CCS811', 'eCO₂ y compuestos orgánicos'],
]
const encargado = (num) => {
  const u = usuarios.find((x) => x.num === num)
  return { num: u.num, nombre: `${u.nombre} ${u.primer_apellido}`, foto_url: u.foto_url ?? null, rol: u.rol }
}
const D = (num, area, encargadosNums, nombre, codigo, bateria, intervalo) => {
  const encargados = (Array.isArray(encargadosNums) ? encargadosNums : [encargadosNums]).filter((n) => n != null).map(encargado)
  return {
    num, area, estado_dispositivo: 'LINEA', encargados, registrado_por: 1, nombre,
    // Compatibilidad del contrato: el primero de encargados.
    operador: encargados[0]?.num ?? null, operador_nombre: encargados[0]?.nombre ?? '', operador_foto: encargados[0]?.foto_url ?? null,
    codigo_mqtt: codigo, intervalo_muestreo_seg: intervalo, nivel_bateria: bateria, ultima_conexion: hace(12),
    puente_ia: true,
    ultimo_arranque: hace(3 * DIA), fecha_alta: '2026-08-10T16:00:00Z',
    sensores: SENSORES.map(([modelo, funcion], i) => ({
      num: num * 10 + i, dispositivo: num, estado_sensor: 'OPERA', modelo, funcion,
      fecha_acondicionamiento: '2026-08-10', fecha_calibracion: '2026-08-12',
    })),
  }
}
export const dispositivos = [
  // Luis (6) es encargado de dos equipos de Moldeo; Mariana (3) comparte el T-01 como SUPER.
  D(1, 1, [6, 3], 'Núcleo T-01', 'NC-0341', 86, 30),
  D(2, 1, [6], 'Núcleo T-02', 'NC-0342', 64, 30),
  D(5, 2, [7], 'Núcleo L-07', 'NC-0417', 22, 15),
]

// Última lectura de cada variable, por dispositivo. El mock las varía para simular el «en vivo».
const LECTURAS = { 1: [24.3, 48.2, 780], 2: [24.9, 47.0, 760], 5: [19.9, 71.0, 360] }
export const ultimas = Object.fromEntries(
  Object.entries(LECTURAS).map(([num, [t, h, a]]) => [
    num,
    [
      ['TEMP', t, 'DHT22'],
      ['HUM', h, 'DHT22'],
      ['AIRE', a, 'CCS811'],
    ].map(([variable, valor, sensor_modelo]) => ({
      variable, unidad: UNIDAD[variable], valor: valor.toFixed(2),
      fecha_hora: hace(12), recibida_en: hace(11), sensor_modelo,
    })),
  ]),
)

// Umbrales por dispositivo: peligro_min ≤ advertencia_min < advertencia_max ≤ peligro_max.
const LIMITES = {
  1: { TEMP: [18, 20, 26, 28], HUM: [30, 35, 60, 65], AIRE: [0, 0, 900, 1000] },
  2: { TEMP: [18, 20, 26, 28], HUM: [30, 35, 60, 65], AIRE: [0, 0, 900, 1000] },
  5: { TEMP: [16, 18, 24, 26], HUM: [35, 38, 57, 60], AIRE: [0, 0, 900, 1000] },
}
export const umbrales = dispositivos.flatMap((d) =>
  ['TEMP', 'HUM', 'AIRE'].map((variable, i) => {
    const [pmin, amin, amax, pmax] = LIMITES[d.num][variable]
    const area = areas.find((a) => a.num === d.area)
    // En el demo, la temperatura de Moldeo y el aire del Laboratorio siguen al tipo de área; el
    // resto se personalizó a mano (así se ven los dos estados en Mediciones).
    const personalizado = !((d.num === 1 && variable === 'TEMP') || (d.num === 5 && variable === 'AIRE'))
    return {
      num: d.num * 10 + i, dispositivo: d.num, variable, configurado_por: 3,
      peligro_min: pmin.toFixed(2), advertencia_min: amin.toFixed(2),
      advertencia_max: amax.toFixed(2), peligro_max: pmax.toFixed(2),
      activo: true, fecha_actualizacion: hace(9 * DIA),
      personalizado, tipo_area: area?.tipo ?? null,
      tipo_area_nombre: area?.tipo_area_nombre ?? '', puede_volver: true,
    }
  }),
)

const A = (num, disp, variable, nivel, valor, seg, estado, obs) => {
  const umbral = umbrales.find((u) => u.dispositivo === disp && u.variable === variable)
  return {
    num, umbral: umbral.num, dispositivo: disp, dispositivo_nombre: dispositivos.find((d) => d.num === disp).nombre,
    variable, unidad: UNIDAD[variable], lectura_num: 900000 + num, lectura_valor: valor.toFixed(2),
    lectura_fecha_hora: hace(seg + 4), peligro_min: umbral.peligro_min,
    advertencia_min: umbral.advertencia_min, advertencia_max: umbral.advertencia_max,
    peligro_max: umbral.peligro_max, nivel, tipo: 'POR_ENCIMA', estado, fecha_hora: hace(seg),
    atendida_por: estado === 'PENDIENTE' ? null : 3,
    atendida_por_nombre: estado === 'PENDIENTE' ? null : 'Mariana Cruz',
    fecha_atencion: estado === 'PENDIENTE' ? null : hace(seg - 18 * MIN),
    observaciones: obs || '',
  }
}
export const alertas = [
  A(109, 1, 'TEMP', 'ADVERTENCIA', 26.4, 20 * MIN, 'PENDIENTE'),
  A(108, 5, 'HUM', 'PELIGRO', 71.0, 8 * MIN, 'PENDIENTE'),
  A(106, 1, 'AIRE', 'PELIGRO', 1280, 4 * HORA, 'ATENDIDA', 'Se ajustó la extracción de Línea 1.'),
  A(103, 5, 'HUM', 'ADVERTENCIA', 58.6, DIA, 'ATENDIDA', 'Se ajustó el deshumidificador.'),
  A(102, 1, 'HUM', 'ADVERTENCIA', 60.6, DIA + 2 * HORA, 'DESCARTADA', 'Puerta abierta durante la carga.'),
]

// Avisos del sistema (GET /avisos/) de los cuatro tipos; los más viejos ya están leídos.
const V = (num, tipo, nivel, titulo, detalle, ruta, seg, leido = false) => ({
  num, tipo, nivel, titulo, detalle, ruta, fecha_hora: hace(seg), leido,
})
export const avisos = [
  V(9012, 'DISPOSITIVO', 'PELIGRO', 'Núcleo L-07 sin conexión', 'Laboratorio · NC-0417 dejó de enviar lecturas hace 6 min.', '/dispositivos/5', 5 * MIN),
  V(9011, 'NICO', 'ADVERTENCIA', 'Nico AI sin conexión', 'El modelo local no responde; las preguntas quedan en espera.', '/agente', 15 * MIN),
  V(9010, 'REPORTE', 'INFO', 'Reporte listo', 'Moldeo · semana del 9 al 15 de noviembre. Ya puedes descargar el PDF.', '/reportes', 50 * MIN),
  V(9009, 'USUARIO', 'INFO', 'Nuevo usuario dado de alta', 'Paola Herrera Gil entró como Operador en Moldeo.', '/usuarios', 2 * HORA),
  V(9008, 'NICO', 'INFO', 'Nico AI está de vuelta', 'El asistente volvió a responder tras 12 min sin conexión.', '/agente', 3 * HORA, true),
  V(9007, 'DISPOSITIVO', 'INFO', 'Núcleo T-01 reconectado', 'Moldeo · NC-0341 volvió a enviar lecturas.', '/dispositivos/1', 5 * HORA, true),
  V(9006, 'USUARIO', 'ADVERTENCIA', 'Cambio de rol', 'Mariana Cruz León ahora es Supervisor de Moldeo.', '/usuarios', 26 * HORA, true),
  V(9004, 'REPORTE', 'INFO', 'Reporte listo', 'Laboratorio · octubre de 2026.', '/reportes', 2 * DIA + 3 * HORA, true),
]

// Reportes de la app (mismas formas que la API: cifras resumidas, formato, envíos).
export const reportes = [
  {
    num: 101, organizacion: 1, area: 1, areas: [], generado_por: 3, origen: 'MANUAL',
    periodo_inicio: '2026-11-01T07:00:00Z', periodo_fin: '2026-11-20T07:00:00Z',
    formato_nombre: 'Ejecutivo', titulo: 'Ejecutivo · Moldeo · 1–19 nov 2026',
    cifras: {
      lecturas: 8640, alertas: { total: 4 },
      variables: {
        TEMP: { nombre: 'Temperatura', unidad: '°C', muestras: 2880, promedio: 24.6, minimo: 20.8, maximo: 28.4 },
        HUM: { nombre: 'Humedad relativa', unidad: '%HR', muestras: 2880, promedio: 47.9, minimo: 38.2, maximo: 58.1 },
        AIRE: { nombre: 'Calidad del aire', unidad: 'ppm', muestras: 2880, promedio: 710, minimo: 340, maximo: 1280 },
      },
    },
    contenido: 'La temperatura se mantuvo estable y el aire tuvo dos picos en la Línea 1.',
    fecha_generacion: hace(6 * HORA), estado: 'LISTO', archivado: false,
    envios: [
      { num: 1, fecha: hace(5 * HORA), origen: 'MANUAL', enviado_por_nombre: 'Mariana Cruz León', destinatarios: [{ num: 1, nombre: 'Andrés Villalobos Ruiz' }], resultado: 'OK', error: '' },
      { num: 2, fecha: hace(4 * HORA), origen: 'PROGRAMADO', enviado_por_nombre: '', destinatarios: [{ num: 5, nombre: 'Karla Méndez Soto' }], resultado: 'FALLO', error: 'El servidor de correo no respondió.' },
    ],
  },
  {
    num: 100, organizacion: 1, area: 2, areas: [], generado_por: null, origen: 'PROGRAMADO',
    periodo_inicio: '2026-10-01T07:00:00Z', periodo_fin: '2026-10-20T07:00:00Z',
    formato_nombre: 'Cumplimiento', titulo: 'Cumplimiento · Laboratorio · 1–19 oct 2026',
    cifras: {
      lecturas: 6050, alertas: { total: 2 },
      variables: {
        TEMP: { nombre: 'Temperatura', unidad: '°C', muestras: 2016, promedio: 20.3, minimo: 18.4, maximo: 23.2 },
        HUM: { nombre: 'Humedad relativa', unidad: '%HR', muestras: 2016, promedio: 49.6, minimo: 39.0, maximo: 66.1 },
        AIRE: { nombre: 'Calidad del aire', unidad: 'ppm', muestras: 2016, promedio: 390, minimo: 330, maximo: 520 },
      },
    },
    contenido: 'Hubo dos lecturas sobre el máximo de humedad en Sala limpia.',
    fecha_generacion: hace(15 * DIA), estado: 'ENVIADO', archivado: false, envios: [],
  },
  {
    num: 99, organizacion: 1, area: 1, areas: [], generado_por: 3, origen: 'AGENTE',
    periodo_inicio: '2026-11-19T07:00:00Z', periodo_fin: '2026-11-26T07:00:00Z',
    formato_nombre: 'Incidentes', titulo: 'Incidentes · Moldeo · 19–25 nov 2026',
    cifras: {
      lecturas: 2880, alertas: { total: 1 },
      variables: {
        TEMP: { nombre: 'Temperatura', unidad: '°C', muestras: 960, promedio: 24.1, minimo: 21.0, maximo: 26.4 },
        HUM: { nombre: 'Humedad relativa', unidad: '%HR', muestras: 960, promedio: 48.2, minimo: 40.0, maximo: 56.0 },
        AIRE: { nombre: 'Calidad del aire', unidad: 'ppm', muestras: 960, promedio: 760, minimo: 600, maximo: 900 },
      },
    },
    contenido: 'Una alerta de temperatura se atendió el mismo día.',
    fecha_generacion: hace(2 * HORA), estado: 'LISTO', archivado: false,
    envios: [{ num: 3, fecha: hace(90 * MIN), origen: 'NICO', enviado_por_nombre: 'Andrés Villalobos Ruiz', destinatarios: [{ num: 3, nombre: 'Mariana Cruz León' }], resultado: 'OK', error: '' }],
  },
]

// Notificaciones: push al teléfono, una por alerta.
export const notificaciones = alertas.map((a) => ({
  num: 5000 + a.num, alerta: a.num, canal: 'PUSH', estado_envio: 'ENVIADA',
  fecha_envio: new Date(new Date(a.fecha_hora).getTime() + 40000).toISOString(),
}))
