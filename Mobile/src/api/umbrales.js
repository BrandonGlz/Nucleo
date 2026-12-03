// Umbrales
export const UMBRALES = '/umbrales/' // GET ?dispositivo=; POST: ADMIN y SUPER
export const UMBRAL = (num) => `/umbrales/${num}/` // GET, PATCH, DELETE: ADMIN y SUPER
export const UMBRAL_VOLVER_AL_TIPO = (num) => `/umbrales/${num}/volver-al-tipo/` // POST: ADMIN y SUPER
