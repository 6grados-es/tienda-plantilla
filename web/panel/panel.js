// El panel (/panel): pedidos, clientes y productos, pensado para el móvil.
// Se entra con Google (Supabase Auth); en tu ordenador, sin entrar. Los datos y las acciones van por /api/panel, que
// comprueba el permiso en el servidor.
(function () {
  'use strict';
  const app = document.getElementById('app');
  const T = window.TIENDA, CAT = {};
  for (const p of T.productos) CAT[p.id] = p;
  document.documentElement.style.setProperty('--mag', T.color);
  document.title = 'Panel · ' + T.nombre;

  const E = { modo: null, datos: null, local: false, sb: null, token: null, vista: 'hoy', filtro: 'enviar', busca: '' };

  // ——— utilidades ———
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const EUR = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
  const eur = (n) => EUR.format(Number(n) || 0);
  const DIA = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' });
  const dia = (d) => DIA.format(new Date(d));
  const hoy = () => dia(Date.now());
  const haceDias = (n) => dia(Date.now() - n * 86400000);
  const FECHA = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const fecha = (d) => (d ? FECHA.format(new Date(d)) : '');
  const LARGA = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long' });
  function hace(d) {
    const m = Math.round((Date.now() - new Date(d)) / 60000);
    if (m < 60) return 'hace ' + Math.max(m, 1) + ' min';
    if (m < 1440) return 'hace ' + Math.round(m / 60) + ' h';
    const n = Math.round(m / 1440);
    return n === 1 ? 'ayer' : 'hace ' + n + ' días';
  }
  const neto = (p) => Number(p.total) - Number(p.devuelto || 0);
  const uds = (p) => (p.lineas || []).reduce((t, l) => t + Number(l.cantidad), 0);
  const cuantos = (p) => uds(p) + (uds(p) === 1 ? ' artículo' : ' artículos');
  const nombreP = (ref) => (CAT[ref] ? CAT[ref].nombre : ref);
  const imagen = (ref) => (CAT[ref] ? '<img class="foto" src="/' + esc(CAT[ref].foto) + '" alt="">' : '<span class="foto"></span>');
  const telefono = (t) => String(t || '').replace(/[^\d]/g, '').replace(/^(?=[6789]\d{8}$)/, '34');
  const wa = (t, texto) => 'https://wa.me/' + telefono(t) + (texto ? '?text=' + encodeURIComponent(texto) : '');
  const nombrePila = (n) => String(n || '').trim().split(/\s+/)[0] || '';
  function estadoDe(p) {
    if (p.estado === 'devuelto') return ['devuelto', 'Devuelto'];
    if (Number(p.devuelto) > 0) return ['parte', 'Devuelto en parte'];
    if (p.estado === 'enviado' || p.estado === 'entregado') return ['enviado', 'Enviado'];
    if (p.estado === 'pagado') return ['pagado', 'Por enviar'];
    return ['parte', p.estado];
  }
  const chip = (p) => { const [c, t] = estadoDe(p); return '<span class="estado ' + c + '">' + t + '</span>'; };

  // iconos de línea (trazo 1,7, sin relleno)
  const I = {
    hoy: '<path d="M3 10.5 12 4l9 6.5"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-5h4v5"/>',
    pedidos: '<path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9"/>',
    clientes: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.3-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.8a3.3 3.3 0 0 1 0 6.4M18 14.8c2 .7 3.2 2.4 3.5 5.2"/>',
    productos: '<path d="M9.5 3h5v3h-5z"/><path d="M8 6h8l1.5 3v10.5a1.5 1.5 0 0 1-1.5 1.5H8a1.5 1.5 0 0 1-1.5-1.5V9z"/><path d="M6.5 12h11"/>',
    atras: '<path d="M15 5 8 12l7 7"/>',
    flecha: '<path d="m9 5 7 7-7 7"/>',
    camion: '<path d="M2.5 6h11v10h-11z"/><path d="M13.5 9.5h4l3 3.5V16h-7"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
    devolver: '<path d="M4 9h11a5 5 0 0 1 0 10H8"/><path d="m8 5-4 4 4 4"/>',
    papel: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
    chat: '<path d="M4 19.5 5.3 15A8 8 0 1 1 9 18.7z"/>',
    tel: '<path d="M5 3.5h3.5l1.5 4.5-2.2 1.4a12 12 0 0 0 5.8 5.8l1.4-2.2 4.5 1.5V18a2.5 2.5 0 0 1-2.7 2.5A16.5 16.5 0 0 1 2.5 6.2 2.5 2.5 0 0 1 5 3.5z"/>',
    correo: '<path d="M3 5.5h18v13H3z"/><path d="m3.5 6 8.5 7 8.5-7"/>',
    alerta: '<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.2v.1"/>',
    salir: '<path d="M14 4h5v16h-5"/><path d="M10 8l-4 4 4 4M6 12h10"/>',
    ok: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  };
  const ico = (n) => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + I[n] + '</svg>';

  let avisoT;
  function aviso(t) {
    let a = document.querySelector('.aviso');
    if (!a) { a = document.createElement('div'); a.className = 'aviso'; a.setAttribute('role', 'status'); document.body.appendChild(a); }
    a.textContent = t; a.hidden = false;
    clearTimeout(avisoT); avisoT = setTimeout(() => { a.hidden = true; }, 3200);
  }

  // ——— servidor ———
  async function api(metodo, cuerpo) {
    const r = await fetch('/api/panel', {
      method: metodo,
      headers: Object.assign({ Authorization: 'Bearer ' + E.token }, cuerpo ? { 'Content-Type': 'application/json' } : {}),
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
    let j = {};
    try { j = await r.json(); } catch (_) {}
    if (r.status === 401) { sinAcceso(); throw new Error('sin-permiso'); }
    if (!r.ok) throw Object.assign(new Error(j.error || 'error'), { datos: j, codigo: r.status });
    return j;
  }

  async function arranca() {
    app.innerHTML = '<div class="cargando">Cargando…</div>';
    let est = null;
    try { const r = await fetch('/api/panel?estado', { cache: 'no-store' }); if (r.ok) est = await r.json(); } catch (_) {}
    if (!est || !est.conectado) { app.innerHTML = '<div class="entrada"><div><h1>Falta la base de datos</h1><p>Mira INSTALAR.md, paso 2.</p></div></div>'; return; }
    E.est = est;
    E.local = !!est.local;
    if (E.local) return recarga();
    if (est.google && window.supabase) E.sb = window.supabase.createClient(est.google.url, est.google.clave, { auth: { flowType: 'pkce' } });
    if (!E.sb) return pintaEntrada();
    const { data } = await E.sb.auth.getSession();
    if (location.search) history.replaceState(null, '', location.pathname + location.hash);
    if (!data || !data.session) return pintaEntrada();
    E.token = data.session.access_token;
    E.correo = (data.session.user && data.session.user.email) || '';
    E.sb.auth.onAuthStateChange((_, s) => { if (s) E.token = s.access_token; });
    await recarga();
  }

  async function recarga() {
    try {
      const j = await api('GET');
      E.modo = j.modo; E.datos = j.datos;
      irA(location.hash);
    } catch (e) {
      if (e.message === 'sin-permiso') return;
      app.innerHTML = '<div class="entrada"><div><h1>No se pudo cargar</h1><p>' +
        (e.codigo === 503 ? 'El panel aún no está conectado a la base de la tienda.' : 'Revisa la conexión y vuelve a intentarlo.') +
        '</p><button class="btn principal" id="otra">Volver a intentarlo</button></div></div>';
      document.getElementById('otra').onclick = recarga;
    }
  }

  function pintaEntrada(mensaje) {
    const est = E.est || {};
    const google = !!(E.sb && est.google);
    const texto = mensaje || (google ? 'Entra con tu cuenta de Google.' : 'Falta configurar la entrada con Google.');
    app.innerHTML = '<div class="entrada"><div><h1>Panel de la tienda</h1>' +
      '<p class="' + (mensaje ? 'error' : '') + '">' + esc(texto) + '</p>' +
      (google ? '<button class="btn principal" id="entrar">Entrar con Google</button>' : '') + '</div></div>';
    const g = document.getElementById('entrar');
    if (g) g.onclick = async () => {
      await E.sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + '/panel', queryParams: { prompt: 'select_account' } } });
    };
  }

  // entró con Google, pero su correo no está en la lista de quien puede entrar
  function sinAcceso() {
    if (!E.sb) return salir();
    app.innerHTML = '<div class="entrada"><div><h1>No tienes acceso</h1>' +
      '<p>' + (E.correo ? 'La cuenta <b>' + esc(E.correo) + '</b> no' : 'Esta cuenta no') + ' está en la lista de quien puede entrar al panel.</p>' +
      '<button class="btn principal" id="fuera">Salir</button></div></div>';
    document.getElementById('fuera').onclick = () => salir();
  }
  document.addEventListener('click', (ev) => { if (ev.target.closest('[data-salir]')) salir(); });

  async function salir(mensaje) {
    if (E.sb) await E.sb.auth.signOut({ scope: 'local' });
    E.token = null; E.correo = ''; E.datos = null;
    pintaEntrada(mensaje);
  }

  // ——— rutas ———
  function irA(h) {
    const m = String(h || '').replace(/^#/, '').split('/');
    E.vista = ['hoy', 'pedidos', 'pedido', 'clientes', 'productos'].includes(m[0]) ? m[0] : 'hoy';
    E.id = m[1] ? (/^\d+$/.test(m[1]) ? Number(m[1]) : m[1]) : null;
    pinta();
  }
  window.addEventListener('hashchange', () => { if (E.datos) { irA(location.hash); window.scrollTo(0, 0); } });

  function franja() {
    let h = E.local ? '<div class="franja demo"><b>Ensayo en tu ordenador.</b> Se entra sin Google solo aquí.</div>' : '';
    if (E.modo === 'prueba' || E.modo === 'ficticio') h += '<div class="franja"><b>Modo prueba.</b> Solo pedidos de prueba: no se ha cobrado nada.</div>';
    if (E.modo === 'oculta') h += '<div class="franja"><b>Cesta oculta.</b> Cobra de verdad, pero solo la ve quien entra con el enlace de prueba.</div>';
    if (!E.modo) h += '<div class="franja"><b>Tienda apagada.</b> Se ven los pedidos, pero no se puede marcar ni devolver.</div>';
    return h;
  }
  function cab(titulo, extra, atras) {
    return '<header class="cab">' + (atras ? '<button class="atras" aria-label="Volver" onclick="history.length > 1 ? history.back() : (location.hash = \'#pedidos\')">' + ico('atras') + '</button>' : '') +
      '<h1>' + esc(titulo) + '</h1>' + (extra || '') +
      (atras || E.local ? '' : '<button class="salir" data-salir aria-label="Salir del panel">' + ico('salir') + '<span>Salir</span></button>') + '</header>' + franja();
  }
  function barra() {
    const t = [['hoy', 'Hoy'], ['pedidos', 'Pedidos'], ['clientes', 'Clientes'], ['productos', 'Productos']];
    const v = E.vista === 'pedido' ? 'pedidos' : E.vista;
    return '<nav class="pestanas" aria-label="Secciones"><div>' + t.map(([k, n]) => '<a href="#' + k + '"' + (v === k ? ' aria-current="page"' : '') + '>' + ico(k) + n + '</a>').join('') + '</div></nav>';
  }
  function pinta() {
    const v = { hoy: vHoy, pedidos: vPedidos, pedido: vPedido, clientes: vClientes, productos: vProductos }[E.vista];
    app.innerHTML = v() + barra();
    enlaza();
  }

  const filaPedido = (p, sub) => '<a class="fila" href="#pedido/' + p.id + '"><span class="ico ' + (p.estado === 'pagado' ? 'mag' : '') + '">' + ico('pedidos') + '</span>' +
    '<span class="txt"><span class="t">' + esc(p.nombre || 'Sin nombre') + '</span><span class="s">#' + esc(p.numero || p.id) + ' · ' + cuantos(p) + ' · ' + esc(sub || hace(p.creado)) + '</span></span>' +
    '<span class="der">' + eur(p.total) + '<small>' + chip(p) + '</small></span></a>';
  const vacio = (t) => '<div class="vacio">' + esc(t) + '</div>';

  // ——— Hoy ———
  // Cuatro cifras de los últimos 7 días frente a los 7 anteriores y lo que toca hacer, ordenado (como el boceto).
  function vHoy() {
    const P = E.datos.pedidos;
    const suma = (l) => l.reduce((t, p) => t + neto(p), 0);
    const sem = P.filter((p) => dia(p.creado) > haceDias(7)), antes = P.filter((p) => dia(p.creado) > haceDias(14) && dia(p.creado) <= haceDias(7));
    const pct = (a, b) => (b ? Math.round((a / b - 1) * 100) : null);
    const delta = (d, txt) => d === null ? '<div class="d">' + txt + '</div>' : '<div class="d ' + (d > 0 ? 'sube' : d < 0 ? 'baja' : '') + '">' + (d > 0 ? '+' : '') + d + ' % · ' + txt + '</div>';
    const ticket = (l) => (l.length ? suma(l) / l.length : 0);
    const rep = sem.filter((p) => p.repite).length;
    const porEnviar = P.filter((p) => p.estado === 'pagado').sort((a, b) => new Date(a.creado) - new Date(b.creado));
    const sinAlbaran = P.filter((p) => p.albaran_error && !p.albaran_enviado);
    const bajo = Object.entries(E.datos.stock || {}).filter(([, u]) => u <= 2);
    const toca = (href, icono, clase, t, s) => '<a class="fila" href="' + href + '"><span class="ico ' + clase + '">' + ico(icono) + '</span><span class="txt"><span class="t">' + esc(t) + '</span><span class="s">' + esc(s) + '</span></span><span class="flecha">' + ico('flecha') + '</span></a>';
    let filas = '';
    if (porEnviar.length) filas += toca('#pedidos', 'pedidos', 'mag', porEnviar.length + (porEnviar.length === 1 ? ' pedido por enviar' : ' pedidos por enviar'), 'el más antiguo, ' + hace(porEnviar[0].creado));
    for (const p of porEnviar.filter((x) => (x.avisos || []).length)) filas += toca('#pedido/' + p.id, 'alerta', 'av', 'Mira esto antes de enviarlo', '#' + p.numero + ' · ' + p.nombre);
    for (const p of sinAlbaran) filas += toca('#pedido/' + p.id, 'alerta', 'av', 'Albarán sin enviar', '#' + p.numero + ' · ' + p.nombre);
    if (bajo.length) filas += toca('#productos', 'productos', 'av', bajo.length + (bajo.length === 1 ? ' producto casi agotado' : ' productos casi agotados'), bajo.slice(0, 4).map(([r]) => nombreP(r)).join(' · '));
    let h2 = '<section class="seccion"><div class="cifras">' +
      '<div class="cifra"><div class="q">Ventas semana</div><div class="n">' + eur(suma(sem)) + '</div>' + delta(pct(suma(sem), suma(antes)), 'la anterior ' + eur(suma(antes))) + '</div>' +
      '<div class="cifra"><div class="q">Pedidos</div><div class="n">' + sem.length + '</div>' + delta(pct(sem.length, antes.length), 'la anterior ' + antes.length) + '</div>' +
      '<div class="cifra"><div class="q">Ticket medio</div><div class="n">' + eur(ticket(sem)) + '</div>' + delta(pct(ticket(sem), ticket(antes)), 'la anterior ' + eur(ticket(antes))) + '</div>' +
      '<div class="cifra"><div class="q">Repiten</div><div class="n">' + (sem.length ? Math.round(rep / sem.length * 100) : 0) + ' %</div><div class="d">' + rep + ' de ' + sem.length + ' pedidos</div></div>' +
      '</div><p class="nota" style="margin:10px 0 0">Últimos 7 días frente a los 7 anteriores.</p></section>';
    h2 += '<section class="seccion"><h2>Hoy toca</h2><div class="lista">' + (filas || vacio('Nada pendiente: todo enviado.')) + '</div></section>';
    h2 += '<section class="seccion"><h2>Por enviar</h2><div class="lista">' + (porEnviar.length ? porEnviar.map((p) => filaPedido(p)).join('') : vacio('No hay pedidos por enviar.')) + '</div></section>';
    return cab('Hoy', '<span class="dia">' + esc(LARGA.format(new Date())) + '</span>') + h2;
  }

  // ——— Pedidos ———
  function vPedidos() {
    const P = E.datos.pedidos;
    const grupos = { enviar: P.filter((p) => p.estado === 'pagado'), enviados: P.filter((p) => p.estado === 'enviado' || p.estado === 'entregado'), devueltos: P.filter((p) => Number(p.devuelto) > 0), todos: P };
    const q = E.busca.trim().toLowerCase();
    let l = grupos[E.filtro] || P;
    if (q) l = P.filter((p) => [p.nombre, p.correo, p.telefono, String(p.numero)].some((x) => String(x || '').toLowerCase().includes(q.replace(/^#/, ''))));
    const pas = [['enviar', 'Por enviar'], ['enviados', 'Enviados'], ['devueltos', 'Devoluciones'], ['todos', 'Todos']];
    return cab('Pedidos') + '<section class="seccion"><input class="buscar" type="search" id="busca" placeholder="Buscar por nombre, teléfono o número" value="' + esc(E.busca) + '">' +
      (q ? '' : '<div class="pastillas" role="group" aria-label="Filtrar pedidos">' + pas.map(([k, n]) => '<button class="pastilla" data-filtro="' + k + '" aria-pressed="' + (E.filtro === k) + '">' + n + '<span class="c">' + grupos[k].length + '</span></button>').join('') + '</div>') +
      '<div class="lista" id="lista">' + (l.length ? l.map((p) => filaPedido(p)).join('') : vacio(q ? 'Ningún pedido con «' + E.busca + '».' : P.length ? 'Ningún pedido aquí.' : 'Aún no hay pedidos de la web. Saldrán aquí en cuanto alguien pague.')) + '</div>' +
      (P.length >= 1000 ? '<p class="nota">Se ven los últimos 180 días.</p>' : '') + '</section>';
  }

  // ——— Pedido ———
  function vPedido() {
    const p = E.datos.pedidos.find((x) => x.id === E.id);
    if (!p) return cab('Pedido', '', true) + '<section class="seccion">' + vacio('Este pedido no está en la lista.') + '</section>';
    const d = p.direccion || {};
    const dir = [d.line1, d.line2].filter(Boolean).join(', ');
    const ciudad = [d.postal_code, d.city].filter(Boolean).join(' ') + (d.state && d.state !== d.city && !/^[A-Z]{1,2}$/.test(d.state) ? ' (' + d.state + ')' : '');
    const queda = +(neto(p)).toFixed(2);
    const lineas = (p.lineas || []).map((l) => '<div class="lin">' + imagen(l.referencia) + '<span class="txt"><span class="t">' + esc(nombreP(l.referencia)) + '</span>' +
      '<span class="s">' + l.cantidad + ' × ' + eur(l.precio) + (l.gratis ? ' · ' + l.gratis + ' de regalo' : '') + '</span></span><span class="der">' + eur((l.cantidad - l.gratis) * l.precio) + '</span></div>').join('');
    const camino = ['<li class="hecho">Pagado<span>' + esc(fecha(p.creado)) + '</span></li>',
      p.albaran_enviado ? '<li class="hecho">' + (E.local ? 'Albarán en borrador (no se envía)' : 'Albarán enviado') + '<span>' + esc(fecha(p.albaran_enviado)) + '</span></li>' : p.albaran_error ? '<li>Albarán sin enviar<span>falló el correo</span></li>' : '<li>Albarán<span>enviándose</span></li>',
      p.enviado ? '<li class="hecho">Enviado<span>' + esc(fecha(p.enviado)) + '</span></li>' : '<li>Enviado<span>pendiente</span></li>']
      .concat((p.devoluciones || []).map((x) => '<li class="hecho">Devuelto ' + eur(x.importe) + '<span>' + esc(fecha(x.creado)) + (x.motivo ? ' · ' + esc(x.motivo) : '') + '</span></li>')).join('');
    const tienda = E.modo;
    let acc = '';
    if (p.estado === 'pagado') acc += '<button class="btn principal" data-accion="enviado"' + (tienda ? '' : ' disabled') + '>' + ico('camion') + 'Marcar enviado</button>';
    acc += '<button class="btn suave" data-accion="albaran"' + (tienda ? '' : ' disabled') + '>' + ico('papel') + 'Reenviar albarán</button>';
    if (queda > 0) acc += '<button class="btn suave" data-accion="devolver"' + (tienda ? '' : ' disabled') + '>' + ico('devolver') + 'Devolver</button>';
    return cab('Pedido #' + (p.numero || p.id), '', true) +
      '<section class="seccion"><div style="display:flex;align-items:center;gap:10px;margin-bottom:12px">' + chip(p) + (p.repite ? '<span class="estado enviado">Repite</span>' : '') + '<span class="nota" style="margin:0">' + esc(fecha(p.creado)) + '</span></div>' +
      (p.avisos || []).map((t) => '<div class="albaran mal" role="note" style="margin:0 0 12px">' + ico('alerta') + '<span>' + esc(t) + '</span></div>').join('') +
      '<div class="bloque"><div class="t">' + esc(p.nombre || 'Sin nombre') + '</div><div class="s">' + esc(p.correo) + (p.telefono ? ' · ' + esc(p.telefono) : '') + '</div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">' +
      (p.telefono ? '<a class="enlace" href="' + wa(p.telefono) + '" target="_blank" rel="noopener">' + ico('chat') + 'WhatsApp</a><a class="enlace" href="tel:+' + telefono(p.telefono) + '">' + ico('tel') + 'Llamar</a>' : '') +
      (p.correo ? '<a class="enlace" href="mailto:' + esc(p.correo) + '">' + ico('correo') + 'Correo</a>' : '') + '</div></div>' +
      '<div class="bloque"><div class="s">Enviar a</div><div class="t">' + esc(dir || 'Sin dirección') + '</div><div class="s">' + esc(ciudad) + '</div></div>' +
      '<div class="bloque">' + lineas + '<div style="padding-top:8px">' +
      '<div class="total"><span>Productos</span><b>' + eur(p.subtotal) + '</b></div>' +
      (Number(p.descuento) ? '<div class="total"><span>Vale</span><b>−' + eur(p.descuento) + '</b></div>' : '') +
      '<div class="total"><span>Envío</span><b>' + (Number(p.envio) ? eur(p.envio) : 'Gratis') + '</b></div>' +
      '<div class="total grande"><span>Total</span><span>' + eur(p.total) + '</span></div>' +
      (Number(p.devuelto) ? '<div class="total"><span>Devuelto</span><b>−' + eur(p.devuelto) + '</b></div>' : '') + '</div></div>' +
      '<div class="bloque"><ol class="camino">' + camino + '</ol>' + (p.albaran_error ? '<div class="albaran mal">' + ico('alerta') + 'El albarán no salió. Pulsa «Reenviar albarán».</div>' : '') + '</div>' +
      '</section><div class="acciones">' + acc + '</div>';
  }

  // ——— Clientes ———
  function vClientes() {
    const l = E.datos.clientes || [];
    return cab('Clientes') + '<section class="seccion"><h2>Los que más compran</h2><div class="lista">' + (l.length ? l.map((c, n) =>
      '<div class="fila"><span class="rank">' + (n + 1) + '</span><span class="txt"><span class="t">' + esc(c.nombre || c.correo) + '</span><span class="s">' + c.n + (c.n === 1 ? ' pedido' : ' pedidos') + ' · ' + esc(hace(c.ultima)) + '</span></span>' +
      '<span class="der">' + eur(c.total) + (c.telefono ? '<small><a class="enlace" href="' + wa(c.telefono) + '" target="_blank" rel="noopener">WhatsApp</a></small>' : '') + '</span></div>').join('') : vacio('Aún no hay clientes.')) + '</div></section>';
  }

  // ——— Productos ———
  function vProductos() {
    const S = E.datos.stock || {}, vendidos = {};
    const desde = haceDias(30);
    for (const p of E.datos.pedidos) if (dia(p.creado) > desde) for (const l of p.lineas || []) vendidos[l.referencia] = (vendidos[l.referencia] || 0) + Number(l.cantidad);
    return cab('Productos') + '<section class="seccion"><h2>Stock</h2><p class="nota">Vacío = sin controlar. Cada venta real lo descuenta sola.</p><div id="stock">' +
      T.productos.map((p) => '<div class="stock-fila">' + imagen(p.id) + '<span class="txt"><span class="t">' + esc(p.nombre) + '</span><span class="s">' + (vendidos[p.id] || 0) + ' vendidos en 30 días</span></span>' +
        '<input type="number" inputmode="numeric" min="0" step="1" aria-label="Unidades de ' + esc(p.nombre) + '" data-ref="' + esc(p.id) + '" value="' + (S[p.id] == null ? '' : S[p.id]) + '" placeholder="—"></div>').join('') + '</div></section>';
  }

  // ——— acciones ———
  function enlaza() {
    app.querySelectorAll('[data-filtro]').forEach((b) => { b.onclick = () => { E.filtro = b.dataset.filtro; pinta(); }; });
    const busca = document.getElementById('busca') || document.getElementById('buscap');
    if (busca) busca.oninput = () => { E.busca = busca.value; const pos = busca.selectionStart, id = busca.id; pinta(); const n = document.getElementById(id); n.focus(); n.setSelectionRange(pos, pos); };
    app.querySelectorAll('[data-ref]').forEach((i) => { i.onchange = () => guardaStock(i); });
    app.querySelectorAll('[data-accion]').forEach((b) => { b.onclick = () => ({ enviado: marcaEnviado, albaran: reenvia, devolver: abreDevolver })[b.dataset.accion](b); });
  }
  const pedidoActual = () => E.datos.pedidos.find((x) => x.id === E.id);

  async function guardaStock(i) {
    const ref = i.dataset.ref, v = i.value.trim();
    const u = v === '' ? null : Math.max(0, Math.floor(Number(v)));
    if (v !== '' && !(u >= 0)) { i.value = ''; return; }
    const antes = E.datos.stock[ref];
    if (u === null) delete E.datos.stock[ref]; else E.datos.stock[ref] = u;
    try { await api('POST', { accion: 'stock', referencia: ref, unidades: u }); aviso('Stock de ' + ref + ' guardado.'); }
    catch (_) { if (antes == null) delete E.datos.stock[ref]; else E.datos.stock[ref] = antes; i.value = antes == null ? '' : antes; aviso('No se guardó el stock de ' + ref + '. Inténtalo otra vez.'); }
  }

  function hoja(html) {
    const d = document.createElement('dialog');
    d.className = 'hoja';
    d.innerHTML = '<div class="dentro">' + html + '</div>';
    document.body.appendChild(d);
    d.addEventListener('close', () => d.remove());
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    d.showModal();
    return d;
  }
  function pregunta(titulo, texto, boton) {
    return new Promise((ok) => {
      const d = hoja('<h2>' + esc(titulo) + '</h2><p class="nota" style="margin-top:6px">' + esc(texto) + '</p><div class="acciones" style="padding:8px 0 0"><button class="btn principal" data-si>' + esc(boton) + '</button><button class="btn suave" data-no>Cancelar</button></div>');
      let r = false;
      d.querySelector('[data-si]').onclick = () => { r = true; d.close(); };
      d.querySelector('[data-no]').onclick = () => d.close();
      d.addEventListener('close', () => ok(r));
    });
  }
  async function conBoton(b, fn) {
    if (b.disabled) return;
    b.disabled = true;
    try { await fn(); } finally { b.disabled = false; }
  }

  async function marcaEnviado(b) {
    const p = pedidoActual();
    if (!(await pregunta('¿Marcar #' + p.numero + ' como enviado?', 'A ' + (nombrePila(p.nombre) || 'el cliente') + ' le llega un correo avisando de que su pedido va de camino.', 'Marcar enviado'))) return;
    await conBoton(b, async () => {
      try {
        const r = await api('POST', { accion: 'enviado', id: p.id });
        await recarga();
        aviso(E.local ? 'Marcado enviado. El correo queda en borrador, no se envía.' : r.aviso === 'enviado' ? 'Enviado. ' + nombrePila(p.nombre) + ' ya tiene el aviso.' : 'Marcado enviado, pero el aviso al cliente no salió.');
      } catch (e) { aviso(e.codigo === 409 ? 'Ya estaba marcado como enviado.' : 'No se pudo marcar. Inténtalo otra vez.'); if (e.codigo === 409) recarga(); }
    });
  }

  async function reenvia(b) {
    const p = pedidoActual();
    if (!(await pregunta('¿Reenviar el albarán?', 'Le llega a ' + (p.correo || 'el cliente') + ' otra vez el correo del pedido con el albarán en PDF.', 'Reenviar'))) return;
    await conBoton(b, async () => {
      try { await api('POST', { accion: 'albaran', id: p.id }); await recarga(); aviso(E.local ? 'Borrador del albarán guardado. No se envía.' : 'Albarán reenviado.'); }
      catch (_) { await recarga(); aviso('El correo no salió. Revisa la configuración del correo.'); }
    });
  }

  // Devolver: qué vuelve, el motivo y cuánto. La propuesta la calcula el servidor (lo pagado menos lo que se
  // queda, con la promoción) y nunca deja pasar de lo cobrado.
  function disponibles(p) {
    const ya = {}, c = {};
    for (const d of p.devoluciones || []) for (const l of d.lineas || []) ya[l.referencia] = (ya[l.referencia] || 0) + Number(l.cantidad);
    for (const l of p.lineas || []) c[l.referencia] = (c[l.referencia] || 0) + Number(l.cantidad);
    for (const r of Object.keys(c)) c[r] -= ya[r] || 0;
    return c;
  }
  function abreDevolver() {
    const p = pedidoActual();
    const disp = disponibles(p);
    // por defecto vuelve todo lo que queda por devolver: se quita lo que se queda el cliente
    const refs = Object.keys(disp).filter((r) => disp[r] > 0);
    const vuelve = {};
    refs.forEach((r) => { vuelve[r] = disp[r]; });
    const d = hoja('<h2>Devolver</h2><p class="nota" style="margin-top:4px">Pedido #' + esc(p.numero) + ' · se puede devolver hasta ' + eur(neto(p)) + '</p>' +
      (refs.length ? '<label>¿Qué vuelve?</label>' + refs.map((r) => '<div class="lin">' + imagen(r) + '<span class="txt"><span class="t">' + esc(nombreP(r)) + '</span><span class="s">compró ' + disp[r] + '</span></span>' +
        '<span class="paso"><button type="button" data-menos="' + esc(r) + '" aria-label="Uno menos">−</button><b data-cuenta="' + esc(r) + '">' + disp[r] + '</b><button type="button" data-mas="' + esc(r) + '" aria-label="Uno más">+</button></span></div>').join('') : '') +
      '<label for="motivo">Motivo</label><input type="text" id="motivo" maxlength="300" placeholder="Llegó roto, no le gustó…">' +
      '<label for="importe">Cuánto se le devuelve</label><div class="cuanto"><input type="number" id="importe" inputmode="decimal" min="0.01" step="0.01"><span id="maximo"></span></div>' +
      '<p class="nota" id="explica" style="margin-top:8px"></p>' +
      '<div class="acciones" style="padding:10px 0 0"><button class="btn principal" id="devolver" disabled>Devolver</button><button class="btn suave" id="cancelar">Cancelar</button></div>');
    const imp = d.querySelector('#importe'), btn = d.querySelector('#devolver'), mot = d.querySelector('#motivo');
    let max = neto(p), tocado = false, turno = 0;
    const listo = () => {
      const v = Number(imp.value);
      btn.disabled = !(v > 0 && v <= max + 1e-9 && mot.value.trim());
      btn.textContent = v > 0 ? 'Devolver ' + eur(v) : 'Devolver';
    };
    async function propone() {
      const lineas = Object.keys(vuelve).filter((r) => vuelve[r] > 0).map((r) => ({ referencia: r, cantidad: vuelve[r] }));
      const t = ++turno;
      let c;
      { try { c = await api('POST', { accion: 'devolver', id: p.id, lineas, simular: true }); } catch (_) { return; } }
      if (t !== turno) return;
      max = c.max;
      d.querySelector('#maximo').textContent = 'máx. ' + eur(c.max);
      if (!tocado) imp.value = lineas.length ? c.propuesta.toFixed(2) : '';
      d.querySelector('#explica').textContent = lineas.length ? (c.propuesta === c.max ? 'Vuelve todo: se devuelve lo cobrado.' : 'Lo que pagó por los productos menos lo que costarían los que se queda (con la promoción).') : 'Marca qué vuelve, o escribe el importe a mano.';
      listo();
    }
    d.querySelectorAll('[data-mas],[data-menos]').forEach((b) => {
      b.onclick = () => {
        const r = b.dataset.mas || b.dataset.menos;
        vuelve[r] = Math.max(0, Math.min(disp[r], (vuelve[r] || 0) + (b.dataset.mas ? 1 : -1)));
        d.querySelector('[data-cuenta="' + r + '"]').textContent = vuelve[r];
        propone();
      };
    });
    imp.oninput = () => { tocado = true; listo(); };
    mot.oninput = listo;
    imp.value = neto(p).toFixed(2); d.querySelector('#maximo').textContent = 'máx. ' + eur(neto(p)); listo();
    propone();
    d.querySelector('#cancelar').onclick = () => d.close();
    btn.onclick = async () => {
      if (btn.dataset.yendo) return;
      btn.dataset.yendo = '1'; btn.disabled = true; btn.textContent = 'Devolviendo…';
      const importe = Math.round(Number(imp.value) * 100) / 100;
      const lineas = Object.keys(vuelve).filter((r) => vuelve[r] > 0).map((r) => ({ referencia: r, cantidad: vuelve[r] }));
      try {
        await api('POST', { accion: 'devolver', id: p.id, lineas, importe, motivo: mot.value.trim() });
        d.close(); await recarga(); aviso('Devueltos ' + eur(importe) + ' a ' + (nombrePila(p.nombre) || 'el cliente') + '.');
      } catch (e) {
        delete btn.dataset.yendo; listo();
        const er = (e.datos && e.datos.error) || '';
        aviso(er === 'importe' ? 'El importe pasa de lo que se puede devolver.' : er === 'stripe' ? 'Stripe no hizo la devolución. Nada ha cambiado.' : 'No se pudo devolver. Inténtalo otra vez.');
      }
    };
    propone();
  }

  arranca();
})();
