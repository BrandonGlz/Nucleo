import { Card, Skeleton } from '../../design-system/componentes/index.js'
import { BarrasAjustables } from '../../components/GraficaAjustable'
import { EstadoError } from '../../components/EstadoError'
import { Pantalla } from '../../components/Pantalla'
import { useDatos } from '../../hooks/useDatos'
import * as nicoApi from '../../services/nico'
import { VIAS } from '../catalogos'
import { BarrasHorizontales } from '../comunes'

const dia = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }).replace('.', '')
// En las barras de la tarjeta angosta «Interpretada por IA» no cabe: se abrevia solo ahí.
const VIA_CORTA = { ENRUTADA: 'Enrutada' }
const via = (codigo) => VIA_CORTA[codigo] ?? VIAS[codigo]?.label ?? codigo
const porcentaje = (n, total) => (total ? Math.round((n / total) * 100) : 0)
// La barra resaltada al abrir: la de más preguntas.
const mayor = (serie) => serie.reduce((m, x, i) => (x.total > serie[m].total ? i : m), 0)

// Panel de la consola: dashboard de uso de Nico (cifras y gráficas).
export default function PanelConsola() {
  const { estado, datos: d, reintentar } = useDatos(nicoApi.resumen, [], { clave: 'consola-panel' })
  const cifras = d
    ? {
        principal: { etiqueta: 'Preguntas a Nico', valor: d.preguntas.toLocaleString('es-MX'), unidad: 'registradas', sub: `${d.no_entendidas} no entendidas por enseñar · ${d.ensenadas ?? 0} enseñadas` },
        cifras: [
          { etiqueta: 'Respuestas en el banco', valor: d.banco, tono: 'verde' },
          { etiqueta: 'Útiles / no útiles', valor: `${d.positivas} / ${d.negativas}` },
          { etiqueta: 'Herramientas apagadas', valor: d.herramientas_inactivas },
          { etiqueta: 'Documento en cada respuesta', valor: d.documentos_activos ? 'Sí' : 'No' },
        ],
      }
    : { principal: { etiqueta: 'Preguntas a Nico', valor: '—', tonoValor: 'apagado' } }

  // Las no entendidas que ya se enseñaron cuentan como atendidas.
  const resueltas = d ? d.preguntas - d.no_entendidas : 0
  return (
    <Pantalla eyebrow="Consola de Nico AI" titulo="Panel" cifras={cifras}>
      {estado === 'error' && <EstadoError reintentar={reintentar} />}
      {estado === 'cargando' && <Skeleton variant="card" />}
      {d && (
        <div className="ui-consola-dash ui-consola-dash--llena">
          <Card className="ui-consola-dash__ancha" title="Preguntas por día" subtitle="Últimos 14 días, sin las precargas del chat.">
            <BarrasAjustables
              data={d.por_dia.map((x, i) => ({ label: i % 2 === 0 ? dia(x.fecha) : '', value: x.total }))}
              decimals={0}
              unit="preg."
              label="Preguntas por día"
              activeIndex={mayor(d.por_dia)}
            />
          </Card>
          <Card title="Cómo se resolvieron" subtitle={`${porcentaje(resueltas, d.preguntas)} % se respondió sin problema.`}>
            <BarrasHorizontales
              filas={d.por_via
                .filter((x) => x.total > 0)
                .sort((a, b) => b.total - a.total)
                .map((x) => ({
                  clave: x.via,
                  etiqueta: via(x.via),
                  valor: x.total,
                  color: VIAS[x.via]?.color,
                  nota: `${porcentaje(x.total, d.preguntas)} %`,
                }))}
            />
          </Card>
          <Card className="ui-consola-dash__ancha" title="Horario de uso" subtitle="Preguntas por hora del día (hora de Tijuana).">
            <BarrasAjustables
              data={d.por_hora.map((x) => ({ label: x.hora % 3 === 0 ? `${x.hora} h` : '', value: x.total }))}
              decimals={0}
              unit="preg."
              label="Preguntas por hora"
              activeIndex={mayor(d.por_hora)}
            />
          </Card>
          <Card title="Tiempo de respuesta" subtitle="Promedio por tipo de petición, de la más lenta a la más rápida.">
            <BarrasHorizontales
              filas={[...d.tiempo_por_via]
                .sort((a, b) => b.segundos - a.segundos)
                .map((x) => ({
                  clave: x.via,
                  etiqueta: via(x.via),
                  valor: x.segundos,
                  texto: `${x.segundos.toLocaleString('es-MX', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`,
                  color: VIAS[x.via]?.color,
                }))}
            />
          </Card>
        </div>
      )}
    </Pantalla>
  )
}
