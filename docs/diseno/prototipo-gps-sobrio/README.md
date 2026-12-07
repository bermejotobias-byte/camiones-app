# Prototipo del GPS sobrio

Aprobado por el usuario el **08/11/2026**. Es dirección de diseño, no código para copiar: la app lo
implementa con sus propios módulos (`js/mapa/*`) y sus tokens `--gps-*`. La spec es
`docs/superpowers/specs/2026-11-08-gps-sobrio-design.md`.

- **`lienzo/`**: las fuentes del lienzo de diseño (`*.dc.html`, `gps.css`, `dibujos.css`, las capturas
  de mapa que usa de fondo y `canvas.json`). Necesitan el runtime del lienzo (`support.js`), que no está
  en el repo: para verlas como se aprobaron, abrir el artefacto
  `https://claude.ai/artifact/JGJywzxARtwo1QBrf7HaeL` (versión 85).
- **`vistas/`**: una captura por pantalla, a 384 × 767, para comparar sin abrir nada.

Lo que más pesa al implementar está en `lienzo/gps.css`: la hoja de vidrio (`.hoja.flota`, `.gen`), el
botón principal (`.btn.uno.uno`, el último bloque que lo define), la barra de la Red (`.barra:not(.gal)`
con `--p`) y los volantes (`.valo`, `.vols`, `.vol`). Los íconos son máscaras SVG en el mismo archivo; el
apretón de manos (`.t-atencion`) viene de Lucide, licencia ISC.

Inter llega en el lienzo desde Google Fonts; en la app va vendorizada (la app anda sin red).
