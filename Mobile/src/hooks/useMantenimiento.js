import { useSyncExternalStore } from 'react'
import { escucharMantenimiento, estadoMantenimiento } from '../utils/mantenimiento.mjs'

// { activo, fase, versionObligatoria } del mantenimiento, el mismo para toda la app.
export const useMantenimiento = () => useSyncExternalStore(escucharMantenimiento, estadoMantenimiento, estadoMantenimiento)
