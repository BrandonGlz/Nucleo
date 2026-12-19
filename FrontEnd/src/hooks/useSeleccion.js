import { useState } from 'react'

// Selección de varias filas de una lista. `visibles` son las filas que se ven (con `num`) y `contexto` un texto
// con los filtros: al cambiar, la selección se limpia. Solo cuenta lo que sigue a la vista: si una fila sale de
// la lista (un dato en vivo la cambia de filtro), deja de estar elegida.
export function useSeleccion(visibles, contexto) {
  const [nums, setNums] = useState([])
  const [anterior, setAnterior] = useState(contexto)
  if (anterior !== contexto) {
    setAnterior(contexto)
    setNums([])
  }
  const marcados = new Set(nums)
  const elegidos = visibles.filter((fila) => marcados.has(fila.num))
  const todos = visibles.length > 0 && elegidos.length === visibles.length
  return {
    elegidos,
    total: elegidos.length,
    todos,
    parcial: elegidos.length > 0 && !todos,
    tiene: (num) => marcados.has(num),
    alternar: (num) =>
      setNums(marcados.has(num) ? nums.filter((n) => n !== num) : [...nums, num]),
    alternarTodos: () => setNums(todos ? [] : visibles.map((fila) => fila.num)),
    quitar: () => setNums([]),
  }
}
