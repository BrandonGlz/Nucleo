// Apariencia de las tarjetas y del lienzo (mismas claves y valores que APARIENCIA_TARJETA /
// APARIENCIA_LIENZO en BackEnd/apps/analitica/catalogo.py). El primer valor de cada lista es el de
// por omisión y no se guarda.
export const APARIENCIA_TARJETA = [
  { clave: 'titulo', etiqueta: 'Título', valores: [['visible', 'Visible'], ['oculto', 'Oculto']] },
  { clave: 'letra_titulo', etiqueta: 'Tamaño del título', valores: [['normal', 'Normal'], ['chica', 'Chico'], ['grande', 'Grande']] },
  { clave: 'alinear', etiqueta: 'Alinear título', valores: [['izquierda', 'Izquierda'], ['centro', 'Centro']] },
  { clave: 'borde', etiqueta: 'Borde', valores: [['normal', 'Normal'], ['sin', 'Sin borde'], ['fino', 'Fino'], ['grueso', 'Grueso']] },
  { clave: 'esquinas', etiqueta: 'Esquinas', valores: [['suaves', 'Suaves'], ['rectas', 'Rectas'], ['redondas', 'Redondas']] },
  { clave: 'sombra', etiqueta: 'Sombra', valores: [['suave', 'Suave'], ['sin', 'Sin sombra'], ['marcada', 'Marcada']] },
]

export const APARIENCIA_LIENZO = [
  { clave: 'formato', etiqueta: 'Proporción', valores: [['auto', 'Ajustar a la pantalla'], ['16:9', 'Panorámica 16:9'], ['4:3', 'Clásica 4:3'], ['a4', 'Hoja A4 horizontal'], ['cuadrado', 'Cuadrada']] },
  { clave: 'fondo', etiqueta: 'Fondo', valores: [['blanco', 'Liso'], ['cuadricula', 'Cuadrícula'], ['puntos', 'Puntos'], ['renglones', 'Renglones']] },
  { clave: 'cuadro', etiqueta: 'Tamaño de la cuadrícula', valores: [['normal', 'Normal (1 celda)'], ['fina', 'Fina (½ celda)'], ['amplia', 'Amplia (2 celdas)']] },
  { clave: 'separacion', etiqueta: 'Separación entre tarjetas', valores: [['normal', 'Normal'], ['compacta', 'Compacta'], ['amplia', 'Amplia']] },
]

export const valorDe = (lista, apariencia, clave) =>
  apariencia?.[clave] ?? lista.find((o) => o.clave === clave).valores[0][0]

export const etiquetaDe = (lista, apariencia, clave) => {
  const opcion = lista.find((o) => o.clave === clave)
  const valor = valorDe(lista, apariencia, clave)
  return opcion.valores.find(([v]) => v === valor)?.[1] || valor
}

// Cambia una clave; el valor por omisión se borra para no guardarlo.
export function conCambio(lista, apariencia, clave, valor) {
  const nueva = { ...(apariencia || {}) }
  const porOmision = lista.find((o) => o.clave === clave)?.valores[0][0]
  if (valor == null || valor === porOmision) delete nueva[clave]
  else nueva[clave] = valor
  return Object.keys(nueva).length ? nueva : undefined
}

// Proporción ancho/alto del lienzo según su formato; null = se ajusta al espacio (entre 1.25 y 2.4).
const RAZONES = { '16:9': 16 / 9, '4:3': 4 / 3, a4: Math.SQRT2, cuadrado: 1 }
export const razonDe = (lienzo) => RAZONES[lienzo?.formato] || null

// Margen al borde y separación entre tarjetas (px). Lienzo.jsx los usa para medir las celdas.
const ESPACIOS = { compacta: { margen: 10, gap: 8 }, normal: { margen: 16, gap: 12 }, amplia: { margen: 24, gap: 18 } }
export const espaciosDe = (lienzo) => ESPACIOS[lienzo?.separacion] || ESPACIOS.normal

// Cuánto avanza una tarjeta al moverla o redimensionarla, en celdas: el mismo cuadro del fondo
// (fina = media celda, normal = una, amplia = dos), para que la edición respete la cuadrícula.
export const AJUSTE_CUADRO = { fina: 0.5, normal: 1, amplia: 2 }
