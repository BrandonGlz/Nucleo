// Usuarios (ADMIN y SUPER)
export const USUARIOS = '/usuarios/' // GET, POST
export const USUARIOS_LOTE = '/usuarios/lote/' // POST {accion: activar|desactivar|cambiar_area, usuarios, area}: ADMIN
export const USUARIO = (num) => `/usuarios/${num}/` // GET, PATCH, DELETE (la baja la marca Inactiva)
