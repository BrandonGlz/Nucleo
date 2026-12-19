// Dispositivos y sensores
export const DISPOSITIVOS = '/dispositivos/' // GET; POST: ADMIN
export const DISPOSITIVO = (num) => `/dispositivos/${num}/` // GET; PATCH del nombre: solo ADMIN; PATCH del intervalo: ADMIN y SUPER; DELETE: ADMIN
export const DISPOSITIVOS_LOTE = '/dispositivos/lote/' // POST {accion: mover_area|encargados, dispositivos, …}: ADMIN
export const DISPOSITIVO_ULTIMAS_LECTURAS = (num) => `/dispositivos/${num}/ultimas-lecturas/` // GET
export const DISPOSITIVO_ULTIMAS_LECTURAS_ALCANCE = '/dispositivos/ultimas-lecturas/' // GET ?dispositivo=
export const SENSORES = '/sensores/' // GET ?dispositivo=; POST: ADMIN y SUPER
export const SENSOR = (num) => `/sensores/${num}/` // GET, PATCH, DELETE: ADMIN y SUPER
