# Real Football — Matchday (modo compatibilidad, juego original)

> Documento original del juego anterior, conservado tal cual. El juego anterior sigue disponible en `/legacy.html`. Algunas referencias (p. ej. a recursos de Vibeassets) ya no aplican: esos recursos no se cargaban y se retiraron; ver `CREDITS.md`.

Prototipo 3D 11 contra 11 en navegador con Three.js y Vite, equipos ficticios y teclado. Arranque: `npm install && npm run dev`.

## Controles

WASD o flechas para moverse; Shift para sprint; X pase o robo; C tiro o robo; V pase largo; B tiro potente; Q cambio manual cuando no hay posesión; Z segada; Esc o el botón en pantalla para pausar. En la pantalla de preparación se elige la formación local 4-4-2 o 4-3-3. El control cambia automáticamente al compañero que recibe o recupera el balón.

## Reglas y alcance

Hay dos mitades con cambio de campo, goles, saques de banda, córneres y saques de puerta según el último toque. El fuera de juego se comprueba de manera simplificada al tocar un pase, con exenciones para saque de banda, córner y saque de puerta. Los saques de banda se lanzan con trayectoria aérea simplificada y los córneres se sacan desde la esquina, con espera de X o V para el equipo local. El saque de banda tiene una animación procedural de recogida y lanzamiento por encima de la cabeza, aunque no comprueba todos los detalles reglamentarios. Colisiones básicas de balón con postes y larguero; la regla de doble toque y los goles directos en reanudaciones se aproximan.

**No implementa todas las reglas**: no hay penaltis, expulsiones, sustituciones, tiempo añadido ni muchos casos especiales de fuera de juego y reanudaciones. Los modelos y animaciones son estilizados y las físicas/IA son aproximadas. La calidad baja reduce resolución y desactiva sombras; no se garantiza un FPS concreto.

Ejecutar pruebas de reglas: `node --test tests/*.test.js`.

## Modelos y licencia

Futbolistas creados con geometría procedural propia y animaciones articuladas básicas; el árbitro usa un recurso de Vibeassets distribuido bajo CC0: https://vibeassets.io/a/ggg93machr y https://vibeassets.io/a/6o7y1jytiy.

## Táctica y segadas

La IA usa una forma de equipo simplificada, movimientos de apoyo y repliegue. Z activa una segada procedimental con impulso, enfriamiento y comprobación aproximada de contacto; puede producir recuperación o falta y amarilla. Las faltas siempre se reanudan como libre directo simplificado, incluso en el área; no hay expulsiones por doble amarilla, penalti ni sistema disciplinario completo. Los movimientos de segada no son capturados por mocap. Los porteros tienen equipaciones recoloreadas distintas de rojo y azul. Pausa incluye estadísticas y volumen de efectos sintetizados.

Un árbitro visual sigue la jugada: las decisiones de fuera y faltas las calcula el juego, no un árbitro físicamente interactivo. Los porteros tienen equipaciones recoloreadas y guantes.

## Modos gráficos

En Ajustes o en el menú de pausa se puede elegir Alto, Equilibrado o Rendimiento. Rendimiento desactiva sombras y adapta la resolución si los FPS caen; el contador es orientativo y no garantiza una tasa concreta.

## Pase y cámara

Apunta con WASD o flechas y pulsa X para pase corto con asistencia moderada en la dirección elegida. V realiza un pase largo en la dirección apuntada. Sin dirección se usa la orientación del jugador. Cámara lateral de retransmisión que sigue el balón y se aproxima al llegar al área.

## Mecánica del balón

Radio visual de 0,20 m (algo mayor que el reglamentario para que se vea), gravedad, rozamiento de rodadura, rebote, detección de trayectorias de alta velocidad frente a jugadores y colisiones aproximadas con postes y larguero. Control y despejes son simplificados; no es una simulación física profesional.

## Fuerza de pase y tiro

Mantén pulsado X/Espacio, V, C o B; la barra indica la potencia. Suelta para golpear. La dirección se toma de WASD o flechas al soltar. Una pulsación de 1,2 segundos alcanza la potencia máxima; en defensa X sigue siendo robo al pulsarlo.

## Optimización

Las piezas estáticas de cada grupo articulado se agrupan por material y comparten geometría entre jugadores; las extremidades conservan su movimiento independiente. El reloj y el indicador de jugador solo actualizan el DOM al cambiar. En una prueba de navegador en modo rendimiento se redujeron las llamadas de renderizado de 487 a 353, sin garantía de un FPS específico en otros equipos.

## Gráficos

Franjas con transición suavizada, mapa de normales procedural y filtrado anisotrópico; briznas instanciadas próximas al balón en Alto/Nativo y público 3D instanciado en todas las calidades (menos espectadores en modo rendimiento). Sombras de contacto agrupadas y sombras de luz direccional en Alto/Nativo. Nativo intenta usar la resolución del dispositivo (hasta 3×); 4K depende de la pantalla y del rendimiento. Los personajes son procedurales estilizados. Incluye desenfoque de profundidad de campo aproximado en Alto y Nativo, y niebla ambiental; no incluye oclusión ambiental de pantalla, niebla volumétrica real ni captura de movimiento.

### Córners y saques de banda
El córner se coloca dentro del cuadrante más cercano y los rivales se apartan de la zona; X o V se cargan y se sueltan para sacar. El saque de banda muestra una recogida y elevación de brazos procedural y lanza el balón hacia dentro del campo. La animación es simplificada y no comprueba todos los detalles de las reglas IFAB.

En los córneres, los jugadores corren hacia una disposición táctica: seis atacantes al área, un apoyo corto y dos jugadores atrás; el portero se queda en su meta. X efectúa un centro bajo y V uno alto; los atacantes intentan un remate automático simplificado si contactan con el centro. Las reglas siguen distinguiendo córner, saque de meta y banda según la línea y el último toque.

Durante la preparación del córner, los jugadores y el sacador se desplazan desde sus posiciones actuales; la reanudación espera a que se coloquen o a un límite de tiempo.

## Gradas

Público de geometría 3D instanciada con animación procedural escalonada, asientos, terrazas, escaleras y barandillas. En rendimiento se dibuja una fracción del público; Alto y Nativo emplean público completo y desenfoque de profundidad. En Nativo el público proyecta sombras. Los modelos son estilizados y no fotorrealistas.

## Estadio cerrado

Bloques de esquina y cubierta 3D, cuatro pantallas compartidas con marcador, público instanciado y banderas, asientos de colores, anuncios perimetrales, banquillos y personal 3D. Nativo activa SSAO y sombras adicionales y puede ser muy exigente. Alto usa profundidad de campo, y Rendimiento reduce público y efectos. La arquitectura y las personas son estilizadas; la niebla es ambiental, no volumétrica.

## Futbolistas y animación

Modelos procedurales propios con silueta revisada, articulación de codos y rodillas, movimiento de carrera y golpeo, textura y normal de tejido generadas localmente, materiales menos brillantes y sombras suaves adicionales bajo las botas. Son estilizados: no hay fotogrametría facial, captura de movimiento, simulación de pelo o tela ni dispersión subsuperficial real.

## Geometría del campo

Campo de 105 × 68 m (medidas de referencia en los ejes centrales de las líneas), circunferencia central de 9,15 m, áreas simétricas de 16,5 × 40,32 m, áreas de meta de 5,5 × 18,32 m, puntos de penalti a 11 m y arcos de esquina de radio 1 m. Las briznas locales de Alto y Nativo evitan las líneas. El modo Rendimiento conserva sombras de contacto aproximadas; Alto y Nativo incluyen sombras proyectadas y desenfoque, y Nativo añade SSAO. Resolución efectiva y antialias dependen del dispositivo.

## Optimización

Las piezas estáticas del estadio que comparten material se agrupan; la afición sigue siendo 3D, con geometría más ligera y actualización parcial de sus matrices. El modo Rendimiento muestra aproximadamente el 60 % de espectadores y reduce la resolución adaptativamente; Alto y Nativo mantienen el público completo y los efectos de mayor coste. El rendimiento depende de la GPU, el navegador y la resolución.

## Interfaz del partido

Marcador compacto, tarjeta de posesión o defensa con potencia de golpeo, tarjeta del jugador controlado, minimapa con 22 futbolistas y balón e indicador rojo sobre el jugador seleccionado. Los nombres son ficticios. La barra representa potencia de golpeo, no resistencia.

## Cámara

La cámara sigue la pelota y tiene en cuenta al futbolista controlado en ambos ejes. La posición y el objetivo se interpolan con amortiguación independiente de la tasa de fotogramas. Cerca de las bandas ajusta la altura y el ángulo; en la banda inferior desplaza el encuadre para dejar espacio al HUD. Se aleja cuando el balón y el jugador están separados.

## IA táctica

La IA rival usa `tactical-ai.js` con cinco fases y selección heurística de jugadas. Ajustes permite calibrar velocidad de pase, radio de apoyo, reacción y error; la dificultad modifica reacción y error efectivos. Las estrategias están inspiradas en el manual aportado y son aproximaciones: no se han implementado secuencias complejas de barrera, bloqueos, pases encadenados ni física de rosca. La selección no sustituye las reglas ni la física existentes. Consultar `Analisis-manual-y-estado-IA.md` para la cobertura exacta de los 22 apartados.

## Física del balón y rosca

Fricción estática/dinámica, resistencia al rodamiento, arrastre cuadrático, amortiguación angular y efecto Magnus aproximado. Mantén E o R mientras sueltas un tiro C/B para darle rosca. Se mantiene el radio visual/de colisión ampliado de 0,20 m; el área aerodinámica usa un radio reglamentario aproximado de 0,11 m. La patada conserva el control por velocidad de salida, no es una simulación de contacto completa.

## Optimización de futbolistas

Los componentes articulados que comparten geometría y material se dibujan en lotes instanciados, manteniendo sus transformaciones de animación. Los futbolistas fuera del encuadre, con un margen de seguridad, se excluyen del dibujo; la IA y las colisiones de los 22 siguen activas. La ganancia real depende de la GPU, la resolución y el modo gráfico.

## Equipaciones y botas

Los 22 futbolistas tienen nombres y dorsales en la espalda, escudos y patrocinadores ficticios dibujados localmente en el pecho, y 22 colores distintos de botas. Los escudos corresponden a los equipos ficticios seleccionados; los porteros conservan sus colores y guantes. Los detalles son estilizados y pueden ser pequeños desde la cámara de retransmisión.

## IA, movimiento y resistencia

Los futbolistas usan aceleración, frenado, giro y resistencia simplificados compartidos. La resistencia se muestra separada de la potencia en el HUD. La IA registra sus decisiones recientes en Pausa → Decisiones IA. El documento adjunto describe muchas más funciones de las que se han implementado; consultar el análisis de cobertura correspondiente.

## Porteros y controles del balón

Los porteros estiman la trayectoria presente con un pequeño retardo, se colocan o se estiran lateralmente y se recuperan después. La detección barrida comprueba esferas aproximadas alrededor de manos animadas, cuerpo y piernas; una mano dentro del área puede atrapar o desviar el balón. La IA distribuye el balón tras atraparlo. La calidad influye en reacción, atrapadas, controles y error de la IA. Los jugadores pueden perder el control de balones rápidos o altos; algunos rematan de primeras. La carga prepara la pierna y mantenerla demasiado tiempo añade error. E/R también aplica rosca al pase largo con V. No hay animaciones capturadas, colisión exacta por malla, reglas completas de manos o físicas detalladas de pecho, cabeza o segadas.

### Pruebas de integración del HTML autónomo

Además de `node --test tests/*.test.js`, se puede ejecutar `node tests/browser-scenarios.mjs /ruta/al/juego.html` para probar escenarios preparados en Chromium mediante Playwright. Requiere las dependencias del proyecto, un navegador Chromium de Playwright instalado y las bibliotecas del sistema que necesite Chromium. Algunas situaciones fijan deliberadamente la aleatoriedad; no sustituyen una prueba de partidos completos ni miden el rendimiento real de GPU.

### Saque de centro

Al inicio, tras un gol y en el segundo tiempo, un único jugador designado saca desde el centro. Los jugadores regresan a su propio campo y los rivales salen del círculo de 9,15 m antes del saque. Si el saque es tuyo, espera al aviso y mantén y suelta X/Espacio para pasar; si es del rival, lo ejecuta la IA. Tras un gol saca el equipo que lo recibió. Las comprobaciones de navegador están en `tests/browser-kickoff.mjs`.

### Optimizaciones de partido

El contacto del balón usa una comprobación previa conservadora de trayectoria para omitir cálculos detallados cuando el futbolista está lejos. Las sombras de contacto se actualizan para jugadores dentro del campo visual, sin dejar de simular a los demás. El modo Rendimiento ajusta la resolución de renderizado según la tasa de fotogramas. Las pruebas específicas de la comprobación previa están en `tests/collision-broadphase.test.js`.

### Cámara de retransmisión

La cámara sigue el balón y los seis jugadores más cercanos con adelanto, altura y FOV adaptativos. F1 muestra u oculta la depuración con posición, FOV, distancia al balón, jugadores visibles y tamaño mínimo proyectado. Las configuraciones de banda, córner, puerta, penalti y falta están en `camera.js`; el plano de penalti no añade la regla de penaltis al juego. Las condiciones de 8 jugadores, 40 píxeles y 75 % de pantalla no pueden garantizarse simultáneamente para cualquier formación y tamaño de ventana. Ver `tests/browser-camera.mjs` y el informe de cámara para ejemplos medidos.

### IA colectiva y autoplay

`ai.js` contiene la planificación del bloque, asignación de presión, apoyos, marcaje zonal y separación suave. Los porteros conservan su propia IA. F2 inicia un partido nuevo de prueba IA contra IA de cinco minutos simulados con objetivo de velocidad ×4; puede ir más lento en dispositivos saturados. F1 muestra el informe durante y después del partido. No se conserva el partido anterior al pulsar F2.

Los pases del informe son intentados e incluyen reinicios. La posesión omite los intervalos sin propietario. El índice de agrupamiento cuenta las muestras no correspondientes a córner con más de cuatro jugadores dentro de 8 m de algún jugador. La repulsión a 6 m es suave: no garantiza esa separación en cada fotograma. Las ejecuciones de prueba registradas no alcanzaron todos los objetivos de distancia y agrupamiento; consulta `Informe-IA-equipo-autoplay.md`.

Para repetir una semilla en Chromium tras instalar dependencias y navegador: `node tests/browser-autoplay.mjs /ruta/absoluta/Real-Football-IA-equipo-autoplay.html 20261104`. La prueba adelanta los cinco minutos mediante pasos de física, no espera la duración real de F2.

### Mejora de pases y decisiones

`pass-mechanics.js` calcula potencia para los pases rasos de la IA y un punto de intercepción con las fuerzas aproximadas del juego. La posesión aún depende del contacto físico y del control; no se garantiza el pase. `ai.js` asigna al receptor previsto sin añadir un tercer perseguidor de campo. La IA conduce algo más cuando hay espacio y evita progresar pegada a la línea. El autoplay F2 muestra también pases completados en F1. Pruebas: `tests/pass-mechanics.test.js`, `tests/browser-passing-improvement.mjs` y las suites de regresión. Consulta `Informe-mejora-jugabilidad-IA.md` para resultados y limitaciones.

## Sistema arbitral — fase inicial

Los asistentes siguen una referencia aproximada del segundo defensor o el balón y señalan algunas decisiones calculadas por el motor. El historial de decisiones y una ley de ventaja conservadora están integrados con las segadas existentes. No hay penalti, expulsión, sustituciones, VAR, tiempo añadido ni fuera de juego completo. Las faltas en área siguen terminando en libre directo; véase el informe de fase 1 para limitaciones y pruebas.


## Sistema arbitral — fase 2

Las faltas de segada detectadas dentro del área defensiva dan un penalti jugable: apuntar con arriba/abajo y pulsar C o B cuando el árbitro pite. La colocación y las infracciones son simplificadas. Las secciones anteriores sobre ausencia de penalti han quedado superadas; siguen sin implementarse VAR, expulsiones, cambios, tiempo añadido, invasiones y el resto de las reglas indicadas en el informe de fase 2.

## Árbitros y señales
Árbitro principal y dos asistentes procedurales con gestos simplificados; un panel muestra las decisiones conectadas con el motor del partido. El árbitro sigue el balón; en F3 se representan los oficiales en 2D. Las reglas y decisiones siguen siendo parciales: no hay expulsiones, VAR, sustituciones, tiempo añadido ni múltiples infracciones IFAB. Véase Informe-arbitro-y-decisiones.md en la entrega.

## Árbitros e IA: modelos actualizados
Árbitro principal y asistentes con equipación amarilla y negra y banderines ajedrezados procedurales; piezas compartidas se agrupan. La IA estima parcialmente el movimiento de los defensores al elegir pases. Son modelos y reglas simplificados, sin cuarto árbitro funcional ni VAR o expulsiones. No se garantiza aumento de FPS ni mejora global de la IA.

## Cuarto árbitro, expulsiones y VAR limitado
En partidos normales el cuarto árbitro muestra el tiempo añadido estimado; el modo F2 de diagnóstico mantiene el tiempo nominal. Segunda amarilla o una entrada por detrás con umbral aproximado de violencia pueden producir expulsión y el futbolista se retira del partido. El equipo queda con menos jugadores. El selector VAR aplica solo una comprobación geométrica de la línea de gol: no es un sistema de vídeo, no revisa otras infracciones y no implementa el protocolo completo. No hay sustituciones. Estas funciones sustituyen las afirmaciones anteriores de que no hay cuarto árbitro, rojas, tiempo añadido o ninguna forma de comprobación VAR.

### VAR y tarjetas

El VAR opcional comprueba geométricamente goles y, en faltas de segada cercanas al área, la ubicación aproximada del contacto para decidir entre penalti y tiro libre. No es vídeo y no revisa la existencia de la falta, fuera de juego ni tarjetas. El punto de contacto se estima por el punto medio entre los jugadores, por lo que puede equivocarse. Las amarillas, dobles amarillas y rojas se derivan de una heurística de segada; los expulsados dejan el campo. Véase el informe de la entrega para pruebas y límites.

### Dificultad Extremo

Extremo es la nueva dificultad predeterminada. Refuerza reacción y agarre de ambos porteros y mejora la presión, marca, anticipación y velocidad de decisión del equipo rival. Mantiene contacto físico, fatiga y límites de persecución; no garantiza paradas ni robos. El scouting adapta de forma limitada el bloque a la banda más utilizada, jugador observado y marcador. El informe de la entrega recoge pruebas y problemas observados de agrupamiento.

### Pases y porteros contra conducción

Los pases rasos de IA calculan la potencia con el destino del receptor, pueden enlazarse de primera al producirse un contacto válido y respetan las comprobaciones de fuera de juego. Los porteros pueden atrapar un balón conducido por un contrario a su alcance dentro del área; luego lo mantienen en sus manos. Los resultados de pruebas y sus límites están en el informe de la entrega.

### Recepción y ataque competitivo

La IA frena y gira específicamente cuando recibe un pase, con aceleración finita. Extremo valora más progresar con conducción o pases hacia delante. Los test de `browser-open-bot-passes.mjs` y `browser-ai-attack.mjs` usan escenarios preparados, no garantizan resultados de partido. El informe de la entrega incluye comparaciones y límites.

### Saque de puerta y estiradas

En el saque de puerta del usuario, X/Espacio realiza un pase raso cuya fuerza se ajusta al compañero asistido; V realiza un pase alto. Se puede pulsar antes de que el portero llegue al balón: la orden queda preparada y se ejecuta cuando los rivales estén fuera del área. Durante la preparación los compañeros frenan y los rivales salen del área. Los porteros se estiran de forma procedural y pueden actuar automáticamente cuando el balón está en juego.
