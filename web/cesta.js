// La cesta. Guarda en el navegador qué llevas y pinta la promoción y el envío con las mismas reglas que el servidor,
// que las vuelve a calcular al pagar (api/_cuentas.js): aquí los números son solo para enseñarlos.
(function () {
  var T = window.TIENDA, U = window.Tienda, CLAVE = 'cesta-' + T.id, MAX = 40;
  var porId = {};
  T.productos.forEach(function (p) { porId[p.id] = p; });
  var cent = function (e) { return Math.round(e * 100); };
  var $ = function (s) { return document.querySelector(s); };
  function lee() {
    var o = {}, limpia = {};
    try { o = JSON.parse(localStorage.getItem(CLAVE) || '{}') || {}; } catch (_) {}
    Object.keys(o).forEach(function (r) { var q = Math.floor(Number(o[r])); if (porId.hasOwnProperty(r) && q >= 1) limpia[r] = Math.min(q, MAX); });
    return limpia;
  }
  var cesta = lee(), cp = '';
  var guarda = function () { try { localStorage.setItem(CLAVE, JSON.stringify(cesta)); } catch (_) {} };
  var total = function () { return Object.keys(cesta).reduce(function (n, r) { return n + cesta[r]; }, 0); };
  var malCP = function () {
    if (!/^(0[1-9]|[1-4]\d|5[0-2])\d{3}$/.test(cp)) return 'cp';
    return T.envio.fuera.indexOf(cp.slice(0, 2)) >= 0 ? 'zona' : null;
  };
  function cuenta() {
    var u = [];
    Object.keys(cesta).forEach(function (r) { for (var i = 0; i < cesta[r]; i++) u.push(cent(porId[r].precio)); });
    u.sort(function (a, b) { return a - b; });
    var P = T.promo, gratis = P && P.lleva > P.paga && P.paga > 0 ? Math.floor(u.length / P.lleva) * (P.lleva - P.paga) : 0;
    var suma = function (l) { return l.reduce(function (a, b) { return a + b; }, 0); };
    var subtotal = suma(u), descuento = suma(u.slice(0, gratis));
    var z = T.envio.tarifas.filter(function (x) { return x.cp === cp.slice(0, 2); })[0];
    var tarifa = cent(malCP() ? Math.min.apply(null, T.envio.tarifas.map(function (t) { return t.euros; }).concat(T.envio.resto)) : z ? z.euros : T.envio.resto);
    var desde = cent(T.envio.gratisDesde || 0);
    var envio = desde && subtotal - descuento >= desde ? 0 : tarifa;
    return { n: u.length, gratis: gratis, subtotal: subtotal, descuento: descuento, envio: envio, desde: !!envio && !!malCP(), total: subtotal - descuento + envio };
  }

  function franja(t) {
    var p = document.createElement('p');
    p.className = 'franja'; p.setAttribute('role', 'note'); p.textContent = t;
    document.body.insertBefore(p, document.body.firstChild);
  }

  function enciende(modo) {
    if (T.productos.length) $('#productos').innerHTML = T.productos.map(function (p) {
      return '<li class="producto"><img src="/' + U.esc(p.foto) + '" alt="' + U.esc(p.nombre) + '" width="600" height="600"><div><h2>' + U.esc(p.nombre) + '</h2><p>' + U.esc(p.detalle) + '</p><b>' + U.euros(cent(p.precio)) + '</b>' +
        (modo ? '<button class="btn" data-pon="' + U.esc(p.id) + '">Añadir</button>' : '') + '</div></li>';
    }).join('');
    if (!modo) return;
    if (modo === 'ficticio') franja('Pago de mentira: no se cobra nada.');
    if (modo === 'prueba') franja('Modo prueba: no se cobra. Tarjeta 4242 4242 4242 4242, fecha futura y cualquier CVC.');
    if (modo === 'oculta') franja('Cesta oculta: solo la ves tú y COBRA DE VERDAD.');
    var boton = document.createElement('button');
    boton.className = 'btn linea'; boton.id = 'abre-cesta';
    $('#cab-der').appendChild(boton);
    var fondo = document.createElement('div'); fondo.className = 'cesta-fondo'; fondo.hidden = true;
    var panel = document.createElement('aside'); panel.className = 'cesta'; panel.hidden = true;
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Tu cesta'); panel.tabIndex = -1;
    panel.innerHTML = '<header><h2>Tu cesta</h2><button class="x" data-cierra aria-label="Cerrar">×</button></header><p class="promo" id="promo"></p><ul id="lista"></ul>' +
      '<div id="pagar-caja"><label for="cp">Código postal</label><input id="cp" inputmode="numeric" maxlength="5" autocomplete="postal-code"><dl id="cuenta"></dl>' +
      '<p class="error" id="error" role="alert"></p><button class="btn" id="pagar" style="width:100%">Pagar</button>' +
      '<p class="nota">Al pagar aceptas las <a href="/condiciones">condiciones de compra</a>. ' + U.esc(T.devoluciones.corto) + '</p></div>';
    document.body.appendChild(fondo); document.body.appendChild(panel);
    var abre = function () { panel.hidden = fondo.hidden = false; pinta(); panel.focus(); };
    var cierra = function () { panel.hidden = fondo.hidden = true; };

    function pinta() {
      var c = cuenta(), P = T.promo;
      boton.textContent = 'Cesta (' + c.n + ')';
      var falta = P ? (P.lleva - c.n % P.lleva) % P.lleva : 0;
      $('#promo').hidden = !P;
      if (P) $('#promo').textContent = c.gratis && !falta ? '¡Genial! ' + c.gratis + ' te sale gratis.' : c.n ? 'Añade ' + (falta || P.lleva) + ' más y te llevas uno gratis.' : 'Llévate ' + P.lleva + ' y paga ' + P.paga + '.';
      $('#lista').innerHTML = Object.keys(cesta).map(function (r) {
        var p = porId[r];
        return '<li><img src="/' + U.esc(p.foto) + '" alt=""><div><b>' + U.esc(p.nombre) + '</b><br>' + U.euros(cent(p.precio)) + '</div><div class="cant"><button data-menos="' + U.esc(r) + '" aria-label="Quitar uno">−</button><span>' + cesta[r] +
          '</span><button data-pon="' + U.esc(r) + '" aria-label="Añadir uno">+</button></div></li>';
      }).join('') || '<li>Todavía no has elegido nada.</li>';
      pintaCuenta();
    }
    function pintaCuenta() {
      var c = cuenta(), d = c.desde ? 'desde ' : '';
      $('#pagar-caja').hidden = !c.n;
      $('#cuenta').innerHTML = '<div><dt>Productos</dt><dd>' + U.euros(c.subtotal) + '</dd></div>' + (c.descuento ? '<div><dt>Promoción</dt><dd>−' + U.euros(c.descuento) + '</dd></div>' : '') +
        '<div><dt>Envío</dt><dd>' + (c.envio ? d + U.euros(c.envio) : 'Gratis') + '</dd></div><div class="total"><dt>Total</dt><dd>' + d + U.euros(c.total) + '</dd></div>';
      $('#pagar').textContent = c.desde ? 'Pagar' : 'Pagar ' + U.euros(c.total);
    }
    function pon(r, n) {
      if (!porId[r] || total() + n > MAX) return;
      cesta[r] = (cesta[r] || 0) + n;
      if (cesta[r] < 1) delete cesta[r];
      guarda(); pinta();
    }
    function avisa(que) {
      $('#error').textContent = que === 'cp' ? 'Escribe tu código postal, con sus cinco cifras.' : que === 'zona' ? T.envio.frase + ' ' + T.envio.detalle + ' Escríbenos a ' + T.contacto.correo + '.' : 'No hemos podido abrir el pago. Prueba otra vez o escríbenos.';
    }
    boton.addEventListener('click', abre);
    fondo.addEventListener('click', cierra);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') cierra(); });
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-pon],[data-menos],[data-cierra]');
      if (!b) return;
      if (b.hasAttribute('data-cierra')) return cierra();
      if (b.dataset.menos) return pon(b.dataset.menos, -1);
      pon(b.dataset.pon, 1);
      if (!panel.contains(b)) abre();
    });
    $('#cp').addEventListener('input', function () {
      this.value = this.value.replace(/\D/g, ''); cp = this.value;
      $('#error').textContent = '';
      if (malCP() === 'zona') avisa('zona');
      pintaCuenta();
    });
    $('#pagar').addEventListener('click', function () {
      var b = this, mal = malCP();
      if (mal) { avisa(mal); return $('#cp').focus(); }
      b.disabled = true; $('#error').textContent = '';
      var items = Object.keys(cesta).map(function (r) { return { r: r, q: cesta[r] }; });
      try { sessionStorage.setItem(CLAVE + '-cp', cp); } catch (_) {}
      fetch('/api/pagar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: items, cp: cp }) })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error); return j; }); })
        .then(function (j) {
          if (!(/^https:\/\/checkout\.stripe\.com\//.test(j.url || '') || (modo === 'ficticio' && j.url === '/pago-ficticio'))) throw new Error('url');
          location.href = j.url;
        })
        .catch(function (e) { b.disabled = false; avisa(e.message); });
    });
    window.addEventListener('pageshow', function () { $('#pagar').disabled = false; });
    pinta();
    if (/[?&]cesta=abrir/.test(location.search) && total()) abre();
  }

  var busca = new URLSearchParams(location.search), PRUEBA = CLAVE + '-prueba';
  try { if (busca.get('cesta') === 'prueba') localStorage.setItem(PRUEBA, '1'); } catch (_) {}
  var quiere = false; try { quiere = localStorage.getItem(PRUEBA) === '1'; } catch (_) {}
  fetch('/api/pagar', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
    var m = j && j.cesta;
    // con la clave real sin abrir, la cesta solo sale a quien entra con ?cesta=prueba
    enciende(m === 'oculta' && !quiere ? false : m);
  }).catch(function () { enciende(false); });
})();
