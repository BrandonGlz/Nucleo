import React from 'react'
import { Icon } from '../core/Icon.js'
import { cx, omit, useId } from '../core/nc-lib.js'
import { Field } from './field.js'
const h = React.createElement;
// Campo de texto con etiqueta. Si no recibe `id` genera uno (la etiqueta apunta a él con htmlFor y los
// navegadores dejan de avisar de campos sin id/name). Con type="password" agrega al final el botón
// para mostrar u ocultar la contraseña.
function Input(p) {
  var idPropio = useId();
  var id = p.id || idPropio;
  var esPassword = p.type === 'password';
  var _v = React.useState(false), visible = _v[0], setVisible = _v[1];
  var rest = omit(p, ['label', 'hint', 'error', 'icon', 'suffix', 'className', 'state', 'id', 'type']);
  var textoVer = visible ? 'Ocultar contraseña' : 'Mostrar contraseña';
  return h(Field, {
    label: p.label,
    hint: p.hint,
    error: p.error,
    disabled: p.disabled,
    className: p.className,
    htmlFor: id
  }, h('span', {
    className: cx('nc-input', p.state && 'is-' + p.state, p.error && 'is-error', p.disabled && 'is-disabled')
  }, p.icon ? h(Icon, {
    name: p.icon,
    size: 18
  }) : null, h('input', {
    'aria-invalid': p.error ? true : undefined,
    ...rest,
    id: id,
    type: esPassword && visible ? 'text' : p.type
  }), p.suffix ? h('span', {
    className: 'nc-input__suffix'
  }, p.suffix) : null, esPassword ? h('button', {
    type: 'button',
    className: 'nc-input__ver',
    'aria-label': textoVer,
    title: textoVer,
    'aria-pressed': visible,
    'aria-controls': id,
    disabled: p.disabled,
    // Con el mouse el foco se queda en el campo y el navegador conserva el cursor al cambiar el tipo;
    // con el teclado el foco queda en el botón.
    onMouseDown: function (e) { e.preventDefault(); },
    onClick: function () { setVisible(!visible); }
  }, h(Icon, {
    name: visible ? 'eye-off' : 'eye',
    size: 18
  })) : null));
}

export { Input }
