# Informe final — Real Football — Matchday

Rama: `claude/upbeat-feynman-b3xqdu`. Nada se ha desplegado.

## 1. Resumen

- **Arranque:** el juego arranca sin errores. Se corrigió el `ReferenceError` de `lastGoalKick` que impedía
  empezar el partido y se añadieron ESLint (0 errores) y Prettier.
- **Juego nuevo**, construido sobre una simulación determinista y serializable a 60 Hz:
  - corre igual en Node y en el navegador;
  - tiene semilla y entradas abstractas;
  - está separada del render.
- **Futbolistas 3D con esqueleto** (SkinnedMesh, 1,80 m, sin escalado ×1,2):
  - Base CC0 de MakeHuman, 35 huesos con nombres tipo Mixamo y dedos.
  - 3 LOD (13 000 / 3 199 / 900 triángulos) con histéresis.
  - Complexiones, caras, peinados, barba y tonos de piel.
  - Equipación en la GPU: patrones, escudo, patrocinador, dorsal y nombre desde un atlas.
  - Guantes de portero, árbitros con banderín y botas de sala.
- **Animación:**
  - Árbol de mezcla 2D con pies sincronizados.
  - Capa de acciones con fundidos de 0,1–0,22 s.
  - Capa de tronco superior con máscara de huesos.
  - Inclinación procedimental y mirada.
  - **El balón sale exactamente en el fotograma de contacto del clip.**
  - Mezcladores a 60/30/15 Hz según la distancia y GLB comprimido con meshopt.
- **Balón** reglamentario (0,11 m; sala 0,10 m con menos bote):
  - 5 diseños, cada uno una sola malla y una sola llamada de dibujo.
  - Barniz, desenfoque por giro, estela, aplastamiento, contorno opcional y tamaño mínimo en pantalla.
  - Sombra de contacto e indicador de caída.
  - Red que se deforma, poste que vibra y polvo.
- **Modos:** fútbol 11, sala 5v5, 3v3, 2v2 y 1v1, cada uno con sus reglas, escenario y cámara.
  - Opciones: paredes, a N goles, gol de oro, sin porteros, sin faltas.
  - IA única para los dos equipos; la dificultad es solo un perfil de parámetros.
- **Local:** hasta 4 jugadores (2 teclados + mandos con conexión en caliente).
  - Selección de lado, color y barra de potencia por jugador, vibración.
  - Reasignación de teclas guardada en el navegador y controles táctiles.
- **Espectáculo:**
  - Estadio de noche con focos, bloom y haces de luz; día, atardecer y lluvia.
  - Hierba, parqué y pista; público instanciado que reacciona.
  - Salida del túnel, celebración y repetición con 3 ángulos.
  - Modo foto y 6 cámaras.
  - Menús con GSAP, vestuario, editor de equipos y escudos, HUD y pantalla final.
  - Audio sintetizado por capas con música propia y atenuación, con volúmenes separados.
- **Online 5 contra 5 con personas reales:**
  - Servidor Node `ws` autoritativo.
  - Predicción y reconciliación en el cliente.
  - Salas con código, reconexión, ping y chat rápido.
  - Probado con 100 y 200 ms de latencia y 2 % de pérdida.
- **Segunda pasada** (lo que pediste después), detallada en las secciones 4 y 8:
  - IA mejor;
  - conducción y regate rehechos;
  - manejo más rápido y realista;
  - cámaras mejores;
  - defectos visibles de los modelos corregidos (mirada, ribetes, luz del menú).
- **Juego anterior:** se conserva intacto como modo compatibilidad en `/legacy.html`, con su sistema de esferas.

## 2. Skills y herramientas usadas

- **Skills:** ninguna instalada. Desde este entorno no puedo instalar skills por mi cuenta; te mostré la tarjeta
  de instalación de un plugin y seguí sin él.
- **Herramientas:**
  - Node 22 y su ejecutor de pruebas.
  - Chromium + Playwright con **SwiftShader** (render por software), para capturas y pruebas de navegador.
  - glTF-Transform y meshoptimizer (generador del personaje y LOD), ESLint y Prettier.
  - Python con PIL (solo para componer las capturas).
  - Bancos de medida propios:
    - `tools/handling-bench.mjs` (manejo);
    - `tools/ai-stats.mjs` (estadísticas de IA);
    - `tools/game-shot.mjs` (captura + llamadas de dibujo + triángulos).

## 3. Capturas antes / después (`docs/capturas/`)

| Fichero | Qué muestra |
| --- | --- |
| `01_antes_partido_original.jpg` | Juego original (con la corrección mínima de `lastGoalKick`; sin ella no llegaba a empezar el partido) |
| `02_despues_f11_tv.jpg` | Fútbol 11, cámara TV, 1080p, calidad Equilibrada |
| `03_despues_sala.jpg` | Fútbol sala en el pabellón |
| `04_despues_1v1_azotea.jpg` | 1 contra 1 |
| `05_despues_primeros_planos.jpg` | Primeros planos de los futbolistas (tras corregir la mirada y los ribetes) |
| `06_despues_gol_y_repeticion.jpg` | Celebración, repetición (cámara alta, baja y tras la red) y vuelta al juego |
| `07_despues_camaras.jpg` | TV, lateral, dinámica y detrás del jugador con un humano jugando |
| `08_despues_menu.jpg`, `09_despues_online.jpg` | Menú principal y pantalla online |
| `10_despues_salida_tunel.jpg` | Salida de los equipos |

Todas están hechas con SwiftShader: los colores y el encuadre son fieles, pero el suavizado y la sombra pueden
variar algo en una GPU real.

## 4. Tabla de medidas

### Arranque y calidad del código

| Medida | Antes | Después |
| --- | --- | --- |
| Empezar un partido | `ReferenceError: lastGoalKick` | Sin errores de página en los 5 modos (`npm run test:browser`) |
| ESLint | error `no-undef` | 0 errores (17 avisos, todos en el juego anterior, sin tocar) |
| Pruebas Node | 155 | 189 (155 del juego anterior sin cambios + 34 del motor nuevo) |

### Personaje

| Medida | Antes | Después |
| --- | --- | --- |
| Modelo | `matt.glb` + recoloreado en la CPU | `footballer.glb` de 1,40 MB con esqueleto y 3 LOD (13 000 / 3 199 / 900 triángulos) y equipación en la GPU |

### Render, 1080p, calidad Equilibrada, con SwiftShader

Llamadas de dibujo y triángulos por fotograma:

| Modo | Llamadas | Triángulos |
| --- | --- | --- |
| Fútbol 11 | 325 | 299 000 |
| Sala | 157 | 344 000 |
| 3 contra 3 | 143 | 205 000 |
| 2 contra 2 | 125 | 139 000 |
| 1 contra 1 | 106 | 74 000 |

### Compilación

| Medida | Antes | Después |
| --- | --- | --- |
| Paquete de producción | — | JS principal 354 KB (127 KB gzip) + three 592 KB (151 KB gzip); `dist/` 2,6 MB con el GLB |

### Online

Diferencia final cliente–servidor en Node: 0,000 m con 0, 100 y 200 ms de latencia y 2 % de pérdida, con 10
clientes en 5 contra 5.

En el navegador, dos Chromium vía proxy con 2 % de pérdida:
- a 100 ms, 0 m entre páginas;
- a 200 ms, 0,42 m mientras se mueven, por el retraso con que se ve al otro.

### Manejo con balón (banco con entradas guionizadas)

| Prueba | Antes | Después |
| --- | --- | --- |
| Cambio de sentido en sprint | 1,53 s | 1,00 s |
| Recorte de 90° | **pierde el balón** | 0,30 s, lo conserva |
| Zigzag | **lo pierde a 1,07 s** (el balón llegaba a 10 m) | lo conserva, balón a ≤ 0,9 m |
| Sprint con balón | **lo pierde a 1,62 s** | lo conserva, balón a ≤ 1,6 m |
| Media vuelta | **lo pierde** | 0,55 s, lo conserva |
| Conducción pegada (nueva) | — | balón a ≤ 0,72 m a 2,7 m/s |

### IA de fútbol 11

12 partidos IA contra IA de 5 minutos, mismas semillas, comparando la versión anterior a la segunda pasada con
la actual:

| Medida | Antes | Después |
| --- | --- | --- |
| Goles por partido | 0,3 | 0,9 |
| Tiros | 2,1 | 5,8 |
| Pérdidas | 42,6 | 31,8 |
| Pases completados | 58,7 % | 59,3 % |

### Dificultad

Goles de leyenda contra fácil, 8 semillas jugadas a los dos lados:

| Modo | Antes | Después |
| --- | --- | --- |
| Sala | 19–24 (**fácil ganaba**) | 35–11 |
| 3 contra 3 | 33–29 | 46–26 |
| 2 contra 2 | 119–85 | 128–35 |
| 1 contra 1 | 68–47 | 65–47 |

### FPS

No medidos: solo había render por software (SwiftShader). Los ms por fotograma de SwiftShader no dicen nada
sobre una GPU.

## 5. Recursos y código reutilizado

Todo está detallado en `CREDITS.md`.

- **Recursos de datos de MakeHuman (CC0):** malla, objetivos de forma, esqueleto y pesos. No se usa código de
  MakeHuman, que es AGPL.
- **Bibliotecas MIT:** three.js con sus *addons*, Vite, ws, glTF-Transform y meshoptimizer.
- **GSAP:** licencia estándar «sin coste», que no es una licencia OSI.
- **Playwright:** Apache-2.0, solo para desarrollo.
- **Retirados:** `football-red.glb`, `football-blue.glb` y `matt.glb`. Los dos primeros no tienen licencia
  identificable y llevan logotipos de aspecto comercial; la licencia de `matt.glb` no se pudo verificar.
- **Escudos:** no hay ninguno real. Hay un importador de escudos propios con aviso de derechos.
- **GPL/AGPL:** no hay nada GPL/AGPL mezclado.

## 6. Pruebas

- **`npm test`** (189, todas pasan):
  - **155 pruebas del juego anterior**, sin cambios.
  - **`tests/engine/sim.test.js`** (22):
    - Determinismo, y clonado y serialización del estado.
    - **IA contra IA en 5 modos × 3 semillas.** Cada partido debe:
      - terminar;
      - no tener nunca NaN;
      - no tener a nadie fuera del recinto;
      - no dejar reanudaciones atascadas;
      - no dejar el balón muerto;
      - tener un mínimo de golpeos;
      - cumplir el **fotograma de contacto exacto**;
      - cumplir la separación entre compañeros (< 1 % de violaciones);
      - tener paredes en 1v1;
      - no tener faltas donde están desactivadas.
    - Radio del balón por modo.
    - **Dificultad** en 4 modos, con cambio de lado.
  - **`tests/engine/handling.test.js`** (7): manejo y conducción (tabla anterior).
  - **`tests/engine/net.test.js`** (5):
    - 10 clientes en 5 contra 5 con 0, 100 y 200 ms y 2 % de pérdida;
    - reconexión;
    - limpieza de nombres.
- **Navegador** (con `npm run dev` en marcha):
  - `npm run test:browser`: humo de los 5 modos y del menú.
  - `node tests/engine/browser-online.mjs URL 100|200 0.02`: dos navegadores reales en la misma sala.
  - Las 64 pruebas de navegador del juego anterior se lanzan contra `http://localhost:5173/legacy.html`. En esta
    sesión **solo se ejecutaron 3** (autoplay, cabezazo, saque de puerta), que pasan; las otras 61 no se volvieron a
    pasar.
- **Pruebas adaptadas** (y por qué):
  - **Fotograma de contacto.** Antes exigía que la velocidad del balón hubiera cambiado ≥ 0,5 m/s *después* del
    tick completo. Con la conducción nueva eso falla en casos legítimos:
    - un pase suave en la misma dirección de la carrera;
    - un tiro bloqueado a bocajarro en el mismo tick;
    - un balón que sale del campo en ese tick.
    
    Ahora compara la velocidad que recibe el balón **en el golpeo**: el evento `kick` lleva esa velocidad. También
    descarta los ticks en que el balón sale o hay gol, pero sigue comprobando las reanudaciones. La comprobación
    de tiempo (que el golpeo ocurra justo en el instante de contacto) no ha cambiado.
  - **Dificultad.** Antes era un único modo (2v2), sin cambio de lado y con «diferencia > 0». Se comprobó que con
    perfiles **idénticos** un lado llegó a ganar 74–52 en 12 partidos, así que esa prueba no medía la dificultad.
    Ahora cada semilla se juega a los dos lados, en 4 modos, con un margen del 15 %.

## 7. Lo que quedó fuera o detrás de un interruptor

- **Modo compatibilidad:** el juego anterior completo, con sus futbolistas de esferas, en `/legacy.html`.
- **Opciones de partido:** paredes, a N goles, gol de oro, sin porteros, sin faltas, minutos y momento del día.
- **Opciones de presentación:**
  - calidad (Baja / Equilibrada / Alta / Ultra);
  - repeticiones;
  - salida del túnel;
  - contorno del balón (tecla O) y su diseño;
  - cámara.
- **No implementado:**
  - **IK de pies** (plantar el pie en el suelo y en el balón). En su lugar, el balón se acerca visualmente al pie en
    los 0,16 s antes del contacto, y la simulación sincroniza los toques con los apoyos de la zancada.
  - **Portero-jugador** en los modos sin porteros.
  - Sustituciones, tiempo añadido, VAR.
  - Grabar repeticiones a fichero.
  - Cuentas, emparejamiento y salas públicas online.
- **No usado:** captura de movimiento. Las animaciones son poses clave escritas en código (DSL propio).

## 8. Limitaciones reales

- **FPS sin medir en una GPU real.** No puedo afirmar que «Equilibrada» dé 60 FPS en una gráfica integrada a 1080p.
  La carga medida (106–325 llamadas, 74 000–344 000 triángulos) es razonable para ese objetivo, pero hay que
  comprobarlo en tu máquina.
- **Mandos y táctil sin probar con hardware.** La API Gamepad (conexión en caliente, vibración) y los controles
  táctiles están programados y probados solo por código y con teclado simulado. No he tenido un mando ni un
  móvil reales.
- **Animación:**
  - es correcta y sincronizada, pero más rígida que una de captura de movimiento (brazos en reposo, transiciones
    de algunos gestos);
  - sin IK de pies, puede haber algo de deslizamiento;
  - las caras son sencillas (cejas y barba pintadas en el shader) y sin animación facial.
- **IA de fútbol 11:**
  - mejoró, pero crea pocas ocasiones: ~0,9 goles y ~6 tiros por partido de 5 minutos IA contra IA;
  - la entrada al último tercio sigue siendo el cuello de botella;
  - en 1 contra 1 la diferencia entre niveles es menor que en los otros modos (65–47).
- **Ruido en las medidas de IA.** Con pocas semillas hay mucho ruido, así que las cifras deben leerse como
  tendencias.
- **Online:**
  - el estado se envía completo 20 veces por segundo, lo que pesa más en fútbol 11 (22 jugadores);
  - a los otros humanos se les extrapola repitiendo su última entrada, así que con 200 ms se ven ~0,4 m
    desplazados mientras corren;
  - no hay compensación de latencia en las disputas;
  - solo se ha probado en una misma máquina con latencia y pérdida simuladas, no por internet real;
  - la seguridad es básica (servidor autoritativo, límite de tamaño de mensaje, nombres limpiados): no hay
    autenticación ni protección contra abuso.
- **Escenarios:** el público son figuras instanciadas sencillas y los haces de luz son conos aditivos, no niebla
  volumétrica real.
- **Juego anterior** (modo compatibilidad): conserva sus propias limitaciones, descritas en
  `docs/README-modo-compatibilidad.md`, y 17 avisos de lint.
