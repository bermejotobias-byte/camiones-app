# Prototipo de lo social — aprobado el 23/10/2026

Es la referencia visual de `docs/superpowers/specs/2026-10-23-lo-social-parte-1-design.md`. Lo aprobó
el usuario en el lienzo privado *Lo social* (https://claude.ai/artifact/YZK7eAwtS3z9Dtb6HuJvtp). Es un
prototipo, no código de la app: lo que se construye se mide contra esto.

- `lienzo/`: las pantallas, una por archivo `.dc.html`, y su índice `canvas.json`. `Main.dc.html` es la
  pantalla que se juega entera; las demás la importan con otro estado. Las imágenes aparecen como
  `/_blob/…` y fuera del lienzo no se ven: son poses del mono (`binoculares`, `joystick`, `mate`).
- **El encabezado aprobado es el pase colgado**, `CarnetC.dc.html` (modelo 3). `CarnetA` y `CarnetB`
  son los modelos que no se eligieron, y quedan como registro.
- **No entran en la parte 1**: la hoja de desafiar, *Desafío enviado*, *Vos y él*, la invitación a
  conversar y *Te están esperando* (partes 2 y 3), y `Contactos.dc.html`, que espera el cruce de la
  agenda con teléfono verificado.
- Los desafíos son **sólo** de la Trivia y ¿Dónde estoy? (decisión del 23/10/2026).
