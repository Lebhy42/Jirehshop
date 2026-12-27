/**
 * Catálogo y apartados de Jireh shop.
 *
 * Es un archivo NUEVO dentro del mismo proyecto de Apps Script donde ya está Code.gs
 * (Extensiones > Apps Script > "+" > Secuencia de comandos > nómbralo Catalogo).
 * No cambia nada de Código.gs: pregunta el PIN y las clientas a su doGet (las mismas acciones que usa la página),
 * así funciona sin importar cómo estén escritas ahí las funciones.
 *
 * Guarda:
 *  - Las fotos en una carpeta de Google Drive ("Catálogo Jireh shop (fotos)"), visibles con el enlace.
 *  - Los productos en la pestaña "Catalogo".
 *  - Los apartados en "Apartados" y cada abono en "Abonos".
 *  - La lista de deseos de las clientas en "Deseos".
 *  - Las visitas y los "me gusta" (corazón) del catálogo en "Visitas": una fila por día y prenda.
 * Y arma el Resumen de la dueña (#resumen) leyendo Clientes, Movimientos, Ventas, Apartados y Abonos (no escribe nada).
 *
 * Después de pegarlo: Implementar > Gestionar implementaciones > (lápiz) > Versión: Nueva versión > Implementar.
 * Google pedirá permiso para usar Drive (para guardar las fotos). La dirección /exec no cambia.
 */

const APARTADO_PCT = 30;    // % mínimo para apartar (igual que en index.html)
const APARTADO_DIAS = 21;   // días para liquidar (igual que en index.html)

const HOJA_CATALOGO = 'Catalogo';
const HOJA_APARTADOS = 'Apartados';
const HOJA_ABONOS = 'Abonos';
const CARPETA_FOTOS = 'Catálogo Jireh shop (fotos)';
const COLS_CAT = ['id', 'nombre', 'categoria', 'precio', 'oferta', 'tallas', 'fotos', 'descripcion', 'estado', 'alta', 'actualizado', 'colores'];
const COLS_AP = ['id', 'cliente', 'nombre', 'tel', 'prenda', 'total', 'pagado', 'alta', 'limite', 'estado', 'actualizado'];
const COLS_ABONO = ['fecha', 'abono', 'apartado', 'cliente', 'nombre', 'monto', 'saldo'];
const HOJA_DESEOS = 'Deseos';
const COLS_DESEO = ['id', 'cliente', 'nombre', 'producto', 'prenda', 'talla', 'color', 'precio', 'habia', 'alta', 'estado', 'actualizado'];
const MAX_DESEOS = 30;      // deseos activos por clienta
const HOJA_VISITAS = 'Visitas';
const COLS_VISITA = ['fecha', 'producto', 'prenda', 'vistas', 'likes'];
const VISITA_CATALOGO = 'catalogo';  // la fila del día para "entró al catálogo"
const TIPOS_VISITA = ['catalogo', 'vista', 'like', 'nolike'];
const ESTADOS = ['disponible', 'agotado', 'oculto'];
const MAX_FOTO = 3 * 1024 * 1024;

// La página manda el catálogo y los apartados por POST (las fotos no caben en la dirección)
function doPost(e) {
  let res;
  try {
    const p = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const fn = ACCIONES_CATALOGO[p.action];
    res = fn ? fn(p) : { ok: false, error: 'Acción no válida.' };
  } catch (err) {
    // queda en Apps Script > Ejecuciones, y el detalle llega a la página para saber qué pasó
    console.error(err && err.stack || err);
    res = { ok: false, error: 'Error en el servidor: ' + (err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}

const SIN_PIN = { ok: false, error: 'PIN incorrecto.' };

const ACCIONES_CATALOGO = {
  /* ---------- catálogo ---------- */
  catalogo(p) {
    const duena = pinCatalogo(p.pin);
    const productos = leerCatalogo().filter(x => duena || x.estado !== 'oculto').map(pubProd);
    return { ok: true, duena, productos };
  },

  subirFoto(p) {
    if (!pinCatalogo(p.pin)) return SIN_PIN;
    const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(String(p.foto || ''));
    if (!m) return { ok: false, error: 'La foto no es válida.' };
    const bytes = Utilities.base64Decode(m[2]);
    if (bytes.length > MAX_FOTO) return { ok: false, error: 'La foto es demasiado grande.' };
    const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
    const archivo = carpetaFotos().createFile(Utilities.newBlob(bytes, 'image/' + m[1], 'jireh-' + Date.now() + '.' + ext));
    try {
      archivo.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (err) {
      console.error(err);
      return { ok: false, error: 'La foto se subió a Drive, pero Google no dejó compartirla con enlace: ' + err.message };
    }
    return { ok: true, foto: archivo.getId() };
  },

  guardarProducto(p) {
    if (!pinCatalogo(p.pin)) return SIN_PIN;
    const d = p.producto || {};
    const id = String(d.id || '');
    if (!/^P-[A-Z0-9]{4,12}$/.test(id)) return { ok: false, error: 'Producto no válido.' };
    const nombre = texto(d.nombre, 60);
    const precio = Math.round(Number(d.precio));
    const oferta = Math.round(Number(d.oferta)) || '';
    if (!nombre) return { ok: false, error: 'Escribe el nombre de la prenda.' };
    if (!(precio > 0)) return { ok: false, error: 'Escribe el precio.' };
    if (oferta && oferta >= precio) return { ok: false, error: 'El precio de oferta debe ser menor que el precio normal.' };
    const prod = {
      id, nombre, precio, oferta,
      categoria: texto(d.categoria, 30),
      tallas: (Array.isArray(d.tallas) ? d.tallas : []).map(t => texto(t, 12).replace(/,/g, ' ')).filter(Boolean).slice(0, 15),
      colores: (Array.isArray(d.colores) ? d.colores : []).map(t => texto(t, 25).replace(/,/g, ' ')).filter(Boolean).slice(0, 15),
      fotos: (Array.isArray(d.fotos) ? d.fotos : []).map(String).filter(f => /^[\w-]{10,}$/.test(f)).slice(0, 6),
      descripcion: texto(d.descripcion, 300),
      estado: ESTADOS.indexOf(d.estado) >= 0 ? d.estado : 'disponible',
    };
    return candadoCat(() => {
      const ahora = new Date().toISOString();
      const existe = leerCatalogo().find(x => x.id === id);
      prod.alta = existe ? existe.alta : ahora;
      prod.actualizado = ahora;
      const fila = COLS_CAT.map(k => k === 'tallas' || k === 'colores' ? prod[k].join(', ') : k === 'fotos' ? prod.fotos.join(',') : celda(prod[k]));
      const h = hoja2(HOJA_CATALOGO, COLS_CAT);
      if (existe) h.getRange(existe.fila, 1, 1, COLS_CAT.length).setValues([fila]);
      else h.appendRow(fila);
      // las fotos que quitó la dueña se mandan a la papelera de Drive
      if (existe) existe.fotos.filter(f => prod.fotos.indexOf(f) < 0).forEach(papelera);
      return { ok: true, producto: pubProd(prod) };
    });
  },

  borrarProducto(p) {
    if (!pinCatalogo(p.pin)) return SIN_PIN;
    return candadoCat(() => {
      const x = leerCatalogo().find(y => y.id === String(p.id || ''));
      if (!x) return { ok: true };
      hoja2(HOJA_CATALOGO, COLS_CAT).deleteRow(x.fila);
      x.fotos.forEach(papelera);
      return { ok: true };
    });
  },

  /* ---------- apartados y abonos ---------- */
  apartados(p) {
    if (!pinCatalogo(p.pin)) return SIN_PIN;
    const cliente = String(p.cliente || '');
    const xs = leerApartados().filter(a => cliente ? a.cliente === cliente : a.estado === 'abierto');
    return { ok: true, apartados: conAbonos(xs).map(a => pubAp(a, true)) };
  },

  // para la tarjeta de la clienta: solo sus apartados abiertos y sin teléfono
  misApartados(p) {
    const r = llamarCodigo({ action: 'tarjeta', id: String(p.id || '') });
    const c = r.ok && r.tarjeta;
    if (!c) return { ok: false, error: 'No encontramos esa tarjeta.' };
    const xs = leerApartados().filter(a => a.cliente === c.id && a.estado === 'abierto');
    return { ok: true, apartados: conAbonos(xs).map(a => pubAp(a)) };
  },

  nuevoApartado(p) {
    if (!pinCatalogo(p.pin)) return SIN_PIN;
    const d = p.apartado || {};
    const id = String(d.id || '');
    if (!/^A-[A-Z0-9]{4,12}$/.test(id)) return { ok: false, error: 'Apartado no válido.' };
    const prenda = texto(d.prenda, 80);
    const total = Math.round(Number(d.total));
    const anticipo = Math.round(Number(d.anticipo));
    if (!prenda) return { ok: false, error: 'Escribe qué prenda se aparta.' };
    if (!(total > 0)) return { ok: false, error: 'Escribe el precio total.' };
    if (!(anticipo >= 0) || anticipo > total) return { ok: false, error: 'El anticipo no puede ser mayor que el precio.' };
    // la clienta (con su teléfono) se pide a Código.gs antes de tomar el candado
    const rc = llamarCodigo({ action: 'buscar', q: String(d.cliente || ''), pin: String(p.pin) });
    const c = rc.ok && rc.tarjeta;
    if (!c) return { ok: false, error: 'No encontramos a la clienta.' };
    c.tel = String(c.tel || '').replace(/\D/g, '');
    return candadoCat(() => {
      const ya = leerApartados().find(a => a.id === id);  // reintento por mala señal: no se duplica
      if (ya) return { ok: true, apartado: pubAp(conAbonos([ya])[0], true) };
      const alta = new Date();
      const a = {
        id, cliente: c.id, nombre: c.nombre, tel: c.tel, prenda, total, pagado: anticipo,
        alta: alta.toISOString(), limite: new Date(alta.getTime() + APARTADO_DIAS * 864e5).toISOString(),
        estado: anticipo >= total ? 'liquidado' : 'abierto', actualizado: alta.toISOString(),
      };
      hoja2(HOJA_APARTADOS, COLS_AP).appendRow(COLS_AP.map(k => k === 'tel' ? "'" + a.tel : celda(a[k])));
      if (anticipo > 0) registrarAbono(id, a, anticipo);
      return { ok: true, apartado: pubAp(conAbonos([a])[0], true) };
    });
  },

  abonar(p) {
    if (!pinCatalogo(p.pin)) return SIN_PIN;
    const abonoId = String(p.abono || '');
    if (!/^B-[A-Z0-9]{4,12}$/.test(abonoId)) return { ok: false, error: 'Abono no válido.' };
    return candadoCat(() => {
      const a = leerApartados().find(x => x.id === String(p.apartado || ''));
      if (!a) return { ok: false, error: 'No encontramos ese apartado.' };
      const repetido = leerAbonos().some(b => b.abono === abonoId);  // reintento: ya se guardó
      if (!repetido) {
        if (a.estado !== 'abierto') return { ok: false, error: 'Ese apartado ya no está abierto.' };
        const monto = Math.round(Number(p.monto));
        const saldo = a.total - a.pagado;
        if (!(monto > 0) || monto > saldo) return { ok: false, error: 'El abono debe ser de $1 a $' + saldo + '.' };
        a.pagado += monto;
        if (a.pagado >= a.total) a.estado = 'liquidado';
        guardarApartado(a);
        registrarAbono(abonoId, a, monto);
      }
      return { ok: true, apartado: pubAp(conAbonos([a])[0], true) };
    });
  },

  /* ---------- resumen para la dueña (#resumen) ---------- */
  resumen(p) {
    if (!pinCatalogo(p.pin)) return SIN_PIN;
    const dias = [7, 30, 90, 0].indexOf(Number(p.dias)) >= 0 ? Number(p.dias) : 30;
    const sinVolver = [30, 45, 60, 90].indexOf(Number(p.sinVolver)) >= 0 ? Number(p.sinVolver) : 45;
    return resumenDatos(dias, sinVolver);
  },

  cancelarApartado(p) {
    if (!pinCatalogo(p.pin)) return SIN_PIN;
    return candadoCat(() => {
      const a = leerApartados().find(x => x.id === String(p.apartado || ''));
      if (!a) return { ok: false, error: 'No encontramos ese apartado.' };
      a.estado = 'cancelado';
      guardarApartado(a);
      return { ok: true, apartado: pubAp(conAbonos([a])[0], true) };
    });
  },

  /* ---------- lista de deseos ---------- */
  // La clienta (con su tarjeta) guarda una prenda con la talla que busca; se recuerda el precio de ese día
  guardarDeseo(p) {
    const c = tarjetaDe(p.id);
    if (!c) return { ok: false, error: 'Primero crea tu tarjeta para guardar prendas.' };
    const d = p.deseo || {};
    const id = String(d.id || '');
    if (!/^W-[A-Z0-9]{4,12}$/.test(id)) return { ok: false, error: 'Deseo no válido.' };
    const prod = leerCatalogo().find(x => x.id === String(d.producto || '') && x.estado !== 'oculto');
    if (!prod) return { ok: false, error: 'Esa prenda ya no está en el catálogo.' };
    const talla = texto(d.talla, 12), color = texto(d.color, 25);
    return candadoCat(() => {
      const mios = leerDeseos().filter(w => w.cliente === c.id && w.estado !== 'quitado');
      // la misma prenda en la misma talla no se repite: solo se actualiza
      const ya = mios.find(w => w.id === id || (w.producto === prod.id && w.talla === talla));
      if (ya) {
        if (ya.color !== color) { ya.color = color; guardarDeseoFila(ya); }
        return { ok: true, deseo: pubDeseo(ya, prod) };
      }
      if (mios.filter(w => w.estado === 'activo').length >= MAX_DESEOS) return { ok: false, error: 'Ya tienes ' + MAX_DESEOS + ' prendas en tu lista. Quita alguna para agregar otra.' };
      const ahora = new Date().toISOString();
      const w = {
        id, cliente: c.id, nombre: c.nombre, producto: prod.id, prenda: prod.nombre, talla, color,
        precio: prod.oferta || prod.precio, habia: hayParaElla(prod, talla) ? 'si' : 'no',
        alta: ahora, estado: 'activo', actualizado: ahora,
      };
      hoja2(HOJA_DESEOS, COLS_DESEO).appendRow(COLS_DESEO.map(k => celda(w[k])));
      return { ok: true, deseo: pubDeseo(w, prod) };
    });
  },

  // Para la tarjeta y el catálogo de la clienta: sus prendas guardadas y si ya hay novedad
  misDeseos(p) {
    const c = tarjetaDe(p.id);
    if (!c) return { ok: false, error: 'No encontramos esa tarjeta.' };
    const cat = leerCatalogo();
    const xs = leerDeseos().filter(w => w.cliente === c.id && w.estado !== 'quitado');
    return { ok: true, deseos: xs.map(w => pubDeseo(w, cat.find(x => x.id === w.producto))) };
  },

  // La clienta quita una prenda de su lista (con su tarjeta), o la dueña (con el PIN)
  quitarDeseo(p) {
    const duena = p.pin ? pinCatalogo(p.pin) : false;
    const c = duena ? null : tarjetaDe(p.id);
    if (!duena && !c) return { ok: false, error: 'No encontramos esa tarjeta.' };
    return candadoCat(() => {
      const w = leerDeseos().find(x => x.id === String(p.deseo || ''));
      if (!w || (!duena && w.cliente !== c.id)) return { ok: true };
      w.estado = 'quitado';
      guardarDeseoFila(w);
      return { ok: true };
    });
  },

  // Para la dueña: todos los deseos activos, con el WhatsApp de la clienta y si ya se le puede avisar
  deseos(p) {
    if (!pinCatalogo(p.pin)) return SIN_PIN;
    const rc = llamarCodigo({ action: 'clientes', pin: String(p.pin) });
    const tels = {};
    (rc.ok && rc.clientes || []).forEach(x => { tels[x.id] = String(x.tel || '').replace(/\D/g, ''); });
    const cat = leerCatalogo();
    const xs = leerDeseos().filter(w => w.estado === 'activo');
    return { ok: true, deseos: xs.map(w => { const t = pubDeseo(w, cat.find(x => x.id === w.producto)); t.tel = tels[w.cliente] || ''; return t; }) };
  },

  /* ---------- visitas y me gusta ---------- */
  // La página lo manda sin PIN, sin nombre ni teléfono. Cada celular cuenta una vez al día el catálogo y cada prenda
  // (eso lo cuida la página), así "vistas" son personas distintas por día. El corazón suma 1 y quitarlo resta 1.
  visita(p) {
    const tipo = String(p.tipo || '');
    if (TIPOS_VISITA.indexOf(tipo) < 0) return { ok: false, error: 'Visita no válida.' };
    let id = VISITA_CATALOGO, prenda = '(entró al catálogo)';
    if (tipo !== 'catalogo') {
      const prod = leerCatalogo().find(x => x.id === String(p.producto || '') && x.estado !== 'oculto');
      if (!prod) return { ok: true };  // una prenda que ya no está: no se cuenta
      id = prod.id; prenda = prod.nombre;
    }
    return candadoCat(() => {
      const h = hoja2(HOJA_VISITAS, COLS_VISITA);
      const dia = hoyTexto();
      // las filas de hoy siempre están hasta abajo: basta con revisar las últimas
      const ultima = h.getLastRow(), desde = Math.max(2, ultima - 499);
      const xs = ultima >= desde ? h.getRange(desde, 1, ultima - desde + 1, COLS_VISITA.length).getValues() : [];
      let i = xs.length - 1;
      for (; i >= 0; i--) if (diaTexto(xs[i][0]) === dia && String(xs[i][1]) === id) break;
      const vistas = tipo === 'catalogo' || tipo === 'vista' ? 1 : 0;
      const likes = tipo === 'like' ? 1 : tipo === 'nolike' ? -1 : 0;
      if (i < 0) {
        const r = h.getRange(ultima + 1, 1, 1, COLS_VISITA.length);
        r.setNumberFormats([['@', '@', '@', '0', '0']]);
        r.setValues([[dia, id, celda(prenda), vistas, likes]]);
      } else {
        h.getRange(desde + i, 3, 1, 3).setValues([[celda(prenda), (Number(xs[i][3]) || 0) + vistas, (Number(xs[i][4]) || 0) + likes]]);
      }
      return { ok: true };
    });
  },

  // Para la dueña: cuántas personas entraron al catálogo y qué prendas ven y gustan más
  estadisticas(p) {
    if (!pinCatalogo(p.pin)) return SIN_PIN;
    return estadisticasDe(leerVisitas(), leerCatalogo(), Number(p.dias) || 0, hoyTexto());
  },

  // La dueña ya le mandó el aviso por WhatsApp: sale de su lista (la clienta lo sigue viendo en la suya)
  avisarDeseo(p) {
    if (!pinCatalogo(p.pin)) return SIN_PIN;
    return candadoCat(() => {
      const w = leerDeseos().find(x => x.id === String(p.deseo || ''));
      if (!w) return { ok: false, error: 'No encontramos ese deseo.' };
      if (w.estado === 'activo') { w.estado = 'avisado'; guardarDeseoFila(w); }
      return { ok: true };
    });
  },
};

/* ---------- ayudantes ---------- */
function tarjetaDe(id) {
  const r = llamarCodigo({ action: 'tarjeta', id: String(id || '') });
  return r.ok && r.tarjeta ? r.tarjeta : null;
}
function leerDeseos() {
  return filas(HOJA_DESEOS, COLS_DESEO).filter(x => x.id).map(x => ({
    fila: x.fila, id: String(x.id), cliente: String(x.cliente), nombre: String(x.nombre), producto: String(x.producto),
    prenda: String(x.prenda), talla: String(x.talla || ''), color: String(x.color || ''), precio: Number(x.precio) || 0,
    habia: String(x.habia) === 'si', alta: String(x.alta || ''), estado: String(x.estado || 'activo'),
  }));
}
function guardarDeseoFila(w) {
  const h = hoja2(HOJA_DESEOS, COLS_DESEO);
  h.getRange(w.fila, COLS_DESEO.indexOf('color') + 1).setValue(celda(w.color));
  h.getRange(w.fila, COLS_DESEO.indexOf('estado') + 1, 1, 2).setValues([[w.estado, new Date().toISOString()]]);
}
// ¿Se le puede vender hoy? (disponible y, si pidió talla, con esa talla)
function hayParaElla(prod, talla) {
  return prod.estado === 'disponible' && (!talla || !prod.tallas.length || prod.tallas.some(t => t.toLowerCase() === talla.toLowerCase()));
}
// Novedad para avisarle: bajó de precio, o llegó su talla / volvió a estar disponible
function novedadDeseo(w, prod) {
  if (!prod || prod.estado === 'oculto') return { listo: false, motivo: 'Ya no está en el catálogo' };
  const ahora = prod.oferta || prod.precio;
  const hay = hayParaElla(prod, w.talla);
  if (!hay) return { listo: false, motivo: prod.estado === 'agotado' ? 'Agotado' : 'Aún no hay talla ' + w.talla };
  if (w.precio && ahora < w.precio) return { listo: true, motivo: 'Bajó de $' + w.precio + ' a $' + ahora };
  if (!w.habia) return { listo: true, motivo: w.talla ? 'Ya hay talla ' + w.talla : 'Ya está disponible' };
  return { listo: false, motivo: 'Esperando que baje de precio' };
}
function pubDeseo(w, prod) {
  const n = novedadDeseo(w, prod);
  return {
    id: w.id, cliente: w.cliente, nombre: w.nombre, producto: w.producto, prenda: prod ? prod.nombre : w.prenda,
    talla: w.talla, color: w.color, precio: w.precio, precioAhora: prod ? (prod.oferta || prod.precio) : w.precio,
    foto: prod && prod.fotos[0] || '', alta: w.alta, estado: w.estado, listo: n.listo, motivo: n.motivo,
  };
}
// Visitas: la fecha se guarda como texto "aaaa-mm-dd" en la zona horaria del proyecto (la de la tienda)
function hoyTexto() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'); }
function diaTexto(v) { return v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(v || '').slice(0, 10); }
function leerVisitas() {
  const h = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(HOJA_VISITAS);
  if (!h || h.getLastRow() < 2) return [];
  return h.getRange(2, 1, h.getLastRow() - 1, COLS_VISITA.length).getValues()
    .map(r => ({ fecha: diaTexto(r[0]), producto: String(r[1] || ''), prenda: String(r[2] || ''), vistas: Number(r[3]) || 0, likes: Number(r[4]) || 0 }))
    .filter(v => v.producto);
}
// Misma cuenta en la demostración de index.html (estadisticasDe). dias = 0 es "desde el inicio".
function estadisticasDe(visitas, cat, dias, hoy) {
  const menos = (n) => { const d = new Date(hoy + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  const desde = dias ? menos(dias - 1) : '', semana = menos(6);
  const serie = [];
  for (let n = 6; n >= 0; n--) serie.push({ fecha: menos(n), vistas: 0 });
  const cat0 = { hoy: 0, semana: 0, periodo: 0, total: 0 };
  const por = {};
  visitas.forEach(v => {
    if (v.producto === VISITA_CATALOGO) {
      cat0.total += v.vistas;
      if (v.fecha >= desde) cat0.periodo += v.vistas;
      if (v.fecha >= semana) cat0.semana += v.vistas;
      if (v.fecha === hoy) cat0.hoy += v.vistas;
      const d = serie.find(x => x.fecha === v.fecha); if (d) d.vistas += v.vistas;
      return;
    }
    const x = por[v.producto] || (por[v.producto] = { id: v.producto, nombre: v.prenda, vistas: 0, likes: 0, vistasTotal: 0, likesTotal: 0, vistasHoy: 0 });
    x.vistasTotal += v.vistas; x.likesTotal += v.likes;
    if (v.fecha >= desde) { x.vistas += v.vistas; x.likes += v.likes; }
    if (v.fecha === hoy) x.vistasHoy += v.vistas;
  });
  const productos = Object.keys(por).map(k => {
    const x = por[k], prod = cat.find(c => c.id === k);
    x.likes = Math.max(0, x.likes); x.likesTotal = Math.max(0, x.likesTotal);
    if (prod) { x.nombre = prod.nombre; x.foto = prod.fotos[0] || ''; x.estado = prod.estado; } else { x.foto = ''; x.estado = 'borrado'; }
    return x;
  }).filter(x => x.estado !== 'borrado');
  const likesPeriodo = productos.reduce((s, x) => s + x.likes, 0);
  return { ok: true, dias, hoy, catalogo: cat0, serie, likesPeriodo, productos };
}

// Usa el mismo PIN que Código.gs: se lo pregunta a su doGet con la acción 'pin', igual que la página
function pinCatalogo(pin) {
  pin = String(pin || '');
  if (!pin) return false;
  return !!llamarCodigo({ action: 'pin', pin: pin }).ok;
}
function llamarCodigo(params) {
  try { return JSON.parse(doGet({ parameter: params }).getContent()) || {}; } catch (e) { console.error(e); return { ok: false }; }
}
function candadoCat(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function hoja2(nombre, cols) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let h = ss.getSheetByName(nombre);
  if (!h) { h = ss.insertSheet(nombre); h.appendRow(cols); h.setFrozenRows(1); }
  // columnas nuevas (como 'colores') se agregan al final de una hoja que ya existía
  else if (h.getLastColumn() < cols.length) h.getRange(1, 1, 1, cols.length).setValues([cols]);
  return h;
}
function filas(nombre, cols) {
  return hoja2(nombre, cols).getDataRange().getValues().slice(1).map((r, i) => {
    const o = { fila: i + 2 };
    cols.forEach((k, j) => { o[k] = r[j] instanceof Date ? r[j].toISOString() : r[j]; });
    return o;
  });
}
function leerCatalogo() {
  return filas(HOJA_CATALOGO, COLS_CAT).filter(x => x.id).map(x => ({
    fila: x.fila, id: String(x.id), nombre: String(x.nombre), categoria: String(x.categoria || ''),
    precio: Number(x.precio) || 0, oferta: Number(x.oferta) || '',
    tallas: String(x.tallas || '').split(',').map(t => t.trim()).filter(Boolean),
    colores: String(x.colores || '').split(',').map(t => t.trim()).filter(Boolean),
    fotos: String(x.fotos || '').split(',').map(t => t.trim()).filter(Boolean),
    descripcion: String(x.descripcion || ''), estado: ESTADOS.indexOf(x.estado) >= 0 ? x.estado : 'disponible',
    alta: String(x.alta || ''), actualizado: String(x.actualizado || ''),
  }));
}
function pubProd(x) {
  return { id: x.id, nombre: x.nombre, categoria: x.categoria, precio: x.precio, oferta: x.oferta, tallas: x.tallas, colores: x.colores, fotos: x.fotos, descripcion: x.descripcion, estado: x.estado, alta: x.alta };
}
function leerApartados() {
  return filas(HOJA_APARTADOS, COLS_AP).filter(x => x.id).map(x => ({
    fila: x.fila, id: String(x.id), cliente: String(x.cliente), nombre: String(x.nombre), tel: String(x.tel).replace(/\D/g, ''),
    prenda: String(x.prenda), total: Number(x.total) || 0, pagado: Number(x.pagado) || 0,
    alta: String(x.alta || ''), limite: String(x.limite || ''), estado: String(x.estado || 'abierto'),
  }));
}
function leerAbonos() {
  return filas(HOJA_ABONOS, COLS_ABONO).map(x => ({ abono: String(x.abono), apartado: String(x.apartado), fecha: String(x.fecha), monto: Number(x.monto) || 0 }));
}
function conAbonos(xs) {
  const todos = leerAbonos();
  xs.forEach(a => { a.abonos = todos.filter(b => b.apartado === a.id).map(b => ({ fecha: b.fecha, monto: b.monto })); });
  return xs;
}
function guardarApartado(a) {
  const h = hoja2(HOJA_APARTADOS, COLS_AP);
  h.getRange(a.fila, COLS_AP.indexOf('pagado') + 1).setValue(a.pagado);
  h.getRange(a.fila, COLS_AP.indexOf('estado') + 1, 1, 2).setValues([[a.estado, new Date().toISOString()]]);
}
function registrarAbono(abonoId, a, monto) {
  hoja2(HOJA_ABONOS, COLS_ABONO).appendRow([new Date().toISOString(), abonoId, a.id, a.cliente, a.nombre, monto, a.total - a.pagado]);
}
function pubAp(a, conTel) {
  const t = { id: a.id, cliente: a.cliente, nombre: a.nombre, prenda: a.prenda, total: a.total, pagado: a.pagado, saldo: Math.max(0, a.total - a.pagado), alta: a.alta, limite: a.limite, estado: a.estado, abonos: a.abonos || [] };
  if (conTel) t.tel = a.tel;
  return t;
}
function carpetaFotos() {
  const it = DriveApp.getFoldersByName(CARPETA_FOTOS);
  return it.hasNext() ? it.next() : DriveApp.createFolder(CARPETA_FOTOS);
}
function papelera(id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) {} }
function texto(s, max) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, max); }
// evita que un texto que empieza con = + - @ se tome como fórmula en la hoja
function celda(v) { return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v; }

/* ---------- resumen: lo más vendido, mejores clientas y las que ya no han vuelto ---------- */
// Solo lee. Cada pestaña se busca por el nombre de sus encabezados, así no importa el orden de las columnas
// ni si alguna pestaña todavía no existe (por ejemplo Ventas antes de instalar el punto de venta).
function resumenDatos(dias, sinVolver) {
  const ahora = Date.now();
  const desde = dias ? ahora - dias * 864e5 : 0;
  const enPeriodo = (t) => t && t >= desde;
  const meta = typeof META !== 'undefined' ? Number(META) || 5 : 5;

  const cli = tabla('Clientes');
  const clientes = cli.filas.map(r => ({
    id: String(cli.v(r, 'id')).trim().toUpperCase(), nombre: String(cli.v(r, 'nombre')).trim(),
    tel: String(cli.v(r, 'tel')).replace(/\D/g, '').slice(-10),
    sellos: Number(cli.v(r, 'sellos')) || 0, premios: Number(cli.v(r, 'premios')) || 0,
    alta: tiempo(cli.v(r, 'alta')), ultima: tiempo(cli.v(r, 'ultima')),
  })).filter(c => /^JR-/.test(c.id));
  const porId = {};
  clientes.forEach(c => { porId[c.id] = c; c.compras = 0; c.comprasP = 0; c.gasto = 0; c.gastoP = 0; c.visita = Math.max(c.alta, c.ultima); });
  // nombre -> clienta, solo si el nombre no se repite (para ligar ventas escritas con el nombre)
  const porNombre = {};
  clientes.forEach(c => { const k = normal(c.nombre); if (k) porNombre[k] = porNombre[k] === undefined ? c : null; });

  // Movimientos: cada sello es una compra de $400 o más
  const mov = tabla('Movimientos');
  let sellosP = 0, premiosP = 0;
  mov.filas.forEach(r => {
    const c = porId[String(mov.v(r, 'id')).trim().toUpperCase()];
    const tipo = normal(mov.v(r, 'movimiento'));
    const t = tiempo(mov.v(r, 'fecha'));
    const d = tipo === 'sello' ? 1 : tipo === 'sello quitado' ? -1 : 0;
    if (d) { if (enPeriodo(t)) sellosP += d; if (c) { c.compras += d; if (enPeriodo(t)) c.comprasP += d; } }
    if (tipo.indexOf('premio') === 0 && enPeriodo(t)) premiosP++;
    if (c && d > 0) c.visita = Math.max(c.visita, t);
  });

  // Ventas del punto de venta (si existe la pestaña)
  const ven = tabla('Ventas');
  const productos = {};
  const tickets = {};
  let sinNumero = 0, totalP = 0, utilidadP = 0, piezasP = 0, hayVentas = false;
  ven.filas.forEach(r => {
    const prod = String(ven.v(r, 'producto')).trim();
    if (!prod) return;
    hayVentas = true;
    const t = tiempo(ven.v(r, 'fecha'));
    const cant = Number(ven.v(r, 'cantidad')) || 1;
    const total = Number(ven.v(r, 'total')) || 0;
    const quien = String(ven.v(r, 'clienta')).trim();
    const m = /JR-[A-Z0-9]{4,}/i.exec(quien);
    const c = m ? porId[m[0].toUpperCase()] : porNombre[normal(quien)];
    if (c) { c.gasto += total; c.visita = Math.max(c.visita, t); if (enPeriodo(t)) c.gastoP += total; }
    if (!enPeriodo(t)) return;
    totalP += total; piezasP += cant; utilidadP += Number(ven.v(r, 'utilidad')) || 0;
    tickets[String(ven.v(r, 'venta')) || 'sin número ' + (++sinNumero)] = 1;
    const k = normal(prod).replace(/ \(\d+\)$/, '');
    const x = productos[k] || (productos[k] = { nombre: prod.replace(/ \(\d+\)$/, ''), piezas: 0, total: 0 });
    x.piezas += cant; x.total += total;
  });

  // Apartados y abonos
  const aps = leerApartados();
  const abiertos = aps.filter(a => a.estado === 'abierto');
  const porCobrar = abiertos.reduce((s, a) => s + Math.max(0, a.total - a.pagado), 0);
  const vencidos = abiertos.filter(a => tiempo(a.limite) && tiempo(a.limite) < ahora).length;
  const abonos = filas(HOJA_ABONOS, COLS_ABONO);
  const abonosP = abonos.reduce((s, b) => s + (enPeriodo(tiempo(b.fecha)) ? Number(b.monto) || 0 : 0), 0);
  abonos.forEach(b => { const c = porId[String(b.cliente).toUpperCase()]; if (c) c.visita = Math.max(c.visita, tiempo(b.fecha)); });
  const apartadas = {};
  aps.filter(a => a.estado !== 'cancelado' && enPeriodo(tiempo(a.alta))).forEach(a => {
    const k = normal(a.prenda); const x = apartadas[k] || (apartadas[k] = { nombre: a.prenda, piezas: 0, total: 0 });
    x.piezas++; x.total += a.total;
  });

  const dia = (t) => t ? Math.floor((ahora - t) / 864e5) : null;
  const pubC = (c) => ({ id: c.id, nombre: c.nombre, tel: c.tel, sellos: c.sellos, premios: c.premios,
    compras: Math.max(0, c.compras), comprasP: Math.max(0, c.comprasP), gasto: c.gasto, gastoP: c.gastoP, dias: dia(c.visita) });
  const top = (o) => Object.keys(o).map(k => o[k]).sort((a, b) => b.piezas - a.piezas || b.total - a.total).slice(0, 10);

  const mejores = clientes
    .filter(c => dias ? (c.comprasP > 0 || c.gastoP > 0) : (c.compras > 0 || c.gasto > 0 || c.premios > 0))
    .sort((a, b) => dias
      ? (b.gastoP - a.gastoP || b.comprasP - a.comprasP || a.visita - b.visita)
      : (b.gasto - a.gasto || (b.compras + b.premios * meta) - (a.compras + a.premios * meta)))
    .slice(0, 15).map(pubC);
  const ausentes = clientes
    .filter(c => c.tel.length === 10 && c.visita && ahora - c.visita >= sinVolver * 864e5)
    .sort((a, b) => (b.compras + b.premios * meta) - (a.compras + a.premios * meta) || b.gasto - a.gasto || a.visita - b.visita)
    .slice(0, 60).map(pubC);
  const casiPremio = clientes.filter(c => c.sellos === meta - 1 && c.tel.length === 10).map(pubC);

  return {
    ok: true, dias, sinVolver, meta, hayVentas,
    totales: {
      clientas: clientes.length, nuevas: clientes.filter(c => enPeriodo(c.alta)).length,
      sellos: Math.max(0, sellosP), premios: premiosP,
      ventas: totalP, utilidad: utilidadP, piezas: piezasP, tickets: Object.keys(tickets).length,
      abonos: abonosP, apartadosAbiertos: abiertos.length, porCobrar, vencidos,
    },
    masVendido: top(productos), masApartado: top(apartadas),
    mejores, ausentes, casiPremio,
  };
}
// Lee una pestaña completa; v(fila, 'nombre') busca la columna cuyo encabezado empieza con ese nombre
function tabla(nombre) {
  const h = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nombre);
  if (!h || h.getLastRow() < 2) return { filas: [], v: () => '' };
  const datos = h.getDataRange().getValues();
  const enc = datos.shift().map(normal);
  const cache = {};
  const col = (k) => cache[k] !== undefined ? cache[k] : (cache[k] = enc.findIndex(e => e === k || e.indexOf(k) === 0));
  return { filas: datos, v: (r, k) => { const i = col(k); return i < 0 || r[i] == null ? '' : r[i]; } };
}
function normal(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase(); }
// Fechas de la hoja: objeto fecha, texto ISO o "dd/mm/aaaa hh:mm"
function tiempo(v) {
  if (!v) return 0;
  if (v instanceof Date) return v.getTime() || 0;
  const s = String(v).trim();
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(s);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)).getTime();
  const t = new Date(s).getTime();
  return isNaN(t) ? 0 : t;
}
