# Créditos y licencias

Todo lo que no aparece aquí (código del juego nuevo, clips de animación, shaders, escenarios, balones, sonido
sintetizado, música procedural, escudos, nombres de equipos y patrocinadores ficticios) es propio de este
repositorio.

## Recursos 3D

| Recurso | Uso | Licencia | Autoría |
| --- | --- | --- | --- |
| Malla base, objetivos de forma (*targets*), esqueleto `default.mhskel` y pesos `default_weights.mhw` de **MakeHuman 1.x** (`tools/makehuman-cc0/`) | Base del futbolista (`public/assets/footballer.glb`), generado con `tools/build-character.mjs`: complexiones, caras, LOD y esqueleto reducido con nombres tipo Mixamo | **CC0 1.0** (texto en `tools/makehuman-cc0/LICENSE.ASSETS.md`) | Equipo de MakeHuman: Manuel Bastioni (proyecto original), Joel Palmius, Jonas Hauquier y colaboradores; Data Collection AB |

Sobre MakeHuman: solo se usan sus **recursos de datos**, que son CC0. **No** se usa ni se incluye código de la
aplicación MakeHuman (que es **AGPL-3.0**): el generador del personaje es código propio que lee esos ficheros.

El pelo, la barba, las botas, los guantes, las equipaciones y los accesorios se generan en `tools/build-character.mjs`
y en el material de la GPU (`src/actors/kit-material.js`); no proceden de terceros.

## Recursos retirados

- `public/assets/football-red.glb`, `public/assets/football-blue.glb`: sin licencia identificable y con logotipos
  de aspecto comercial. Retirados.
- `public/assets/matt.glb`: el README antiguo lo atribuía a Vibeassets con CC0, pero no se ha podido verificar la
  licencia desde este entorno y el juego nuevo no lo necesita (los árbitros usan el personaje propio). Retirado.
  El modo compatibilidad los cargaba sin llegar a usarlos; esa carga se quitó.

## Bibliotecas

| Biblioteca | Uso | Licencia |
| --- | --- | --- |
| [three.js](https://threejs.org) 0.180 y sus *addons* (GLTFLoader, decodificador meshopt, SkeletonUtils, EffectComposer, UnrealBloomPass, OrbitControls…) | Render | MIT |
| [Vite](https://vitejs.dev) 7 | Desarrollo y compilación | MIT |
| [ws](https://github.com/websockets/ws) 8 | Servidor online | MIT |
| [GSAP](https://gsap.com) 3 | Animaciones de menús | Licencia estándar «sin coste» de GSAP (no es una licencia de código abierto OSI: permite uso gratuito, también comercial, con las condiciones de su página de licencia) |
| [glTF-Transform](https://gltf-transform.dev) 4 | Generación del GLB (solo herramienta) | MIT |
| [meshoptimizer](https://github.com/zeux/meshoptimizer) 1.x | Simplificación de LOD y compresión (herramienta) y decodificación en el cliente | MIT |
| [Playwright](https://playwright.dev) | Pruebas de navegador (solo desarrollo) | Apache-2.0 |
| ESLint, Prettier, globals | Desarrollo | MIT |

No hay dependencias GPL/AGPL en el juego.

## Fuentes tipográficas

No se descarga ninguna: la interfaz usa las fuentes del sistema (`Segoe UI`, `system-ui`, …).

## Escudos

No se incluye ningún escudo de club real. Los escudos son dibujos propios generados en un lienzo
(`src/actors/team-atlas.js`). El editor permite importar uno propio, que se guarda solo en el navegador de quien
lo importa; quien lo haga es responsable de tener derechos sobre esa imagen.
