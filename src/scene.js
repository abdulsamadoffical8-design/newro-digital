import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/* ------------------------------------------------------------------ *
 *  newro — "The Igloo"
 *  An ice-block igloo on a snowfield at night. Inside sits the newro
 *  core: the gradient orb wrapped in its triangular frame (the logo,
 *  rebuilt in 3D). Scroll lifts the blocks apart to reveal the core,
 *  then rebuilds the igloo at the end.
 * ------------------------------------------------------------------ */

const BG = new THREE.Color('#060a14');
const WARM = new THREE.Color('#ffb25a');
const BLUE = new THREE.Color('#008cff');

// Camera / scene states, one per page section (see index.html order).
// pos: camera position · look: target · shift: horizontal frame offset
// explode: 0 = igloo built, 1 = blocks floating · core: orb lift/scale
export const STATES = [
  { pos: [0, 2.6, 15.5], look: [0, 1.9, 0], shift: 0.2, explode: 0, core: 0, veil: 0 }, // hero
  { pos: [-11, 4.6, 10], look: [0, 1.7, 0], shift: 0.24, explode: 0.04, core: 0, veil: 0.15 }, // about
  { pos: [0, 3.4, 14.5], look: [0, 2.6, 0], shift: 0, explode: 1, core: 1, veil: 0.3 }, // services
  { pos: [9, 5, 11], look: [0, 2.6, 0], shift: 0, explode: 1, core: 1, veil: 0.6 }, // work
  { pos: [-5, 15, 7], look: [0, 0.6, 0], shift: -0.24, explode: 0, core: 0, veil: 0.25 }, // process — top-down blueprint
  { pos: [7, 2.2, 15], look: [0, 2, 0], shift: 0, explode: 0, core: 0, veil: 0.45 }, // testimonials
  { pos: [-2, 3, 15], look: [0, 1.8, 0], shift: -0.24, explode: 0, core: 0, veil: 0.1 }, // contact
];

const rand = (a, b) => a + Math.random() * (b - a);
const smooth = (t) => t * t * (3 - 2 * t);
const clamp01 = (t) => Math.min(1, Math.max(0, t));

export function createScene(canvas, { onVeil } = {}) {
  const isMobile = matchMedia('(max-width: 820px)').matches;
  const lowPower = isMobile || (navigator.hardwareConcurrency || 8) <= 4;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, lowPower ? 1.25 : 1.6));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.background = BG;
  scene.fog = new THREE.FogExp2(BG, 0.028);

  const camera = new THREE.PerspectiveCamera(isMobile ? 55 : 38, innerWidth / innerHeight, 0.1, 300);
  camera.position.set(0, 2.3, 14.5);

  /* ---------------- environment (reflections for the ice) ---------------- */
  {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(
      new THREE.SphereGeometry(10, 64, 32),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: /* glsl */ `
          varying vec3 vP;
          void main(){
            float y = vP.y;
            vec3 top = vec3(.04,.07,.16), hor = vec3(.55,.72,1.), snow = vec3(.7,.78,.92);
            vec3 c = y > 0. ? mix(hor, top, pow(y, .45)) : mix(hor, snow, pow(-y, .3));
            c += vec3(.1,.85,.7) * smoothstep(.2,.55,y) * smoothstep(.9,.4,y) * smoothstep(.2,-.9,vP.z) * .5; // aurora
            c += vec3(1.,.6,.3) * pow(max(dot(vP, normalize(vec3(.3,.1,1.))),0.), 12.) * 1.5;           // warm window
            c += vec3(.0,.5,1.) * pow(max(dot(vP, normalize(vec3(-1.,.3,-.2))),0.), 8.) * 1.2;           // blue
            gl_FragColor = vec4(c, 1.);
          }`,
      }),
    ));
    scene.environment = pmrem.fromScene(envScene, 0.02).texture;
    scene.environmentIntensity = 0.65;
    pmrem.dispose();
  }

  /* ---------------- lights ---------------- */
  scene.add(new THREE.HemisphereLight('#b4c8ff', '#0b1020', 0.4));
  const moon = new THREE.DirectionalLight('#cfdcff', 1.6);
  moon.position.set(-6, 10, -4);
  scene.add(moon);
  const inner = new THREE.PointLight(WARM, 16, 7, 1.8);
  inner.position.set(0, 1.3, 0);
  scene.add(inner);
  const rimBlue = new THREE.PointLight(BLUE, 22, 14, 1.4);
  rimBlue.position.set(4, 5, -5);
  scene.add(rimBlue);

  /* ---------------- sky: stars + aurora ---------------- */
  {
    const n = 1400;
    const p = new Float32Array(n * 3);
    const s = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(rand(0.05, 1));
      const r = 120;
      p.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)], i * 3);
      s[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(s, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPR: { value: renderer.getPixelRatio() } },
      vertexShader: /* glsl */ `
        attribute float seed; uniform float uTime; uniform float uPR; varying float vA;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position,1.);
          gl_Position = projectionMatrix * mv;
          vA = .35 + .65 * (.5 + .5*sin(uTime*(.6+seed*2.) + seed*40.));
          gl_PointSize = (1. + seed*1.8) * uPR;
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main(){ float d = length(gl_PointCoord-.5); if(d>.5) discard; gl_FragColor = vec4(vec3(.85,.9,1.), vA*(1.-d*2.)); }`,
      transparent: true, depthWrite: false, fog: false,
    });
    const stars = new THREE.Points(g, m);
    stars.userData.mat = m;
    scene.add(stars);
    scene.userData.stars = m;
  }

  const aurora = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 40, 1, 1),
    new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform float uTime;
        float h(float n){return fract(sin(n)*43758.5453);}
        float noise(float x){float i=floor(x),f=fract(x);return mix(h(i),h(i+1.),f*f*(3.-2.*f));}
        void main(){
          vec2 uv=vUv; float t=uTime*.05;
          float band = 0.;
          for(int i=0;i<3;i++){
            float fi=float(i);
            float y = .45 + .12*sin(uv.x*6.+t*3.+fi*2.) + .08*noise(uv.x*12.+t*8.+fi*10.);
            float d = uv.y - y;
            float curtain = smoothstep(.0,.03,d+.03) * exp(-max(d,0.)*(5.+fi*3.));
            float rays = .55 + .45*noise(uv.x*90.+fi*13.+t*20.);
            band += curtain*rays*(.6-fi*.15);
          }
          vec3 c1 = vec3(.0,.55,1.);  // newro blue
          vec3 c2 = vec3(.3,1.,.85);  // ice green
          vec3 c3 = vec3(1.,.72,.35); // warm tip
          vec3 col = mix(c2, c1, smoothstep(.35,.7,uv.y));
          col = mix(col, c3, smoothstep(.72,.95,uv.y)*.6);
          float edge = smoothstep(0.,.18,uv.x)*smoothstep(1.,.82,uv.x)*smoothstep(1.,.75,uv.y);
          gl_FragColor = vec4(col*band*edge*.55, 1.);
        }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    }),
  );
  aurora.position.set(0, 22, -70);
  scene.add(aurora);

  /* ---------------- terrain ---------------- */
  const heightAt = (x, z) => {
    const d = Math.hypot(x, z);
    let y = Math.sin(x * 0.18) * Math.cos(z * 0.15) * 0.6 + Math.sin(x * 0.05 + z * 0.07) * 1.8 + Math.sin(x * 0.9 + z * 0.6) * 0.06;
    y *= smooth(clamp01((d - 6) / 14));
    return y + Math.max(0, d - 45) * 0.12 - 0.02;
  };
  {
    const g = new THREE.PlaneGeometry(220, 220, lowPower ? 90 : 160, lowPower ? 90 : 160);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
    }
    g.computeVertexNormals();
    const ground = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#9fb0c9', roughness: 0.95, metalness: 0 }));
    scene.add(ground);

    // distant ice peaks
    const peakMat = new THREE.MeshStandardMaterial({ color: '#b8c9e6', roughness: 0.8, flatShading: true });
    for (let i = 0; i < 16; i++) {
      const cg = new THREE.ConeGeometry(rand(6, 14), rand(10, 26), 6, 3);
      const cp = cg.attributes.position;
      for (let j = 0; j < cp.count; j++) {
        if (cp.getY(j) < cg.parameters.height / 2 - 0.01) {
          cp.setX(j, cp.getX(j) + rand(-1.5, 1.5));
          cp.setZ(j, cp.getZ(j) + rand(-1.5, 1.5));
        }
      }
      cg.computeVertexNormals();
      const peak = new THREE.Mesh(cg, peakMat);
      const a = rand(Math.PI * 0.9, Math.PI * 2.1);
      const r = rand(70, 95);
      peak.position.set(Math.cos(a) * r, cg.parameters.height / 2 + 2, Math.sin(a) * r - 10);
      peak.rotation.y = rand(0, 6);
      scene.add(peak);
    }

    // warm light spill on the snow in front of the door
    const spill = new THREE.Mesh(
      new THREE.CircleGeometry(4, 48),
      new THREE.ShaderMaterial({
        uniforms: { uI: { value: 1 } },
        vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
        fragmentShader: `varying vec2 vUv; uniform float uI; void main(){ float d=length(vUv-.5)*2.; float a=pow(1.-clamp(d,0.,1.),2.2); gl_FragColor=vec4(vec3(1.,.62,.28)*a*.55*uI,1.); }`,
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    spill.rotation.x = -Math.PI / 2;
    spill.scale.set(0.75, 1.25, 1);
    spill.position.set(0, 0.03, 5.6);
    scene.add(spill);
    scene.userData.spill = spill.material;
  }

  /* ---------------- the igloo (instanced ice blocks) ---------------- */
  const iceMat = new THREE.MeshPhysicalMaterial({
    color: '#d9ecff', roughness: 0.12, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, ior: 1.31, specularIntensity: 1,
  });
  const iceUniforms = { uWarm: { value: 1 }, uTime: { value: 0 } };
  iceMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, iceUniforms);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uWarm; uniform float uTime;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         float fr = pow(1. - abs(dot(normal, normalize(vViewPosition))), 2.4);
         totalEmissiveRadiance += vec3(.35,.7,1.) * fr * .5 + vec3(.05,.1,.16);               // icy rim
         totalEmissiveRadiance += vec3(1.,.55,.22) * uWarm * (.04 + .22*fr);  // core glow bleeding through`,
      );
  };

  const blocks = []; // {pos, quat, scale, dir, axis, spin, delay}
  const R = 3.2;
  const addBlock = (p, xAxis, yAxis, zAxis, scale = [1, 1, 1]) => {
    const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
    const q = new THREE.Quaternion().setFromRotationMatrix(m);
    const outward = p.clone().setY(0).normalize().multiplyScalar(rand(1.2, 3.2));
    outward.y = rand(0.8, 3.2) + p.y * 0.5;
    blocks.push({
      pos: p.clone(), quat: q, scale: new THREE.Vector3(...scale),
      dir: outward, ringA: Math.atan2(p.x, p.z) + rand(-0.15, 0.15), ringR: rand(4.3, 6.8), ringY: rand(-0.35, 0.35), axis: new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(),
      spin: rand(0.6, 2.4) * Math.PI, delay: (1 - p.y / R) * 0.55 + rand(0, 0.25), phase: rand(0, 6.28),
    });
  };

  // dome
  const rows = 10;
  for (let k = 0; k < rows; k++) {
    const phi = (k + 0.5) * (1.42 / rows);
    const r = R * Math.cos(phi);
    const y = R * Math.sin(phi);
    const n = Math.max(5, Math.round((2 * Math.PI * r) / 0.66));
    const off = (k % 2) * (Math.PI / n);
    for (let i = 0; i < n; i++) {
      const th = off + (i / n) * Math.PI * 2;
      const thw = Math.atan2(Math.sin(th), Math.cos(th));
      if (y < 1.75 && Math.abs(thw) < 0.36) continue; // door
      const nrm = new THREE.Vector3(Math.cos(phi) * Math.sin(th), Math.sin(phi), Math.cos(phi) * Math.cos(th));
      const tan = new THREE.Vector3(Math.cos(th), 0, -Math.sin(th));
      const up = new THREE.Vector3().crossVectors(nrm, tan);
      const sx = ((2 * Math.PI * r) / n) / 0.62;
      addBlock(nrm.clone().multiplyScalar(R), tan, up, nrm, [sx * 0.97, 1, 1]);
    }
  }
  // cap
  addBlock(new THREE.Vector3(0, R + 0.02, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0), [1.7, 2.4, 0.9]);
  // entrance tunnel
  for (let z = 2.85; z < 4.9; z += 0.62) {
    const per = 7;
    for (let i = 0; i < per; i++) {
      const a = ((i + 0.5) / per) * Math.PI;
      const nrm = new THREE.Vector3(Math.cos(a), Math.sin(a), 0);
      const p = nrm.clone().multiplyScalar(1.12).add(new THREE.Vector3(0, 0, z));
      addBlock(p, new THREE.Vector3(0, 0, -1), new THREE.Vector3(-Math.sin(a), Math.cos(a), 0), nrm, [0.97, 1.22, 0.9]);
    }
  }

  const blockGeo = new RoundedBoxGeometry(0.62, 0.42, 0.44, 2, 0.06);
  const igloo = new THREE.InstancedMesh(blockGeo, iceMat, blocks.length);
  igloo.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(igloo);

  // loose ice chunks around the camp
  {
    const n = 26;
    const chunks = new THREE.InstancedMesh(blockGeo, iceMat, n);
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      let a = rand(0, Math.PI * 2);
      while (Math.sin(a) > 0.35) a = rand(0, Math.PI * 2); // keep the foreground clear
      const r = rand(6, 22);
      const s = rand(0.3, 0.75);
      const x = Math.cos(a) * r, z = Math.sin(a) * r - 2;
      m.compose(
        new THREE.Vector3(x, heightAt(x, z) + 0.08 * s, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(-0.3, 0.3), rand(0, 6), rand(-0.3, 0.3))),
        new THREE.Vector3(s, s, s),
      );
      chunks.setMatrixAt(i, m);
    }
    scene.add(chunks);
  }

  /* ---------------- the newro core (logo in 3D) ---------------- */
  const core = new THREE.Group();
  core.position.set(0, 1.35, 0);
  scene.add(core);

  const orbMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uGlow: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying vec3 vLocal;
      void main(){
        vLocal = normalize(position);
        vec4 mv = modelViewMatrix*vec4(position,1.);
        vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying vec3 vLocal; uniform float uTime; uniform float uGlow;
      void main(){
        // the logo's light comes from the upper right
        vec3 L = normalize(vec3(.55,.75,.35));
        float t = dot(vN, normalize(vec3(.5,.7,.5)))*.5+.5;
        vec3 navy = vec3(.01,.03,.09), lav = vec3(.36,.38,.52), peach = vec3(.95,.66,.46), gold = vec3(1.,.8,.4);
        vec3 c = mix(navy, lav, smoothstep(.05,.5,t));
        c = mix(c, peach, smoothstep(.45,.75,t));
        c = mix(c, gold, smoothstep(.75,1.,t));
        float shimmer = .04*sin(vLocal.y*14.+uTime*1.5)*sin(vLocal.x*11.-uTime);
        float fr = pow(1.-max(dot(vN,vV),0.),3.);
        c += vec3(.0,.45,1.)*fr*.6 + shimmer;
        gl_FragColor = vec4(c*uGlow, 1.);
      }`,
  });
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.95, 96, 64), orbMat);
  core.add(orb);

  // triangular frame — outer triangle with inner triangle hole, extruded
  const tri = (rad) => {
    const s = new THREE.Shape();
    for (let i = 0; i < 3; i++) {
      const a = Math.PI / 2 + (i * Math.PI * 2) / 3;
      const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
      i ? s.lineTo(x, y) : s.moveTo(x, y);
    }
    s.closePath();
    return s;
  };
  const frameShape = tri(2.05);
  frameShape.holes.push(tri(1.72));
  const frameGeo = new THREE.ExtrudeGeometry(frameShape, { depth: 0.16, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 });
  frameGeo.center();
  const frame = new THREE.Mesh(frameGeo, new THREE.MeshStandardMaterial({ color: '#f2f4f8', roughness: 0.28, metalness: 0.2, emissive: '#3a4660', emissiveIntensity: 0.35 }));
  const frameHolder = new THREE.Group();
  frameHolder.rotation.set(-0.55, 0.2, 0.55); // tilted like the logo
  frameHolder.add(frame);
  core.add(frameHolder);
  frameHolder.scale.setScalar(0.92);

  // small blue satellite = the dot from the wordmark
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.09, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color('#1a9bff').multiplyScalar(2.2) }));
  core.add(dot);

  /* ---------------- snow ---------------- */
  const snowN = lowPower ? 1800 : 4000;
  const snowGeo = new THREE.BufferGeometry();
  {
    const p = new Float32Array(snowN * 3);
    const s = new Float32Array(snowN);
    for (let i = 0; i < snowN; i++) {
      p.set([rand(-30, 30), rand(0, 22), rand(-30, 20)], i * 3);
      s[i] = Math.random();
    }
    snowGeo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    snowGeo.setAttribute('seed', new THREE.BufferAttribute(s, 1));
  }
  const snowMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPR: { value: renderer.getPixelRatio() } },
    vertexShader: /* glsl */ `
      attribute float seed; uniform float uTime; uniform float uPR; varying float vA;
      void main(){
        vec3 p = position;
        p.y = mod(p.y - uTime*(.35+seed*.5), 22.);
        p.x += sin(uTime*.4 + seed*30.)*.8 + uTime*.12;
        p.x = mod(p.x+30., 60.)-30.;
        p.z += cos(uTime*.3 + seed*20.)*.6;
        vec4 mv = modelViewMatrix*vec4(p,1.);
        gl_Position = projectionMatrix*mv;
        gl_PointSize = (14.+seed*22.) * uPR / -mv.z;
        vA = smoothstep(60.,4.,-mv.z) * (.35+.55*seed);
      }`,
    fragmentShader: `varying float vA; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(vec3(.92,.96,1.), vA*smoothstep(.5,.0,d)); }`,
    transparent: true, depthWrite: false,
  });
  scene.add(new THREE.Points(snowGeo, snowMat));

  /* ---------------- post ---------------- */
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.55, 0.5, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  /* ---------------- state / animation ---------------- */
  const cur = {
    pos: new THREE.Vector3(...STATES[0].pos), look: new THREE.Vector3(...STATES[0].look),
    shift: 0, explode: 0, core: 0, veil: 0,
  };
  const tgt = { pos: new THREE.Vector3(), look: new THREE.Vector3(), shift: 0, explode: 0, core: 0, veil: 0 };
  let progress = 0; // fractional section index
  let intro = 0; // 0 → 1 on enter
  const mouse = new THREE.Vector2(), mouseS = new THREE.Vector2();

  addEventListener('pointermove', (e) => {
    mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  }, { passive: true });

  const resize = () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    composer.setSize(innerWidth, innerHeight);
    bloom.resolution.set(innerWidth / 2, innerHeight / 2);
  };
  addEventListener('resize', resize);

  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpQ2 = new THREE.Quaternion(), tmpP = new THREE.Vector3();
  // exploded blocks settle into a tilted ring around the core — an echo of the logo's frame
  const ringEuler = new THREE.Euler(1.1, 0, 0.42);
  const ringQ = new THREE.Quaternion().setFromEuler(ringEuler);
  const ringC = new THREE.Vector3(0, 2.4, 0);
  const ringP = new THREE.Vector3();
  const updateBlocks = (e, t) => {
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      const k = smooth(clamp01((e - b.delay * 0.45) / 0.55));
      const a = b.ringA + t * 0.06;
      ringP.set(Math.sin(a) * b.ringR, b.ringY, Math.cos(a) * b.ringR).applyQuaternion(ringQ).add(ringC);
      // arc out through the 'outward' direction, land on the ring
      tmpP.copy(b.pos).lerp(ringP, k).addScaledVector(b.dir, Math.sin(k * Math.PI) * 0.6);
      tmpP.y += Math.sin(t * 0.8 + b.phase) * 0.12 * k;
      tmpQ2.setFromAxisAngle(b.axis, b.spin * k + Math.sin(t * 0.5 + b.phase) * 0.15 * k);
      tmpQ.copy(tmpQ2).multiply(b.quat);
      tmpM.compose(tmpP, tmpQ, b.scale);
      igloo.setMatrixAt(i, tmpM);
    }
    igloo.instanceMatrix.needsUpdate = true;
  };
  updateBlocks(0, 0);

  const lerpState = (p) => {
    const i = Math.min(STATES.length - 1, Math.max(0, Math.floor(p)));
    const j = Math.min(STATES.length - 1, i + 1);
    const f = smooth(clamp01(p - i));
    const a = STATES[i], b = STATES[j];
    tgt.pos.fromArray(a.pos).lerp(tmpP.fromArray(b.pos), f);
    tgt.look.fromArray(a.look).lerp(tmpP.fromArray(b.look), f);
    for (const key of ['shift', 'explode', 'core', 'veil']) tgt[key] = a[key] + (b[key] - a[key]) * f;
    if (isMobile) tgt.shift = 0;
  };

  const clock = new THREE.Timer();
  let lastExplode = -1;
  let running = true;

  const tick = () => {
    if (!running) return;
    clock.update();
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.getElapsed();
    lerpState(progress);

    const k = 1 - Math.exp(-dt * 3.2);
    cur.pos.lerp(tgt.pos, k);
    cur.look.lerp(tgt.look, k);
    for (const key of ['shift', 'explode', 'core', 'veil']) cur[key] += (tgt[key] - cur[key]) * k;
    mouseS.lerp(mouse, 1 - Math.exp(-dt * 2.5));

    // intro dolly
    intro = Math.min(1, intro + dt * 0.35);
    const ie = 1 - Math.pow(1 - intro, 3);

    camera.position.copy(cur.pos);
    camera.position.z += (1 - ie) * 9;
    camera.position.y += (1 - ie) * 3;
    camera.position.x += mouseS.x * 0.6;
    camera.position.y += mouseS.y * 0.35;
    camera.lookAt(cur.look);
    const W = innerWidth, H = innerHeight;
    camera.setViewOffset(W, H, -cur.shift * W, isMobile ? H * 0.26 : 0, W, H);

    // core
    const c = cur.core;
    core.position.y = 1.35 + c * 1.05 + Math.sin(t * 0.9) * 0.05;
    core.scale.setScalar(1 + c * 0.3);
    orb.rotation.y = t * 0.15;
    frameHolder.rotation.y = 0.2 + Math.sin(t * 0.3) * 0.35 + c * 0.25;
    frameHolder.rotation.x = -0.55 + Math.sin(t * 0.4) * 0.08 - mouseS.y * 0.15;
    frameHolder.rotation.z = 0.55 + mouseS.x * 0.2;
    dot.position.set(Math.cos(t * 0.6) * 1.75, 0.35 + Math.sin(t * 0.9) * 0.4, Math.sin(t * 0.6) * 1.75);
    orbMat.uniforms.uTime.value = t;
    orbMat.uniforms.uGlow.value = 0.78 + c * 0.08;

    if (Math.abs(cur.explode - lastExplode) > 0.0005 || cur.explode > 0.01) {
      updateBlocks(cur.explode, t);
      lastExplode = cur.explode;
    }

    inner.intensity = (16 + Math.sin(t * 2.1) * 1.5 + Math.sin(t * 5.3) * 0.8) * (1 - cur.explode * 0.75);
    iceUniforms.uWarm.value = (1 - cur.explode * 0.7) * (0.9 + Math.sin(t * 2.1) * 0.08);
    scene.userData.spill.uniforms.uI.value = 1 - cur.explode * 0.8;
    snowMat.uniforms.uTime.value = t;
    scene.userData.stars.uniforms.uTime.value = t;
    aurora.material.uniforms.uTime.value = t;

    onVeil?.(cur.veil);
    composer.render();
    requestAnimationFrame(tick);
  };

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) running = false;
    else if (!running) { running = true; clock.update(); requestAnimationFrame(tick); }
  });

  return {
    start() { clock.update(); requestAnimationFrame(tick); },
    setProgress(p) { progress = p; },
    renderOnce() { composer.render(); },
  };
}
