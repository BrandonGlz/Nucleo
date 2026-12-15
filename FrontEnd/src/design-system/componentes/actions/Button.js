import React from 'react'
import { Icon } from '../core/Icon.js'
import { cx, omit } from '../core/nc-lib.js'
const h = React.createElement;
// `loading`: estado «cargando». El botón conserva su ancho (el contenido sigue en el flujo, solo se oculta) y muestra un
// spinner pequeño centrado; no se deshabilita (conserva su color), pero ignora los clics y se anuncia con aria-busy.
function Button(p) {
  var rest = omit(p, ['variant', 'size', 'icon', 'iconRight', 'className', 'children', 'state', 'block', 'loading']);
  var alClic = p.loading ? function (e) {
    e.preventDefault();
  } : p.onClick;
  return h('button', Object.assign({
    type: 'button'
  }, rest, {
    onClick: alClic,
    'aria-busy': p.loading ? true : rest['aria-busy'],
    'aria-disabled': p.loading ? true : rest['aria-disabled'],
    className: cx('nc-btn', 'nc-btn--' + (p.variant || 'primary'), 'nc-btn--' + (p.size || 'md'), p.block && 'nc-btn--block', p.state && 'is-' + p.state, p.loading && 'is-cargando', p.className)
  }), p.icon ? h(Icon, {
    name: p.icon,
    size: p.size === 'sm' ? 16 : 18
  }) : null, p.children ? h('span', null, p.children) : null, p.iconRight ? h(Icon, {
    name: p.iconRight,
    size: p.size === 'sm' ? 16 : 18
  }) : null);
}

export { Button }
