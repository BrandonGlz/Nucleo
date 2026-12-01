import React from 'react'
import { Icon } from '../core/Icon.js'
import { cx, omit, useId } from '../core/nc-lib.js'
import { Field } from './field.js'
const h = React.createElement;
// Como Input: si no recibe `id` genera uno y la etiqueta apunta a él.
function Select(p) {
  var idPropio = useId();
  var rest = omit(p, ['label', 'hint', 'error', 'options', 'className', 'state', 'icon', 'size', 'id']);
  var id = p.id || idPropio;
  return h(Field, {
    label: p.label,
    hint: p.hint,
    error: p.error,
    disabled: p.disabled,
    className: p.className,
    htmlFor: id
  }, h('span', {
    className: cx('nc-input', 'nc-select', p.size === 'sm' && 'nc-input--sm', p.state && 'is-' + p.state, p.disabled && 'is-disabled')
  }, p.icon ? h(Icon, {
    name: p.icon,
    size: 18
  }) : null, h('select', { ...rest, id: id }, (p.options || []).map(function (o) {
    var v = typeof o === 'string' ? o : o.value;
    return h('option', {
      key: v,
      value: v
    }, typeof o === 'string' ? o : o.label);
  })), h(Icon, {
    name: 'chevron-down',
    size: 18,
    className: 'nc-select__chev'
  })));
}

export { Select }
