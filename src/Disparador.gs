/**
 * ═══════════════════════════════════════════════════════════════════
 *  AUTOMATED LEAD NURTURING EMAIL TRIGGER
 *  Disparador automático de correos informativos para leads
 *  Disparador.gs: motor, menú y activadores.
 *  No necesita cambios para añadir programas (eso va en Config.gs).
 *  Autor: Carlos Joel Santiago Ormeño Mendívil · v1.5 · 2026-12
 *  © 2026 Todos los derechos reservados.
 * ═══════════════════════════════════════════════════════════════════
 *  Cada ejecución:
 *   1. Bloquea el script (dos ejecuciones simultáneas no envían doble).
 *   2. Por cada programa activo toma SOLO las filas con C y D vacías.
 *   3. Cruza Mes + Año con la pestaña Calendario → Fin Admisión / Inicio.
 *   4. Personaliza la plantilla, envía y marca ☑️ + fecha en C y D.
 *   5. Registra todo en Log_Envios; si hay incidencias, avisa por correo
 *      (máximo una alerta al día).
 */

const MESES_ = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
  'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];
const PARTICULAS_ = ['de', 'del', 'la', 'las', 'los', 'y', 'e', 'da', 'das', 'do', 'dos', 'di', 'van', 'von'];
const REGEX_CORREO_ = /^[^\s@,;:<>()\[\]"]+@[^\s@,;:<>()\[\]"]+\.[a-z]{2,}$/i;
const REGEX_MARCADOR_ = /\[[A-ZÁÉÍÓÚÑ][^\]\n<>]{1,40}\]/g;
const TTL_CACHE_ = 21600;   // 6 horas
const PLANTILLAS_ = {};
const IMAGENES_ = {};

// ═════════════════════════ ENTRADA PRINCIPAL ═════════════════════════

/** La ejecuta el activador por tiempo. También se puede correr a mano. */
function procesarEnvios() {
  return ejecutar_({ simular: false });
}

function ejecutar_(opciones) {
  const simular = !!(opciones && opciones.simular);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    console.warn('Otra ejecución está en curso; se omite esta.');
    return null;
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const ctx = {
    ss: ss,
    simular: simular,
    tz: ss.getSpreadsheetTimeZone(),
    inicio: Date.now(),
    cache: CacheService.getScriptCache(),
    calendario: null,
    log: [],
    resumen: { enviados: 0, simulados: [], errores: [], detenido: '' },
  };

  try {
    for (const prog of PROGRAMAS) {
      if (!prog.activo) continue;
      try {
        procesarPrograma_(prog, ctx);
      } catch (e) {
        registrarIncidencia_(ctx, prog, '-', null, 'GENERAL', e.message, true, null);
      }
      if (ctx.resumen.detenido) break;
    }
  } finally {
    if (!simular) {
      try { escribirLog_(ctx); } catch (e) { console.error('Log: ' + e.message); }
      try { alertar_(ctx); } catch (e) { console.error('Alerta: ' + e.message); }
    }
    lock.releaseLock();
  }

  console.log('Enviados: ' + ctx.resumen.enviados +
    ' | Incidencias nuevas: ' + ctx.resumen.errores.length +
    (ctx.resumen.detenido ? ' | Detenido: ' + ctx.resumen.detenido : ''));
  return ctx.resumen;
}

// ═════════════════════════ PROCESO POR PROGRAMA ══════════════════════

function procesarPrograma_(prog, ctx) {
  const col = Object.assign({}, CONFIG.COL, prog.columnas || {});
  const hoja = ctx.ss.getSheetByName(prog.hoja);
  if (!hoja) throw new Error('No existe la pestaña "' + prog.hoja + '".');

  const ultima = hoja.getLastRow();
  if (ultima < CONFIG.FILA_INICIO) return;
  const ancho = Math.max(col.NOMBRE, col.CORREO, col.CONTROL, col.FECHA_ENVIO, col.MES, col.ANIO);
  const filas = hoja.getRange(CONFIG.FILA_INICIO, 1, ultima - CONFIG.FILA_INICIO + 1, ancho)
    .getDisplayValues();

  // Regla principal: solo filas con C y D vacías (y con algún dato del lead)
  const pendientes = [];
  for (let i = 0; i < filas.length; i++) {
    const f = filas[i];
    if (celda_(f, col.CONTROL) !== '' || celda_(f, col.FECHA_ENVIO) !== '') continue;
    if (celda_(f, col.NOMBRE) === '' && celda_(f, col.CORREO) === '') continue;
    pendientes.push({ fila: CONFIG.FILA_INICIO + i, f: f });
  }
  if (!pendientes.length) return;

  const plantilla = cargarPlantilla_(prog);
  const recursos = { plantilla: plantilla, imagenes: cargarImagenes_(prog, plantilla) };
  if (!ctx.calendario) ctx.calendario = leerCalendario_(ctx);

  for (const p of pendientes) {
    if (debeDetenerse_(ctx)) return;
    procesarFila_(prog, col, hoja, recursos, p, ctx);
  }
}

function procesarFila_(prog, col, hoja, recursos, p, ctx) {
  const f = p.f;
  const fila = p.fila;
  const crudo = {
    nombre: celda_(f, col.NOMBRE),
    correo: celda_(f, col.CORREO).toLowerCase(),
    mes: celda_(f, col.MES),
    anio: celda_(f, col.ANIO),
  };
  const d = { nombre: crudo.nombre, correo: crudo.correo, periodo: (crudo.mes + ' ' + crudo.anio).trim() };

  // 1) Validaciones (las temporales se reintentan en la siguiente ejecución)
  if ([crudo.nombre, crudo.correo, crudo.mes, crudo.anio].some(esErrorCelda_)) {
    return registrarIncidencia_(ctx, prog, fila, d, 'CARGANDO',
      'Hay celdas con error o cargando (IMPORTRANGE). Se reintentará.', false, null);
  }
  if (!crudo.nombre || !crudo.correo || !crudo.mes || !crudo.anio) {
    return registrarIncidencia_(ctx, prog, fila, d, 'INCOMPLETO',
      'Faltan datos (nombre, correo, mes o año). Se reintentará.', false, null);
  }
  if (!REGEX_CORREO_.test(crudo.correo)) {
    return registrarIncidencia_(ctx, prog, fila, d, 'CORREO_INVALIDO',
      'Correo con formato inválido. Corrígelo en la BD y borra el ⚠️ de la columna C para reintentar.',
      true, { hoja: hoja, col: col });
  }

  // 2) Cruce con Calendario (Mes + Año)
  const fechas = ctx.calendario[normalizarAnio_(crudo.anio) + '|' + normalizarMes_(crudo.mes)];
  if (!fechas) {
    return registrarIncidencia_(ctx, prog, fila, d, 'PERIODO',
      'El periodo "' + d.periodo + '" no está en la pestaña ' + CONFIG.HOJA_CALENDARIO + '. Se reintentará.',
      true, null);
  }

  const nombre = formatearNombre_(crudo.nombre);
  d.nombre = nombre;
  const datos = {
    nombre: nombre,
    primerNombre: nombre.split(' ')[0],
    finAdmision: fechas.fin,
    inicioClases: fechas.ini,
    descuento: descuentoPara_(prog, crudo.anio, crudo.mes),
  };
  if (!datos.descuento && recursos.plantilla.indexOf('[Descuento pronto pago]') >= 0) {
    return registrarIncidencia_(ctx, prog, fila, d, 'DESCUENTO',
      'No hay regla de descuento por pronto pago para el periodo "' + d.periodo + '" (Config.gs). Se reintentará.',
      true, null);
  }

  if (ctx.simular) {
    ctx.resumen.simulados.push({
      programa: prog.id, fila: fila, nombre: nombre, correo: crudo.correo,
      periodo: d.periodo, fin: fechas.fin, ini: fechas.ini, descuento: datos.descuento,
    });
    return;
  }

  // 3) Protección anti-duplicado: si ya se envió y no se llegó a marcar, solo marcar
  const claveEnvio = 'ENV|' + prog.id + '|' + fila + '|' + crudo.correo;
  if (ctx.cache.get(claveEnvio)) {
    marcarEnviado_(hoja, fila, col, ctx.tz);
    return;
  }

  if (MailApp.getRemainingDailyQuota() < 1) {
    ctx.resumen.detenido = 'Cuota diaria de correos agotada';
    return registrarIncidencia_(ctx, prog, fila, d, 'CUOTA',
      'Se agotó la cuota diaria de envío. Se retomará automáticamente mañana.', true, null);
  }

  // 4) Envío
  const correo = construirCorreo_(prog, recursos.plantilla, datos);
  try {
    MailApp.sendEmail({
      to: crudo.correo,
      subject: correo.asunto,
      htmlBody: correo.html,
      body: correo.texto,
      inlineImages: recursos.imagenes,
      name: CONFIG.NOMBRE_REMITENTE,
      replyTo: CONFIG.RESPONDER_A,
    });
  } catch (e) {
    const permanente = /invalid email|correo.*no v[aá]lido|inv[aá]lid/i.test(e.message);
    if (/too many times|demasiadas veces/i.test(e.message)) ctx.resumen.detenido = 'Límite diario de envío alcanzado';
    return registrarIncidencia_(ctx, prog, fila, d, permanente ? 'CORREO_INVALIDO' : 'ENVIO',
      'Falló el envío: ' + e.message, true, permanente ? { hoja: hoja, col: col } : null);
  }

  // 5) Marcar ☑️ + fecha
  ctx.cache.put(claveEnvio, '1', TTL_CACHE_);
  marcarEnviado_(hoja, fila, col, ctx.tz);
  ctx.resumen.enviados++;
  ctx.log.push(filaLog_(prog, fila, d, 'ENVIADO',
    'Cierre ' + fechas.fin + ' · Inicio ' + fechas.ini + (datos.descuento ? ' · Dscto. ' + datos.descuento : '')));
}

function debeDetenerse_(ctx) {
  if (ctx.resumen.detenido) return true;
  if (!ctx.simular && ctx.resumen.enviados >= CONFIG.MAX_ENVIOS_POR_EJECUCION) {
    ctx.resumen.detenido = 'Límite de ' + CONFIG.MAX_ENVIOS_POR_EJECUCION + ' envíos por ejecución';
    return true;
  }
  if (Date.now() - ctx.inicio > CONFIG.TIEMPO_MAX_MS) {
    ctx.resumen.detenido = 'Tiempo máximo por ejecución';
    return true;
  }
  return false;
}

function marcarEnviado_(hoja, fila, col, tz) {
  const hoy = Utilities.parseDate(Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'), tz, 'yyyy-MM-dd');
  hoja.getRange(fila, col.CONTROL).setValue(CONFIG.MARCA_ENVIADO);
  hoja.getRange(fila, col.FECHA_ENVIO).setNumberFormat(CONFIG.FORMATO_FECHA).setValue(hoy);
  SpreadsheetApp.flush();
}

// ═════════════════════════ CALENDARIO ════════════════════════════════

function leerCalendario_(ctx) {
  const hoja = ctx.ss.getSheetByName(CONFIG.HOJA_CALENDARIO);
  if (!hoja) throw new Error('No existe la pestaña "' + CONFIG.HOJA_CALENDARIO + '".');
  const n = hoja.getLastRow();
  if (n < 2) throw new Error('La pestaña ' + CONFIG.HOJA_CALENDARIO + ' está vacía (¿IMPORTRANGE cargando o sin permiso?).');

  const c = CONFIG.COL_CAL;
  const ancho = Math.max(c.ANIO, c.MES, c.FIN_ADMISION, c.INICIO_CLASES);
  const rango = hoja.getRange(2, 1, n - 1, ancho);
  const valores = rango.getValues();
  const visibles = rango.getDisplayValues();

  const mapa = {};
  for (let i = 0; i < valores.length; i++) {
    const anio = normalizarAnio_(visibles[i][c.ANIO - 1]);
    const mes = normalizarMes_(visibles[i][c.MES - 1]);
    const fin = fechaTexto_(valores[i][c.FIN_ADMISION - 1], visibles[i][c.FIN_ADMISION - 1], ctx.tz);
    const ini = fechaTexto_(valores[i][c.INICIO_CLASES - 1], visibles[i][c.INICIO_CLASES - 1], ctx.tz);
    if (anio && mes && fin && ini) mapa[anio + '|' + mes] = { fin: fin, ini: ini };
  }
  return mapa;
}

function fechaTexto_(valor, visible, tz) {
  if (Object.prototype.toString.call(valor) === '[object Date]' && !isNaN(valor.getTime())) {
    return Utilities.formatDate(valor, tz, 'dd/MM/yyyy');
  }
  const t = String(visible == null ? '' : visible).trim();
  return (t && !esErrorCelda_(t)) ? t : '';
}

// ═════════════════════════ PLANTILLA Y CORREO ════════════════════════

function mapaReemplazos_(d) {
  return {
    '[Nombres y Apellidos]': d.nombre,
    '[Primer nombre]': d.primerNombre,
    '[Fin Admisión]': d.finAdmision,
    '[Inicio de clases]': d.inicioClases,
    '[Descuento pronto pago]': d.descuento,
  };
}

/**
 * Descuento por pronto pago según el periodo del lead (Año + Mes).
 * Toma la regla con el "desde" (AAAA-MM) más reciente que no supere el periodo.
 */
function descuentoPara_(prog, anio, mes) {
  const reglas = (prog.descuentoProntoPago || CONFIG.DESCUENTO_PRONTO_PAGO || []).slice()
    .sort(function (a, b) { return a.desde < b.desde ? -1 : (a.desde > b.desde ? 1 : 0); });
  const i = MESES_.indexOf(normalizarMes_(mes));
  const a = normalizarAnio_(anio);
  if (i < 0 || a.length !== 4) return '';
  const periodo = a + '-' + ('0' + (i + 1)).slice(-2);
  let valor = '';
  reglas.forEach(function (r) { if (String(r.desde) <= periodo) valor = String(r.valor); });
  return valor;
}

function cargarPlantilla_(prog) {
  if (PLANTILLAS_[prog.plantilla]) return PLANTILLAS_[prog.plantilla];
  let html;
  try {
    html = HtmlService.createTemplateFromFile(prog.plantilla).getRawContent();
  } catch (e) {
    throw new Error('No se encontró la plantilla "' + prog.plantilla + '.html" en el proyecto de Apps Script.');
  }
  html = html.normalize('NFC');

  // Seguridad: no enviar si la plantilla o el asunto tienen marcadores que el script no sabe llenar
  const validos = Object.keys(mapaReemplazos_({}));
  const encontrados = (html + ' ' + prog.asunto).match(REGEX_MARCADOR_) || [];
  const desconocidos = encontrados.filter(function (m) { return validos.indexOf(m) < 0; });
  if (desconocidos.length) {
    throw new Error('La plantilla o el asunto de ' + prog.id + ' tienen marcadores sin dato: ' +
      desconocidos.filter(function (m, i, a) { return a.indexOf(m) === i; }).join(', '));
  }
  PLANTILLAS_[prog.plantilla] = html;
  return html;
}

/**
 * Imágenes incrustadas (CID). Lee solo las que la plantilla usa (src="cid:clave")
 * desde archivos HTML del proyecto con la imagen en base64 (CONFIG.IMAGENES +
 * imagenes del programa). Si falta alguna, no se envía: así nunca sale un correo
 * con imágenes rotas.
 */
function cargarImagenes_(prog, plantilla) {
  const mapa = Object.assign({}, CONFIG.IMAGENES || {}, prog.imagenes || {});
  const usadas = {};
  (plantilla.match(/src\s*=\s*["']cid:([\w.-]+)["']/gi) || []).forEach(function (m) {
    usadas[m.replace(/^src\s*=\s*["']cid:|["']$/gi, '')] = true;
  });
  const blobs = {};
  Object.keys(usadas).forEach(function (cid) {
    if (!mapa[cid]) {
      throw new Error('La plantilla ' + prog.plantilla + ' usa "cid:' + cid +
        '" pero no está definida en CONFIG.IMAGENES ni en imagenes de ' + prog.id + '.');
    }
    blobs[cid] = leerImagen_(mapa[cid], cid);
  });
  return blobs;
}

function leerImagen_(archivo, cid) {
  if (IMAGENES_[archivo]) return IMAGENES_[archivo];
  let txt;
  try {
    txt = HtmlService.createTemplateFromFile(archivo).getRawContent();
  } catch (e) {
    throw new Error('No se encontró el archivo de imagen "' + archivo + '.html" en el proyecto de Apps Script.');
  }
  const prefijo = txt.match(/data:(image\/[\w.+-]+);base64,/);
  const b64 = txt.replace(/data:image\/[\w.+-]+;base64,/, '').replace(/[^A-Za-z0-9+/=]/g, '');
  if (b64.length < 100) throw new Error('El archivo "' + archivo + '.html" no contiene una imagen en base64.');
  const bytes = Utilities.base64Decode(b64);
  const mime = prefijo ? prefijo[1] : tipoImagen_(bytes);
  const ext = mime.split('/')[1].replace('jpeg', 'jpg');
  IMAGENES_[archivo] = Utilities.newBlob(bytes, mime, cid + '.' + ext);
  return IMAGENES_[archivo];
}

function tipoImagen_(b) {
  const u = function (i) { return (b[i] + 256) % 256; };   // bytes con signo en Apps Script
  if (u(0) === 0xFF && u(1) === 0xD8) return 'image/jpeg';
  if (u(0) === 0x47 && u(1) === 0x49) return 'image/gif';
  return 'image/png';
}

function construirCorreo_(prog, plantilla, datos) {
  const r = mapaReemplazos_(datos);
  let html = plantilla;
  let asunto = prog.asunto;
  Object.keys(r).forEach(function (k) {
    html = html.split(k).join(escaparHtml_(r[k]));
    asunto = asunto.split(k).join(r[k]);
  });
  return { html: html, asunto: asunto, texto: htmlATexto_(html) };
}

/** Versión de texto plano: mejora la entregabilidad y la lectura en clientes sin HTML. */
function htmlATexto_(html) {
  return html
    .replace(/<head[\s\S]*?<\/head>/i, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, function (m, url, txt) {
      const limpio = txt.replace(/<[^>]+>/g, '').trim();
      return url.indexOf('mailto:') === 0 ? limpio : limpio + ' (' + url + ')';
    })
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|h1|h2|h3|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&bull;/g, '•').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .split('\n').map(function (l) { return l.replace(/[ \t]+/g, ' ').trim(); }).join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ═════════════════════════ REGISTRO Y ALERTAS ════════════════════════

/**
 * Registra una incidencia. Las repetidas (misma fila y motivo) se anotan
 * una sola vez cada 6 h para no llenar el log.
 * marcar = { hoja, col } → escribe ⚠️ en C (solo errores permanentes).
 */
function registrarIncidencia_(ctx, prog, fila, d, codigo, motivo, alertar, marcar) {
  const item = { programa: prog.id, fila: fila, codigo: codigo, motivo: motivo, alertar: alertar };
  if (ctx.simular) { ctx.resumen.errores.push(item); return; }

  if (marcar && CONFIG.MARCAR_ERRORES) {
    marcar.hoja.getRange(fila, marcar.col.CONTROL).setValue(CONFIG.MARCA_ERROR);
    SpreadsheetApp.flush();
  }

  const clave = 'ERR|' + prog.id + '|' + fila + '|' + codigo;
  if (ctx.cache.get(clave)) return;
  ctx.cache.put(clave, '1', TTL_CACHE_);
  ctx.resumen.errores.push(item);
  ctx.log.push(filaLog_(prog, fila, d, codigo, motivo));
}

function filaLog_(prog, fila, d, estado, detalle) {
  d = d || {};
  return [new Date(), prog.id, fila, seguro_(d.nombre), seguro_(d.correo), seguro_(d.periodo), estado, seguro_(detalle)];
}

function escribirLog_(ctx) {
  if (!ctx.log.length) return;
  let hoja = ctx.ss.getSheetByName(CONFIG.HOJA_LOG);
  if (!hoja) {
    hoja = ctx.ss.insertSheet(CONFIG.HOJA_LOG);
    hoja.getRange(1, 1, 1, 8)
      .setValues([['Fecha y hora', 'Programa', 'Fila', 'Nombre', 'Correo', 'Periodo', 'Estado', 'Detalle']])
      .setFontWeight('bold');
    hoja.setFrozenRows(1);
  }
  const desde = hoja.getLastRow() + 1;
  hoja.getRange(desde, 1, ctx.log.length, 8).setValues(ctx.log);
  hoja.getRange(desde, 1, ctx.log.length, 1).setNumberFormat('dd/mm/yyyy hh:mm');
}

function alertar_(ctx) {
  const relevantes = ctx.resumen.errores.filter(function (e) { return e.alertar; });
  if (!relevantes.length) return;
  const props = PropertiesService.getScriptProperties();
  const hoy = Utilities.formatDate(new Date(), ctx.tz, 'yyyy-MM-dd');
  if (props.getProperty('ULTIMA_ALERTA') === hoy) return;

  const destino = CONFIG.CORREO_ALERTAS || Session.getEffectiveUser().getEmail();
  if (!destino) return;
  const lineas = relevantes.slice(0, 30).map(function (e) {
    return '• ' + e.programa + ' · fila ' + e.fila + ': ' + e.motivo;
  });
  MailApp.sendEmail(destino,
    '⚠️ Disparador de correos informativos: incidencias del ' + hoy,
    'El disparador detectó incidencias que requieren revisión:\n\n' + lineas.join('\n') +
    (relevantes.length > 30 ? '\n…y ' + (relevantes.length - 30) + ' más.' : '') +
    '\n\nDetalle completo en la pestaña "' + CONFIG.HOJA_LOG + '" de: ' + ctx.ss.getUrl() +
    '\n\n(Se envía como máximo una alerta al día.)');
  props.setProperty('ULTIMA_ALERTA', hoy);
}

// ═════════════════════════ MENÚ Y ACTIVADORES ════════════════════════

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('📧 Disparador')
    .addItem('🔍 Simular (no envía nada)', 'menuSimular')
    .addItem('✉️ Enviarme un correo de prueba', 'menuPrueba')
    .addItem('▶️ Enviar pendientes ahora', 'menuEnviarAhora')
    .addSeparator()
    .addItem('⏱️ Activar envío automático', 'activarDisparador')
    .addItem('⏹️ Desactivar envío automático', 'desactivarDisparador')
    .addItem('ℹ️ Estado', 'menuEstado')
    .addToUi();
}

function menuSimular() {
  const r = ejecutar_({ simular: true });
  if (!r) return avisar_('Hay otra ejecución en curso. Intenta en un minuto.');
  const lista = r.simulados.slice(0, 15).map(function (s) {
    return '• ' + s.programa + ' · fila ' + s.fila + ' · ' + s.nombre + ' · ' + s.correo +
      '\n   ' + s.periodo + ' → cierre ' + s.fin + ' / inicio ' + s.ini +
      (s.descuento ? ' · dscto. ' + s.descuento : '');
  }).join('\n');
  avisar_('SIMULACIÓN (no se envió ni marcó nada)\n\nSe enviarían ' + r.simulados.length + ' correo(s).' +
    (lista ? '\n\n' + lista : '') + (r.simulados.length > 15 ? '\n…' : '') + resumenIncidencias_(r));
}

function menuEnviarAhora() {
  const r = ejecutar_({ simular: false });
  if (!r) return avisar_('Hay otra ejecución en curso. Intenta en un minuto.');
  avisar_('Correos enviados: ' + r.enviados +
    (r.detenido ? '\nSe detuvo por: ' + r.detenido + ' (continúa en la siguiente ejecución).' : '') +
    resumenIncidencias_(r));
}

function menuPrueba() {
  const ui = SpreadsheetApp.getUi();
  const yo = Session.getEffectiveUser().getEmail();
  const resp = ui.prompt('Correo de prueba',
    'Correo destino (déjalo vacío para enviarlo a ' + yo + '):', ui.ButtonSet.OK_CANCEL);
  if (resp.getSelectedButton() !== ui.Button.OK) return;
  const destino = resp.getResponseText().trim() || yo;
  if (!REGEX_CORREO_.test(destino)) return ui.alert('El correo "' + destino + '" no es válido.');
  const enviados = enviarPrueba_(destino);
  ui.alert('Prueba enviada a ' + destino + ' (no se marcó nada en la hoja):\n\n' + enviados.join('\n'));
}

/** Envía un correo por programa activo con datos reales de la última fila útil. No marca nada. */
function enviarPrueba_(destino) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const calendario = leerCalendario_({ ss: ss, tz: ss.getSpreadsheetTimeZone() });
  const salida = [];
  PROGRAMAS.filter(function (p) { return p.activo; }).forEach(function (prog) {
    const datos = datosMuestra_(ss, prog, calendario);
    const plantilla = cargarPlantilla_(prog);
    const c = construirCorreo_(prog, plantilla, datos);
    MailApp.sendEmail({
      to: destino, subject: '[PRUEBA] ' + c.asunto, htmlBody: c.html, body: c.texto,
      inlineImages: cargarImagenes_(prog, plantilla),
      name: CONFIG.NOMBRE_REMITENTE, replyTo: CONFIG.RESPONDER_A,
    });
    salida.push('• ' + prog.id + ': datos de la fila ' + datos.fila +
      ' (cierre ' + datos.finAdmision + ' / inicio ' + datos.inicioClases +
      (datos.descuento ? ' / dscto. ' + datos.descuento : '') + ')');
  });
  return salida;
}

function datosMuestra_(ss, prog, calendario) {
  const col = Object.assign({}, CONFIG.COL, prog.columnas || {});
  const hoja = ss.getSheetByName(prog.hoja);
  if (!hoja) throw new Error('No existe la pestaña "' + prog.hoja + '".');
  const ultima = hoja.getLastRow();
  if (ultima >= CONFIG.FILA_INICIO) {
    const desde = Math.max(CONFIG.FILA_INICIO, ultima - 49);
    const ancho = Math.max(col.NOMBRE, col.CORREO, col.CONTROL, col.FECHA_ENVIO, col.MES, col.ANIO);
    const filas = hoja.getRange(desde, 1, ultima - desde + 1, ancho).getDisplayValues();
    for (let i = filas.length - 1; i >= 0; i--) {
      const f = filas[i];
      const fechas = calendario[normalizarAnio_(celda_(f, col.ANIO)) + '|' + normalizarMes_(celda_(f, col.MES))];
      if (celda_(f, col.NOMBRE) && fechas) {
        const nombre = formatearNombre_(celda_(f, col.NOMBRE));
        return { fila: desde + i, nombre: nombre, primerNombre: nombre.split(' ')[0],
          finAdmision: fechas.fin, inicioClases: fechas.ini,
          descuento: descuentoPara_(prog, celda_(f, col.ANIO), celda_(f, col.MES)) };
      }
    }
  }
  const hoy = new Date();
  return { fila: '-', nombre: 'Nombre de Prueba', primerNombre: 'Nombre',
    finAdmision: 'dd/mm/aaaa', inicioClases: 'dd/mm/aaaa',
    descuento: descuentoPara_(prog, hoy.getFullYear(), hoy.getMonth() + 1) };
}

function activarDisparador() {
  if ([1, 5, 10, 15, 30].indexOf(CONFIG.MINUTOS_DISPARADOR) < 0) {
    throw new Error('MINUTOS_DISPARADOR debe ser 1, 5, 10, 15 o 30.');
  }
  borrarDisparadores_();
  ScriptApp.newTrigger('procesarEnvios').timeBased().everyMinutes(CONFIG.MINUTOS_DISPARADOR).create();
  avisar_('✅ Envío automático ACTIVADO.\n\nRevisará las pestañas cada ' + CONFIG.MINUTOS_DISPARADOR +
    ' minutos.\nLos correos saldrán desde: ' + Session.getEffectiveUser().getEmail());
}

function desactivarDisparador() {
  const n = borrarDisparadores_();
  avisar_(n ? '⏹️ Envío automático DESACTIVADO.' : 'No había un envío automático activo con tu cuenta.');
}

function borrarDisparadores_() {
  let n = 0;
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'procesarEnvios') { ScriptApp.deleteTrigger(t); n++; }
  });
  return n;
}

function menuEstado() {
  const activos = ScriptApp.getProjectTriggers()
    .filter(function (t) { return t.getHandlerFunction() === 'procesarEnvios'; }).length;
  const progs = PROGRAMAS.map(function (p) {
    return (p.activo ? '🟢 ' : '⚪ ') + p.id + ' → pestaña "' + p.hoja + '", plantilla ' + p.plantilla + '.html';
  }).join('\n');
  avisar_('Envío automático: ' + (activos ? 'ACTIVO (cada ' + CONFIG.MINUTOS_DISPARADOR + ' min)' : 'INACTIVO') +
    '\nCuenta: ' + Session.getEffectiveUser().getEmail() +
    '\nCuota de correos disponible hoy: ' + MailApp.getRemainingDailyQuota() +
    '\n\nProgramas:\n' + progs);
}

function resumenIncidencias_(r) {
  if (!r.errores.length) return '';
  return '\n\nIncidencias (' + r.errores.length + '):\n' + r.errores.slice(0, 10).map(function (e) {
    return '• ' + e.programa + ' · fila ' + e.fila + ': ' + e.motivo;
  }).join('\n') + (r.errores.length > 10 ? '\n…ver pestaña ' + CONFIG.HOJA_LOG : '');
}

function avisar_(msg) {
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { console.log(msg); }
}

// ═════════════════════════ UTILIDADES ════════════════════════════════

function celda_(f, n) {
  const v = f[n - 1];
  return String(v == null ? '' : v).trim();
}

function esErrorCelda_(v) {
  return /^#|^(loading|cargando)/i.test(String(v).trim());
}

function normalizarMes_(m) {
  let s = String(m).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/^\d{1,2}$/.test(s)) s = MESES_[parseInt(s, 10) - 1] || s;
  return s === 'septiembre' ? 'setiembre' : s;
}

function normalizarAnio_(a) {
  return String(a).replace(/\D/g, '');
}

function formatearNombre_(nombre) {
  const limpio = String(nombre).replace(/\s+/g, ' ').trim();
  if (!CONFIG.NOMBRE_EN_TITULO) return limpio;
  if (limpio !== limpio.toLowerCase() && limpio !== limpio.toUpperCase()) return limpio;
  return limpio.toLowerCase().split(' ').map(function (p, i) {
    if (i > 0 && PARTICULAS_.indexOf(p) >= 0) return p;
    return p.replace(/(^|[-'’])(\p{L})/gu, function (m, a, b) { return a + b.toUpperCase(); });
  }).join(' ');
}

function escaparHtml_(t) {
  return String(t == null ? '' : t)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Evita que un texto que empiece con = + - @ se interprete como fórmula en el log. */
function seguro_(t) {
  t = String(t == null ? '' : t);
  return /^[=+\-@]/.test(t) ? "'" + t : t;
}
