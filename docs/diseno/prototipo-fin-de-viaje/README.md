# Fin de viaje, la cola de festejos

Boceto del 04/12/2026 en la dirección acordada ese día (app sobria con fondos grises desenfocados,
pixel art sólo en el mono). Sale del análisis de Duolingo (`../duolingo-transiciones/`): el final de
la lección es una cola de tarjetas que se festejan de a una.

- `index.html`: un teléfono que corre la secuencia y, al costado, la cola con cada paso.
  0. **Llegaste**: el GPS sobrio, sin festejo. TERMINAR VIAJE pasa con un barrido en diagonal.
  1. **¡Viaje terminado!**: título naranja, tres fichas (km, tiempo, EXP) que saltan cada 0,6 s y
     cuentan desde cero; después asoma la cabeza sola del gorila, contento, mirando a su globo.
  2. **La meta**: la barra de cromo frío suma los km del viaje, destella al cumplirse, cae el sello y
     arranca la meta siguiente. El gorila asoma desde la esquina de la tarjeta tomando mate.
  3. **El logro**: la insignia llega tapada, se revela al tocarla (o sola a los 2,5 s) con temblor,
     rayos y chispas; CONTINUAR queda trabado mientras tanto. El gorila guiña.
  4. De vuelta al mapa. Las tarjetas que no pasaron en el viaje no aparecen.
- `gorila-sf2.js`: copia de `../mascotas/pagina/js/gorila-sf2.js` (las muecas). La cabeza sola se
  recorta con el contorno aprobado del gorila (`../mascotas/herramientas/cabezas.mjs`), la mancha más
  grande y el contorno negro donde el corte pasa por el dibujo.
- `gorila-mate.js`: copia de `../prototipo-acciones/gorila-mate.js`.

Sonido sintetizado (WebAudio) y vibración: sólo después de un toque. Los números del viaje, la meta y
la insignia son de muestra.
