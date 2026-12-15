/* Sprite mascots v6: approved frame-by-frame walk cycles (8 frames, leg
 * alternation verified, seamless loop). No jumping. Scene: one character
 * emerges slowly from a time-space vortex on a hero platform, phones in
 * place; the other answers, then emerges from a vortex at a different
 * height. They stroll on platform tops (hero UI is the level map) and
 * change height only through the vortex. */
(() => {
  'use strict';
  const hero = document.querySelector('.quest-hero');
  if (!hero) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let enabled = true;
  try { enabled = localStorage.getItem('sprite-mascots') !== 'off'; } catch (e) { /* ignore */ }
  const WALK_SPEED = 38, WALK_FPS = 6;
  const layer = document.createElement('div');
  layer.className = 'sprite-layer'; layer.setAttribute('aria-hidden', 'true');
  hero.appendChild(layer);

  let platforms = [], solids = [], heroW = 0, heroH = 0;
  function rectOf(sel) {
    const el = hero.querySelector(sel); if (!el) return null;
    const h = hero.getBoundingClientRect(), r = el.getBoundingClientRect();
    return { left: r.left - h.left, right: r.right - h.left, top: r.top - h.top,
             bottom: r.bottom - h.top, width: r.width, height: r.height };
  }
  function measure() {
    heroW = hero.clientWidth; heroH = hero.clientHeight;
    const portrait = rectOf('.quest-portrait'), bubble = rectOf('#aris-greeting');
    const role = rectOf('.mascot-role'), eyebrow = rectOf('.quest-eyebrow'), link = rectOf('.quest-link');
    platforms = [{ name: 'floor', left: 16, right: heroW - 16, top: heroH - 12 }];
    solids = [];
    if (portrait) {
      const inset = portrait.width * 0.17;
      platforms.push({ name: 'portrait-top', left: portrait.left + inset, right: portrait.right - inset, top: portrait.top + 2 });
      const baseRight = bubble ? Math.min(portrait.right + 8, bubble.left + 14) : portrait.right + 8;
      platforms.push({ name: 'portrait-base', left: portrait.left - 8, right: Math.max(portrait.left + 60, baseRight), top: portrait.bottom });
    }
    for (const [name, r] of [['bubble', bubble], ['role', role], ['eyebrow', eyebrow], ['link', link]]) {
      if (!r) continue;
      platforms.push({ name, left: r.left + 10, right: r.right - 10, top: r.top });
      solids.push({ name, ...r });
    }
  }
  const plat = (n) => platforms.find((p) => p.name === n);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let generation = 0;
  const alive = (gen) => gen === generation && enabled;
  const H = () => (heroW < 560 ? 92 : 118);
  const W = () => Math.round(H() * 0.495);

  class Sprite {
    constructor(name) {
      this.name = name;
      this.el = document.createElement('div');
      this.el.className = `sprite sprite-${name}`; this.el.dataset.sprite = name;
      this.el.style.backgroundImage = `url("assets/${name}-sprite.webp")`;
      this.bubble = document.createElement('div');
      this.bubble.className = 'sprite-bubble'; this.bubble.hidden = true;
      this.vortex = document.createElement('div');
      this.vortex.className = 'sprite-vortex'; this.vortex.hidden = true;
      layer.append(this.vortex, this.el, this.bubble);
      this.x = 0; this.y = 0; this.facing = 1; this.frame = 2;
      this.action = 'idle'; this.platform = null; this.visible = false;
      this.opacity = 0; this.scale = 1;
    }
    get cx() { return this.x + W() / 2; }
    get feet() { return this.y + H(); }
    render() {
      const w = W(), h = H();
      this.el.style.width = `${w}px`; this.el.style.height = `${h}px`;
      this.el.style.backgroundSize = `${w * 8}px ${h}px`;
      this.el.style.backgroundPosition = `${-this.frame * w}px 0`;
      this.el.style.opacity = String(this.opacity);
      this.el.style.visibility = this.visible ? 'visible' : 'hidden';
      this.el.style.transform = `translate(${this.x}px,${this.y}px) scaleX(${this.facing}) scale(${this.scale})`;
      this.el.style.transformOrigin = '50% 100%';
      this.el.dataset.action = this.action;
      this.el.dataset.platform = this.platform ? this.platform.name : 'none';
      const vw = h * 0.95;
      this.vortex.style.width = `${vw}px`; this.vortex.style.height = `${vw}px`;
      this.vortex.style.transform = `translate(${this.cx - vw / 2}px,${this.feet - vw * 0.82}px)`;
      this.bubble.style.transform = `translate(${this.cx + 8}px,${this.y - 6}px)`;
    }
    place(platform, frac) {
      this.platform = platform;
      const cx = clamp(platform.left + (platform.right - platform.left) * frac, platform.left + 14, platform.right - 14);
      this.x = cx - W() / 2; this.y = platform.top - H(); this.render();
    }
    say(html) { this.bubble.innerHTML = html; this.bubble.hidden = !html; this.render(); }
    async vortexIn(platform, frac, gen) {
      this.place(platform, frac);
      this.visible = true; this.action = 'emerge'; this.frame = 2;
      this.vortex.hidden = false; this.vortex.classList.remove('closing');
      const t0 = performance.now(), dur = 1700;
      while (alive(gen) && performance.now() - t0 < dur) {
        const t = (performance.now() - t0) / dur, e = 1 - Math.pow(1 - t, 2);
        this.opacity = e; this.scale = 0.55 + 0.45 * e;
        this.y = platform.top - H() + (1 - e) * 14;
        this.render(); await sleep(30);
      }
      this.opacity = 1; this.scale = 1; this.y = platform.top - H();
      this.action = 'idle'; this.vortex.classList.add('closing');
      this.render(); await sleep(450); this.vortex.hidden = true; this.render();
    }
    async vortexOut(gen) {
      if (!this.visible) return;
      this.action = 'emerge'; this.vortex.hidden = false; this.vortex.classList.remove('closing');
      const baseY = this.y, t0 = performance.now(), dur = 1200;
      while (alive(gen) && performance.now() - t0 < dur) {
        const t = (performance.now() - t0) / dur, e = t * t;
        this.opacity = 1 - e; this.scale = 1 - 0.45 * e; this.y = baseY + e * 14;
        this.render(); await sleep(30);
      }
      this.visible = false; this.opacity = 0; this.vortex.hidden = true; this.say(''); this.render();
    }
    async walkTo(frac, gen) {
      if (!this.platform) return;
      const p = this.platform;
      const targetCx = clamp(p.left + (p.right - p.left) * frac, p.left + 14, p.right - 14);
      const dist = targetCx - this.cx;
      if (Math.abs(dist) < 4) return;
      this.facing = dist > 0 ? 1 : -1; this.action = 'walk';
      const dur = Math.abs(dist) / WALK_SPEED * 1000, t0 = performance.now(), x0 = this.x;
      while (alive(gen) && performance.now() - t0 < dur) {
        this.x = x0 + dist * ((performance.now() - t0) / dur);
        this.frame = Math.floor((performance.now() - t0) / (1000 / WALK_FPS)) % 8;
        this.render(); await sleep(30);
      }
      this.x = targetCx - W() / 2; this.action = 'idle'; this.frame = 2; this.render();
    }
    face(other) { this.facing = other.cx >= this.cx ? 1 : -1; this.render(); }
  }

  const aris = new Sprite('aris'), hana = new Sprite('hana');
  const sprites = [aris, hana], byName = { aris, hana };
  const phoneSVG = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.2.2 2.4.6 3.6.1.3 0 .7-.2 1l-2.3 2.2z"/></svg>';

  async function interact(gen, a, b, act) {
    if (act === 'meet') {
      await Promise.all([a.walkTo(0.42, gen), b.walkTo(0.62, gen)]);
      a.face(b); b.face(a); a.say('找到你了～'); await sleep(1300); a.say('');
    } else if (act === 'follow') {
      await a.walkTo(0.8, gen); await b.walkTo(0.62, gen);
      await a.walkTo(0.2, gen); await b.walkTo(0.38, gen);
    } else if (act === 'mirror') {
      await Promise.all([a.walkTo(0.15, gen), b.walkTo(0.85, gen)]);
      await Promise.all([a.walkTo(0.85, gen), b.walkTo(0.15, gen)]);
    } else if (act === 'chat') {
      a.face(b); b.face(a);
      a.say('今天的坑拆完了嗎？'); await sleep(1600); a.say('');
      b.say('拆完啦，來休息～'); await sleep(1600); b.say('');
    } else if (act === 'sit') {
      a.action = 'sit'; b.action = 'sit'; a.render(); b.render();
      a.say('坐一下～'); await sleep(1800); a.say('');
    } else {
      a.face(b); b.face(a); a.say('我在這裡～'); await sleep(900);
      b.say('看到你了！'); await sleep(1400); a.say(''); b.say('');
    }
  }

  async function scene(gen, cfg) {
    measure();
    const caller = byName[cfg.caller], callee = cfg.caller === 'aris' ? hana : aris;
    for (const s of sprites) { s.visible = false; s.opacity = 0; s.say(''); s.render(); }
    const pA = plat(cfg.from) || plat('floor'), pB = plat(cfg.to) || plat('floor');
    await caller.vortexIn(pA, cfg.fromFrac ?? 0.35, gen); if (!alive(gen)) return;
    caller.action = 'phone';
    caller.say(`${phoneSVG}<span class="ring">♪</span> 喂～${callee.name}？`);
    caller.render(); await sleep(1900); if (!alive(gen)) return;
    callee.place(pB, cfg.toFrac ?? 0.6); callee.visible = false; callee.render();
    callee.say('喂？來了來了～'); await sleep(900); if (!alive(gen)) return;
    callee.say('');
    await callee.vortexIn(pB, cfg.toFrac ?? 0.6, gen); if (!alive(gen)) return;
    caller.say(''); caller.action = 'idle'; caller.face(callee); callee.face(caller);
    await sleep(600);
    await interact(gen, caller, callee, cfg.act);
    await sleep(1400); if (!alive(gen)) return;
    await Promise.all([caller.vortexOut(gen), (async () => { await sleep(350); await callee.vortexOut(gen); })()]);
    await sleep(900);
  }

  const ROUTES = [
    ['call-bubble-wave',  { caller: 'aris', from: 'floor', fromFrac: 0.25, to: 'bubble', toFrac: 0.5, act: 'wave' }],
    ['call-top-chat',     { caller: 'hana', from: 'portrait-base', fromFrac: 0.3, to: 'portrait-top', toFrac: 0.5, act: 'chat' }],
    ['call-floor-wave',   { caller: 'aris', from: 'bubble', fromFrac: 0.4, to: 'floor', toFrac: 0.7, act: 'wave' }],
    ['call-floor-follow', { caller: 'hana', from: 'floor', fromFrac: 0.2, to: 'floor', toFrac: 0.45, act: 'follow' }],
    ['call-eyebrow-wave', { caller: 'aris', from: 'floor', fromFrac: 0.3, to: 'eyebrow', toFrac: 0.5, act: 'wave' }],
    ['call-role-chat',    { caller: 'hana', from: 'bubble', fromFrac: 0.6, to: 'role', toFrac: 0.5, act: 'chat' }],
    ['call-link-wave',    { caller: 'aris', from: 'portrait-base', fromFrac: 0.4, to: 'link', toFrac: 0.5, act: 'wave' }],
    ['call-mirror-floor', { caller: 'hana', from: 'floor', fromFrac: 0.75, to: 'floor', toFrac: 0.25, act: 'mirror' }],
    ['call-sit-bubble',   { caller: 'aris', from: 'bubble', fromFrac: 0.3, to: 'bubble', toFrac: 0.75, act: 'sit' }],
    ['call-meet-base',    { caller: 'hana', from: 'portrait-base', fromFrac: 0.2, to: 'portrait-base', toFrac: 0.8, act: 'meet' }],
    ['call-top-wave',     { caller: 'aris', from: 'floor', fromFrac: 0.65, to: 'portrait-top', toFrac: 0.45, act: 'wave' }],
    ['call-chat-floor',   { caller: 'hana', from: 'floor', fromFrac: 0.3, to: 'floor', toFrac: 0.6, act: 'chat' }],
  ];
  let lastRoute = null, currentRoute = null;
  async function runRoute(name, gen = generation) {
    const entry = ROUTES.find(([n]) => n === name) || ROUTES[0];
    currentRoute = entry[0];
    try { await scene(gen, entry[1]); } finally { if (gen === generation) currentRoute = null; }
  }
  async function director(gen) {
    await sleep(1000);
    while (alive(gen)) {
      let entry;
      do { entry = ROUTES[Math.floor(Math.random() * ROUTES.length)]; } while (entry[0] === lastRoute);
      lastRoute = entry[0];
      await runRoute(entry[0], gen);
      await sleep(1600);
    }
  }
  function placeReduced() {
    measure();
    aris.place(plat('portrait-base') || plat('floor'), 0.35);
    hana.place(plat('bubble') || plat('floor'), 0.6);
    for (const s of sprites) { s.visible = true; s.opacity = 1; s.scale = 1; s.action = 'sit'; s.frame = 2; s.render(); }
  }
  function applyEnabled() {
    layer.hidden = !enabled; generation += 1;
    if (!enabled) return;
    if (reduced) { placeReduced(); return; }
    director(generation);
  }
  document.addEventListener('sprite-mascots-toggle', (e) => { enabled = e.detail.enabled; applyEnabled(); });
  let resizeTimer = null;
  addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (enabled) applyEnabled(); }, 300); });

  measure();
  for (const s of sprites) { s.place(plat('floor'), 0.3); s.visible = false; s.render(); }
  applyEnabled();

  window.__spritePhysics = {
    routes: ROUTES.map(([n]) => n),
    tuning: { gravity: 0, jump: false, walkSpeed: WALK_SPEED, walkFps: WALK_FPS, vortex: true, phone: true },
    get route() { return currentRoute; },
    reducedMotion: reduced,
    platforms: () => { measure(); return platforms.map((p) => ({ ...p })); },
    solids: () => { measure(); return solids.map((s) => ({ ...s })); },
    sprites: () => sprites.map((s) => ({ name: s.name, x: s.x, y: s.y, cx: s.cx, feet: s.feet, size: H(),
      action: s.action, platform: s.platform ? s.platform.name : null, visible: s.visible })),
    goto: async (name, platformName, frac = 0.5) => {
      generation += 1; const gen = generation; measure();
      const s = byName[name]; s.visible = false; s.opacity = 0;
      await s.vortexIn(plat(platformName), frac, gen);
    },
    runRoute: (name) => { generation += 1; return runRoute(name, generation); },
    walk: (name, frac) => byName[name].walkTo(frac, generation),
  };
})();
