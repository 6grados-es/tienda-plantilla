// Cabecera, pie y color, iguales en todas las páginas. Lo del negocio sale de config.js.
(function () {
  var T = window.TIENDA;
  var esc = function (t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var euros = function (c) { return (c % 100 ? (c / 100).toFixed(2).replace('.', ',') : String(c / 100)) + ' €'; };
  window.Tienda = { esc: esc, euros: euros };
  document.documentElement.style.setProperty('--color', T.color);
  document.title = document.title.replace('Tienda', T.nombre);
  var cab = document.getElementById('cab'), pie = document.getElementById('pie');
  if (cab) cab.innerHTML = '<a class="marca" href="/">' + esc(T.nombre) + '</a><div id="cab-der"></div>';
  if (pie) pie.innerHTML = '<span>' + esc(T.nombre) + '</span><a href="mailto:' + esc(T.contacto.correo) + '">' + esc(T.contacto.correo) + '</a><span>' + esc(T.contacto.telefono) + '</span>' +
    '<nav><a href="/aviso-legal">Aviso legal</a><a href="/condiciones">Compra, envíos y devoluciones</a><a href="/privacidad">Privacidad</a></nav>';
  // huecos de las páginas: <span data-t="titular.nombre"></span>
  Array.prototype.forEach.call(document.querySelectorAll('[data-t]'), function (el) {
    el.textContent = el.getAttribute('data-t').split('.').reduce(function (o, k) { return o && o[k]; }, T) || '';
  });
})();
