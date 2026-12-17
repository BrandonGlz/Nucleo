import React from 'react'
const {
  useState,
  useRef,
  useEffect
} = React;
const useId = React.useId || function () {
  const r = React.useRef('nc' + Math.random().toString(36).slice(2, 8));
  return r.current;
};
function cx() {
  var out = [];
  for (var i = 0; i < arguments.length; i++) {
    if (arguments[i]) out.push(arguments[i]);
  }
  return out.join(' ');
}
function omit(o, keys) {
  var r = {};
  for (var k in o) {
    if (keys.indexOf(k) < 0) r[k] = o[k];
  }
  return r;
}
function useControlled(value, initial, onChange) {
  var s = useState(initial);
  var controlled = value !== undefined;
  return [controlled ? value : s[0], function (v) {
    if (!controlled) s[1](v);
    if (onChange) onChange(v);
  }];
}
// ResizeObserver que no reacciona mientras el menú lateral se contrae o expande
// (html[data-menu-animando], lo pone MainLayout): ahí el ancho cambia en cada cuadro y redibujar
// gráficas o lienzos ~20 veces traba la animación. Espera el evento «nucleo:menu-listo» y avisa
// una sola vez (sin entradas: quien lo usa mide el elemento). Con la ventana se queda en vivo.
class ObservadorTamano {
  constructor(alCambiar) {
    var esperando = false;
    var vivo = true;
    var listo = function () {
      esperando = false;
      if (vivo) alCambiar([]);
    };
    this.listo = listo;
    this.cerrar = function () { vivo = false; };
    this.ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(function (e) {
      if (document.documentElement.hasAttribute('data-menu-animando')) {
        if (!esperando) {
          esperando = true;
          window.addEventListener('nucleo:menu-listo', listo, { once: true });
        }
        return;
      }
      alCambiar(e);
    });
  }
  observe(el) {
    if (this.ro) this.ro.observe(el);
  }
  disconnect() {
    this.cerrar();
    if (this.ro) this.ro.disconnect();
    window.removeEventListener('nucleo:menu-listo', this.listo);
  }
}
// Ancho y alto del contenido (sin relleno ni transformaciones), igual que contentRect.
function tamanoContenido(el) {
  var cs = getComputedStyle(el);
  return [
    el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
    el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom),
  ];
}
function useWidth(fallback) {
  var ref = useRef(null);
  var s = useState(fallback);
  useEffect(function () {
    var el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    var ro = new ObservadorTamano(function (e) {
      var w = Math.round(e[0] ? e[0].contentRect.width : tamanoContenido(el)[0]);
      if (w > 0) s[1](w);
    });
    ro.observe(el);
    return function () {
      ro.disconnect();
    };
  }, []);
  return [ref, s[0]];
}
function fmt(v, d) {
  if (typeof v !== 'number') return v;
  return v.toLocaleString('es-MX', {
    minimumFractionDigits: d == null ? 0 : d,
    maximumFractionDigits: d == null ? 1 : d
  });
}
const STATUS = {
  normal: {
    tone: 'success',
    icon: 'circle-check',
    label: 'Normal'
  },
  warning: {
    tone: 'warning',
    icon: 'triangle-alert',
    label: 'Advertencia'
  },
  critical: {
    tone: 'danger',
    icon: 'octagon-alert',
    label: 'Crítico'
  },
  offline: {
    tone: 'offline',
    icon: 'wifi-off',
    label: 'Sin señal'
  }
};
const VARIABLES = {
  temperature: {
    icon: 'thermometer',
    label: 'Temperatura',
    unit: '°C'
  },
  humidity: {
    icon: 'droplets',
    label: 'Humedad',
    unit: '%'
  },
  air: {
    icon: 'wind',
    label: 'Calidad del aire',
    unit: 'AQI'
  },
  devices: {
    icon: 'cpu',
    label: 'Dispositivos activos',
    unit: ''
  }
};
function smoothPath(pts) {
  if (!pts.length) return '';
  var d = 'M' + pts[0][0] + ' ' + pts[0][1];
  for (var i = 1; i < pts.length; i++) {
    var p0 = pts[i - 1],
      p1 = pts[i],
      mxp = (p0[0] + p1[0]) / 2;
    d += ' C' + mxp + ' ' + p0[1] + ' ' + mxp + ' ' + p1[1] + ' ' + p1[0] + ' ' + p1[1];
  }
  return d;
}
function aqiInfo(v, warn, crit) {
  warn = warn || 100;
  crit = crit || 150;
  if (v == null) return {
    status: 'offline',
    label: 'Sin datos'
  };
  if (v > crit) return {
    status: 'critical',
    label: 'Dañina'
  };
  if (v > warn) return {
    status: 'warning',
    label: 'Dañina a sensibles'
  };
  if (v > 50) return {
    status: 'normal',
    label: 'Aceptable'
  };
  return {
    status: 'normal',
    label: 'Buena'
  };
}
const LEVEL = {
  info: {
    tone: 'neutral',
    icon: 'info'
  },
  normal: {
    tone: 'success',
    icon: 'circle-check'
  },
  warning: {
    tone: 'warning',
    icon: 'triangle-alert'
  },
  critical: {
    tone: 'danger',
    icon: 'octagon-alert'
  },
  offline: {
    tone: 'offline',
    icon: 'wifi-off'
  }
};

export { useId, cx, omit, useControlled, useWidth, ObservadorTamano, tamanoContenido, fmt, STATUS, VARIABLES, smoothPath, aqiInfo, LEVEL }
