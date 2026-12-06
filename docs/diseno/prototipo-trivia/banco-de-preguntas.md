# Trivia del camionero — banco de preguntas

**Estado:** cargado en la app (`src/TruckNavigator.Infrastructure/Data/trivia-preguntas.json`).

| Fecha | Qué pasó |
|---|---|
| 07/10/2026 | Primer banco: 194 preguntas en diez categorías, incluida *¿Cuál es?* con fotos |
| 16/10/2026 | **El usuario reemplazó el banco entero** por las cuatro secciones de sus Word: *Rutas argentinas*, *Autos y camiones de culto*, *Apodos y mitos* y *Autos de TV y cine*. Pidió que cada pregunta tuviera su fuente: se buscó cada dato, se corrigió lo que estaba mal y quedó afuera lo que no se pudo confirmar |

**Cómo se lee:** la primera columna de opciones es la correcta; en el juego se mezclan. El nivel
es **F** fácil, **M** media o **D** difícil. Cada pregunta cita su fuente, que está en la tabla del final.
El formato del archivo está en `formato-del-banco.md`.

**Lo que cambió con el reemplazo:**

- Las categorías son cuatro. **Rutas** conserva su id y su color, porque las respuestas guardadas lo
  nombran; las otras nueve (Señales, Mecánica, Marcas, Geografía, Fútbol, Argentina, Historia, El
  oficio y ¿Cuál es?) se fueron con sus preguntas. Las fotos de *¿Cuál es?* siguen en
  `wwwroot/img/trivia/` y el código que las sirve sigue andando, pero ninguna pregunta las usa.
- Los códigos son nuevos (RA, AC, AM, TV): un código no se reusa nunca.
- Los Word traían dos distractores; la app pide tres, así que se sumó uno por pregunta.
- **Ninguna pista dice la respuesta.** Las del Word de autos decían "La respuesta es 1984" y se reescribieron.
- La categoría de deportes que nombraba el Word no tenía preguntas y no se creó.

| Categoría | Id | Preguntas |
|---|---|---|
| **RUTAS** | `Rutas` | 30 |
| **AUTOS DE CULTO** | `Culto` | 41 |
| **APODOS Y MITOS** | `Apodos` | 10 |
| **TV Y CINE** | `Cine` | 20 |
| | **Total** | **101** |

---

## RUTAS

| # | N | Pregunta | Correcta | Incorrectas | Fuente |
|---|---|---|---|---|---|
| RA1 | M | ¿Qué paso fronterizo es? El de Jujuy a Chile, a unos 4.200 metros, donde el frío te puede congelar el gasoil. | Paso de Jama | Paso de Sico · Paso San Francisco · Paso Pehuenche | [1] |
| RA2 | D | ¿Qué cuesta catamarqueña es? La de la Ruta 38, famosa por la niebla y los derrumbes. | Cuesta del Totoral | Cuesta del Portezuelo · Cuesta de Miranda · Cuesta del Obispo | [3] |
| RA3 | D | ¿Cómo le dicen al tramo pampeano de unos 200 km sin señal de celular ni estaciones de servicio? | Conquista del Desierto | Travesía del Salitral · Ruta del Indio · Ruta de los Salitrales | [4] |
| RA4 | F | ¿Qué paso cordillerano es? El de la Ruta 7, que cruza a Chile por un túnel. | Cristo Redentor | Paso Pehuenche · Agua Negra · Pino Hachado | [5] |
| RA5 | M | ¿Qué ruta chubutense es? La que cruza la provincia de Trelew a la cordillera siguiendo el río Chubut. | Ruta 25 | Ruta 26 · Ruta 40 · Ruta 3 | [7] |
| RA6 | D | ¿Qué bajada neuquina es? La de la Ruta 237, de curvas y contracurvas, camino a la cordillera. | Collón Curá | Cuesta del Rahue · Bajada del Agrio · Cuesta del Ternero | [8] |
| RA7 | M | ¿Qué ruta misionera es? La de tierra colorada que va de la frontera seca con Brasil hacia el Parque Nacional Iguazú. | Ruta 101 | Ruta 12 · Ruta 14 · Ruta 105 | [9] |
| RA8 | D | ¿Qué puesto vial santiagueño es? El de la Ruta 34, donde paran a los camiones que bajan del norte. | Pozo Hondo | Termas de Río Hondo · Loreto · Frías | [10] |
| RA9 | D | ¿Qué paraje chubutense es? El de la Ruta 3, entre Trelew y Comodoro, donde conviene cargar sí o sí. | Garayalde | Paso de Indios · Las Plumas · Tecka | [11] |
| RA10 | F | ¿Qué paso fronterizo correntino es? El más transitado con Brasil, con colas de camiones de kilómetros. | Paso de los Libres | Santo Tomé · Bernardo de Irigoyen · Colón | [12] |
| RA11 | F | ¿Qué cruce litoraleño es? El que pasa por debajo del Paraná entre Santa Fe y Paraná. | Túnel Subfluvial | Puente Rosario-Victoria · Zárate-Brazo Largo · Puente General Belgrano | [13] |
| RA12 | M | ¿Qué cuesta riojana es? La de la Ruta 40, pura cornisa, donde el camión sin turbo se apuna. | Cuesta de Miranda | Cuesta de Huaco · Cuesta del Portezuelo · Cuesta de Lipán | [14] |
| RA13 | M | ¿Qué ruta es? La que une Córdoba capital con Santa Fe capital, por San Francisco. | Ruta 19 | Ruta 158 · Ruta 34 · Ruta 9 | [15] |
| RA14 | M | ¿Qué paso catamarqueño es? El que te sube a más de 4.700 metros, donde el motor no respira. | Paso San Francisco | Paso de Jama · Paso de Sico · Agua Negra | [16] |
| RA15 | D | ¿Qué abra salteña es? El punto más alto de toda la Ruta 40, a casi 4.900 metros. | Abra del Acay | Abra de Potrerillos · Abra del Infiernillo · Abra Pampa | [17] |
| RA16 | M | ¿Qué paso neuquino es? El de la Ruta 242, que sale de Las Lajas hacia Chile. | Pino Hachado | Mamuil Malal · Cardenal Samoré · Paso Pehuenche | [18] |
| RA17 | M | ¿Qué ruta es? La de casi 800 km que une Rosario con Bahía Blanca. | Ruta 33 | Ruta 35 · Ruta 5 · Ruta 8 | [19] |
| RA18 | F | ¿Qué complejo vial es? El de los dos puentes grandes que une Buenos Aires con Entre Ríos. | Zárate-Brazo Largo | Rosario-Victoria · Túnel Subfluvial · Puente General Belgrano | [28] |
| RA19 | M | ¿Qué camino serrano cordobés es? El que cruza las Sierras Grandes hacia Traslasierra. | Altas Cumbres | Camino del Cuadrado · Camino de los Túneles · Camino del Pan de Azúcar | [21] |
| RA20 | F | ¿Qué avenida rosarina es? La que rodea la ciudad y junta todo el tránsito pesado del litoral. | Circunvalación | General Paz · Camino del Buen Ayre · Avenida Pellegrini | [29] |
| RA21 | M | ¿Qué paso sanjuanino es? El que se abre sólo por temporada y hace años espera su túnel. | Agua Negra | Paso Pehuenche · Paso de Jama · Cristo Redentor | [22] |
| RA22 | M | ¿Qué pueblo neuquino es el corazón de Vaca Muerta? | Añelo | Rincón de los Sauces · Plaza Huincul · Catriel | [30] |
| RA23 | M | ¿Qué cuesta jujeña es? La de la Ruta 52 que sube a más de 4.000 metros camino a Chile. | Cuesta de Lipán | Cuesta del Obispo · Cuesta de Miranda · Cuesta del Portezuelo | [23] |
| RA24 | M | ¿Qué puente es? El que cruza el Paraná entre Corrientes y Resistencia. | General Belgrano | Rosario-Victoria · General San Martín · Túnel Subfluvial | [24] |
| RA25 | M | ¿Qué ruta bonaerense es? La que une Tandil con Balcarce. | Ruta 226 | Ruta 74 · Ruta 30 · Ruta 205 | [31] |
| RA26 | M | ¿Qué acceso mendocino es? El tramo de la Ruta 40 que sale de la capital hacia Luján de Cuyo. | Acceso Sur | Acceso Este · Acceso Norte · Acceso Oeste | [32] |
| RA27 | M | ¿Qué control es? La barrera sanitaria donde empieza la Patagonia, con perros que olfatean la carga. | Río Colorado | Choele Choel · Villa Regina · General Roca | [25] |
| RA28 | M | ¿Qué tramo norteño es? El camino viejo y angosto de la Ruta 9 entre Salta y Jujuy, en medio de la selva. | La Cornisa | Cuesta del Obispo · Quebrada de las Conchas · Cuesta de Lipán | [26] |
| RA29 | M | ¿Qué tramo rionegrino es? El de la Ruta 40 que bordea un lago entre Bariloche y El Bolsón. | Lago Mascardi | Lago Traful · Lago Puelo · Lago Futalaufquen | [33] |
| RA30 | M | ¿Qué puente internacional es? El que une Puerto Iguazú con Brasil. | Tancredo Neves | Puente de la Integración · Puente de la Amistad · Puente San Roque González | [27] |

---

## AUTOS DE CULTO

| # | N | Pregunta | Correcta | Incorrectas | Fuente |
|---|---|---|---|---|---|
| AC1 | M | ¿En qué año llegó a la Argentina la coupé Ford Sierra XR4? | 1984 | 1982 · 1986 · 1988 | [40] |
| AC2 | M | ¿En qué año se empezó a armar en Santa Isabel la Renault Fuego GTX? | 1982 | 1980 · 1985 · 1987 | [41] |
| AC3 | D | ¿En qué año salió el Fiat 147 Sorpasso de IAVA? | 1982 | 1979 · 1985 · 1988 | [42] |
| AC4 | M | ¿En qué año nació el Torino 380W? | 1966 | 1962 · 1969 · 1972 | [43] |
| AC5 | D | ¿En qué año salió el Ford Falcon Sprint? | 1973 | 1968 · 1977 · 1981 | [44] |
| AC6 | D | ¿En qué año salió la coupé Chevy Serie 2? | 1973 | 1969 · 1976 · 1978 | [45] |
| AC7 | D | ¿En qué año apareció el Dodge 1500 GT-90? | 1973 | 1971 · 1975 · 1979 | [46] |
| AC8 | M | ¿En qué año se presentó el VW Gol GTI en el Salón del Automóvil? | 1988 | 1984 · 1991 · 1994 | [47] |
| AC9 | D | ¿En qué año salió la Ford Taunus SP5? | 1983 | 1975 · 1979 · 1986 | [48] |
| AC10 | D | ¿En qué año llegó el Renault 18 GTX? | 1982 | 1979 · 1985 · 1988 | [49] |
| AC11 | D | ¿En qué año llegó la versión GS del VW Gacel? | 1985 | 1983 · 1988 · 1990 | [50] |
| AC12 | D | ¿En qué año salió en Francia el Renault Gordini 1093? | 1962 | 1958 · 1966 · 1970 | [51] |
| AC13 | D | ¿En qué año se lanzó el Chevrolet 400 Super Sport? | 1967 | 1962 · 1970 · 1974 | [52] |
| AC14 | M | ¿En qué año llegó a la Argentina el Renault Clio Williams? | 1994 | 1991 · 1997 · 2000 | [53] |
| AC15 | D | ¿En qué año empezó a fabricarse el Fiat Regatta en El Palomar? | 1985 | 1982 · 1988 · 1991 | [54] |
| AC16 | M | ¿En qué año salió el Renault 11 Turbo argentino? | 1986 | 1984 · 1989 · 1992 | [55] |
| AC17 | M | ¿En qué año se presentó el Renault 12 Alpine? | 1978 | 1971 · 1982 · 1986 | [56] |
| AC18 | D | ¿En qué año salió el Peugeot 504 TN? | 1977 | 1972 · 1981 · 1985 | [57] |
| AC19 | D | ¿En qué año empezó a fabricarse en Virrey del Pino el colectivo Mercedes-Benz LO 1114? | 1970 | 1965 · 1975 · 1980 | [62] |
| AC20 | D | ¿En qué año se dejó de fabricar el colectivo Mercedes-Benz LO 1114? | 1988 | 1980 · 1995 · 2001 | [62] |
| AC21 | M | ¿En qué año salió el primer Scania L 111 de la planta de Tucumán? | 1976 | 1970 · 1982 · 1988 | [63] |
| AC22 | F | ¿Por qué al Scania L 111 le dicen Jacaré? | Por la trompa | Por el color · Por el ruido · Por lo lento | [69] |
| AC23 | D | ¿Hasta qué año se siguió haciendo el Fiat 619 en Sudamérica? | 1994 | 1980 · 1988 · 2000 | [64] |
| AC24 | D | ¿Cuántos caballos tenía el motor del Fiat 619 N1? | 260 | 180 · 220 · 320 | [64] |
| AC25 | D | ¿En qué año presentó Iveco el EuroCargo en la Argentina? | 1995 | 1990 · 1999 · 2004 | [65] |
| AC26 | M | ¿Qué motor tenía el Scania 143 que no tenía el 113? | Un V8 | Un seis en línea · Un cuatro cilindros · Un V6 | [66] |
| AC27 | F | ¿Con qué cupé de Renault ganó Traverso seis títulos del TC 2000? | Renault Fuego | Renault 18 · Renault 11 · Torino | [61] |
| AC28 | M | ¿Qué Fiat 147 de IAVA, con 90 CV, se hizo entre 1982 y 1984? | 147 Sorpasso | 147 TR · 147 Spazio · 147 Vivace | [42] |
| AC29 | F | ¿Qué auto argentino corrió las 84 Horas de Nürburgring en 1969? | Torino 380W | Ford Falcon · Chevrolet Chevy · Dodge Polara | [68] |
| AC30 | M | ¿Qué Falcon deportivo de fábrica usaba el motor 221 SP de 166 CV? | Falcon Sprint | Falcon Futura · Falcon Rural · Falcon Standard | [44] |
| AC31 | D | ¿Qué coupé de Chevrolet salió en 1973 con colores estridentes? | Chevy Serie 2 | Chevrolet 400 · Chevy Malibú · Chevy SS | [45] |
| AC32 | M | ¿Qué VW fue el primer auto hecho en Brasil con inyección electrónica? | Gol GTI | Parati · Voyage · Santana | [47] |
| AC33 | M | ¿Qué Fiat tenía motor 1.4 turbo de 118 CV? | Uno Turbo | Uno SCR · Duna SCX · 147 Sorpasso | [58] |
| AC34 | F | ¿Qué coupé de Ford llegó en 1984 con motor 2.3? | Sierra XR4 | Taunus SP5 · Escort XR3 · Falcon Sprint | [40] |
| AC35 | M | ¿Qué versión del Peugeot 504, celeste con franjas blancas, se hizo para el Turismo Nacional? | 504 TN | 504 SRX · 504 XSD · 504 GR | [57] |
| AC36 | M | ¿Qué versión deportiva del Dodge 1500 tenía 90 HP? | GT-90 | GT-100 · Polara RT · 1500 M | [46] |
| AC37 | D | ¿Qué quería decir TV en el Fiat 128 IAVA TV? | Turismo Veloz | Tipo Vittoria · Turbo Veloce · Televisor | [59] |
| AC38 | M | ¿Qué motor traía el VW Gacel GS? | 1.8 | 1.5 · 1.6 · 2.0 | [50] |
| AC39 | M | ¿Qué Renault de 1986 tenía un turbo Garrett sobre el motor 1.4? | Renault 11 Turbo | Renault 18 GTX · Renault 9 GTL · Fuego GTA | [55] |
| AC40 | M | ¿Qué deportivo japonés tenía un motor 1.3 de 16 válvulas y 101 CV? | Suzuki Swift GTI | Honda Civic · Toyota Starlet · Daihatsu Charade | [60] |
| AC41 | M | ¿Qué Renault de 1994 homenajeaba a un equipo de Fórmula 1? | Clio Williams | Renault 19 16v · Megane Coupé · Fuego GTA Max | [53] |

---

## APODOS Y MITOS

| # | N | Pregunta | Correcta | Incorrectas | Fuente |
|---|---|---|---|---|---|
| AM1 | F | ¿Qué apodo tiene el Fiat 600? | Fitito | Ranita · Milqui · Renoleta | [70] |
| AM2 | F | ¿Qué apodo tiene el Citroën 2CV? | Ranita | Fitito · Renoleta · León | [71] |
| AM3 | F | ¿Qué apodo tiene el Peugeot 504? | León | Toro · Chivo · Milqui | [72] |
| AM4 | M | ¿Qué apodo tiene el Dodge 1500? | Milqui | Fitito · Toro · Ranita | [67] |
| AM5 | F | ¿Cómo les dicen a Chevrolet y a su hinchada en el TC? | Chivo | Óvalo · Toro · León | [74] |
| AM6 | M | ¿Qué apodo tienen el Torino y su hinchada? | Toro | Chivo · León · Milqui | [73] |
| AM7 | M | ¿Cómo se llamaba el utilitario de IAME con motor diésel Borgward? | Rastrojero | Frontal · Justicialista · Pampa | [75] |
| AM8 | M | ¿Cómo le decían al Renault 4 furgón? | Renoleta | Ranita · Fitito · Citroneta | [76] |
| AM9 | M | ¿Qué Fiat se llamó Europa desde fines de los 70 y después Super Europa? | 128 | 147 · 125 · 133 | [77] |
| AM10 | F | ¿Qué sedán de Fiat, hermano del Uno, fue el más vendido del país desde 1990? | Duna | Regatta · Siena · Tempra | [78] |

---

## TV Y CINE

| # | N | Pregunta | Correcta | Incorrectas | Fuente |
|---|---|---|---|---|---|
| TV1 | F | ¿Qué auto es? El que viaja en el tiempo a 88 millas por hora. | DeLorean | Pontiac Trans Am · Ford Mustang · Lamborghini Countach | [80] |
| TV2 | F | ¿Qué auto es? El negro que habla y se maneja solo. | KITT | General Lee · Christine · Batimóvil | [81] |
| TV3 | F | ¿Qué auto es? El blanco y con sirena de los cazafantasmas. | Ecto-1 | Mystery Machine · Batimóvil · General Lee | [82] |
| TV4 | F | ¿Qué auto es? El naranja con el número 01 en la puerta. | General Lee | Gran Torino · KITT · Herbie | [83] |
| TV5 | M | ¿Qué auto es? El inglés gris que usa el agente 007. | Aston Martin DB5 | Jaguar E-Type · Lotus Esprit · BMW Z3 | [84] |
| TV6 | F | ¿Qué auto es? El escarabajo blanco con el número 53. | Herbie | Christine · Rayo McQueen · KITT | [85] |
| TV7 | F | ¿Qué camioneta es? La de la pandilla que resuelve misterios con un perro. | Mystery Machine | Ecto-1 · Fleetwood Bounder · General Lee | [86] |
| TV8 | M | ¿Qué auto es? El amarillo que se transforma en robot. | Bumblebee | Optimus Prime · Rayo McQueen · Ironhide | [87] |
| TV9 | F | ¿Qué auto es? El negro que usa Batman en la película del 89. | Batimóvil | KITT · General Lee · Ecto-1 | [88] |
| TV10 | M | ¿Qué auto es? El Mustang gris al que le dicen por un nombre de mujer. | Eleanor | Christine · Herbie · KITT | [89] |
| TV11 | M | ¿Qué auto es? El naranja de la primera película de carreras callejeras. | Toyota Supra | Nissan Skyline · Mazda RX-7 · Honda S2000 | [90] |
| TV12 | M | ¿Qué auto es? El negro del 70 de Toretto en la primera Rápido y furioso. | Dodge Charger | Plymouth Fury · Ford Gran Torino · Chevrolet Chevelle | [91] |
| TV13 | D | ¿Qué casa rodante es? La del laboratorio escondido en el desierto. | Fleetwood Bounder | Mystery Machine · Winnebago Brave · Airstream | [92] |
| TV14 | M | ¿Qué autos son? Los del tour del parque con dinosaurios. | Ford Explorer | Jeep Wrangler · Land Rover Defender · Toyota Land Cruiser | [93] |
| TV15 | M | ¿Qué auto es? El rojo que el padre de Cameron no deja que nadie maneje. | Ferrari 250 GT California | Jaguar E-Type · Porsche 356 · Ferrari Testarossa | [94] |
| TV16 | M | ¿Qué auto es? El rojo que tiene vida propia y mata gente. | Plymouth Fury | Dodge Charger · Chevrolet Bel Air · Cadillac Eldorado | [95] |
| TV17 | M | ¿Qué auto es? El rojo con franja blanca de dos policías de los 70. | Ford Gran Torino | Dodge Charger · Chevrolet Camaro · AMC Javelin | [96] |
| TV18 | F | ¿Qué autos son? Los chiquitos del robo de The Italian Job. | Mini Cooper | Fiat 500 · Volkswagen Escarabajo · Renault 5 | [97] |
| TV19 | D | ¿Qué camión es? El cisterna que persigue a un auto por la ruta en Duel, de Spielberg. | Peterbilt 281 | Kenworth W900 · Mack B-61 · Freightliner Cascadia | [98] |
| TV20 | F | ¿Qué auto es? El rojo de carreras con el número 95. | Rayo McQueen | Herbie · Doc Hudson · Cruz Ramírez | [99] |

---

## Lo que quedó afuera, y por qué

La regla del proyecto es **no inventar datos**: una pregunta sin fuente no carga. Esto queda para
cuando aparezca la fuente, no se perdió.

**Rutas argentinas**

| Pregunta | Por qué |
|---|---|
| Recta de Santiago | No se encontró ningún tramo con ese nombre, ni "la ciudad de las tortas" |
| 73 Malditas | No se encontró ningún tramo con ese nombre |
| Curva de Gualeguay | No se encontró una curva conocida con ese nombre |
| Cacheuta | Los 30 km de pendiente y el nombre del tramo no se pudieron confirmar |
| Garayalde (la 34) | Repetía la respuesta de la 9: se juntaron |

Corregidas al cargarlas: la Cuesta del Totoral está en Catamarca (RN 38); el túnel de Agua Negra no
existe todavía; el cruce Corrientes–Chaco es el Puente General Belgrano; Jama no es el paso más
alto; los Caracoles están del lado chileno y son 29; la RN 25, la RN 242 y la Cuesta de Lipán están
asfaltadas; Bárcena queda en la Quebrada de Humahuaca (la respuesta es La Cornisa); Tancredo Neves
cruza el Iguazú y es de 1985.

**Autos y camiones de culto** — de las 76 entraron 41.

| Pregunta | Por qué |
|---|---|
| Años de llegada a la Argentina del Uno Turbo, el Escort XR3, el Corsa GSi, el Swift GTI y el Vectra GSi | Ninguna fuente da el año argentino |
| Peugeot 205 GTI en 1989 | Imposible: el 205 llegó importado a fines de 1991, con la apertura |
| Fiat 600 Abarth, Duna SCX, Peugeot 505 SRX | No aparecen; la SRX es del 504, no del 505 |
| Fiat 128 IAVA TV (año), Dodge Polara RT, Gol GTI 16v | Las fuentes no coinciden en el año (1971/72, 1973/74, 1995/96) |
| Fiat Regatta 100S en 1985 | 1985 es el Regatta; la 100-S es posterior. Quedó como "¿En qué año empezó el Regatta?" |
| Ford F-600, F-7000, Chevrolet C-60, Dodge DP-800, Mercedes 1518, 1633/1634, Volvo N88 | Sin fuente para los años ni para las diferencias; sólo aparecen avisos de usados |
| Scania 112 (1981) e intercooler | La única fuente es un foro y dice 1982 |
| Scania 113/143 Topline en 1991 | La serie 3 es de 1988; quedó la pregunta del V8 |
| Fiat 673 en 1979 | Hay unidades de 1976 |
| Ford Cargo 1722 en 2005 | Wikipedia lo da hecho acá en 1999 y 2000 |
| Atego 1725 en 2004, "heredero del 1114" | Se presentó acá en 2010; lo de heredero no aparece |
| Mercedes 1114 desde 1971 | El colectivo LO 1114 es de 1970 a 1988: quedaron esas dos |
| Fiat 619 N en 1969 y "el naranjero" | No se confirmaron; quedaron el N1 y el fin en 1994 |
| "¿Qué tenía el 1114 Turbo?" y "¿Qué se destaca del Cargo en el banco?" | La primera trae la respuesta en la pregunta; la segunda no se puede contestar |

Corregidas: Sorpasso 1982 (no 1981), Chevy Serie 2 1973 (no 1972), Dodge GT-90 1973 (no 1974),
Taunus SP5 1983 (no 1979), Renault 11 Turbo 1986 y unos 95 HP (no 1987 y 105), la Fuego le dio a
Traverso seis títulos (no ocho), TV en el 128 IAVA es Turismo Veloz (no Televisor), el GT-90 era 1.5
(no 1.8), y el Gordini 1093 se hizo en Francia (acá se vendía un kit).

**Apodos y mitos** — de las 20 entraron 10, y ningún mito: ninguno tenía fuente.

| Pregunta | Por qué |
|---|---|
| Falcon "Poncho", Bora "picante", Renault 12 "Doce", la "chata" | No aparece el apodo en ninguna fuente |
| El 2CV que flota, el Falcon con motor de tractor, el 504 diésel del millón de km, la nafta común | Mitos sin fuente |
| Motor AP | No se confirmó lo de "Alta Performance" ni el origen Audi |
| La Fuego en el TC 2000 | Ya está en *Autos de culto* |

Corregidos: el 504 es **el León** (no "Yeyo"); la Renoleta es el **Renault 4 furgón**; el apodo
del 2CV es Ranita, Citruca o Citroneta (no "Citraca").

**Autos de TV y cine** — entraron las 20. Se corrigieron el General Lee (las puertas no se abren:
están soldadas), Starsky y Hutch (el pelo estaba al revés: hoy la pista es otra), el Supra (no pierde
la carrera final), el camión de Duel (es un Peterbilt cisterna oxidado, no una camioneta negra) y la
casa rodante de Breaking Bad (no es una combi).

---

## Fuentes (consultadas el 16/10/2026)

| Id | Qué dice | Enlace |
|---|---|---|
| 1 | Paso de Jama, unos 4.200 m, por la RN 52 desde Susques | https://www.todojujuy.com/jujuy/como-esta-el-paso-jama-hoy-y-que-debo-saber-viajar-el-fin-semana-largo-n282486 |
| 3 | Cuesta del Totoral, RN 38, Catamarca: niebla y derrumbes | https://www.lagaceta.com.ar/nota/580796/sociedad/derrumbes-crecidas-rios-neblinas-rutas-catamarca.html |
| 4 | Ruta Provincial 20, Conquista del Desierto: 205 km sin señal ni estaciones, de Chacharramendi a 25 de Mayo | https://www.sitioandino.com.ar/sociedad/guia-viajar-la-ruta-del-desierto-todo-lo-que-tenes-que-saber-la-ruta-provincial-20-n5722218 |
| 5 | Los Caracoles: 29 curvas del lado chileno del Cristo Redentor | https://billiken.lat/interesante/los-caracoles-la-impactante-ruta-de-la-cordillera-de-los-andes-que-tiene-29-curvas/amp/ |
| 7 | RN 25, Las Plumas–Los Altares: obras y desvíos de ripio en 2026 | https://www.ruta0.com/estado-de-rutas/ruta-25/ |
| 8 | Bajada de Collón Curá, RN 237: curvas, contracurvas y hielo en los conos de sombra | https://www.rionegro.com.ar/servicios/estado-de-las-rutas-en-neuquen-este-lunes-30-de-diciembre-3948055/ |
| 9 | RN 101: 145 km, de Bernardo de Irigoyen al Parque Nacional Iguazú | https://en.wikipedia.org/wiki/National_Route_101_(Argentina) |
| 10 | Puesto vial Pozo Hondo, RN 34: camión boliviano retenido en febrero de 2026 | https://www.diariopanorama.com/noticia/543009/detuvieron-camionero-boliviano-borracho-luego-protagonizar-accidente |
| 11 | Garayalde, RN 3: estación de servicio; el tramo hasta Comodoro y el Cañadón Ferrays con nieve | https://cholilaonline.ar/2020/01/estaciones-de-servicios-ubicadas-en-garayalde-no-tienen-combustible.html |
| 12 | Paso de los Libres–Uruguaiana: principal paso con Brasil, colas de kilómetros | https://www.ellitoral.com/nacionales/puente-internacional-paso-libres-uruguayana-corrientes-argentina-brasil-deterioro-vialidad-gendarmeria-getulio-vargas-rio-uruguay_0_mrv8hFIUjl.amp.html |
| 13 | Túnel Subfluvial Uranga–Sylvestre Begnis, Santa Fe–Paraná, inaugurado el 13/12/1969 | https://en.wikipedia.org/wiki/Ra%C3%BAl_Uranga_%E2%80%93_Carlos_Sylvestre_Begnis_Subfluvial_Tunnel |
| 14 | Cuesta de Miranda: unos 2.000 m y 12 km de cornisa por la RN 40 | https://www.mendozapost.com/estilodevida/la-increible-postal-que-ofrece-la-ruta-nacional-40/ |
| 15 | Autopista RN 19 Córdoba–San Francisco: la apertura completa, prevista para 2027 | https://www.ambito.com/informacion-general/cordoba-llama-licitacion-finalizar-dos-tramos-la-autopista-nacional-ruta-19-n6126363 |
| 16 | Paso San Francisco, 4.726 m, por la RN 60 desde Fiambalá, unos 200 km sin estaciones | https://www.elancasti.com.ar/informacion-general/paso-internacional-san-francisco-un-paseo-altura-n574239 |
| 17 | Abra del Acay, 4.895 m, el punto más alto de la RN 40, de ripio | https://www.turismoruta40.com.ar/en/acay-pass.html |
| 18 | RN 242: asfaltada, de Las Lajas a Pino Hachado, a unos 1.880 m | https://en.wikipedia.org/wiki/National_Route_242_(Argentina) |
| 19 | RN 33: 787 km, Rosario–Bahía Blanca, por Venado Tuerto, Rufino, General Villegas y Trenque Lauquen | https://www4.hcdn.gob.ar/dependencias/dsecretaria/Periodo2022/PDF2022/TP2022/1287-D-2022.pdf |
| 21 | Camino de las Altas Cumbres, RP 34, hasta Mina Clavero; cortes por nieve | https://www.lavozdesanjusto.com.ar/continua-cerrado-el-camino-de-las-altas-cumbres-por-nieve-en-la-calzada |
| 22 | Túnel de Agua Negra: proyectado, sin fecha de construcción | https://www.infraestructurapublica.cl/se-estudia-completar-la-red-vial-sin-tunel-subsecretario-sobre-futuro-de-agua-negra/ |
| 23 | Cuesta de Lipán: 17 km asfaltados hasta el Abra de Potrerillos, 4.170 m | https://billiken.lat/interesante/cuesta-de-lipan-un-sorprendente-camino-de-montana-que-atraviesa-jujuy/ |
| 24 | Puente General Belgrano, Corrientes–Resistencia, 10/05/1973; antes, balsas y El vaporcito | https://billiken.lat/mi-pais/puente-general-manuel-belgrano-la-gigante-construccion-de-argentina-que-esta-en-pie-desde-1973/ |
| 25 | Barrera sanitaria en Río Colorado: la brigada canina del Senasa | https://www.rionegro.com.ar/sociedad/conoce-a-los-seis-perros-que-cuidan-barreras-y-aeropuertos-la-brigada-canina-de-la-patagonia-3440016/?amp=1 |
| 26 | La Cornisa, RN 9 entre Salta y Jujuy: 4 m de ancho y cortes por lluvia | https://www.sirchandler.com.ar/2022/08/la-ruta-nacional-que-une-salta-con-jujuy-y-tiene-solo-4-metros-de-ancho/ |
| 27 | Puente Tancredo Neves o de la Fraternidad, sobre el Iguazú, inaugurado el 29/11/1985 por Alfonsín y Sarney | https://en.wikipedia.org/wiki/Tancredo_Neves_Bridge |
| 28 | Complejo Zárate–Brazo Largo: dos puentes sobre el Paraná de las Palmas y el Paraná Guazú, RN 12 | https://en.wikipedia.org/wiki/Z%C3%A1rate%E2%80%93Brazo_Largo_Bridge |
| 29 | Circunvalación de Rosario: filas de camiones hacia la playa de Pérez y las terminales | https://www.cadena3.com/noticia/noticias-rosario/cosecha-gruesa-siguen-las-filas-de-camiones-en-avenida-circunvalacion_526062 |
| 30 | Añelo: la RP 7 la une con Neuquén por Centenario; duplicación y bypass para camiones | https://mase.lmneuquen.com/petroleo/buscan-un-corredor-petrolero-mas-seguro-vaca-muerta-autovias-bypass-anelo-y-peaje-inteligente-n1204638 |
| 31 | RN 226: de Mar del Plata a Bolívar, 404 km, por Balcarce, Tandil, Azul y Olavarría; concesionada | https://www.lacapitalmdp.com/comenzo-a-regir-la-nueva-concesion-de-la-ruta-226/ |
| 32 | Acceso Sur de Mendoza, RN 40: tercer carril por mano entre Godoy Cruz y la Variante Palmira-Agrelo | https://www.losandes.com.ar/politica/acceso-sur-el-gobierno-confirmo-la-fecha-inicio-la-obra-y-como-seran-los-cortes-n5994478 |
| 33 | Lago Mascardi, a la vera de la RN 40, a 35 km de Bariloche, dentro del Nahuel Huapi; camino a Pampa Linda | https://www.barilochetrekking.com/en/?p=2557 |
| 40 | Ford Sierra: debut en mayo de 1984; la coupé XR4 se sumó en septiembre; motores 1.6 y 2.3 | https://eleconomista.com.ar/autos/el-sierra-celebro-pacheco-su-40-aniversario-n74192 |
| 41 | Renault Fuego: se empezó a armar en Santa Isabel en julio de 1982, como GTX | https://parabrisas.perfil.com/noticias/clasicos/clasico-renault-fuego-una-llama-que-no-se-apaga.phtml |
| 42 | Fiat 147 Sorpasso de IAVA: 1982–1984, motor 1.3 de 90 CV, unas 405 unidades | https://noticias.autocosmos.com.ar/2024/09/19/autos-clasicos-de-argentina-fiat-iava |
| 43 | Torino 380W: nació el 21/11/1966; las ventas empezaron en 1967 | https://www.iprofesional.com/autos/325411-torino-la-historia-del-auto-nacional-que-hizo-una-gran-hazana |
| 44 | Ford Falcon Sprint: 1973–1981, motor 221 SP de 166 CV, 180 km/h | https://parabrisas.perfil.com/noticias/novedades/ford-falcon-sprint-1973-publicidad-retro-deportivo-argentina-1981.phtml |
| 45 | Chevy: lanzada en 1969; la coupé Serie 2 de 1973, con colores estridentes | https://www.autoweb.com.ar/?p=12754 |
| 46 | Dodge 1500: agosto de 1971; la GT-90 apareció en 1973 con 90 HP | https://www.autoweb.com.ar/?p=23215 |
| 47 | VW Gol GTI: se presentó en el Salón de 1988; el primer auto hecho en Brasil con inyección electrónica | https://es.motor1.com/news/781936/volkswagen-gol-gti-1988-historia/ |
| 48 | Ford Taunus SP5: abril de 1983, con caja de quinta; se dejó de hacer a fin de ese año | https://www.autoweb.com.ar/2024/10/09/el-ford-taunus-argentino-cumple-50-anos/ |
| 49 | Renault 18: llegó en 1981 como TX; la GTX, en 1982, con caja de cinco | https://parabrisas.perfil.com/noticias/novedades/renault-18-historia-nacional-fuego-sedan-argentina-torino-aniversario.phtml |
| 50 | VW Gacel: 21/09/1983; la versión GS 1.8 se sumó en 1985 | https://www.iprofesional.com/autos/359696-la-razon-por-la-que-el-auto-volkswagen-gacel-quedo-en-el-olvido |
| 51 | Renault Gordini 1093: versión de competición hecha en Francia en 1962 y 1963; acá se vendió un kit | https://noticias.autocosmos.com.ar/2014/05/03/clasicos-renault-douphine--gordini-parte-12 |
| 52 | Chevrolet 400: fabricado acá desde 1962; el Super Sport, de 1967, con motor 250 de 155 HP | https://en.wikipedia.org/wiki/Chevrolet_400 |
| 53 | Renault Clio Williams: llegó a la Argentina en 1994, unas 200 unidades | https://autotest.com.ar/noticias/particular-historia-primer-renault-clio-williams/ |
| 54 | Fiat Regatta: presentado en julio de 1985 por Sevel, en El Palomar | https://parabrisas.perfil.com/noticias/clasicos/asi-probabamos-al-fiat-regatta-85-test-presentacion-argentina-lanzamiento-scv-sevel-prueba-de-manejo-parabrisas-retro.phtml |
| 55 | Renault 11 Turbo: segundo semestre de 1986, turbo Garrett T2 sobre el 1.4, unos 95 HP | https://parabrisas.perfil.com/noticias/clasicos/asi-probabamos-al-renault-11-turbo-test-prueba-de-manejo-parabrisas-retro-lanzamiento-presentacion.phtml |
| 56 | Renault 12 Alpine: presentado en 1978, unas 500 unidades, motor 1.6 | https://parabrisas.perfil.com/noticias/clasicos/renault-12-alpine-r12-test-prueba-manejo-figueras-argentina-retro-1978.phtml |
| 57 | Peugeot 504 TN 2000: 1977, para el Turismo Nacional, 110 CV, celeste con franjas blancas | https://www.media.stellantis.com/ar-es/peugeot/press/peugeot-504-una-leyenda-que-cumple-50-anos |
| 58 | Fiat Uno Turbo i.e.: presentado en Río en 1985; la segunda serie, de 1989, con 1.372 cm³ y 118 CV | https://es.motor1.com/news/450873/fiat-uno-turbo-potencia-historia-35anos/ |
| 59 | Fiat 128 IAVA: el primero fue el 128 TV 1100 de fines de 1971; TV quería decir Turismo Veloz | https://parabrisas.perfil.com/noticias/autos/fiat-128-iava-leyenda-argentina-convirtio-auto-popular-deportivo-mas-deseado-historia-concord.phtml |
| 60 | Suzuki Swift GTI: motor 1.3 de 16 válvulas y doble árbol, 101 CV | https://zeperfs.com/es/fiche644-suzuki-swift-gti.htm |
| 61 | Traverso, campeón del TC 2000 con la Renault Fuego en 1986, 1988, 1990, 1991, 1992 y 1993 | https://www.autoweb.com.ar/?p=44524 |
| 62 | Mercedes-Benz LO 1114: hecho en Virrey del Pino de 1970 a 1988, más de 29.000 unidades | https://www.autoweb.com.ar/?p=18652 |
| 63 | Scania L 111: el primer camión de la planta de Tucumán, en 1976; le dicen trompudo o yacaré | https://www.16valvulas.com.ar/?p=141912 |
| 64 | Fiat 619: hecho en Italia de 1964 a 1980 y en Sudamérica hasta 1994; el N1, de 1970, con 260 hp | https://en.wikipedia.org/wiki/Fiat_619 |
| 65 | Iveco presentó el EuroCargo en la Argentina en 1995 | https://www.cadena3.com/noticia/iveco/iveco-55-anos-de-liderazgo-y-evolucion-en-el-transporte_402308 |
| 66 | Scania serie 3: el 113 con un seis en línea de 11 litros, el 143 con un V8 de 14,2 litros | https://en.wikipedia.org/wiki/Scania_3-series |
| 67 | Dodge 1500, el Milqui, sobre el Hillman Avenger | https://billiken.lat/mi-pais/clasico-de-clasicos-conoce-la-historia-en-detalle-del-dodge-1500-y-como-se-convirtio-en-un-querido-auto-clasico-de-argentina/ |
| 68 | El Torino corrió las 84 Horas de Nürburgring de 1969, con Fangio al frente del equipo | https://www.lanacion.com.ar/autos/al-volante/y-le-torino-hizo-historia-nid628746 |
| 69 | Scania L 111: Brasil le dice jacaré por el aspecto de la cabina | https://autopapo.com.br/noticia/apelidos-caminhoes/ |
| 70 | El pequeño Fitito, entre los autos históricos más buscados | https://www.mercadolibre.com.ar/blog/mo-autos-coleccion-mas-buscados |
| 71 | Citroën 2CV en la Argentina, 1960–1979: Ranita, Citruca o Citroneta | https://noticias.autocosmos.com.ar/2021/04/23/citroen-2cv-vs-citroen-3cv-cuales-son-las-diferencias |
| 72 | Peugeot 504, el León, hecho en Berazategui de 1969 a 1999 | https://billiken.lat/mi-pais/clasico-de-clasicos-conoce-la-historia-en-detalle-del-peugeot-504-y-como-se-convirtio-en-un-verdadero-fierro-de-argentina/ |
| 73 | Las hinchadas del TC: el chivo, el toro de los Torino y su última corona de 1971 | https://www.laizquierdadiario.com/Cuando-Torino-renacia-como-el-Ave-Fenix?amp=1 |
| 74 | La hinchada del Chivo le dice Canapa a Agustín Canapino | https://www.diariodecuyo.com.ar/noticias/canapino-extendio-el-monopolio-de-chevrolet-en-la-temporada-661943.html |
| 75 | Rastrojero Diesel de IAME: motor Borgward tras 70.000 km de pruebas | https://www.lanacion.com.ar/autos/al-volante/rastrojero-el-camioncito-rural-del-ingenio-argentino-nid28052022/ |
| 76 | Renault 4: la versión furgón, conocida como la Renoleta, cargaba hasta 300 kg | https://noticias.autocosmos.com.ar/2024/10/11/autos-clasicos-de-argentina-renault-4 |
| 77 | Fiat 128: 1971–1990; el Europa desde 1978 y el Super Europa de Sevel, con 1.3 y después 1.5 | https://www.16valvulas.com.ar/?p=8 |
| 78 | Fiat Duna: desde 1990 el más vendido del mercado; como taxi, casi siempre a GNC | https://en.wikipedia.org/wiki/Fiat_Duna |
| 80 | DeLorean de Volver al futuro: 88 millas por hora y 1,21 gigawatts | https://en.wikipedia.org/wiki/DeLorean_time_machine |
| 81 | KITT: un Pontiac Trans Am de 1982 negro con el escáner rojo y turbo para saltar | https://www.hotcars.com/knight-rider-features-kitt/ |
| 82 | Ecto-1: Cadillac Miller-Meteor de 1959, ambulancia o coche fúnebre; iba a ser negro y lo pintaron blanco | https://en.wikipedia.org/wiki/Ectomobile |
| 83 | General Lee: las puertas soldadas; los Duke entran por la ventanilla | https://hagerty.com/media/?p=2687 |
| 84 | Aston Martin DB5 de Goldfinger: asiento eyector, ametralladoras, patente giratoria y aceite | https://www.thejamesbonddossier.com/lifestyle/cars/the-gadgets-of-the-db5.htm |
| 85 | Herbie: Volkswagen del 63, el 53 por Don Drysdale, rayas roja, blanca y azul | https://en.wikipedia.org/wiki/Herbie |
| 86 | Mystery Machine: azul y verde con flores naranjas; era de la banda Mystery Kids | https://www.hagerty.com/media/?p=180294 |
| 87 | Bumblebee: un Camaro de 1977 que se vuelve el Camaro concepto 2006; lo compra Sam | https://www.hotcars.com/transformers-bumblebee-camaro-real-story/ |
| 88 | Batimóvil de 1989: toma de turbina en la trompa; el cocoon que lo blinda | https://petersen.org/vehicle-spotlights/1989-batmobile |
| 89 | Eleanor: Shelby GT500 de 1967 gris, de 60 segundos (2000), diseño terminado por Chip Foose | https://en.wikipedia.org/wiki/Eleanor_(automobile) |
| 90 | Toyota Supra de Rápido y furioso: el auto de Brian contra el Charger de Dom | https://petersen.org/pages/petersen-vehicle/toyota-supra-the-fast-the-furious-2001 |
| 91 | Dodge Charger R/T 1970 de Toretto: compresora de utilería y wheelie en la picada final | https://www.motorauthority.com/news/1128915_deep-dive-dominic-toretto-s-dodge-charger-from-the-fast-and-the-furious |
| 92 | Fleetwood Bounder de 1986, beige, la Krystal Ship de Breaking Bad, comprada con unos 7.000 dólares | https://grandavehousing.calpoly.edu/news/the-iconic-breaking-bad-rv |
| 93 | Ford Explorer de Jurassic Park: riel eléctrico, techo transparente, sin luz frente al T. rex | https://jurassicpark.fandom.com/wiki/Ford_Explorer_Tour_Vehicles |
| 94 | La Ferrari de Ferris Bueller: réplica de la 250 GT California, sale por el ventanal del garaje | https://www.insidehook.com/?p=135818 |
| 95 | Christine: Plymouth Fury de 1958 roja y blanca; novela de Stephen King, película de John Carpenter | https://en.wikipedia.org/wiki/Christine_(1983_film) |
| 96 | Ford Gran Torino de Starsky y Hutch: rojo con franja blanca, Bay City, el tomate rayado | https://silodrome.com/ford-gran-torino-starsky-hutch/ |
| 97 | Los Mini Cooper de The Italian Job: alcantarillas de Turín en 1969, subte de Los Ángeles en 2003 | https://www.autotrader.ca/editorial/pop-culture/minis-in-movies/ |
| 98 | Duel: Peterbilt 281 cisterna de 1955; al chofer nunca se le ve la cara; persigue un Plymouth Valiant rojo | https://www.freightwaves.com/news/50-years-later-how-a-movie-truck-led-to-a-killer-shark |
| 99 | Rayo McQueen, el 95: Copa Pistón, Radiator Springs en la Ruta 66, Mater la grúa | https://disney.com.au/news/disney-plus-cars-lightning-mcqueen |
