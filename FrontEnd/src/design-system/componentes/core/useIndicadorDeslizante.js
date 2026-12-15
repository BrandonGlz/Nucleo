import React from 'react'

// Indicador que se desliza hasta la opción elegida (Tabs, PeriodFilter, ChipFilter). Mide la posición
// real del botón activo dentro de la caja (offsetLeft/Top y su tamaño) y vuelve a medir al cambiar el
// tamaño de la caja, de sus hijos directos o de cualquier opción, y al cargar las fuentes. La primera vez se coloca sin animar; después cada cambio se
// desliza (la clase «is-deslizando» activa la transición en CSS).
//   activo: selector de la opción elegida; opciones: selector de todas; deps: cuándo volver a medir.

// Posición de `b` dentro de `caja` sumando offsets por la cadena de offsetParent: un ancestro con una
// animación de transform en curso (la entrada de los grupos del menú lateral) pasa a ser el offsetParent
// mientras dura. Si la cadena no llega a la caja, usa el offset directo (comportamiento original).
function posicionEn(b, caja) {
  var x = 0, y = 0, e = b;
  while (e && e !== caja) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; }
  return e === caja ? { x: x, y: y } : { x: b.offsetLeft, y: b.offsetTop };
}

function useIndicadorDeslizante(activo, opciones, deps) {
  var caja = React.useRef(null);
  const [medida, setMedida] = React.useState(null);
  const [deslizar, setDeslizar] = React.useState(false);

  // «salto»: el cambio de medida vino del layout (cargó el logo, apareció la tarjeta del pie, cruzó el umbral
  // de alto) y no de una navegación: la píldora se corrige en el acto, sin deslizar desde el lugar viejo.
  const [salto, setSalto] = React.useState(false);

  React.useLayoutEffect(function () {
    var el = caja.current;
    if (!el) return undefined;
    var ultima = null;
    function medir(porLayout) {
      var b = el.querySelector(activo);
      var m = null;
      if (b) {
        var p = posicionEn(b, el);
        m = { x: p.x, y: p.y, w: b.offsetWidth, h: b.offsetHeight };
      }
      var igual = !!m && !!ultima && ultima.x === m.x && ultima.y === m.y && ultima.w === m.w && ultima.h === m.h;
      if (igual) return;
      ultima = m;
      setSalto(porLayout === true && !!m);
      setMedida(function (prev) {
        if (!m) return null;
        return prev && prev.x === m.x && prev.y === m.y && prev.w === m.w && prev.h === m.h ? prev : m;
      });
    }
    medir(false);
    if (typeof ResizeObserver === 'undefined') return undefined;
    var ro = new ResizeObserver(function () { medir(true); });
    ro.observe(el);
    // También los hijos directos de la caja: si cambia el alto de algo que queda antes de la opción activa
    // (el logo al cargar, un grupo, la tarjeta de alerta del pie) la opción se mueve sin cambiar de tamaño.
    Array.prototype.forEach.call(el.children, function (c) { ro.observe(c); });
    el.querySelectorAll(opciones).forEach(function (b) { ro.observe(b); });
    // Al cargar las fuentes cambia el alto del texto, y con él el de lo que hay antes de la opción activa.
    var vivo = true;
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (vivo) medir(true); });
    return function () { vivo = false; ro.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  React.useEffect(function () {
    if (!medida || deslizar) return undefined;
    var id = requestAnimationFrame(function () { setDeslizar(true); });
    return function () { cancelAnimationFrame(id); };
  }, [medida, deslizar]);

  return { caja: caja, medida: medida, deslizar: deslizar && !salto };
}

// Estilo del indicador: ancho, alto y posición de la opción medida.
function estiloIndicador(m) {
  return { width: m.w, height: m.h, transform: 'translate(' + m.x + 'px, ' + m.y + 'px)' };
}

export { useIndicadorDeslizante, estiloIndicador }
