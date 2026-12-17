// NotificacionesPage se alimenta de AvisosProvider (AvisosContext), que carga alertas,
// notificaciones, avisos y conteo una vez al entrar y mantiene el estado compartido con la campana
// y el menú (paginación de 50, «Cargar más», marcar leídas y tiempo real). No tiene consultas
// propias de useDatos que precargar; cuando la pantalla se abre los datos ya están en memoria.
export function precargar(usuario) {
  return Promise.resolve(usuario?.num ?? null)
}
