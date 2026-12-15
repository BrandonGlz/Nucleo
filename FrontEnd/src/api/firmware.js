// Carga de firmware por USB desde la web de la organización (página «Cargar firmware»): solo ADMIN,
// y la configuración (contraseña MQTT nueva) solo de dispositivos de su organización.
// Las rutas de la consola de administración (mismo contenido, todas las organizaciones) están en consola.js.
export const FLASHEO = '/dispositivos/flasheo/' // GET → {version, micropython: [{chip, archivo, direccion, tamano}], archivos, puente_ia}
export const FLASHEO_MICROPYTHON = (chip) => `/dispositivos/flasheo/micropython/${chip}/` // GET → imagen binaria de MicroPython
export const FLASHEO_ARCHIVOS = '/dispositivos/flasheo/archivos/' // GET → {version, archivos: [{ruta, contenido (base64)}]}
// POST {dispositivo, redes: [{ssid, password}], puente} → {codigo_mqtt, secrets, aviso}; 404 si el dispositivo es de otra organización
export const FLASHEO_CONFIGURACION = '/dispositivos/flasheo/configuracion/'
