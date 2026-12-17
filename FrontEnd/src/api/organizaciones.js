// Organizaciones y áreas
export const ORGANIZACIONES = '/organizaciones/' // GET; POST solo ADMINPLAT
export const ORGANIZACION = (num) => `/organizaciones/${num}/` // GET, PATCH
export const ORGANIZACION_LOGO = (num) => `/organizaciones/${num}/logo/` // POST, DELETE: ADMIN
export const ORGANIZACION_PRIMER_ADMINISTRADOR = (num) =>
  `/organizaciones/${num}/primer-administrador/` // POST, solo ADMINPLAT
export const AREAS = '/areas/' // GET; POST: ADMIN
export const AREA = (num) => `/areas/${num}/` // GET, PATCH, DELETE: ADMIN
export const AREA_ALCANCE_TIPO = (num) => `/areas/${num}/alcance-tipo/` // GET ?tipo=: ADMIN
export const AREA_ASIGNAR_DISPOSITIVOS = (num) => `/areas/${num}/asignar-dispositivos/` // POST {dispositivos:[nums]}: ADMIN
// Tipos de área: catálogo global de Núcleo (solo lectura) + tipos propios de la organización.
export const TIPOS_AREA = '/tipos-area/' // GET; POST: ADMIN
export const TIPO_AREA = (num) => `/tipos-area/${num}/` // GET; PATCH, DELETE (archiva): ADMIN
export const TIPO_AREA_DUPLICAR = (num) => `/tipos-area/${num}/duplicar/` // POST: ADMIN
export const TIPO_AREA_ALCANCE = (num) => `/tipos-area/${num}/alcance/` // GET; POST con rangos en borrador: ADMIN y SUPER
