// Calidad y posprocesado. Cuatro niveles; «Equilibrado» es el objetivo de 60 FPS en gráfica integrada.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export const QUALITY = {
  low: {
    name: 'Bajo',
    pixelRatio: 0.75,
    shadows: false,
    bloom: false,
    grade: false,
    lodBias: 1,
    character: 'low',
    crowd: 'low',
  },
  balanced: {
    name: 'Equilibrado',
    pixelRatio: 1,
    shadows: true,
    bloom: true,
    grade: true,
    lodBias: 0.75,
    character: 'balanced',
    crowd: 'balanced',
  },
  high: {
    name: 'Alto',
    pixelRatio: 1.5,
    shadows: true,
    bloom: true,
    grade: true,
    lodBias: 0.55,
    character: 'high',
    crowd: 'high',
  },
  ultra: {
    name: 'Ultra',
    pixelRatio: 2,
    shadows: true,
    bloom: true,
    grade: true,
    lodBias: 0.4,
    character: 'high',
    crowd: 'ultra',
  },
};

// Viñeta + ligera corrección de color tipo retransmisión
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uVig: { value: 0.32 }, uSat: { value: 1.08 }, uFlash: { value: 0 } },
  vertexShader:
    'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uVig, uSat, uFlash; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv); float l = dot(c.rgb, vec3(0.299,0.587,0.114));
      c.rgb = mix(vec3(l), c.rgb, uSat); vec2 d = vUv - .5; c.rgb *= 1. - dot(d,d) * uVig * 2.;
      c.rgb += uFlash; gl_FragColor = c; }`,
};

export function createPost(renderer, scene, camera, qualityId) {
  const q = QUALITY[qualityId] || QUALITY.balanced;
  renderer.shadowMap.enabled = q.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  if (!q.bloom && !q.grade) {
    return {
      q,
      render: () => renderer.render(scene, camera),
      setSize() {},
      flash() {},
      dispose() {},
    };
  }
  const size = renderer.getSize(new THREE.Vector2());
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  let bloom = null;
  if (q.bloom) {
    bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.55, 0.5, 0.9);
    composer.addPass(bloom);
  }
  composer.addPass(new OutputPass());
  let grade = null;
  if (q.grade) {
    grade = new ShaderPass(GradeShader);
    composer.addPass(grade);
  }
  return {
    q,
    composer,
    bloom,
    render: () => composer.render(),
    setSize(w, h) {
      composer.setSize(w, h);
    },
    flash(x) {
      if (grade) grade.uniforms.uFlash.value = x;
    },
    dispose() {
      composer.dispose();
    },
  };
}
