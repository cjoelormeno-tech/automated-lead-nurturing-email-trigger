"""
Renderiza un elemento de un HTML local a PNG a 2x con Chrome headless (Playwright).
Uso: python3 tools/render.py <archivo.html> <selector_css> <salida.png> [transparente]
"""
import sys, pathlib
from playwright.sync_api import sync_playwright

src, sel, out = sys.argv[1], sys.argv[2], sys.argv[3]
transparente = len(sys.argv) > 4 and sys.argv[4] == 'transparente'
with sync_playwright() as p:
    b = p.chromium.launch(args=['--allow-file-access-from-files'])
    pg = b.new_page(viewport={'width': 800, 'height': 600}, device_scale_factor=2)
    pg.goto(pathlib.Path(src).resolve().as_uri())
    pg.evaluate('document.fonts.ready')
    pg.wait_for_timeout(300)
    pg.locator(sel).screenshot(path=out, omit_background=transparente)
    b.close()
