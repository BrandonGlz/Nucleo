// Búsqueda de la ruta real: la barra de direcciones ya no la trae (ver historial.js).
export const busquedaReal = () => window.history.state?.masked?.search ?? window.location.search
