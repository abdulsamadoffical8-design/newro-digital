import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/* ------------------------------------------------------------------ *
 *  newro — "The Dome"
 *  A frosted half-globe of ice on a snowfield at night. Inside floats the newro
 *  planet: the gradient globe passing through its triangular ring (the logo,
 *  rebuilt in 3D, Saturn-style). Scroll dissolves the dome to reveal it,
 *  then closes the dome again at the end.
 * ------------------------------------------------------------------ */

const BG = new THREE.Color('#060a14');
const WARM = new THREE.Color('#ffb25a');
const BLUE = new THREE.Color('#008cff');

// Camera / scene states, one per page section (see index.html order).
// pos: camera position · look: target · shift: horizontal frame offset
// explode: 0 = dome closed, 1 = dome dissolved · core: planet lift/scale
export const STATES = [
  { pos: [0, 2.6, 15.5], look: [0, 1.9, 0], shift: 0.2, explode: 0, core: 0, veil: 0 }, // hero
  { pos: [-11, 4.6, 10], look: [0, 1.7, 0], shift: 0.24, explode: 0, core: 0, veil: 0.15 }, // about
  { pos: [0, 2.9, 12], look: [0, 2.45, 0], shift: 0.22, explode: 1, core: 1, veil: 0.08, pose: 1 }, // mark — the logo held in its exact pose
  { pos: [0, 3.4, 14.5], look: [0, 2.6, 0], shift: 0, explode: 1, core: 1, veil: 0.3 }, // services
  { pos: [0, 15.5, 5.5], look: [0, 0.4, -0.6], shift: 0, explode: 0, core: 0, veil: 0.1 }, // process — top-down blueprint
  { pos: [9, 5, 11], look: [0, 2.6, 0], shift: 0, explode: 1, core: 1, veil: 0.6 }, // work
  { pos: [7, 2.2, 15], look: [0, 2, 0], shift: 0, explode: 0, core: 0, veil: 0.45 }, // testimonials
  { pos: [-2, 3, 15], look: [0, 1.8, 0], shift: -0.36, explode: 0, core: 0, veil: 0.1 }, // contact
];

const rand = (a, b) => a + Math.random() * (b - a);
const smooth = (t) => t * t * (3 - 2 * t);
const clamp01 = (t) => Math.min(1, Math.max(0, t));

export function createScene(canvas, { onVeil, lite = false } = {}) {
  const isMobile = matchMedia('(max-width: 820px)').matches;
  const lowPower = isMobile || (navigator.hardwareConcurrency || 8) <= 4;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  // the scene is a soft, bloomed backdrop: rendering above ~1.25× density costs a lot and shows little
  const DPR_MAX = Math.min(devicePixelRatio, lowPower ? 1 : 1.25);
  renderer.setPixelRatio(DPR_MAX);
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
    const ground = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#7486a6', roughness: 0.95, metalness: 0 }));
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
    spill.scale.setScalar(1.15);
    spill.position.set(0, 0.04, 0);
    scene.add(spill);
    scene.userData.spill = spill.material;
  }

  /* ---------------- the dome: a smooth half-globe of frosted ice ---------------- */
  const R = 3.2;
  const domeUniforms = { uTime: { value: 0 }, uOpen: { value: 0 }, uWarm: { value: 1 } };
  const domeMat = (side, strength) => new THREE.ShaderMaterial({
    uniforms: domeUniforms,
    side, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying vec3 vL;
      void main(){
        vL = position;
        vec4 mv = modelViewMatrix*vec4(position,1.);
        vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying vec3 vL;
      uniform float uTime; uniform float uOpen; uniform float uWarm;
      float h(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float n3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
        return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
      float line(float x){ float w = fwidth(x)*1.2; return 1. - smoothstep(0., w, .5 - abs(fract(x) - .5)); }
      void main(){
        vec3 N = normalize(vN);
        float fr = pow(1. - abs(dot(N, normalize(vV))), 2.);
        float y = clamp(vL.y / ${R.toFixed(2)}, 0., 1.);
        float frost = n3(vL*3.) * .6 + n3(vL*8.) * .4;

        // dissolve from the top when the dome "opens"
        float d = n3(vL*1.6) * .55 + y * .45;
        float cut = uOpen * 1.08;
        if (d < cut) discard;
        float edge = 1. - smoothstep(0., .06, d - cut);

        // faint globe grid: latitude + longitude lines
        float phi = asin(y) / 1.5708;
        float th = atan(vL.x, vL.z) / 6.2832;
        float grid = max(line(phi * 7.), line(th * 24.)) * (.35 + .65*fr);

        vec3 ice = vec3(.72,.86,1.);
        vec3 col = ice * (.06 + fr*.95 + frost*.08);
        col += vec3(.55,.8,1.) * grid * .35;
        col += vec3(1.,.62,.32) * uWarm * pow(1. - y, 2.) * .22;   // warm core light near the base
        col += vec3(.2,.6,1.) * edge * 2.2;                           // glowing dissolve edge
        float a = clamp(.05 + fr*.75 + frost*.05 + grid*.25 + edge, 0., 1.) * ${strength.toFixed(2)};
        gl_FragColor = vec4(col, a);
      }`,
  });
  const domeGeo = new THREE.SphereGeometry(R, 128, 48, 0, Math.PI * 2, 0, Math.PI / 2);
  const domeBack = new THREE.Mesh(domeGeo, domeMat(THREE.BackSide, 0.45));
  const domeFront = new THREE.Mesh(domeGeo, domeMat(THREE.FrontSide, 1));
  domeBack.renderOrder = 1; domeFront.renderOrder = 3;
  scene.add(domeBack, domeFront);

  // bright ice ring where the dome meets the snow
  const baseRing = new THREE.Mesh(
    new THREE.TorusGeometry(R, 0.045, 12, 160),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#bfe2ff').multiplyScalar(1.6), transparent: true }),
  );
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = 0.03;
  scene.add(baseRing);

  /* ---------------- the newro core: the logo as a planet ---------------- */
  const core = new THREE.Group();
  core.position.set(0, 1.5, 0);
  const ORB_R = 0.95;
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
        // logo palette: gold highlight top-right → peach → lavender-grey → deep navy bottom-left
        float t = dot(vN, normalize(vec3(.62,.62,.18)))*.5+.5;
        vec3 navy = vec3(.005,.015,.05), lav = vec3(.4,.42,.56), peach = vec3(1.,.72,.5), gold = vec3(1.,.82,.36);
        vec3 c = mix(navy, lav, smoothstep(.22,.48,t));
        c = mix(c, peach, smoothstep(.48,.72,t));
        c = mix(c, gold, smoothstep(.74,.98,t));
        float shimmer = 0.;
        float fr = pow(1.-max(dot(vN,vV),0.),3.);
        c += vec3(.0,.45,1.)*fr*.3*(1.-t) + shimmer;
        c = pow(c, vec3(2.2)) * 1.25; // palette is sRGB; the composer works in linear
        gl_FragColor = vec4(c*uGlow, 1.);
      }`,
  });
  const orb = new THREE.Mesh(new THREE.SphereGeometry(ORB_R, 96, 64), orbMat);
  core.add(orb);

  // Triangular ring, Saturn-style: the globe sits inside the triangle's opening
  // (inner in-radius > globe radius), the ring lies in a tilted orbital plane.
  const tri = (rad) => {
    const s = new THREE.Shape();
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
      const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
      i ? s.lineTo(x, y) : s.moveTo(x, y);
    }
    s.closePath();
    return s;
  };
  const innerR = ORB_R * 2 * 1.12;          // in-radius = innerR/2 ≈ 1.06 × globe radius
  const frameShape = tri(innerR + 0.42);    // band width ≈ 0.21
  frameShape.holes.push(tri(innerR));
  const frameGeo = new THREE.ExtrudeGeometry(frameShape, { depth: 0.11, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 });
  frameGeo.translate(0, 0, -0.055);
  const frame = new THREE.Mesh(frameGeo, new THREE.MeshStandardMaterial({ color: '#eceef2', roughness: 0.38, metalness: 0.08, emissive: '#2a3348', emissiveIntensity: 0.25 }));
  frame.rotation.x = -Math.PI / 2;           // lay the ring into the orbital plane
  const ringSpin = new THREE.Group();        // spins within the plane
  ringSpin.add(frame);
  const ringTilt = new THREE.Group();        // the planet's axial tilt, like the logo
  ringTilt.rotation.set(0.42, 0, 0.36);
  ringTilt.add(ringSpin);
  core.add(ringTilt);
  const frameHolder = ringTilt;

  // small blue satellite = the dot from the wordmark
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.09, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color('#1a9bff').multiplyScalar(2.2) }));
  core.add(dot);

  /* ---------------- snow ---------------- */
  const snowN = lowPower ? 1400 : 2600;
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
        gl_PointSize = min((14.+seed*22.) / -mv.z, 18.) * uPR; // cap near flakes: big sprites = heavy overdraw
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
  // a soft glow needs no detail: run the bloom chain at half the size it would pick (¼ of the frame)
  const bloomSetSize = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => bloomSetSize(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2)));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  /* ---------------- state / animation ---------------- */
  const cur = {
    pos: new THREE.Vector3(...STATES[0].pos), look: new THREE.Vector3(...STATES[0].look),
    shift: 0, explode: 0, core: 0, veil: 0, pose: 0,
  };
  const tgt = { pos: new THREE.Vector3(), look: new THREE.Vector3(), shift: 0, explode: 0, core: 0, veil: 0, pose: 0 };
  // ring spin + tilt at which the 3D mark lines up with the logo artwork (tuned by eye)
  const LOGO_SPIN = 0.2, LOGO_TX = 0.42, LOGO_TZ = -0.07;
  const THIRD = (Math.PI * 2) / 3; // the triangle repeats every 120°
  let spinFree = 0;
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

  /* ---------------- adaptive quality ----------------
     Watch real frame times; when the device can't keep up, step down:
     render density → bloom off → 30 fps. Never steps back up (no flicker). */
  const LEVELS = [
    { dpr: DPR_MAX, bloom: true, fps: 0 },
    { dpr: Math.min(DPR_MAX, 1), bloom: true, fps: 0 },
    { dpr: Math.min(DPR_MAX, 0.8), bloom: true, fps: 0 },
    { dpr: Math.min(DPR_MAX, 0.8), bloom: false, fps: 0 },
    { dpr: Math.min(DPR_MAX, 0.7), bloom: false, fps: 30 },
  ];
  let level = 0;
  const applyLevel = (l) => {
    level = l;
    const q = LEVELS[l];
    renderer.setPixelRatio(q.dpr);
    composer.setPixelRatio(q.dpr);
    resize();
    bloom.enabled = q.bloom;
    snowMat.uniforms.uPR.value = q.dpr;
    scene.userData.stars.uniforms.uPR.value = q.dpr;
  };
  if (lite) applyLevel(LEVELS.length - 1); // no GPU: start at the lightest level
  let sampleT = 0, sampleN = 0, warm = 0;
  const watchFrame = (rawDt) => {
    if (warm < 90) { warm++; return; } // skip shader compile / intro hitches
    sampleT += rawDt; sampleN++;
    if (sampleN < 60) return;
    const avg = sampleT / sampleN;
    sampleT = 0; sampleN = 0;
    if (avg > 0.0185 && level < LEVELS.length - 1) { applyLevel(level + 1); warm = 60; } // slower than ~54 fps
  };
  let lastDraw = 0;

  const tmpP = new THREE.Vector3();

  const lerpState = (p) => {
    const i = Math.min(STATES.length - 1, Math.max(0, Math.floor(p)));
    const j = Math.min(STATES.length - 1, i + 1);
    const f = smooth(clamp01(p - i));
    const a = STATES[i], b = STATES[j];
    tgt.pos.fromArray(a.pos).lerp(tmpP.fromArray(b.pos), f);
    tgt.look.fromArray(a.look).lerp(tmpP.fromArray(b.look), f);
    for (const key of ['shift', 'explode', 'core', 'veil', 'pose']) tgt[key] = (a[key] || 0) + ((b[key] || 0) - (a[key] || 0)) * f;
    if (isMobile) tgt.shift = 0;
  };

  const clock = new THREE.Timer();
  let running = true;

  const tick = (now) => {
    if (!running) return;
    const cap = LEVELS[level].fps;
    if (cap && now - lastDraw < 1000 / cap - 2) { requestAnimationFrame(tick); return; }
    lastDraw = now;
    clock.update();
    const rawDt = clock.getDelta();
    if (!cap) watchFrame(rawDt);
    const dt = Math.min(rawDt, 0.05);
    const t = clock.getElapsed();
    lerpState(progress);

    const k = 1 - Math.exp(-dt * 3.2);
    cur.pos.lerp(tgt.pos, k);
    cur.look.lerp(tgt.look, k);
    for (const key of ['shift', 'explode', 'core', 'veil', 'pose']) cur[key] += (tgt[key] - cur[key]) * k;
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
    core.position.y = 1.5 + c * 0.95 + Math.sin(t * 0.9) * 0.05;
    core.scale.setScalar(0.78 + c * 0.55);
    orb.rotation.y = t * 0.15;
    // free spin, eased into the logo pose (nearest equivalent turn, so it never whips round)
    const pz = smooth(clamp01(cur.pose));
    spinFree += dt * 0.18 * (1 - pz); // the spin slows to a stop as the pose takes over
    const held = LOGO_SPIN + Math.round((spinFree - LOGO_SPIN) / THIRD) * THIRD;
    ringSpin.rotation.y = spinFree + (held - spinFree) * pz;
    const loose = 1 - pz * 0.8; // calm the wobble / mouse sway while posed
    frameHolder.rotation.x = 0.42 + (LOGO_TX - 0.42) * pz + (Math.sin(t * 0.4) * 0.05 - mouseS.y * 0.12) * loose;
    frameHolder.rotation.z = 0.36 + (LOGO_TZ - 0.36) * pz + mouseS.x * 0.12 * loose;
    dot.position.set(Math.cos(t * 0.5) * 2.3, 0.5 + Math.sin(t * 0.5) * 0.5, Math.sin(t * 0.5) * 2.3);
    orbMat.uniforms.uTime.value = t;
    orbMat.uniforms.uGlow.value = 0.9 + c * 0.05;

    domeUniforms.uOpen.value = cur.explode;
    domeUniforms.uTime.value = t;
    baseRing.material.opacity = 1 - cur.explode * 0.85;

    inner.intensity = (12 + Math.sin(t * 2.1) * 1.2 + Math.sin(t * 5.3) * 0.6) * (1 - cur.explode * 0.5);
    domeUniforms.uWarm.value = 0.9 + Math.sin(t * 2.1) * 0.08;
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
    else if (!running) { running = true; warm = 0; sampleT = 0; sampleN = 0; clock.update(); requestAnimationFrame(tick); }
  });

  return {
    start() { clock.update(); requestAnimationFrame(tick); },
    setProgress(p) { progress = p; },
    renderOnce() { composer.render(); },
  };
}
