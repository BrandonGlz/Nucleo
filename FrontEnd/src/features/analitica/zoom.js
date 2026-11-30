// Zoom del lienzo de Analítica (vista y editor): cambia el tamaño del lienzo; la letra no se escala.
export const ZOOM_MIN = 0.5
export const ZOOM_MAX = 2
export const ZOOM_PASO = 0.1

export const ajustarZoom = (zoom, delta) =>
  Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round((zoom + delta) * 100) / 100))
