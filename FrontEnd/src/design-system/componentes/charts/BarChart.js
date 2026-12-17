import React from 'react'
import { cx, fmt, useWidth } from '../core/nc-lib.js'
import { esSeleccion, propsSeleccion } from './comun.js'
const h = React.createElement;
const {
  useEffect,
  useState
} = React;
var medidorTexto = null
// Los SVG no tienen getBBox al construirse. Se mide el texto real con un canvas y la
// misma fuente de los ejes (11 px, `--font-sans`); la medición se repite cuando la
// tipografía termina de cargar para no decidir el recorte con la fuente de respaldo.
function anchoTextoEje(texto, peso) {
  if (typeof document === 'undefined') return texto.length * 6.5
  if (!medidorTexto) medidorTexto = document.createElement('canvas').getContext('2d')
  var fuente = getComputedStyle(document.documentElement).getPropertyValue('--font-sans').trim() || 'sans-serif'
  medidorTexto.font = peso + ' 11px ' + fuente
  return medidorTexto.measureText(texto).width
}

function recortarTextoEje(texto, ancho, peso) {
  if (!texto || ancho <= 0) return ''
  if (anchoTextoEje(texto, peso) <= ancho) return texto
  var izquierda = 0
  var derecha = texto.length
  while (izquierda < derecha) {
    var medio = Math.ceil((izquierda + derecha) / 2)
    var prueba = texto.slice(0, medio).trimEnd() + '…'
    if (anchoTextoEje(prueba, peso) <= ancho) izquierda = medio
    else derecha = medio - 1
  }
  if (izquierda <= 0) return ''
  return texto.slice(0, izquierda).trimEnd() + '…'
}

function BarChartVertical(p) {
  var data = (p.data || []).map(function (d) {
    return { ...d, label: d.label ?? d.etiqueta ?? '', value: Number(d.value ?? d.valor ?? 0) };
  });
  var H = p.height || 200;
  var wr = useWidth(480);
  var W = wr[1];
  // `interactivo={false}` (reportes): la barra resaltada es solo la de `activeIndex`, sin hover
  var interactivo = p.interactivo !== false;
  var inicial = p.activeIndex != null ? p.activeIndex : data.length - 1;
  var act = useState(null);
  var [, setFuenteLista] = useState(0);
  useEffect(function () {
    if (typeof document === 'undefined' || !document.fonts || !document.fonts.ready) return undefined;
    var vivo = true;
    document.fonts.ready.then(function () {
      if (vivo) setFuenteLista(function (v) { return v + 1; });
    });
    return function () { vivo = false; };
  }, []);
  var activa = interactivo && act[0] != null ? act[0] : inicial;
  var meta = p.meta && typeof p.meta === 'object' ? p.meta.valor : p.meta;
  // Sin datos o todo en cero, el máximo sería 0 y las alturas NaN: se usa 1.
  var mx = p.max || Math.max.apply(null, data.map(function (d) {
    return d.value;
  }).concat([meta || 0])) * 1.15 || 1;
  var padT = 28,
    padB = 26;
  var ih = H - padT - padB;
  // `eje` (opcional, informe formal): marcas en 0, la mitad y el tope (`max`) con su texto a la
  // izquierda, como el PDF. Quien lo pide pasa `max` (100 en porcentajes, un tope redondo par en
  // conteos) para que las tres marcas sean enteras. Sin `eje`, todo igual que siempre (padL 0).
  var marcas = p.eje ? [0, mx / 2, mx] : [];
  var textoMarca = function (v) {
    return fmt(v, 0) + (p.unit === '%' ? ' %' : '');
  };
  var padL = marcas.length ? Math.ceil(Math.max.apply(null, marcas.map(function (v) {
    return anchoTextoEje(textoMarca(v), 500);
  }))) + 8 : 0;
  var n = data.length || 1;
  var slot = (W - padL) / n;
  var bw = Math.min(40, slot * 0.56);
  // En tarjetas angostas las etiquetas no caben completas: se recortan con «…» y el nombre
  // completo queda en el <title> del grupo (y en el aria-label de las series seleccionables).
  // El texto va centrado: el ancho disponible es el menor entre la mitad de la distancia a la
  // etiqueta anterior y a la siguiente (×2), para no encimarse hacia ninguno de los dos lados.
  // En las gráficas con etiquetas salteadas (consola admin) una etiqueta puede usar varias ranuras.
  var etiquetas = data.map(function (d) {
    return String(d.label ?? '').trim();
  });
  var siguienteConEtiqueta = function (i) {
    for (var j = i + 1; j < n; j += 1) if (etiquetas[j]) return j;
    return n;
  };
  var anteriorConEtiqueta = function (i) {
    for (var j = i - 1; j >= 0; j -= 1) if (etiquetas[j]) return j;
    return null;
  };
  var th = p.threshold;
  // `meta.etiqueta` (opcional, p. ej. «Meta ≥ 95 %» en el informe formal) reemplaza el texto de la píldora.
  var metaTexto = meta == null ? '' : p.meta && p.meta.etiqueta ? p.meta.etiqueta : 'Meta ' + fmt(meta, p.decimals == null ? 1 : p.decimals) + (p.unit ? ' ' + p.unit : '');
  // En una tarjeta muy angosta (W < 160) «Meta» y el valor van en dos líneas: así la píldora
  // conserva toda la información y deja al menos 6 px con el valor.
  var metaCompacta = meta != null && W < 160;
  var metaLinea2 = meta == null ? '' : fmt(meta, p.decimals == null ? 1 : p.decimals) + (p.unit ? ' ' + p.unit : '');
  var metaAncho = metaCompacta
    ? Math.max(42, Math.min(W - 8, Math.max(4, metaLinea2.length) * 5.8 + 10))
    : Math.max(54, Math.min(W - 8, metaTexto.length * 5.8 + 10));
  var yMeta = padT + ih - (meta == null ? 0 : meta / mx * ih);
  var metaAlto = metaCompacta ? 27 : 15;
  // `meta.arriba` (informe formal): la píldora va en la franja de arriba (padT), fuera del área de
  // las barras, así no tapa sus puntas aunque la meta esté cerca del tope (95 de 100 %).
  var metaArriba = Boolean(p.meta && p.meta.arriba);
  var metaY0 = metaArriba ? (metaCompacta ? 0 : 2) : Math.max(0, yMeta - (metaCompacta ? 30 : 18));
  var datoActivo = data[activa] || null;
  var valorActivo = datoActivo ? fmt(datoActivo.value, p.decimals == null ? 1 : p.decimals) + (p.unit ? ' ' + p.unit : '') : '';
  var centroActivo = activa >= 0 ? padL + activa * slot + slot / 2 : 0;
  var anchoValorActivo = valorActivo.length * 7.5;
  var yActivo = datoActivo ? padT + ih - Math.max(4, datoActivo.value / mx * ih) : 0;
  var metaDerecha = { x0: W - 4 - metaAncho, x1: W - 4, y0: metaY0, y1: metaY0 + metaAlto };
  var chocaActivo = datoActivo && centroActivo + anchoValorActivo / 2 > metaDerecha.x0 && centroActivo - anchoValorActivo / 2 < metaDerecha.x1 && yActivo - 20 < metaDerecha.y1 && yActivo - 4 > metaDerecha.y0;
  var metaIzquierda = meta != null && chocaActivo && anchoValorActivo > bw - 4;
  var metaX = metaIzquierda ? padL + 4 : W - 4 - metaAncho;
  var metaTextoX = metaIzquierda ? padL + 6 : W - 6;
  var metaPill = meta == null ? null : { x0: metaX, x1: metaX + metaAncho, y0: metaY0, y1: metaY0 + metaAlto };
  if (!data.length && p.vacio) {
    return h('div', {
      ref: wr[0],
      className: cx('nc-bars', 'nc-bars--vacia', p.className),
      style: { height: H }
    }, p.vacio);
  }
  return h('div', {
    ref: wr[0],
    className: cx('nc-bars', p.className),
    style: {
      height: H
    }
  }, h('svg', {
    width: W,
    height: H,
    viewBox: '0 0 ' + W + ' ' + H,
    style: {
      width: '100%',
      height: H
    },
    role: 'img',
    'aria-label': p.label || 'Gráfica de barras',
    // Al salir el mouse vuelve a la barra inicial en vez de quedarse en la última tocada
    onMouseLeave: interactivo ? function () {
      act[1](null);
    } : undefined
  }, marcas.length ? h('g', null, marcas.map(function (v) {
    var ym = padT + ih - v / mx * ih;
    return h('g', { key: 'm' + v }, h('line', {
      x1: padL,
      x2: W,
      y1: ym,
      y2: ym,
      className: 'nc-trend__grid'
    }), h('text', {
      x: padL - 6,
      y: ym + 4,
      textAnchor: 'end',
      className: 'nc-trend__axis'
    }, textoMarca(v)));
  })) : null, th != null ? h('g', {
    className: 'nc-trend__threshold'
  }, h('line', {
    x1: padL,
    x2: W,
    y1: padT + ih - th / mx * ih,
    y2: padT + ih - th / mx * ih
  })) : null, meta != null ? h('g', {
    className: 'nc-bars__meta'
  }, h('line', {
    x1: padL,
    x2: W,
    y1: padT + ih - meta / mx * ih,
    y2: padT + ih - meta / mx * ih
  }), h('rect', {
    x: metaX,
    y: metaY0,
    width: metaAncho,
    height: metaAlto,
    rx: 4,
    fill: 'var(--surface)'
  }), metaCompacta ? h('g', null, h('text', {
    key: 'meta1',
    x: metaTextoX,
    y: metaArriba ? 11 : Math.max(11, yMeta - 19),
    textAnchor: metaIzquierda ? 'start' : 'end'
  }, 'Meta'), h('text', {
    key: 'meta2',
    x: metaTextoX,
    y: metaArriba ? 22 : Math.max(22, yMeta - 7),
    textAnchor: metaIzquierda ? 'start' : 'end'
  }, metaLinea2)) : h('text', {
    x: metaTextoX,
    y: metaArriba ? 13 : Math.max(11, yMeta - 6),
    textAnchor: metaIzquierda ? 'start' : 'end'
  }, metaTexto)) : null, data.map(function (d, i) {
    var bh = Math.max(4, d.value / mx * ih);
    var x = padL + i * slot + (slot - bw) / 2;
    var y = padT + ih - bh;
    var on = i === activa || esSeleccion(p.seleccion, d.dimension, d.dimensionValor ?? d.label);
    var valorTexto = fmt(d.value, p.decimals == null ? 1 : p.decimals) + (p.unit ? ' ' + p.unit : '');
    // El valor activo no se toca con la línea ni con la píldora de la meta (ni con el umbral):
    // primero arriba de la barra; si la línea lo cruza, dentro de la barra cuando cabe; si no,
    // encima de la línea y de la píldora. Se mide con la caja aproximada del texto (12 px arriba
    // y 3 abajo del renglón).
    var valorDentro = false;
    var valorY = y - 8;
    if (on) {
      // Ancho aproximado de la fuente de 12 px (7.5 px por carácter). La caja del valor se
      // compara con la píldora y las líneas.
      var anchoValor = valorTexto.length * 7.5;
      var xValor = Math.min(W - anchoValor / 2 - 2, Math.max(padL + anchoValor / 2 + 2, x + bw / 2));
      // Si la píldora queda al lado, deja al menos 6 px; el valor se corre un poco (sigue
      // dentro del viewBox) en vez de rozarla.
      if (metaPill) {
        var centroMin = padL + anchoValor / 2 + 1;
        var centroMax = W - anchoValor / 2 - 1;
        if (metaPill.x0 >= xValor + anchoValor / 2) {
          var huecoDerecha = metaPill.x0 - (xValor + anchoValor / 2);
          if (huecoDerecha < 6) xValor = Math.max(centroMin, xValor - (6 - huecoDerecha));
        } else if (metaPill.x1 <= xValor - anchoValor / 2) {
          var huecoIzquierda = (xValor - anchoValor / 2) - metaPill.x1;
          if (huecoIzquierda < 6) xValor = Math.min(centroMax, xValor + (6 - huecoIzquierda));
        }
      }
      var cajaValor = function (base) {
        return {
          x0: xValor - anchoValor / 2,
          x1: xValor + anchoValor / 2,
          y0: base - 12,
          y1: base + 3
        };
      };
      var separados = function (a, b, hueco) {
        return a.x0 >= b.x1 + hueco || b.x0 >= a.x1 + hueco || a.y0 >= b.y1 + hueco || b.y0 >= a.y1 + hueco;
      };
      var lineas = [];
      if (meta != null) lineas.push(yMeta);
      if (th != null) lineas.push(padT + ih - th / mx * ih);
      var chocaValor = function (base) {
        var c = cajaValor(base);
        if (lineas.some(function (ly) {
          return !separados(c, { x0: 0, x1: W, y0: ly - 0.5, y1: ly + 0.5 }, 1);
        })) return true;
        return Boolean(metaPill && !separados(c, metaPill, 6));
      };
      var arriba = y - 8;
      var dentro = y + 14;
      var cabeDentro = anchoValor <= bw - 4 && bh >= 20;
      if (!chocaValor(arriba)) {
        valorY = arriba;
      } else if (cabeDentro && !chocaValor(dentro)) {
        valorDentro = true;
        valorY = dentro;
      } else {
        var topes = lineas.slice();
        if (metaPill && xValor + anchoValor / 2 > metaPill.x0 && xValor - anchoValor / 2 < metaPill.x1) topes.push(metaPill.y0);
        var tope = topes.length ? Math.min.apply(null, topes) : arriba;
        // 9 px deja 6 px entre el borde inferior del texto (base + 3) y la línea o píldora.
        valorY = Math.max(12, tope - 9);
        // Si no hay espacio sobre la parte superior del SVG, se queda dentro si todavía cabe.
        if (valorY - 12 < 0 && cabeDentro && !chocaValor(dentro)) {
          valorDentro = true;
          valorY = dentro;
        }
      }
    }
    var sel = propsSeleccion(p, d);
    var props = {
      key: i,
      onMouseEnter: interactivo ? function () {
        act[1](i);
      } : undefined
    };
    Object.keys(sel).forEach(function (k) { props[k] = sel[k] });
    if (!props.style) props.style = { cursor: 'default' };
    if (sel.role) props['aria-label'] = d.label + ': ' + fmt(d.value, p.decimals == null ? 1 : p.decimals) + (p.unit ? ' ' + p.unit : '');
    var etiquetaCompleta = etiquetas[i];
    var anterior = anteriorConEtiqueta(i);
    var siguiente = siguienteConEtiqueta(i);
    // Sin etiqueta vecina de un lado no hay con quién encimarse; manda el otro lado. Si no hay
    // ninguna (una sola barra con etiqueta), dispone de todo el ancho.
    var mitad = Math.min(
      anterior == null ? Infinity : (i - anterior) * slot / 2,
      siguiente >= n ? Infinity : (siguiente - i) * slot / 2
    );
    var anchoEtiqueta = (isFinite(mitad) ? mitad * 2 : W - padL) - 4;
    var etiqueta = recortarTextoEje(etiquetaCompleta, anchoEtiqueta, on ? 700 : 500);
    return h('g', props, etiquetaCompleta ? h('title', null, etiquetaCompleta) : null, h('rect', {
      x: padL + i * slot,
      y: 0,
      width: slot,
      height: H,
      fill: 'transparent'
    }), h('rect', {
      x: x,
      y: y,
      width: bw,
      height: bh,
      rx: Math.min(bw / 2, 12),
      className: on ? 'nc-bars__bar is-active' : 'nc-bars__bar',
      // `colorBarra(d, i)` (opcional): color por barra, p. ej. por estado contra la meta en el
      // informe formal (verde / ámbar / rojo, como el PDF y la app). Sin él, los colores del tema.
      style: p.colorBarra ? { fill: p.colorBarra(d, i) } : undefined
    }), on ? h('text', {
      x: xValor,
      y: valorY,
      textAnchor: 'middle',
      className: 'nc-bars__value',
      style: valorDentro ? { fill: 'var(--surface)' } : undefined
    }, valorTexto) : null, etiqueta ? h('text', {
      x: x + bw / 2,
      y: H - 6,
      textAnchor: 'middle',
      className: cx('nc-trend__axis', on && 'is-active')
    }, etiqueta) : null);
  })));
}

// Barras horizontales: cada categoría ocupa un renglón, con su valor a la derecha y la meta como
// línea vertical. Es la forma natural para rankings y nombres largos.
function BarChartHorizontal(p) {
  var data = (p.data || []).map(function (d) {
    return { ...d, label: d.label ?? d.etiqueta ?? '', value: Number(d.value ?? d.valor ?? 0) };
  });
  var H = p.height || 220;
  var wr = useWidth(480);
  var W = wr[1];
  var act = useState(null);
  var interactivo = p.interactivo !== false;
  var meta = p.meta && typeof p.meta === 'object' ? p.meta.valor : p.meta;
  var mx = p.max || Math.max.apply(null, data.map(function (d) { return d.value }).concat([meta || 0])) * 1.12 || 1;
  var padL = p.etiquetaAncho || Math.min(148, Math.max(76, W * 0.28));
  var padR = 58;
  var padT = meta == null ? 10 : 20;
  var padB = 10;
  var iw = Math.max(24, W - padL - padR);
  var ih = Math.max(20, H - padT - padB);
  var n = data.length || 1;
  var fila = ih / n;
  var bh = Math.min(24, fila * 0.56);
  var X = function (v) { return padL + v / mx * iw };
  var metaTexto = meta == null ? '' : 'Meta ' + fmt(meta, p.decimals == null ? 1 : p.decimals) + (p.unit ? ' ' + p.unit : '');
  var metaAncho = Math.max(54, Math.min(W - padL - padR, metaTexto.length * 5.8 + 10));
  var xMeta = meta == null ? 0 : X(meta);
  var xEtiqueta = Math.max(padL, Math.min(W - padR - metaAncho, xMeta - metaAncho / 2));
  if (!data.length && p.vacio) {
    return h('div', {
      ref: wr[0],
      className: cx('nc-bars', 'nc-bars--vacia', p.className),
      style: { height: H }
    }, p.vacio);
  }
  return h('div', {
    ref: wr[0],
    className: cx('nc-bars', 'nc-bars--horizontal', p.className),
    style: { height: H }
  }, h('svg', {
    width: W,
    height: H,
    viewBox: '0 0 ' + W + ' ' + H,
    style: { width: '100%', height: H },
    role: 'img',
    'aria-label': p.label || 'Gráfica de barras',
    onMouseLeave: interactivo ? function () { act[1](null) } : undefined
  }, meta != null ? h('g', { className: 'nc-bars__meta' },
    h('line', { x1: xMeta, x2: xMeta, y1: padT, y2: padT + ih }),
    h('rect', { x: xEtiqueta, y: 0, width: metaAncho, height: 15, rx: 4, fill: 'var(--surface)' }),
    h('text', { x: xEtiqueta + 3, y: 11, textAnchor: 'start' }, metaTexto)) : null,
  data.map(function (d, i) {
    var y = padT + i * fila + (fila - bh) / 2
    var on = i === act[0] || esSeleccion(p.seleccion, d.dimension, d.dimensionValor ?? d.label)
    var sel = propsSeleccion(p, d)
    var props = {
      key: i,
      onMouseEnter: interactivo ? function () { act[1](i) } : undefined
    }
    Object.keys(sel).forEach(function (k) { props[k] = sel[k] })
    if (!props.style) props.style = { cursor: 'default' }
    if (sel.role) props['aria-label'] = d.label + ': ' + fmt(d.value, p.decimals == null ? 1 : p.decimals) + (p.unit ? ' ' + p.unit : '')
    var etiqueta = String(d.label)
    if (etiqueta.length > 24) etiqueta = etiqueta.slice(0, 22) + '…'
    var valor = fmt(d.value, p.decimals == null ? 1 : p.decimals) + (p.unit ? ' ' + p.unit : '')
    return h('g', props,
      h('rect', { x: 0, y: padT + i * fila, width: W, height: fila, fill: 'transparent' }),
      h('text', {
        x: padL - 8,
        y: y + bh / 2 + 4,
        textAnchor: 'end',
        className: 'nc-trend__axis'
      }, etiqueta),
      h('rect', {
        x: padL,
        y: y,
        width: Math.max(2, X(d.value) - padL),
        height: bh,
        rx: Math.min(bh / 2, 12),
        className: on ? 'nc-bars__bar is-active' : 'nc-bars__bar'
      }),
      h('text', {
        x: padL + iw + 6,
        y: y + bh / 2 + 4,
        className: 'nc-bars__value'
      }, valor))
  })));
}

function BarChart(p) {
  return p.orientacion === 'horizontal' ? h(BarChartHorizontal, p) : h(BarChartVertical, p)
}

export { BarChart }
