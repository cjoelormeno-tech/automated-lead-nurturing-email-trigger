/** @OnlyCurrentDoc */
/**
 * ═══════════════════════════════════════════════════════════════════
 *  AUTOMATED LEAD NURTURING EMAIL TRIGGER
 *  Config.gs: el ÚNICO archivo que se edita para ajustar parámetros
 *  o añadir programas (maestrías / carreras).
 *
 *  Configuración anonimizada de un caso real, en producción en una
 *  universidad privada del Perú: la marca "Universidad Demo" reemplaza
 *  a la de la institución. Para usarlo, reemplaza remitente, programas
 *  y plantillas por los de tu organización.
 *  Autor: Carlos Joel Santiago Ormeño Mendívil · © 2026 Todos los derechos reservados.
 * ═══════════════════════════════════════════════════════════════════
 */

const CONFIG = {
  // ── Remitente ─────────────────────────────────────────────────────
  // Los correos salen de la cuenta que ACTIVA el envío automático.
  NOMBRE_REMITENTE: 'Posgrado Virtual | Universidad Demo',
  RESPONDER_A: 'admisiones@universidad.example',

  // ── Marcas de control (columnas C y D de cada pestaña) ────────────
  MARCA_ENVIADO: '☑️',
  MARCA_ERROR: '⚠️',          // Solo para correos con formato inválido
  MARCAR_ERRORES: true,       // false = nunca escribir ⚠️ (solo registrar en el log)
  FORMATO_FECHA: 'dd/mm/yyyy',

  // ── Estructura de las pestañas de programa (1 = A, 2 = B, ...) ────
  COL: { NOMBRE: 1, CORREO: 2, CONTROL: 3, FECHA_ENVIO: 4, MES: 5, ANIO: 6 },
  FILA_INICIO: 2,             // La fila 1 son encabezados

  // ── Pestaña Calendario ────────────────────────────────────────────
  // A = Año, B = Mes, C = Fin Admisión, D = Inicio de clases
  HOJA_CALENDARIO: 'Calendario',
  COL_CAL: { ANIO: 1, MES: 2, FIN_ADMISION: 3, INICIO_CLASES: 4 },

  // ── Ritmo y límites ───────────────────────────────────────────────
  MINUTOS_DISPARADOR: 10,     // Valores permitidos por Google: 1, 5, 10, 15 o 30
  MAX_ENVIOS_POR_EJECUCION: 50,
  TIEMPO_MAX_MS: 4.5 * 60 * 1000,   // Google corta a los 6 min; se detiene antes

  // ── Personalización ───────────────────────────────────────────────
  // "lucia fernandez ruiz" → "Lucia Fernandez Ruiz".
  // Solo actúa si el nombre viene TODO en minúsculas o TODO en mayúsculas.
  NOMBRE_EN_TITULO: true,

  // ── Descuento por pronto pago → marcador [Descuento pronto pago] ──
  // Se elige según el PERIODO del lead (columnas Año + Mes): aplica la
  // regla con el "desde" (AAAA-MM) más reciente que no supere ese periodo.
  // Ej.: diciembre 2026 → 10%; enero 2027 en adelante → 5%.
  // Un programa puede tener sus propias reglas con descuentoProntoPago: [...].
  DESCUENTO_PRONTO_PAGO: [
    { desde: '2000-01', valor: '10%' },
    { desde: '2027-01', valor: '5%' },
  ],

  // ── Imágenes incrustadas en el correo (comunes a todos los programas)
  // En la plantilla se usan como src="cid:clave". El valor es el nombre de
  // un archivo HTML del proyecto que contiene la imagen en base64.
  // Van dentro del correo (no dependen de un servidor) y se ven al abrirlo.
  IMAGENES: {
    logo: 'img_logo',               // logo a color debajo del banner
    logoFooter: 'img_logo_footer',  // logo blanco del footer
    iconoChat: 'img_icono_chat',    // ícono del botón "Conversa con un asesor"
  },

  // ── Registro y alertas ────────────────────────────────────────────
  HOJA_LOG: 'Log_Envios',     // Se crea sola en la primera ejecución
  CORREO_ALERTAS: '',         // Vacío = la cuenta que activó el envío automático
};

/**
 * PROGRAMAS
 * Para añadir uno:
 *   1) Crea su plantilla HTML en Apps Script (Archivo + > HTML) con el
 *      mismo nombre que pongas en "plantilla" (sin .html), y el archivo
 *      img_header_<ID> con su banner en base64 (src="cid:header").
 *   2) Copia el bloque de ejemplo, complétalo y pon activo: true.
 *   3) Menú 📧 Disparador > 🔍 Simular, y luego ✉️ correo de prueba.
 *
 * Marcadores disponibles en la plantilla y en el asunto:
 *   [Nombres y Apellidos]  [Primer nombre]  [Fin Admisión]  [Inicio de clases]
 *   [Descuento pronto pago]
 *
 * Opcional por programa:
 *   columnas: { ... }             si su pestaña no sigue el orden A–F.
 *   descuentoProntoPago: [ ... ]  si su descuento difiere del general.
 */
const PROGRAMAS = [
  {
    id: 'MAD',
    nombre: 'Maestría en Analítica de Datos',
    activo: true,
    hoja: 'MAD',
    plantilla: 'MAD',
    asunto: '[Primer nombre], estudia la Maestría en Analítica de Datos 100% virtual | Inscripciones abiertas',
    imagenes: { header: 'img_header_MAD' },
  },

  // Plantilla para el siguiente programa:
  // {
  //   id: 'MEDU',
  //   nombre: 'Maestría en Educación',
  //   activo: false,   // ⚠️ activar solo cuando el histórico de su pestaña tenga C y D llenas
  //   hoja: 'MEDU',
  //   plantilla: 'MEDU',
  //   asunto: '',
  //   imagenes: { header: 'img_header_MEDU' },
  // },
];
