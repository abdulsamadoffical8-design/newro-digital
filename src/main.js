import Lenis from 'lenis';

// EmailJS — same account the current site uses
const EMAILJS = { publicKey: 'zb5fmeysOHaBH8bZS', service: 'service_j5ebj3m', template: 'waomvf8' };

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp01 = (t) => Math.min(1, Math.max(0, t));

document.body.classList.add('loading');

/* ---------------- 3D ----------------
   three.js (~600 KB) is loaded only after the page is visible, and only when the
   GPU can actually run it: software renderers (SwiftShader / llvmpipe, no GPU)
   get the static backdrop instead of a slideshow that freezes the page. */
const veil = $('#veil');
let scene = null;
let progressNow = 0;

function gpuOK() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2', { failIfMajorPerformanceCaveat: true })
      || c.getContext('webgl', { failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return !/swiftshader|llvmpipe|software|basic render/i.test(name);
  } catch { return false; }
}

async function load3D() {
  if (!gpuOK()) { document.body.classList.add('no-gl'); return; }
  try {
    const { createScene } = await import('./scene.js');
    const canvas = $('#gl');
    scene = createScene(canvas, { onVeil: (v) => (veil.style.opacity = v.toFixed(3)) });
    scene.setProgress(progressNow);
    scene.start();
    requestAnimationFrame(() => canvas.classList.add('on'));
  } catch (err) {
    console.warn('WebGL unavailable, falling back to static background', err);
    document.body.classList.add('no-gl');
  }
}

/* ---------------- smooth scroll ---------------- */
const lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9 });
lenis.stop();
const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); };
requestAnimationFrame(raf);

$$('a[href^="#"]').forEach((a) =>
  a.addEventListener('click', (e) => {
    const id = a.getAttribute('href');
    const el = id === '#' ? null : $(id);
    if (!el) return;
    e.preventDefault();
    closeMenu();
    lenis.scrollTo(el, { duration: 2.2, offset: 0 });
    const svc = a.dataset.service;
    if (svc) $('#service').value = svc;
  }),
);

/* ---------------- scroll → scene progress + HUD ---------------- */
const sections = $$('main > section');
const navLinks = $$('#nav a');
const secIdx = $('#secIdx'), secBar = $('#secBar'), hudSection = $('#hudSection'), hudTemp = $('#hudTemp');

const onScroll = () => {
  const vh = innerHeight;
  const y = scrollY + vh * 0.5;
  let p = 0;
  for (let i = 0; i < sections.length - 1; i++) {
    const b = sections[i + 1].offsetTop;
    p = i + clamp01((y - (b - vh * 0.6)) / vh);
    if (y < b + vh * 0.4) break;
  }
  progressNow = p;
  scene?.setProgress(p);

  const idx = Math.min(sections.length - 1, Math.round(p));
  secIdx.textContent = String(idx + 1).padStart(2, '0');
  const max = document.documentElement.scrollHeight - vh;
  secBar.style.height = `${(scrollY / Math.max(1, max)) * 100}%`;
  const label = sections[idx].dataset.label;
  if (hudSection.textContent !== label) hudSection.textContent = label;
  hudTemp.textContent = `${(-12 + p * 3.1).toFixed(1)}°C`;

  const id = sections[idx].id;
  navLinks.forEach((l) => l.classList.toggle('active', l.getAttribute('href') === `#${id}`));
};
lenis.on('scroll', onScroll);
const hudTop = $('.hud-top');
const onNav = () => hudTop.classList.toggle('scrolled', scrollY > innerHeight * 0.55);
lenis.on('scroll', onNav);
addEventListener('scroll', onNav, { passive: true });
onNav();
addEventListener('resize', onScroll);

/* ---------------- reveals + counters ---------------- */
const io = new IntersectionObserver(
  (entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    const el = e.target;
    const siblings = el.parentElement ? $$(':scope > .reveal', el.parentElement) : [];
    el.style.transitionDelay = `${Math.max(0, siblings.indexOf(el)) * 90}ms`;
    el.classList.add('in');
    io.unobserve(el);
  }),
  { threshold: 0.15, rootMargin: '0px 0px -8% 0px' },
);

const countIO = new IntersectionObserver(
  (entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    const el = e.target, target = +el.dataset.target, t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 1800);
      el.textContent = Math.round(target * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    countIO.unobserve(el);
  }),
  { threshold: 0.6 },
);

/* ---------------- scramble text (hover) ---------------- */
const GLYPHS = '!<>-_\\/[]{}—=+*^?#01';
function scramble(el) {
  if (el._scr) return;
  const final = el.dataset.text || (el.dataset.text = el.textContent);
  let frame = 0;
  el._scr = true;
  const total = final.length * 2 + 6;
  const run = () => {
    el.textContent = final.split('').map((ch, i) => (ch === ' ' || frame > i * 2 + 6 ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0])).join('');
    if (++frame <= total) requestAnimationFrame(run);
    else { el.textContent = final; el._scr = false; }
  };
  run();
}
$$('[data-scramble]').forEach((el) => el.addEventListener('mouseenter', () => scramble(el)));

/* ---------------- cursor + card light ---------------- */
const cursor = $('#cursor');
let cx = innerWidth / 2, cy = innerHeight / 2, tx = cx, ty = cy, cursorRaf = 0;
// only animate while the cursor is catching up; idle = no work per frame
const cursorLoop = () => {
  cx += (tx - cx) * 0.22; cy += (ty - cy) * 0.22;
  cursor.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0)`;
  cursorRaf = Math.abs(tx - cx) + Math.abs(ty - cy) > 0.3 ? requestAnimationFrame(cursorLoop) : 0;
};
if (matchMedia('(hover: hover)').matches) {
  addEventListener('pointermove', (e) => {
    tx = e.clientX; ty = e.clientY;
    if (!cursorRaf) cursorRaf = requestAnimationFrame(cursorLoop);
  }, { passive: true });
}
document.addEventListener('pointerover', (e) => cursor.classList.toggle('hover', !!e.target.closest('a, button, .slide.is-active, input, select, textarea')));
$$('.card').forEach((c) => c.addEventListener('pointermove', (e) => {
  const r = c.getBoundingClientRect();
  c.style.setProperty('--mx', `${e.clientX - r.left}px`);
  c.style.setProperty('--my', `${e.clientY - r.top}px`);
}));

function closeMenu() {
  if (!$('#nav').classList.contains('open')) return;
  $('#nav').classList.remove('open');
  $('#menuBtn').textContent = 'Menu';
  $('#menuBtn').setAttribute('aria-expanded', 'false');
  lenis.start();
}
$('#menuBtn').addEventListener('click', () => {
  if ($('#nav').classList.contains('open')) return closeMenu();
  $('#nav').classList.add('open');
  $('#menuBtn').textContent = 'Close';
  $('#menuBtn').setAttribute('aria-expanded', 'true');
  lenis.stop();
});
addEventListener('keydown', (e) => e.key === 'Escape' && closeMenu());

/* ---------------- contact form ---------------- */
const form = $('#contactForm'), status = $('#formStatus');
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  const set = (msg, cls = '') => { status.textContent = msg; status.className = `form__status mono ${cls}`; };
  if (!data.name?.trim() || !data.email?.trim() || !data.service || !data.message?.trim()) return set('Please fill in all fields.', 'err');
  if (!/^\S+@\S+\.\S+$/.test(data.email)) return set('Please enter a valid email.', 'err');
  const btn = form.querySelector('button');
  btn.disabled = true; btn.querySelector('span').textContent = 'Sending…'; set('');
  try {
    const { default: emailjs } = await import('@emailjs/browser');
    await emailjs.send(EMAILJS.service, EMAILJS.template,
      { from_name: data.name, from_email: data.email, service: data.service, message: data.message },
      { publicKey: EMAILJS.publicKey });
    form.reset();
    set(`Message sent — thanks ${data.name.split(' ')[0]}, we'll reply within 24 hours.`, 'ok');
  } catch (err) {
    console.error(err);
    set('Could not send right now. Please email or WhatsApp us directly.', 'err');
  } finally {
    btn.disabled = false; btn.querySelector('span').textContent = 'Send message';
  }
});

/* ---------------- loader ---------------- */
const bar = $('#loaderBar'), pct = $('#loaderPct');
let shown = 0;
const t0 = performance.now();
// wait for the fonts only (not every image, not the 3D), and never longer than 1.5 s
const ready = Promise.race([document.fonts?.ready ?? Promise.resolve(), new Promise((r) => setTimeout(r, 1500))]);
let isReady = false;
ready.then(() => (isReady = true));

(function load() {
  const elapsed = performance.now() - t0;
  const goal = isReady ? 100 : Math.min(90, elapsed / 18);
  shown += (goal - shown) * 0.15 + 0.5;
  shown = Math.min(shown, goal);
  bar.style.width = `${shown}%`;
  pct.textContent = `${String(Math.floor(shown)).padStart(3, '0')}%`;
  if (shown >= 99.5 && elapsed > 500) return enter();
  requestAnimationFrame(load);
})();

function enter() {
  $('#loader').classList.add('done');
  document.body.classList.remove('loading');
  lenis.start();
  onScroll();
  $$('.reveal').forEach((el) => io.observe(el));
  $$('.counter').forEach((el) => countIO.observe(el));
  $('[data-scramble]').forEach((el, i) => setTimeout(() => scramble(el), 400 + i * 60));
  // start the 3D once the content is on screen and the main thread is quiet
  (window.requestIdleCallback || ((f) => setTimeout(f, 300)))(load3D, { timeout: 2000 });
}

/* ---------------- portfolio carousel (scroll-driven) ---------------- */
(() => {
  const sec = $('#work');
  const root = $('.carousel', sec);
  if (!root) return;
  const track = $('.carousel__track', root);
  const slides = $$('.slide', track);
  const dots = $$('.carousel__dots button', sec);
  const countEl = $('.carousel__count b', sec);
  const n = slides.length;
  const HOLD = 0.07; // share of the pinned scroll spent resting on the first / last slide
  sec.style.setProperty('--n', n);
  let idx = -1, centers = [];

  const measure = () => { centers = slides.map((s) => s.offsetLeft + s.offsetWidth / 2); };
  const range = () => sec.offsetHeight - innerHeight;
  const setActive = (k) => {
    if (k === idx) return;
    idx = k;
    slides.forEach((s, j) => {
      s.classList.toggle('is-active', j === k);
      s.setAttribute('aria-hidden', j === k ? 'false' : 'true');
    });
    dots.forEach((d, j) => (j === k ? d.setAttribute('aria-selected', 'true') : d.removeAttribute('aria-selected')));
    countEl.textContent = String(k + 1).padStart(2, '0');
  };
  const update = () => {
    const t = clamp01(-sec.getBoundingClientRect().top / Math.max(1, range()));
    const pos = clamp01((t - HOLD) / (1 - 2 * HOLD)) * (n - 1);
    const a = Math.floor(pos), b = Math.min(n - 1, a + 1), f = pos - a;
    const cx = centers[a] + (centers[b] - centers[a]) * f;
    track.style.transform = `translate3d(${(root.offsetWidth / 2 - cx).toFixed(1)}px,0,0)`;
    dots.forEach((d, j) => d.style.setProperty('--fill', clamp01(pos - j + 1).toFixed(3)));
    setActive(Math.round(pos));
  };
  const goTo = (k) => {
    k = Math.max(0, Math.min(n - 1, k));
    const t = HOLD + (k / (n - 1)) * (1 - 2 * HOLD);
    lenis.scrollTo(sec.offsetTop + t * range(), { duration: 1.1 });
  };

  $$('.carousel__btn', sec).forEach((btn) => btn.addEventListener('click', () => goTo(idx + +btn.dataset.dir)));
  dots.forEach((d, j) => d.addEventListener('click', () => goTo(j)));
  slides.forEach((s, j) => s.addEventListener('click', () => j !== idx && goTo(j)));
  root.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); goTo(idx + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(idx - 1); }
  });

  const refresh = () => { measure(); update(); };
  lenis.on('scroll', update);
  addEventListener('resize', refresh);
  addEventListener('load', refresh);
  refresh();
})();
