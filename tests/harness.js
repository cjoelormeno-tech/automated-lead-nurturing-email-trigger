// Arnés de pruebas: simula los servicios de Google Apps Script (SpreadsheetApp, MailApp,
// LockService, CacheService, PropertiesService, Utilities, HtmlService, Session, ScriptApp)
// y ejecuta src/Config.gs + src/Disparador.gs en un contexto aislado de Node.
// Los datos de prueba no corresponden a leads reales.
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const SRC = path.resolve(__dirname, '..', 'src');
const OFFSET_MS = 5 * 3600 * 1000; // America/Lima = UTC-5, sin horario de verano

function limaParts(d) {
  const x = new Date(d.getTime() - OFFSET_MS);
  const p = (n) => String(n).padStart(2, '0');
  return { y: x.getUTCFullYear(), M: p(x.getUTCMonth() + 1), d: p(x.getUTCDate()), h: p(x.getUTCHours()), m: p(x.getUTCMinutes()) };
}
function limaDate(y, M, d) { return new Date(Date.UTC(y, M - 1, d) + OFFSET_MS); }
function display(v) {
  if (v instanceof Date) { const p = limaParts(v); return `${p.d}/${p.M}/${p.y}`; }
  return v == null ? '' : String(v);
}

function makeSheet(name, data) {
  const sh = {
    name, data, formats: {},
    getLastRow() { let n = 0; data.forEach((r, i) => { if (r.some((c) => c !== '' && c != null)) n = i + 1; }); return n; },
    getRange(r, c, nr = 1, nc = 1) {
      const ensure = () => { while (data.length < r - 1 + nr) data.push([]); };
      const rng = {
        getValues() { ensure(); return Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => data[r - 1 + i][c - 1 + j] ?? '')); },
        getDisplayValues() { return rng.getValues().map((row) => row.map(display)); },
        setValue(v) { ensure(); data[r - 1][c - 1] = v; return rng; },
        setValues(vals) { ensure(); vals.forEach((row, i) => row.forEach((v, j) => { data[r - 1 + i][c - 1 + j] = v; })); return rng; },
        setNumberFormat(f) { sh.formats[`${r},${c}`] = f; return rng; },
        setFontWeight() { return rng; },
      };
      return rng;
    },
    setFrozenRows() {},
  };
  return sh;
}

const ENCABEZADOS = ['Nombres y Apellidos', 'Correo electrónico', 'Control', 'Fecha de envío', 'Mes', 'Año'];

/** pestanas: { MAD: [[fila], ...], OTRA: [...] } · calendario: [[año, mes, fin, inicio], ...] */
function buildEnv(pestanas, calendario) {
  const sheets = { Calendario: makeSheet('Calendario', [['Año', 'Mes', 'Fin Admisión', 'Inicio de clases'], ...calendario]) };
  Object.keys(pestanas).forEach((n) => { sheets[n] = makeSheet(n, [ENCABEZADOS, ...pestanas[n]]); });
  const sent = []; const cache = {}; const props = {};
  let quota = 1500;
  const ss = {
    getSheetByName: (n) => sheets[n] || null,
    insertSheet: (n) => (sheets[n] = makeSheet(n, [])),
    getSpreadsheetTimeZone: () => 'America/Lima',
    getUrl: () => 'https://docs.google.com/spreadsheets/d/DEMO',
  };
  const ctx = {
    console: { log() {}, warn() {}, error() {} }, Object, String, Date, Math, isNaN, parseInt, JSON, Array,
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {}, getUi() { throw new Error('Sin interfaz en pruebas'); } },
    MailApp: {
      sendEmail(a, b, c) {
        const msg = typeof a === 'object' ? a : { to: a, subject: b, body: c };
        if (msg.to === 'rebota@example.com') throw new Error('Invalid email: rebota@example.com');
        quota--; sent.push(msg);
      },
      getRemainingDailyQuota: () => quota,
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache[k] || null, put: (k, v) => { cache[k] = v; } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
    Utilities: {
      formatDate(d, tz, fmt) {
        const p = limaParts(d);
        return fmt.replace('yyyy', p.y).replace('MM', p.M).replace('dd', p.d).replace('HH', p.h).replace('mm', p.m);
      },
      parseDate(s) { const [y, M, d] = s.split('-').map(Number); return limaDate(y, M, d); },
      base64Decode(b) { return Array.from(Buffer.from(b, 'base64')).map((x) => (x > 127 ? x - 256 : x)); },
      newBlob(bytes, mime, name) { return { bytes, mime, name }; },
    },
    HtmlService: { createTemplateFromFile: (n) => ({ getRawContent: () => fs.readFileSync(path.join(SRC, n + '.html'), 'utf8') }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'responsable@universidad.example' }) },
    ScriptApp: { getProjectTriggers: () => [] },
  };
  vm.createContext(ctx);
  const code = fs.readFileSync(path.join(SRC, 'Config.gs'), 'utf8') + '\n' + fs.readFileSync(path.join(SRC, 'Disparador.gs'), 'utf8') +
    '\n;globalThis.__api = { procesarEnvios, ejecutar_, enviarPrueba_, CONFIG, PROGRAMAS };';
  vm.runInContext(code, ctx, { filename: 'apps-script.js' });
  return { api: ctx.__api, sheets, sent, cache, props, setQuota: (q) => { quota = q; } };
}

module.exports = { buildEnv, limaDate, display };
