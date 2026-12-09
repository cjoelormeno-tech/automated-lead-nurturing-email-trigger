// Pruebas del disparador con datos de prueba (ningún dato real de leads).  Ejecutar:  npm test
const assert = require('assert');
const { buildEnv, limaDate, display } = require('./harness');

let ok = 0;
const t = (nombre, fn) => { fn(); ok++; console.log('✔', nombre); };
const eq = (a, b) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b));

const cal = [
  [2026, 'agosto', limaDate(2026, 7, 24), limaDate(2026, 8, 3)],
  [2026, 'setiembre', limaDate(2026, 8, 28), limaDate(2026, 9, 7)],
  [2026, 'diciembre', limaDate(2026, 11, 27), limaDate(2026, 12, 7)],
  [2027, 'enero', limaDate(2026, 12, 26), limaDate(2027, 1, 4)],
  [2027, 'febrero', limaDate(2027, 1, 23), limaDate(2027, 2, 1)],
];
// Columnas: Nombres y Apellidos · Correo · Control · Fecha de envío · Mes · Año
const leads = () => [
  ['Lucía Fernández Ruiz', 'lucia.fernandez@example.com', '☑️', limaDate(2026, 11, 25), 'diciembre', 2026], // 2 histórico
  ['mateo quispe rojas', 'mateo.quispe@example.com', '', '', 'setiembre', 2026],                           // 3 enviar
  ['Valeria Torres Paz', 'valeria@example', '', '', 'diciembre', 2026],                                    // 4 correo inválido
  ['Diego Salas Vega', 'diego.salas@example.com', '', '', 'marzo', 2030],                                  // 5 periodo inexistente
  ['', '', '', '', '', ''],                                                                                 // 6 vacía
  ['Rosa Huamán Lazo', 'rosa.huaman@example.com', '', limaDate(2026, 11, 30), 'diciembre', 2026],          // 7 D llena → no
  ['ANDREA CASTILLO DE LA TORRE', 'Andrea.Castillo@Example.com ', '', '', 'diciembre', 2026],              // 8 enviar
  ['jorge ramos del pino', 'jorge.ramos@example.com', '', '', 'Septiembre', '2026'],                       // 9 enviar (septiembre)
  ['<b>Ana</b> O\'neill', 'ana.oneill@example.com', '', '', '12', 2026],                                   // 10 enviar (mes numérico)
  ['Pedro Gómez Ríos', 'rebota@example.com', '', '', 'agosto', 2026],                                      // 11 el servidor lo rechaza
  ['Sin correo', '', '', '', 'diciembre', 2026],                                                           // 12 incompleto
];

// ── 1. Simulación ──
const e1 = buildEnv({ MAD: leads() }, cal);
const sim = e1.api.ejecutar_({ simular: true });
t('Simulación: candidatas = filas con C y D vacías y datos válidos', () => eq(sim.simulados.map((s) => s.fila), [3, 8, 9, 10, 11]));
t('Simulación: no envía, no marca, no crea log', () => {
  assert.strictEqual(e1.sent.length, 0); assert.strictEqual(e1.sheets.MAD.data[2][2], ''); assert.ok(!e1.sheets.Log_Envios);
});
t('Simulación: reporta correo inválido, periodo inexistente y fila incompleta', () =>
  eq(sim.errores.map((e) => e.codigo).sort(), ['CORREO_INVALIDO', 'INCOMPLETO', 'PERIODO']));

// ── 2. Ejecución real ──
const r = e1.api.procesarEnvios();
const M = e1.sheets.MAD.data;
const correos = e1.sent.filter((m) => !m.subject.startsWith('⚠️'));
t('Envía 4 correos a los leads válidos', () => {
  assert.strictEqual(r.enviados, 4);
  eq(correos.map((m) => m.to), ['mateo.quispe@example.com', 'andrea.castillo@example.com', 'jorge.ramos@example.com', 'ana.oneill@example.com']);
});
t('Fechas del Calendario según Mes + Año (setiembre 2026 → 28/08/2026 y 07/09/2026)', () => {
  assert.ok(correos[0].htmlBody.includes('Cierre de admisiones:</span> 28/08/2026'));
  assert.ok(correos[0].htmlBody.includes('Inicio de clases:</span> 07/09/2026'));
});
t('"Septiembre" y mes numérico "12" se reconocen', () => {
  assert.ok(correos[2].htmlBody.includes('28/08/2026'));
  assert.ok(correos[3].htmlBody.includes('27/11/2026') && correos[3].htmlBody.includes('07/12/2026'));
});
t('Nombre en formato título (con partículas) y escapado contra HTML', () => {
  assert.ok(correos[0].htmlBody.includes('>Mateo Quispe Rojas</strong>'));
  assert.ok(correos[1].htmlBody.includes('>Andrea Castillo de la Torre</strong>'));
  assert.ok(correos[2].htmlBody.includes('>Jorge Ramos del Pino</strong>'));
  assert.ok(correos[3].htmlBody.includes('&lt;b&gt;Ana&lt;/b&gt; O&#39;neill'));
});
t('Asunto personalizado con [Primer nombre]', () => assert.ok(correos[0].subject.startsWith('Mateo, estudia la Maestría en Analítica de Datos')));
t('No quedan marcadores sin reemplazar', () => correos.forEach((m) => assert.ok(!/\[(Nombres|Primer|Fin Adm|Inicio de|Descuento)/.test(m.htmlBody + m.subject))));
t('Remitente, responder-a y versión en texto plano', () => {
  const m = correos[0];
  assert.strictEqual(m.name, 'Posgrado Virtual | Universidad Demo');
  assert.strictEqual(m.replyTo, 'admisiones@universidad.example');
  assert.ok(m.body.includes('Mateo Quispe Rojas') && m.body.includes('28/08/2026') && !m.body.includes('<'));
});
t('Imágenes incrustadas (CID): header, logo, logoFooter, iconoChat', () => {
  correos.forEach((m) => eq(Object.keys(m.inlineImages).sort(), ['header', 'iconoChat', 'logo', 'logoFooter']));
  const im = correos[0].inlineImages;
  assert.strictEqual(im.header.mime, 'image/jpeg'); assert.strictEqual(im.logo.mime, 'image/png');
  assert.strictEqual((im.header.bytes[0] + 256) % 256, 0xFF);
});
t('Marca ☑️ y fecha (dd/mm/yyyy) en C y D', () => {
  [3, 8, 9, 10].forEach((f) => {
    assert.strictEqual(M[f - 1][2], '☑️'); assert.ok(M[f - 1][3] instanceof Date);
    assert.strictEqual(e1.sheets.MAD.formats[`${f},4`], 'dd/mm/yyyy');
  });
});
t('Histórico y fila con D llena no se tocan', () => { assert.strictEqual(display(M[1][3]), '25/11/2026'); assert.strictEqual(M[6][2], ''); });
t('Correo inválido → ⚠️ en C y D vacía', () => { assert.strictEqual(M[3][2], '⚠️'); assert.strictEqual(M[3][3], ''); });
t('Rechazo del servidor por correo inválido → ⚠️', () => assert.strictEqual(M[10][2], '⚠️'));
t('Periodo inexistente → sin marca (se reintenta)', () => { assert.strictEqual(M[4][2], ''); assert.strictEqual(M[4][3], ''); });
t('Log_Envios: 4 ENVIADO + 4 incidencias', () => {
  const estados = e1.sheets.Log_Envios.data.slice(1).map((x) => x[6]);
  assert.strictEqual(estados.filter((x) => x === 'ENVIADO').length, 4);
  eq(estados.filter((x) => x !== 'ENVIADO').sort(), ['CORREO_INVALIDO', 'CORREO_INVALIDO', 'INCOMPLETO', 'PERIODO']);
});
t('Una sola alerta al responsable', () => {
  const al = e1.sent.filter((m) => m.subject.startsWith('⚠️'));
  assert.strictEqual(al.length, 1); assert.strictEqual(al[0].to, 'responsable@universidad.example');
});

// ── 3. Segunda ejecución ──
const antes = e1.sent.length, logAntes = e1.sheets.Log_Envios.data.length;
const r2 = e1.api.procesarEnvios();
t('Segunda ejecución: no reenvía ni duplica log ni alerta', () => {
  assert.strictEqual(r2.enviados, 0); assert.strictEqual(e1.sent.length, antes); assert.strictEqual(e1.sheets.Log_Envios.data.length, logAntes);
});

// ── 4. Llega un lead nuevo (p. ej. por IMPORTRANGE) ──
e1.sheets.MAD.data.push(['sofia linares', 'sofia.linares@example.com', '', '', 'diciembre', 2026]);
const r3 = e1.api.procesarEnvios();
t('Lead nuevo → se envía en la siguiente ejecución', () => {
  assert.strictEqual(r3.enviados, 1); assert.strictEqual(e1.sent[e1.sent.length - 1].to, 'sofia.linares@example.com');
});

// ── 5. Límites ──
const e2 = buildEnv({ MAD: leads() }, cal);
e2.api.CONFIG.MAX_ENVIOS_POR_EJECUCION = 2;
const a = e2.api.procesarEnvios(), b = e2.api.procesarEnvios();
t('Respeta el máximo por ejecución y continúa después', () => { assert.strictEqual(a.enviados, 2); assert.ok(a.detenido); assert.strictEqual(b.enviados, 2); });
const e3 = buildEnv({ MAD: leads() }, cal); e3.setQuota(0);
const c = e3.api.procesarEnvios();
t('Cuota diaria agotada → no envía ni marca', () => { assert.strictEqual(c.enviados, 0); assert.strictEqual(e3.sheets.MAD.data[2][2], ''); });

// ── 6. Robustez ──
const e4 = buildEnv({ MAD: leads() }, cal);
e4.cache['ENV|MAD|3|mateo.quispe@example.com'] = '1';
e4.api.procesarEnvios();
t('Anti-duplicado: si ya se envió (caché) solo marca', () => {
  assert.ok(!e4.sent.some((m) => m.to === 'mateo.quispe@example.com')); assert.strictEqual(e4.sheets.MAD.data[2][2], '☑️');
});
const e5 = buildEnv({ MAD: leads() }, cal);
e5.api.PROGRAMAS[0].asunto = '[Programa] inscripciones abiertas';
const d = e5.api.procesarEnvios();
t('Marcador desconocido → no envía y alerta', () => { assert.strictEqual(d.enviados, 0); assert.ok(d.errores[0].motivo.includes('[Programa]')); });
const e6 = buildEnv({ MAD: leads() }, cal);
e6.api.CONFIG.IMAGENES = { logo: 'img_logo' };
const g = e6.api.procesarEnvios();
t('Imagen sin archivo definido → no envía y alerta', () => { assert.strictEqual(g.enviados, 0); assert.ok(/cid:(iconoChat|logoFooter)/.test(g.errores[0].motivo)); });

// ── 7. Correo de prueba ──
const e7 = buildEnv({ MAD: leads() }, cal);
e7.api.enviarPrueba_('yo@example.com');
t('Correo de prueba: usa la última fila útil, incluye imágenes y no marca nada', () => {
  assert.strictEqual(e7.sent.length, 1); assert.ok(e7.sent[0].subject.startsWith('[PRUEBA]'));
  eq(Object.keys(e7.sent[0].inlineImages).sort(), ['header', 'iconoChat', 'logo', 'logoFooter']);
  assert.strictEqual(e7.sheets.MAD.data[2][2], '');
});

// ── 8. Descuento por pronto pago según el periodo del lead ──
const filasDesc = () => [
  ['Elena Díaz', 'elena.dic@example.com', '', '', 'diciembre', 2026],
  ['Bruno Lara', 'bruno.ene@example.com', '', '', 'enero', 2027],
  ['Carmen Ortiz', 'carmen.feb@example.com', '', '', 'Febrero', '2027'],
];
const e8 = buildEnv({ MAD: filasDesc() }, cal);
e8.api.procesarEnvios();
const por = (to) => e8.sent.find((m) => m.to === to);
t('Descuento: diciembre 2026 → 10%; enero y febrero 2027 → 5%', () => {
  assert.ok(por('elena.dic@example.com').htmlBody.includes('Obtén un 10% de descuento'));
  assert.ok(por('bruno.ene@example.com').htmlBody.includes('Obtén un 5% de descuento'));
  assert.ok(por('carmen.feb@example.com').htmlBody.includes('Obtén un 5% de descuento'));
});
const e9 = buildEnv({ MAD: filasDesc() }, cal);
e9.api.PROGRAMAS[0].descuentoProntoPago = [{ desde: '2000-01', valor: '15%' }];
e9.api.procesarEnvios();
t('Regla de descuento propia del programa tiene prioridad', () => assert.ok(e9.sent[0].htmlBody.includes('Obtén un 15% de descuento')));
const e10 = buildEnv({ MAD: filasDesc() }, cal);
e10.api.CONFIG.DESCUENTO_PRONTO_PAGO = [{ desde: '2027-01', valor: '5%' }];
const s10 = e10.api.procesarEnvios();
t('Sin regla de descuento para el periodo → no envía esa fila y alerta', () => {
  assert.ok(!e10.sent.some((m) => m.to === 'elena.dic@example.com')); assert.ok(s10.errores.some((e) => e.codigo === 'DESCUENTO'));
});

// ── 9. Varios programas ──
const segundo = { id: 'MEDU', nombre: 'Maestría en Educación', activo: false, hoja: 'MEDU', plantilla: 'MAD', asunto: 'Maestría en Educación', imagenes: { header: 'img_header_MAD' } };
const otros = () => [['Iris Campos', 'iris.campos@example.com', '', '', 'enero', 2027]];
const e11 = buildEnv({ MAD: [], MEDU: otros() }, cal);
e11.api.PROGRAMAS.push(Object.assign({}, segundo));
const r11 = e11.api.procesarEnvios();
t('Programa inactivo → no envía aunque tenga filas pendientes', () => { assert.strictEqual(r11.enviados, 0); assert.strictEqual(e11.sheets.MEDU.data[1][2], ''); });
const e12 = buildEnv({ MAD: [], MEDU: otros() }, cal);
e12.api.PROGRAMAS.push(Object.assign({}, segundo, { activo: true }));
const r12 = e12.api.procesarEnvios();
t('Programa activo → procesa su propia pestaña con el mismo activador', () => {
  assert.strictEqual(r12.enviados, 1); assert.strictEqual(e12.sheets.MEDU.data[1][2], '☑️');
  assert.strictEqual(e12.sent[0].subject, 'Maestría en Educación');
});

// ── 10. Plantilla ──
t('Botón "Conversa con un asesor" después del bloque de contacto y antes de la firma', () => {
  const h = correos[0].htmlBody;
  const iCaja = h.indexOf('¿Tienes alguna consulta adicional?'), iBtn = h.indexOf('Conversa con un asesor'), iFirma = h.indexOf('POSGRADO VIRTUAL | UNIVERSIDAD DEMO');
  assert.ok(iCaja > 0 && iBtn > iCaja && iFirma > iBtn);
});

console.log(`\n${ok} pruebas OK`);
