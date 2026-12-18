# Real Football — Matchday

Fútbol 3D en el navegador (Three.js 0.180 + Vite 7): fútbol 11, fútbol sala 5v5, 3 contra 3, 2 contra 2 y
1 contra 1; hasta 4 jugadores en el mismo ordenador y **online 5 contra 5 con personas reales** (servidor
autoritativo propio). Equipos, escudos y patrocinadores son ficticios.

El juego anterior se conserva como **modo compatibilidad** en `/legacy.html` (su documentación original está
en `docs/README-modo-compatibilidad.md`).

## Arranque

```bash
npm install
npm run dev        # http://localhost:5173  (juego nuevo)   ·  http://localhost:5173/legacy.html (anterior)
npm run server     # servidor online en el puerto 8787 (o PORT=xxxx)
```

| Script                    | Qué hace                                                                     |
| ------------------------- | ---------------------------------------------------------------------------- |
| `npm run dev`             | Servidor de desarrollo de Vite (accesible en la red local)                   |
| `npm run build`           | Compilación de producción en `dist/` (juego nuevo + modo compatibilidad)     |
| `npm run preview`         | Sirve `dist/` para probar la compilación                                     |
| `npm test`                | Todas las pruebas Node: reglas del juego anterior + simulación, manejo, red  |
| `npm run test:engine`     | Solo las pruebas del motor nuevo (`tests/engine/*.test.js`)                  |
| `npm run test:browser`    | Prueba de humo en Chromium de cada modo (requiere `npm run dev` en marcha)   |
| `npm run lint` / `format` | ESLint / Prettier                                                            |
| `npm run server`          | Servidor online (WebSocket)                                                  |
| `npm run build:character` | Regenera `public/assets/footballer.glb` desde los recursos CC0 de MakeHuman  |

Otras herramientas: `node tests/engine/browser-online.mjs http://localhost:5173/ 200 0.02` (dos navegadores
jugando online con 200 ms de latencia y 2 % de pérdida), `node tools/handling-bench.mjs` (medidas de manejo),
`node tools/ai-stats.mjs 12 f11` (estadísticas IA contra IA), `node tools/game-shot.mjs "<url>" salida.png`.

Atajos de prueba por URL: `?play=f11&ai=1&seed=3&quality=low&time=noche&cam=tv&intro=1&replays=0`.

## Controles

Se pueden reasignar en **Opciones** (se guardan en el navegador). Hasta 4 jugadores: teclado 1, teclado 2 y
mandos (se detectan al conectarlos; vibración si el mando la admite). En móvil aparecen controles táctiles.

| Acción                                       | Teclado 1     | Teclado 2                 | Mando                 |
| -------------------------------------------- | ------------- | ------------------------- | --------------------- |
| Moverse                                      | W A S D       | Flechas                   | Stick izquierdo       |
| Pase (mantener = más fuerte)                 | J             | Numpad 1 / M              | A                     |
| Tiro (mantener = potencia; con E: colocado)  | K             | Numpad 2 / ,              | B                     |
| Pase por alto / centro                       | L             | Numpad 3 / .              | Y                     |
| Pase al hueco                                | I             | Numpad 5 / - /            | X                     |
| Sprint                                       | Mayús izq.    | Numpad 0 / Mayús der.     | RB / RT               |
| Cambiar de jugador                           | Q             | Numpad 4 / N              | LB                    |
| Regate (según dirección: bicicleta, ruleta, croqueta, autopase) | E | Numpad 6 / B   | LT                    |
| Entrada · **con balón: conducción pegada**   | U             | Numpad 8 / H              | R3                    |

Sin balón: tiro = segada, pase cerca del rival = entrada, mantener pase = contener. Con el tiro cargado, pulsar
pase = amago. **C** cambia de cámara (TV, lateral, dinámica, detrás del jugador, vertical, cenital), **P** modo
foto, **O** contorno del balón, **Esc** pausa. En las repeticiones, pase o tiro las saltan.

## Modos

| Modo         | Campo     | Jugadores | Reglas por defecto                                             | Escenario       |
| ------------ | --------- | --------- | -------------------------------------------------------------- | --------------- |
| Fútbol 11    | 105 × 68 | 11 v 11 | Fuera de juego, faltas, tarjetas, penaltis                       | Estadio      |
| Fútbol sala  | 40 × 20  | 5 v 5   | Faltas acumuladas (6), balón de sala (r 0,10 m, menos bote)      | Pabellón     |
| 3 contra 3   | 30 × 18  | 3 v 3   | Con porteros; opcionales: paredes, a N goles, gol de oro         | Jaula urbana |
| 2 contra 2   | 24 × 14  | 2 v 2   | Sin porteros                                                     | Azotea       |
| 1 contra 1   | 18 × 12  | 1 v 1   | Paredes, sin porteros, a 5 goles                                 | Jaula urbana |

Las opciones (paredes, a N goles, gol de oro, sin porteros, sin faltas, minutos) se cambian al preparar el partido.

La IA es **una sola para los dos equipos**; la dificultad (fácil, normal, difícil, leyenda) es solo un perfil
de parámetros: tiempo de reacción, ruido en la decisión, precisión, agresividad, velocidad y portero.

## Online (5 contra 5 con personas reales)

1. Una persona arranca el servidor: `npm run server`.
2. Cada jugador abre el juego, entra en **Online**, escribe su nombre y la dirección del servidor
   (`ws://IP-del-servidor:8787` en red local) y pulsa **Crear sala** o escribe el **código** y **Unirse**.
3. En el vestíbulo cada uno pulsa la posición que quiere; las libres las juega la IA. El anfitrión elige
   modo, equipos y duración y pulsa **Empezar**. Hasta 5 personas por equipo (en fútbol 11, 5 personas + IA).
4. Si alguien se desconecta, la IA juega su posición hasta que vuelve (se reconecta solo con el mismo código).
   Chat rápido con las teclas 1–6 y ping en pantalla.

Cómo funciona: el servidor simula el partido (la misma simulación determinista que el cliente, a 60 Hz) y
envía el estado 20 veces por segundo; cada cliente predice su propio jugador y se reconcilia volviendo a
simular sus entradas pendientes. Cada paquete repite las últimas 6 entradas para tolerar pérdidas.

### Despliegue (instrucciones; no se ha desplegado nada)

- **Cliente**: `npm run build` y servir `dist/` en cualquier alojamiento estático con HTTPS.
- **Servidor**: un proceso Node 20+ con `npm ci --omit=dev && PORT=8787 node server/index.js` (o detrás de un
  proxy inverso). Si el cliente se sirve por HTTPS, el servidor debe ir por **WSS** (TLS): pon un proxy
  (Caddy, nginx) delante que termine TLS y reenvíe el WebSocket al puerto 8787.
- El cliente propone por defecto `ws(s)://<mismo-host>:8787`; se puede cambiar en la pantalla Online.
- Respuesta de salud en `http://servidor:8787/` (JSON `{ ok, rooms }`).
- Límites ya puestos: 16 KiB por mensaje, nombres limpiados (sin HTML), cola de entradas acotada, salas vacías
  borradas a los 60 s. No hay cuentas, ni emparejamiento, ni protección contra abuso más allá de eso.

## Calidad gráfica

Opciones → Calidad: **Baja**, **Equilibrada**, **Alta**, **Ultra** (resolución interna, sombras, bloom, etalonado,
distancia de LOD y personajes). Equilibrada es la pensada para una GPU integrada a 1080p. **Ojo**: en el entorno
donde se desarrolló solo había renderizado por software (SwiftShader), así que no se ha medido la tasa de FPS
en una GPU real (ver `docs/INFORME.md`).

## Estructura

```
src/core     bucle fijo a 60 Hz con interpolación, RNG con semilla
src/sim      simulación serializable (física, reglas, IA); corre igual en Node y en el navegador
src/modes    configuración por modo y perfiles de dificultad
src/actors   personaje con esqueleto, material de equipación en GPU, atlas, clips y animador
src/ball     balón (diseños, desenfoque, estela, sombra, indicador)
src/fx       campo, porterías, escenarios, cámaras, partículas, posprocesado
src/input    teclado, mandos, táctil, reasignación
src/audio    sonido sintetizado (público por capas, silbato, música propia con atenuación)
src/net      protocolo, cliente con predicción y pantallas online
src/ui       menús, vestuario, editor de equipos y escudos, HUD, estilos
src/client   partido: une simulación, render, entrada, audio, repeticiones y modo foto
server/      servidor online autoritativo
tools/       generador del personaje, visores y bancos de medida
tests/       pruebas del juego anterior (raíz) y del motor nuevo (engine/)
```

## Escudos y licencias

No se incluye ningún escudo real. El editor de equipos permite **importar un escudo propio** (PNG/JPG ≤ 400 KB,
se guarda solo en tu navegador): úsalo solo con imágenes sobre las que tengas derechos. Créditos y licencias de
todo lo reutilizado en `CREDITS.md`.
