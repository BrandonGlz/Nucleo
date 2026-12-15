// Páginas /privacidad y /soporte: tema claro/oscuro y año del pie. Sin dependencias; la portada usa landing.js.
const raiz = document.documentElement
const temaBtn = document.getElementById('temaBtn')

function aplicarTema (tema, guardar) {
  raiz.dataset.tema = tema
  if (guardar) { try { localStorage.setItem('tema', tema) } catch { /* sin almacenamiento */ } }
  const meta = document.getElementById('colorTema')
  if (meta) meta.content = tema === 'claro' ? '#EAECE6' : '#0E0F0F'
  if (temaBtn) temaBtn.setAttribute('aria-label', tema === 'claro' ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro')
}
aplicarTema(raiz.dataset.tema === 'claro' ? 'claro' : 'oscuro', false)

temaBtn?.addEventListener('click', () => {
  raiz.classList.add('cambiando-tema')
  aplicarTema(raiz.dataset.tema === 'claro' ? 'oscuro' : 'claro', true)
  setTimeout(() => raiz.classList.remove('cambiando-tema'), 450)
})
window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', (e) => {
  let guardado = null
  try { guardado = localStorage.getItem('tema') } catch { /* sin almacenamiento */ }
  if (!guardado) aplicarTema(e.matches ? 'claro' : 'oscuro', false)
})

document.getElementById('anio').textContent = new Date().getFullYear()
