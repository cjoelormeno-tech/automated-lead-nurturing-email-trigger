<p align="center">
  <img src="docs/img/social-preview.jpg" alt="Automated Lead Nurturing Email Trigger" width="100%">
</p>

# Automated Lead Nurturing Email Trigger

**Disparador automático de correos informativos para leads** · Google Apps Script + Google Sheets + Gmail

![Google Apps Script](https://img.shields.io/badge/Google%20Apps%20Script-V8-4285F4?logo=google&logoColor=white)
![Google Sheets](https://img.shields.io/badge/Google%20Sheets-34A853?logo=googlesheets&logoColor=white)
![Gmail](https://img.shields.io/badge/Gmail-EA4335?logo=gmail&logoColor=white)
![HTML Email](https://img.shields.io/badge/HTML%2FCSS-email-E34F26?logo=html5&logoColor=white)
![Pruebas](https://img.shields.io/badge/pruebas-32%20OK-2E7D32)
![Estado](https://img.shields.io/badge/estado-en%20producción-005058)

> 🇪🇸 Español · [🇬🇧 English summary](#-english-summary)

> 🏛️ **Caso real.** Implementado y en producción en el área de admisión del posgrado virtual de una **universidad privada del Perú**.

---

## El problema

El equipo de admisión del posgrado virtual de una universidad privada del Perú registra leads todos los días en Google Sheets. Cada interesado debía recibir, lo antes posible, un correo con la información de **su** programa y las fechas de **su** convocatoria. Hacerlo a mano implicaba:

- demoras en la primera respuesta, justo cuando el interés del lead es más alto;
- riesgo de enviar fechas de cierre o inicio de clases equivocadas;
- envíos duplicados u omitidos al crecer el volumen y sumarse nuevos programas.

## La solución

Un motor en Apps Script que revisa la hoja cada 10 minutos y, **sin intervención humana**, envía un correo HTML personalizado a cada lead nuevo:

1. Toma **solo** las filas cuyas columnas *Control* y *Fecha de envío* están vacías.
2. Cruza el **mes y año** del lead con una pestaña *Calendario* para obtener el cierre de admisiones y el inicio de clases.
3. Personaliza la plantilla del programa: nombre, fechas y descuento vigente según el periodo.
4. Envía el correo con las imágenes **incrustadas** (se ven al abrirlo, incluso en Outlook de escritorio).
5. Marca la fila con `☑️` y la fecha, registra todo en un log y avisa por correo si algo requiere atención.

Una sola configuración atiende **varios programas** (maestrías, carreras), cada uno con su pestaña, plantilla y banner.

## El resultado

El sistema **pasó a producción con éxito** y hoy opera sin intervención del equipo:

- cada lead nuevo recibe su correo personalizado **en menos de 10 minutos** desde su registro;
- las fechas de cierre e inicio de clases salen siempre del calendario oficial de admisión;
- el envío de correos informativos dejó de ser una tarea manual, y el equipo se enfoca en el seguimiento comercial y el cierre de matrículas;
- sumar una nueva maestría solo requiere su plantilla, su banner y un bloque de configuración.

<table>
  <tr>
    <td align="center"><b>Escritorio</b></td>
    <td align="center"><b>Móvil</b></td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/img/preview-desktop-top.jpg" alt="Correo en escritorio" width="420"></td>
    <td valign="top"><img src="docs/img/preview-mobile-top.jpg" alt="Correo en móvil" width="230"></td>
  </tr>
</table>

<details>
<summary>Ver el correo completo (versión anonimizada)</summary>
<p align="center"><img src="docs/img/preview-desktop.jpg" alt="Correo completo" width="560"></p>
</details>

## Cómo funciona

```mermaid
flowchart LR
    A[Lead nuevo en Google Sheets<br/>por IMPORTRANGE o a mano] --> B{Activador por tiempo<br/>cada 10 min}
    B --> C[LockService<br/>evita ejecuciones dobles]
    C --> D{¿Control y Fecha<br/>de envío vacías?}
    D -- No --> X[Se omite]
    D -- Sí --> E{Validaciones<br/>datos · correo · periodo}
    E -- Temporal --> R[Se reintenta en<br/>la siguiente ejecución]
    E -- Correo inválido --> W[⚠️ en Control + alerta]
    E -- OK --> F[Calendario: cierre e inicio<br/>Reglas: descuento por periodo]
    F --> G[Plantilla HTML + imágenes CID]
    G --> H[MailApp.sendEmail]
    H --> I[☑️ + fecha en la fila]
    I --> J[(Log_Envios)]
    W --> J
    R --> J
    J --> K[Alerta diaria al responsable<br/>si hubo incidencias]
```

## Características

| | |
|---|---|
| ⏱️ **Envío automático** | Activador por tiempo (cada 10 min): funciona aunque los leads lleguen por `IMPORTRANGE`, que no dispara `onEdit`. |
| 🎯 **Regla de oro** | Solo se envía a filas con *Control* y *Fecha de envío* vacías. Para reenviar, basta con borrarlas. |
| 📅 **Fechas por convocatoria** | Cruce Mes + Año con la pestaña *Calendario*; acepta `setiembre`/`septiembre`, mayúsculas, tildes y números de mes. |
| 💸 **Reglas por periodo** | El descuento por pronto pago se calcula según el periodo del lead (p. ej. 10 % hasta 2026, 5 % desde enero 2027), sin editar la plantilla. |
| 🧩 **Multiprograma** | Cada programa tiene pestaña, plantilla, asunto y banner propios; todos comparten un mismo activador. |
| 🖼️ **Imágenes incrustadas (CID)** | Banner, logos e íconos viajan dentro del correo: no dependen de un servidor ni se bloquean en Outlook. |
| ✍️ **Personalización** | Nombres normalizados a formato título ("juan de la cruz" → "Juan de la Cruz"), marcadores en cuerpo y asunto. |
| 🛡️ **Robustez** | Bloqueo anti-concurrencia, caché anti-duplicado, límite por ejecución, control de cuota diaria y de tiempo. |
| 🚦 **Validaciones** | Correos inválidos, periodos inexistentes, celdas en error, marcadores o imágenes sin definir: nunca sale un correo roto. |
| 📋 **Trazabilidad** | Pestaña `Log_Envios` con cada envío e incidencia, y una alerta diaria por correo al responsable. |
| 🧪 **Pruebas** | 32 pruebas automatizadas en Node que simulan los servicios de Apps Script. |

## Decisiones técnicas

| Decisión | Motivo |
|---|---|
| Activador **por tiempo** en vez de `onEdit` | `IMPORTRANGE` no dispara `onEdit`, y así se evita enviar filas a medio llenar. |
| `getDisplayValues()` | Lee mes y año tal como se ven, aunque la fuente los guarde como fecha o número. |
| `LockService` + caché de 6 h | Dos ejecuciones simultáneas no envían doble; si un correo sale pero la marca falla, la siguiente ejecución solo marca. |
| `MailApp` + `@OnlyCurrentDoc` | Permisos mínimos: enviar correo y acceder solo a esta hoja (sin leer el buzón ni otros archivos). |
| Imágenes en archivos HTML del proyecto | Los `.gs` se cargan en cada ejecución; las imágenes en base64 solo cuando hay envíos. |
| Estilos críticos en línea | Algunos clientes de correo eliminan el bloque `<style>`. |
| Título del banner dentro de la imagen | Gmail no carga fuentes web: así la tipografía de marca (Poppins) siempre se ve. |
| Paleta con contraste verificado | Todos los textos cumplen WCAG AA (≥ 4,5:1). |

## Estructura del repositorio

```
├── src/                       ← Proyecto de Apps Script (vinculado a la hoja)
│   ├── Config.gs              ← Único archivo a editar: remitente, reglas y PROGRAMAS
│   ├── Disparador.gs          ← Motor, menú y activadores
│   ├── MAD.html               ← Plantilla anonimizada (programa de ejemplo)
│   ├── img_header_MAD.html    ← Banner del programa en base64 (cid:header)
│   ├── img_logo.html          ← Logo a color (cid:logo)
│   ├── img_logo_footer.html   ← Logo blanco del footer (cid:logoFooter)
│   ├── img_icono_chat.html    ← Ícono del botón de asesor (cid:iconoChat)
│   └── appsscript.json        ← Manifiesto (zona horaria, runtime V8)
├── tests/                     ← Pruebas en Node con servicios de Apps Script simulados
├── tools/                     ← Generadores de banners, logos e íconos a 2x
└── docs/img/                  ← Capturas y recursos de la versión anonimizada
```

## Hoja de cálculo esperada

| Pestaña | Columnas |
|---|---|
| Una por programa (p. ej. `MAD`) | A Nombres y Apellidos · B Correo electrónico · **C Control** · **D Fecha de envío** · E Mes · F Año |
| `Calendario` | A Año · B Mes · C Fin Admisión · D Inicio de clases |
| `Log_Envios` | La crea el script automáticamente |

## Instalación

1. Crea un Google Sheets con las pestañas anteriores (zona horaria en **Archivo › Configuración**).
2. **Extensiones › Apps Script** y copia los archivos de `src/` con los mismos nombres (`+ › Secuencia de comandos` para `.gs`, `+ › HTML` para `.html`). También puedes usar [clasp](https://github.com/google/clasp) con `rootDir: "src"`.
3. Ejecuta `onOpen` una vez y autoriza los permisos.
4. En la hoja aparecerá el menú **📧 Disparador**:
   - **🔍 Simular**: muestra a quién se enviaría, sin enviar ni marcar nada.
   - **✉️ Enviarme un correo de prueba**: envía la plantilla con datos reales de la última fila.
   - **⏱️ Activar envío automático**: crea el activador (los correos salen de la cuenta que lo activa).

> ⚠️ Antes de activarlo, el histórico de cada pestaña debe tener *Control* y *Fecha de envío* llenas; si no, la primera ejecución enviará a todas las filas pendientes.

## Agregar un programa

1. Crea su pestaña con la estructura A–F.
2. Agrega su plantilla (`<ID>.html`) y su banner (`img_header_<ID>.html`) en Apps Script.
3. Añade un bloque en `PROGRAMAS` de `Config.gs` y ponlo en `activo: true`.
4. **🔍 Simular** → **✉️ Prueba**. No hace falta otro activador.

Marcadores disponibles en plantillas y asuntos: `[Nombres y Apellidos]`, `[Primer nombre]`, `[Fin Admisión]`, `[Inicio de clases]`, `[Descuento pronto pago]`.

## Pruebas

```bash
npm test
```

Simulan `SpreadsheetApp`, `MailApp`, `LockService`, `CacheService`, `PropertiesService`, `Utilities`, `HtmlService`, `Session` y `ScriptApp` para cubrir: regla de envío, cruce con el calendario, personalización, imágenes, marcas, log y alertas, duplicados, límites y cuota, descuentos por periodo y varios programas. Usan datos de prueba: ningún dato real de leads.

## Herramientas de diseño (`tools/`)

- `banner_simple.html` y `banner_foto.py`: banners a 2x (1300 px) con título en Poppins, ya sea sobre un degradado o sobre una foto con capa de color vertical u horizontal.
- `logo_demo.html`, `icono_chat.html`, `social_preview.html`: recursos de la versión anonimizada.
- `render.py`: convierte cualquiera de estos HTML en PNG con Chrome sin interfaz.

> **Caso real anonimizado.** El motor (`Disparador.gs`) es el mismo que opera en producción. Para proteger la identidad visual de la universidad y los datos personales de sus leads, en este repositorio la marca, los programas, los contactos y los datos se reemplazaron por una versión genérica ("Universidad Demo").

---

## 🇬🇧 English summary

> 🏛️ **Real-world case.** Successfully deployed to production in the virtual graduate admissions office of a **private university in Peru**.

**Automated Lead Nurturing Email Trigger** is a Google Apps Script engine that turns a Google Sheet of incoming leads into an automated, personalized email follow-up, with no manual step.

Every 10 minutes it picks **only** the rows whose *Control* and *Sent date* columns are empty, matches the lead's intake month and year against a *Calendar* sheet to get the application deadline and start date, applies period-based rules (such as an early-payment discount that changes from 10% to 5% in 2027), and sends a responsive HTML email with **inline (CID) images**. It then stamps the row with `☑️` and the date, logs every send and issue, and emails the owner a daily alert if anything needs attention.

**Highlights**

- Time-driven trigger: it works with `IMPORTRANGE` feeds, which never fire `onEdit`.
- Multi-program: one config, one trigger, one template, banner and tab per program.
- Safety nets: script lock, duplicate-send cache, per-run and daily quota limits, validation of emails, periods, placeholders and images.
- Least privilege: `MailApp` and `@OnlyCurrentDoc`.
- Email-client friendly: critical inline CSS, brand font baked into the banner, WCAG AA contrast.
- 32 automated tests in Node with mocked Apps Script services (`npm test`).
- In production: every new lead gets a personalized email within 10 minutes of being registered, with no manual step.

This is an **anonymized real-world case**: the engine (`Disparador.gs`) is the one running in production, while the branding, programs, contacts and data were replaced with a generic version ("Universidad Demo") to protect the university's visual identity and its leads' personal data.

---

## Autor · Author

**Carlos Joel Santiago Ormeño Mendívil**
Especialista en soluciones de negocio · Business solutions specialist

[![LinkedIn](https://img.shields.io/badge/LinkedIn-Carlos%20Joel%20Santiago%20Ormeño%20Mendívil-0A66C2?logo=linkedin&logoColor=white)](https://www.linkedin.com/in/carlos-joel-santiago-ormeno-mendivil)
[![GitHub](https://img.shields.io/badge/GitHub-cjoelormeno--tech-181717?logo=github&logoColor=white)](https://github.com/cjoelormeno-tech)

## Derechos · Rights

© 2026 Carlos Joel Santiago Ormeño Mendívil. **Todos los derechos reservados.**
Este código se publica como muestra de portafolio. No se concede licencia para usarlo, copiarlo, modificarlo ni distribuirlo sin autorización escrita del autor.

*All rights reserved. This code is published as a portfolio sample. No license is granted to use, copy, modify or distribute it without the author's written permission.*
