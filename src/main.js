import Lenis from 'lenis';
import emailjs from '@emailjs/browser';
import { createScene } from './scene.js';

// EmailJS — same account the current site uses
const EMAILJS = { publicKey: 'zb5fmeysOHaBH8bZS', service: 'service_j5ebj3m', template: 'waomvf8' };

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp01 = (t) => Math.min(1, Math.max(0, t));

document.body.classList.add('loading');

/* ---------------- 3D ---------------- */
const veil = $('#veil');
let scene = null;
try {
  scene = createScene($('#gl'), { onVeil: (v) => (veil.style.opacity = v.toFixed(3)) });
} catch (err) {
  console.warn('WebGL unavailable, falling back to static background', err);
  document.body.classList.add('no-gl');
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
    $('#nav').classList.remove('open');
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
let cx = innerWidth / 2, cy = innerHeight / 2, tx = cx, ty = cy;
addEventListener('pointermove', (e) => { tx = e.clientX; ty = e.clientY; }, { passive: true });
(function loop() {
  cx += (tx - cx) * 0.22; cy += (ty - cy) * 0.22;
  cursor.style.transform = `translate(${cx}px, ${cy}px)`;
  requestAnimationFrame(loop);
})();
document.addEventListener('pointerover', (e) => cursor.classList.toggle('hover', !!e.target.closest('a, button, .slide.is-active, input, select, textarea')));
$$('.card').forEach((c) => c.addEventListener('pointermove', (e) => {
  const r = c.getBoundingClientRect();
  c.style.setProperty('--mx', `${e.clientX - r.left}px`);
  c.style.setProperty('--my', `${e.clientY - r.top}px`);
}));

$('#menuBtn').addEventListener('click', () => $('#nav').classList.toggle('open'));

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
const ready = Promise.all([document.fonts?.ready, new Promise((r) => (document.readyState === 'complete' ? r() : addEventListener('load', r)))]);
let isReady = false;
ready.then(() => (isReady = true));
scene?.renderOnce(); // compile shaders during the loader

(function load() {
  const elapsed = performance.now() - t0;
  const goal = isReady ? 100 : Math.min(90, elapsed / 18);
  shown += (goal - shown) * 0.08 + 0.2;
  shown = Math.min(shown, goal);
  bar.style.width = `${shown}%`;
  pct.textContent = `${String(Math.floor(shown)).padStart(3, '0')}%`;
  if (shown >= 99.5 && elapsed > 1400) return enter();
  requestAnimationFrame(load);
})();

function enter() {
  $('#loader').classList.add('done');
  document.body.classList.remove('loading');
  scene?.start();
  lenis.start();
  onScroll();
  $$('.reveal').forEach((el) => io.observe(el));
  $$('.counter').forEach((el) => countIO.observe(el));
  $$('[data-scramble]').forEach((el, i) => setTimeout(() => scramble(el), 400 + i * 60));
}

/* ---------------- portfolio carousel ---------------- */
(() => {
  const root = $('.carousel');
  if (!root) return;
  const track = $('.carousel__track', root);
  const slides = $$('.slide', track);
  const dots = $$('.carousel__dots button');
  const countEl = $('.carousel__count b');
  const AUTO = 5000;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.style.setProperty('--auto', `${AUTO}ms`);
  let idx = 0, timer = 0, hover = false, visible = false;

  const place = (dx = 0) => {
    const s = slides[idx];
    const center = s.offsetLeft + s.offsetWidth / 2;
    track.style.transform = `translate3d(${root.offsetWidth / 2 - center + dx}px,0,0)`;
  };
  const go = (i) => {
    idx = (i + slides.length) % slides.length;
    slides.forEach((s, k) => {
      s.classList.toggle('is-active', k === idx);
      s.setAttribute('aria-hidden', k === idx ? 'false' : 'true');
    });
    dots.forEach((d, k) => {
      if (k === idx) { d.setAttribute('aria-selected', 'true'); const sp = d.firstElementChild; sp.replaceWith(sp.cloneNode()); }
      else d.removeAttribute('aria-selected');
    });
    countEl.textContent = String(idx + 1).padStart(2, '0');
    place();
    schedule();
  };
  const schedule = () => {
    clearTimeout(timer);
    const run = visible && !hover && !reduced && !document.hidden;
    root.classList.toggle('paused', !run);
    if (run) timer = setTimeout(() => go(idx + 1), AUTO);
  };

  $$('.carousel__btn').forEach((b) => b.addEventListener('click', () => go(idx + +b.dataset.dir)));
  dots.forEach((d, k) => d.addEventListener('click', () => go(k)));
  slides.forEach((s, k) => s.addEventListener('click', () => { if (!moved && k !== idx) go(k); }));
  root.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(idx + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(idx - 1); }
  });
  root.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { hover = true; schedule(); } });
  root.addEventListener('pointerleave', () => { hover = false; schedule(); });
  document.addEventListener('visibilitychange', schedule);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; schedule(); }, { threshold: 0.35 }).observe(root);

  // drag / swipe
  let startX = 0, startY = 0, dx = 0, dragging = false, moved = false;
  root.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    dragging = true; moved = false; dx = 0; startX = e.clientX; startY = e.clientY;
  });
  addEventListener('pointermove', (e) => {
    if (!dragging) return;
    dx = e.clientX - startX;
    if (!moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(e.clientY - startY)) {
      moved = true; root.classList.add('dragging'); clearTimeout(timer);
    }
    if (moved) place(dx);
  });
  addEventListener('pointerup', () => {
    if (!dragging) return;
    dragging = false; root.classList.remove('dragging');
    if (moved) {
      const limit = Math.min(120, slides[idx].offsetWidth * 0.15);
      go(dx < -limit ? idx + 1 : dx > limit ? idx - 1 : idx);
      setTimeout(() => { moved = false; }, 0);
    }
  });
  addEventListener('resize', () => place());
  addEventListener('load', () => place());
  go(0);
})();
