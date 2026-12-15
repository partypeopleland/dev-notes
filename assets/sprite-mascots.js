/* Sprite mascots: aris + hana as frame-by-frame sprites with platform
 * physics. The hero's own UI elements are the level: the portrait frame
 * (top edge and base ledge), the greeting bubble, the role chip, the
 * eyebrow chip and the quest button are solid platforms. Sprites walk on
 * top surfaces, jump in gravity arcs, bonk undersides, get blocked by
 * sides, fall off edges and sit at edges. Routes are random, never the
 * same twice in a row. Toggle persists; reduced motion sits still. */
(() => {
  'use strict';
  const hero = document.querySelector('.quest-hero');
  const nav = document.querySelector('.site-header nav');
  if (!hero || !nav) return;

  const SHEETS = {
    aris: { src: 'assets/aris-sprite.webp', jump: 6, sit: 7, wave: 5 },
    hana: { src: 'assets/hana-sprite.webp', jump: 7, sit: 7, wave: 4 },
  };
  const GRAVITY = 900;           // px/s^2, gentle floaty hop
  const MAX_RISE = 265;          // highest jumpable ledge above feet
  const STORE_KEY = 'sprite-mascots';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let enabled = true;
  try { enabled = localStorage.getItem(STORE_KEY) !== 'off'; } catch (e) { /* private mode */ }

  /* ---------- DOM ---------- */
  const layer = document.createElement('div');
  layer.className = 'sprite-layer';
  layer.setAttribute('aria-hidden', 'true');
  hero.appendChild(layer);

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'sprite-toggle';
  toggle.textContent = '✦小人';
  toggle.title = '開關首頁小人';
  nav.appendChild(toggle);

  /* ---------- platforms & solids, measured from the real UI ---------- */
  let platforms = [];   // {name,left,right,top} one-way top surfaces (hero coords)
  let solids = [];      // {name,left,right,top,bottom} blocking boxes
  let heroW = 0, heroH = 0;

  function rectOf(selector) {
    const el = hero.querySelector(selector);
    if (!el) return null;
    const h = hero.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { left: r.left - h.left, right: r.right - h.left,
             top: r.top - h.top, bottom: r.bottom - h.top,
             width: r.width, height: r.height };
  }

  function measure() {
    heroW = hero.clientWidth; heroH = hero.clientHeight;
    const portrait = rectOf('.quest-portrait');
    const bubble = rectOf('#aris-greeting');
    const role = rectOf('.mascot-role');
    const eyebrow = rectOf('.quest-eyebrow');
    const link = rectOf('.quest-link');
    platforms = [{ name: 'floor', left: 14, right: heroW - 14, top: heroH - 12 }];
    solids = [];
    if (portrait) {
      const inset = portrait.width * 0.17; // arched top: walk the flat-ish middle
      platforms.push({ name: 'portrait-top', left: portrait.left + inset,
                       right: portrait.right - inset, top: portrait.top + 2 });
      // Base ledge: feet on the frame's bottom edge, in front of the frame.
      // The bubble overlaps its right side, so the ledge ends before it.
      const baseRight = bubble ? Math.min(portrait.right + 8, bubble.left + 14)
                               : portrait.right + 8;
      platforms.push({ name: 'portrait-base', left: portrait.left - 8,
                       right: Math.max(portrait.left + 40, baseRight),
                       top: portrait.bottom });
    }
    if (bubble) {
      platforms.push({ name: 'bubble', left: bubble.left + 10,
                       right: bubble.right - 10, top: bubble.top });
      solids.push({ name: 'bubble', ...bubble });
    }
    if (role) {
      platforms.push({ name: 'role', left: role.left + 6,
                       right: role.right - 6, top: role.top + 3 });
      solids.push({ name: 'role', ...role });
    }
    if (eyebrow) {
      platforms.push({ name: 'eyebrow', left: eyebrow.left + 8,
                       right: eyebrow.right - 8, top: eyebrow.top });
      solids.push({ name: 'eyebrow', ...eyebrow });
    }
    if (link) {
      platforms.push({ name: 'link', left: link.left + 8,
                       right: link.right - 8, top: link.top });
      solids.push({ name: 'link', ...link });
    }
  }
  const plat = (name) => platforms.find((p) => p.name === name);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  /* ---------- sprite ---------- */
  const size = () => (heroW < 560 ? 54 : 72);
  let generation = 0; // bumped to cancel in-flight route primitives

  class Sprite {
    constructor(name) {
      this.name = name;
      this.el = document.createElement('div');
      this.el.className = `sprite sprite-${name}`;
      this.el.dataset.sprite = name;
      this.el.style.backgroundImage = `url("${SHEETS[name].src}")`;
      layer.appendChild(this.el);
      this.x = 0; this.y = 0; this.vx = 0; this.vy = 0;
      this.facing = 1;
      this.action = 'sit';       // walk | jump | sit | wave
      this.frame = 0; this.frameTime = 0; this.sitDir = 1;
      this.grounded = null;      // platform object while standing
      this.mode = 'idle';        // idle | walk | air | act
      this.targetCx = null; this.speed = 56;
      this.airTime = 0; this.jumpAge = 0;
      this.waiters = [];
    }
    get s() { return size(); }
    get cx() { return this.x + this.s / 2; }
    get feet() { return this.y + this.s; }
    placeOn(platform, cx) {
      this.x = clamp(cx, platform.left + 8, platform.right - 8) - this.s / 2;
      this.y = platform.top - this.s;
      this.vx = 0; this.vy = 0; this.grounded = platform; this.mode = 'idle';
      this.render();
    }
    setAction(action) {
      if (this.action !== action) { this.action = action; this.frame = 0; this.frameTime = 0; }
    }
    render() {
      const s = this.s;
      this.el.style.width = `${s}px`;
      this.el.style.height = `${s}px`;
      this.el.style.backgroundSize = `${s * 8}px ${s * 4}px`;
      const row = { walk: 0, jump: 1, sit: 2, wave: 3 }[this.action];
      this.el.style.backgroundPosition = `${-this.frame * s}px ${-row * s}px`;
      this.el.style.transform =
        `translate(${this.x}px, ${this.y}px) scaleX(${this.facing})`;
      this.el.dataset.action = this.action;
      this.el.dataset.platform = this.grounded ? this.grounded.name : 'air';
    }
    animate(dt) {
      this.frameTime += dt;
      const counts = { walk: 8, jump: SHEETS[this.name].jump,
                       sit: SHEETS[this.name].sit, wave: SHEETS[this.name].wave };
      if (this.action === 'jump') {
        const n = counts.jump;
        if (this.jumpAge < 0.09) this.frame = 0;
        else if (this.jumpAge < 0.17) this.frame = 1;
        else if (this.vy < -150) this.frame = 2;
        else if (this.vy < 40) this.frame = Math.min(3, n - 2);
        else if (this.vy < 190) this.frame = Math.min(4, n - 1);
        else this.frame = n - 1;
        return;
      }
      const fps = { walk: 7, wave: 5, sit: 2.2 }[this.action];
      if (this.frameTime < 1 / fps) return;
      this.frameTime = 0;
      if (this.action === 'sit') {           // ping-pong through the sit row
        this.frame += this.sitDir;
        if (this.frame >= counts.sit - 1) { this.frame = counts.sit - 1; this.sitDir = -1; }
        if (this.frame <= 0) { this.frame = 0; this.sitDir = 1; }
      } else {
        this.frame = (this.frame + 1) % counts[this.action];
      }
    }
    /* promise resolved by the physics loop when cond() or timeout hits */
    wait(cond, timeout = 24000) {
      const gen = generation;
      return new Promise((resolve) => {
        this.waiters.push({ cond, resolve, deadline: performance.now() + timeout, gen });
      });
    }
    settleWaiters() {
      const now = performance.now();
      this.waiters = this.waiters.filter((w) => {
        if (w.gen !== generation || now > w.deadline || w.cond()) { w.resolve(); return false; }
        return true;
      });
    }
    /* ---- primitives ---- */
    async act(action, seconds, facing, token) {
      const gen = token ?? generation;
      if (facing) this.facing = facing;
      this.mode = 'act'; this.setAction(action); this.vx = 0;
      await this.wait(() => false, seconds * 1000);
      if (gen === generation && this.mode === 'act') this.mode = 'idle';
    }
    async walkTo(cx, speed = 56, token) {
      const p = this.grounded || plat('floor');
      this.targetCx = clamp(cx, p.left + 9, p.right - 9);
      this.speed = speed; this.mode = 'walk'; this.setAction('walk');
      await this.wait(() => this.mode !== 'walk' || (token !== undefined && token !== generation));
    }
    async jumpTo(platform, cx) {
      const tx = clamp(cx, platform.left + 10, platform.right - 10);
      const dx = tx - this.cx;
      const dy = platform.top - this.feet;         // + down, - up
      const rise = Math.max(0, -dy);
      // Apex just clears the target ledge (small hop when dropping down);
      // long horizontal jumps stretch airtime instead of speeding up.
      const clear = rise > 40 ? 34 : rise > 0 ? 26 : 15;
      let vy = -Math.sqrt(2 * GRAVITY * (rise + clear));
      let T = (-vy + Math.sqrt(vy * vy + 2 * GRAVITY * dy)) / GRAVITY;
      if (Math.abs(dx) / T > 230) {
        T = Math.abs(dx) / 230;
        vy = Math.max((dy - 0.5 * GRAVITY * T * T) / T, -760);
      }
      this.vx = clamp(dx / T, -230, 230);
      this.vy = vy;
      this.facing = dx < -4 ? -1 : dx > 4 ? 1 : this.facing;
      this.grounded = null; this.mode = 'air'; this.airTime = 0; this.jumpAge = 0;
      this.airTarget = platform.name;
      this.setAction('jump');
      await this.wait(() => this.mode !== 'air');
    }
    /* pathfind over platforms (BFS), then hop along the path */
    async goto(name, frac = 0.5, speed = 56, token) {
      const gen = token ?? generation;
      const target = plat(name);
      if (!target) return;
      const targetCx = target.left + frac * (target.right - target.left);
      for (let attempt = 0; attempt < 3; attempt++) {
        if (gen !== generation) return;
        if (this.grounded && this.grounded.name === name) {
          await this.walkTo(targetCx, speed, gen);
          if (Math.abs(this.cx - targetCx) <= 26 || gen !== generation) return;
          // wall in the way (e.g. bubble standing on the floor): climb it
          const wall = solids.find((b) => plat(b.name) &&
            Math.min(this.cx, targetCx) < b.right && Math.max(this.cx, targetCx) > b.left &&
            b.top < this.feet - 20 && b.bottom > this.feet - this.s);
          if (wall) {
            const top = plat(wall.name);
            await this.jumpTo(top, clamp(this.cx + this.facing * 95, top.left + 14, top.right - 14));
          } else {
            await this.jumpTo(target, targetCx);
          }
          continue;
        }
        const path = this.findPath(name);
        if (!path || path.length < 2) break;
        let ok = true;
        for (let i = 1; i < path.length; i++) {
          const next = plat(path[i]);
          let destCx = i === path.length - 1 ? targetCx
            : clamp(targetCx, next.left + 14, next.right - 14);
          // cap one leap's horizontal span; walk the rest after landing
          destCx = clamp(clamp(destCx, this.cx - 300, this.cx + 300),
                         next.left + 10, next.right - 10);
          if (this.grounded) {
            // jumping up to a side platform: launch from farther away so
            // the arc is above its top edge before crossing the corner
            const offset = next.top < this.grounded.top - 40
              ? Math.sign(this.cx - destCx || 1) * 130 : 0;
            const launch = clamp(destCx + offset,
                                 this.grounded.left + 11, this.grounded.right - 11);
            if (Math.abs(launch - this.cx) > 26) await this.walkTo(launch, speed, gen);
          }
          if (gen !== generation) return;
          await this.jumpTo(next, destCx);
          if (gen !== generation) return;
          if (!this.grounded || this.grounded.name !== path[i]) { ok = false; break; }
        }
        if (ok && this.grounded && this.grounded.name === name) {
          await this.walkTo(targetCx, speed, gen);
          return;
        }
      }
      // fallback: get to the floor under the target, then one honest jump
      if (name !== 'floor' && this.grounded && this.grounded.name !== 'floor') {
        await this.jumpTo(plat('floor'), targetCx);
      }
      if (this.grounded && this.grounded.name === 'floor' && name !== 'floor') {
        await this.walkTo(targetCx, speed, gen);
        await this.jumpTo(target, targetCx);
      } else if (this.grounded) {
        await this.walkTo(targetCx, speed, gen);
      }
    }
    findPath(targetName) {
      const start = this.grounded ? this.grounded.name : 'floor';
      if (start === targetName) return [start];
      const seen = new Map([[start, null]]);
      const queue = [start];
      while (queue.length) {
        const cur = plat(queue.shift());
        for (const next of platforms) {
          if (seen.has(next.name) || next.name === cur.name) continue;
          const rise = cur.top - next.top;
          const gap = Math.max(0, Math.max(next.left - cur.right, cur.left - next.right));
          const reachable = rise <= MAX_RISE && gap <= 330;
          if (!reachable) continue;
          seen.set(next.name, cur.name);
          if (next.name === targetName) {
            const path = [targetName];
            let n = cur.name;
            while (n) { path.unshift(n); n = seen.get(n); }
            return path;
          }
          queue.push(next.name);
        }
      }
      return null;
    }
    /* ---- physics step ---- */
    step(dt) {
      this.jumpAge += dt;
      if (this.mode === 'walk' && this.grounded) {
        const dx = this.targetCx - this.cx;
        this.facing = dx < 0 ? -1 : 1;
        const move = clamp(dx, -this.speed * dt, this.speed * dt);
        this.x += move;
        this.resolveSides(this.feet);
        if (Math.abs(dx) <= Math.max(2, this.speed * dt)) {
          this.mode = 'idle'; this.setAction('sit');
        }
        // support may have vanished (resize) or we walked past an edge
        if (this.grounded && (this.cx < this.grounded.left - 2 ||
            this.cx > this.grounded.right + 2 ||
            Math.abs(this.feet - this.grounded.top) > 3)) {
          this.grounded = null; this.mode = 'air'; this.vx = this.facing * 34;
          this.vy = 0; this.airTime = 0; this.setAction('jump');
        }
      } else if (this.mode === 'air' || !this.grounded) {
        this.mode = 'air';
        this.airTime += dt;
        const prevFeet = this.feet, prevHead = this.y;
        this.vy = Math.min(this.vy + GRAVITY * dt, 520);
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.x = clamp(this.x, 2, heroW - this.s - 2);
        if (this.x <= 2 || this.x >= heroW - this.s - 2) this.vx = 0;
        this.resolveSides(prevFeet);
        if (this.vy < 0) this.resolveUndersides(prevHead);
        if (this.vy >= 0) this.tryLand(prevFeet);
        if (this.feet > heroH + 40) {           // safety net, should not happen
          this.placeOn(plat('floor'), this.cx);
        }
      } else if (this.grounded) {
        // stay glued to the surface if layout shifted under us
        this.y = this.grounded.top - this.s;
        this.x = clamp(this.x, this.grounded.left + 4 - this.s / 2,
                       this.grounded.right - 4 - this.s / 2);
      }
      this.animate(dt);
      this.render();
      this.settleWaiters();
    }
    overlaps(solid) {
      // inset the sprite box: hair/arms may brush, the body may not pass
      const inset = this.s * 0.30;   // body core; hair/arms may brush corners
      return this.cx + this.s / 2 - inset > solid.left &&
             this.cx - this.s / 2 + inset < solid.right &&
             this.y + 6 < solid.bottom && this.feet - 4 > solid.top;
    }
    resolveSides(prevFeet) {
      for (const solid of solids) {
        if (solid.name === this.airTarget || !this.overlaps(solid)) continue;
        if (prevFeet <= solid.top + 9) continue;       // was on/above top, not a side hit
        if (this.y >= solid.bottom - 5) continue;      // passing underneath
        const inset = this.s * 0.30;
        const pushLeft = (this.cx + this.s / 2 - inset) - solid.left;
        const pushRight = solid.right - (this.cx - this.s / 2 + inset);
        if (pushLeft < pushRight) this.x -= pushLeft; else this.x += pushRight;
        if (this.mode === 'air') this.vx = 0;
        if (this.mode === 'walk') { this.mode = 'idle'; this.setAction('sit'); }
      }
    }
    resolveUndersides(prevHead) {
      for (const solid of solids) {
        if (solid.name === this.airTarget) continue;
        const inset = this.s * 0.24;
        const xOverlap = this.cx + this.s / 2 - inset > solid.left &&
                         this.cx - this.s / 2 + inset < solid.right;
        if (xOverlap && prevHead >= solid.bottom - 2 && this.y < solid.bottom) {
          this.y = solid.bottom; this.vy = Math.max(this.vy, 30);   // bonk
        }
      }
    }
    tryLand(prevFeet) {
      let best = null;
      for (const p of platforms) {
        if (this.cx < p.left - 4 || this.cx > p.right + 4) continue;
        if (prevFeet <= p.top + 1 && this.feet >= p.top) {
          if (!best || p.top < best.top) best = p;
        }
      }
      if (best) {
        this.y = best.top - this.s;
        this.vx = 0; this.vy = 0; this.grounded = best; this.mode = 'idle';
        this.airTarget = null;
        this.setAction('sit');
      }
    }
  }

  const aris = new Sprite('aris');
  const hana = new Sprite('hana');
  const sprites = [aris, hana];
  const pause = (s) => new Promise((r) => setTimeout(r, s * 1000));

  /* ---------- routes: little two-character scenes, platform-true ---------- */
  const ROUTES = [
    ['meet-wave', async (aris, hana) => {
      await Promise.all([aris.goto('floor', 0.40), hana.goto('floor', 0.55)]);
      await Promise.all([aris.act('wave', 2.9, 1), hana.act('wave', 2.9, -1)]);
    }],
    ['chase', async (aris, hana) => {
      await Promise.all([hana.goto('floor', 0.10), aris.goto('floor', 0.22)]);
      const run = hana.goto('floor', 0.88, 76);
      await pause(0.9);
      await Promise.all([run, aris.goto('floor', 0.80, 72)]);
      await Promise.all([hana.act('wave', 2.1, -1), aris.act('sit', 2.1, 1)]);
    }],
    ['bubble-sit', async (aris, hana) => {
      await Promise.all([aris.goto('bubble', 0.35), hana.goto('portrait-base', 0.45)]);
      await Promise.all([aris.act('sit', 4.2, 1), hana.act('sit', 4.2, 1)]);
      await aris.act('wave', 1.8, 1);
    }],
    ['portrait-top', async (aris, hana) => {
      await Promise.all([aris.goto('portrait-top', 0.15), hana.goto('role', 0.5)]);
      await hana.act('wave', 1.6, 1);
      await aris.walkTo(plat('portrait-top').right - 16, 50);
      await aris.act('sit', 2.6, 1);
      await aris.goto('bubble', 0.6);
    }],
    ['chip-hop', async (aris, hana) => {
      await hana.goto('role', 0.5);
      await hana.goto('portrait-base', 0.5);
      await Promise.all([hana.goto('bubble', 0.5), aris.goto('floor', 0.62)]);
      await Promise.all([hana.act('wave', 2.3, -1), aris.act('wave', 2.3, 1)]);
    }],
    ['hide-seek', async (aris, hana) => {
      await hana.goto('portrait-base', 0.18);
      await hana.act('sit', 0.5, -1);
      await aris.goto('floor', 0.15);
      await aris.goto('floor', 0.45);
      await aris.goto('portrait-base', 0.55);
      await Promise.all([aris.act('wave', 2.1, -1), hana.act('wave', 2.1, 1)]);
    }],
    ['race', async (aris, hana) => {
      await Promise.all([aris.goto('floor', 0.08), hana.goto('floor', 0.16)]);
      await Promise.all([aris.goto('floor', 0.90, 80), hana.goto('floor', 0.82, 76)]);
      await Promise.all([aris.act('wave', 2.0, -1), hana.act('sit', 2.0, 1)]);
    }],
    ['mirror', async (aris, hana) => {
      await Promise.all([aris.goto('floor', 0.30), hana.goto('floor', 0.68)]);
      await Promise.all([aris.walkTo(aris.cx + 90, 46), hana.walkTo(hana.cx - 90, 46)]);
      await Promise.all([aris.act('sit', 2.6, 1), hana.act('sit', 2.6, -1)]);
    }],
    ['nap', async (aris, hana) => {
      await Promise.all([aris.goto('bubble', 0.30), hana.goto('bubble', 0.72)]);
      await Promise.all([aris.act('sit', 5.5, 1), hana.act('sit', 5.5, -1)]);
    }],
    ['eyebrow-expedition', async (aris, hana) => {
      await Promise.all([aris.goto('link', 0.5), hana.goto('floor', 0.30)]);
      await aris.goto('eyebrow', 0.5);
      await Promise.all([aris.act('wave', 2.6, 1), hana.act('wave', 2.6, -1)]);
      await aris.goto('floor', 0.38);
    }],
    ['orbit-frame', async (aris, hana) => {
      await Promise.all([
        (async () => {
          await aris.goto('portrait-base', 0.3);
          await aris.goto('role', 0.5);
          await aris.goto('portrait-top', 0.5);
          await aris.goto('bubble', 0.55);
          await aris.goto('floor', 0.7);
        })(),
        (async () => {
          await hana.goto('bubble', 0.3);
          await hana.goto('portrait-base', 0.6);
          await hana.goto('floor', 0.45);
          await hana.act('sit', 2.1, 1);
        })(),
      ]);
    }],
    ['edge-sit', async (aris, hana) => {
      await Promise.all([aris.goto('bubble', 0.06), hana.goto('bubble', 0.94)]);
      await Promise.all([aris.act('sit', 3.4, -1), hana.act('sit', 3.4, 1)]);
      await Promise.all([aris.goto('floor', 0.42), hana.goto('floor', 0.56)]);
      await Promise.all([aris.act('wave', 1.8, 1), hana.act('wave', 1.8, -1)]);
    }],
    ['follow-leader', async (aris, hana) => {
      const stops = [['floor', 0.25], ['link', 0.5], ['floor', 0.45],
                     ['portrait-base', 0.4], ['bubble', 0.45]];
      for (const [name, frac] of stops) {
        const lead = aris.goto(name, frac, 64);
        await pause(1.1);
        await Promise.all([lead, hana.goto(name, Math.min(0.92, frac + 0.22), 64)]);
      }
      await Promise.all([aris.act('wave', 2.1, 1), hana.act('wave', 2.1, -1)]);
    }],
  ];

  /* ---------- director + main loop ---------- */
  let currentRoute = null;
  let manual = false;
  let lastRoute = null;
  let running = false;
  let raf = 0;
  let lastT = 0;
  let heroVisible = true;

  /* scoped sprite: every primitive of a cancelled route becomes a no-op */
  function scoped(sprite, gen) {
    return new Proxy(sprite, {
      get(target, prop) {
        const value = target[prop];
        if (prop === 'goto') return (name, frac = 0.5, speed = 56) =>
          (gen === generation ? target.goto(name, frac, speed, gen) : Promise.resolve());
        if (prop === 'act') return (action, seconds, facing) =>
          (gen === generation ? target.act(action, seconds, facing, gen) : Promise.resolve());
        if (prop === 'walkTo') return (cx, speed = 56) =>
          (gen === generation ? target.walkTo(cx, speed, gen) : Promise.resolve());
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  }

  async function director() {
    while (running) {
      if (manual) { await pause(0.3); continue; }
      let pick;
      do { pick = ROUTES[Math.floor(Math.random() * ROUTES.length)]; }
      while (pick[0] === lastRoute);
      lastRoute = pick[0];
      currentRoute = pick[0];
      const gen = generation;
      try { await pick[1](scoped(aris, gen), scoped(hana, gen)); } catch (e) { /* route aborted */ }
      currentRoute = null;
      if (running) await pause(2.2 + Math.random() * 1.8);
    }
  }

  function frame(t) {
    if (!running) return;
    const dt = Math.min(0.033, (t - lastT) / 1000 || 0.016);
    lastT = t;
    if (heroVisible && !document.hidden) {
      for (const s of sprites) s.step(dt);
    }
    raf = requestAnimationFrame(frame);
  }

  function placeInitial() {
    measure();
    const bubble = plat('bubble');
    const base = plat('portrait-base');
    if (bubble) aris.placeOn(bubble, bubble.left + (bubble.right - bubble.left) * 0.35);
    if (base) hana.placeOn(base, base.left + (base.right - base.left) * 0.45);
    aris.facing = 1; hana.facing = 1;
    aris.setAction('sit'); hana.setAction('sit');
    aris.render(); hana.render();
  }

  function start() {
    if (running || reduced) return;
    running = true;
    generation += 1;   // any pre-toggle route stays cancelled
    lastT = performance.now();
    raf = requestAnimationFrame(frame);
    director();
  }
  function stop() {
    running = false;
    generation += 1;
    cancelAnimationFrame(raf);
    currentRoute = null;
  }

  function applyEnabled() {
    toggle.setAttribute('aria-pressed', String(enabled));
    layer.hidden = !enabled;
    if (!enabled) { stop(); return; }
    placeInitial();
    start();
  }
  toggle.addEventListener('click', () => {
    enabled = !enabled;
    try { localStorage.setItem(STORE_KEY, enabled ? 'on' : 'off'); } catch (e) { /* ignore */ }
    applyEnabled();
  });

  new IntersectionObserver((entries) => {
    heroVisible = entries[0].isIntersecting;
    lastT = performance.now();
  }, { threshold: 0.05 }).observe(hero);

  let resizeTimer = 0;
  addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const standing = sprites.map((s) => s.grounded && s.grounded.name);
      measure();
      sprites.forEach((s, i) => {
        const p = plat(standing[i]) || plat('floor');
        if (s.grounded || reduced) s.placeOn(p, clamp(s.cx, p.left + 10, p.right - 10));
      });
    }, 160);
  });

  /* test/debug surface: real measured platforms + live sprite state */
  window.__spritePhysics = {
    routes: ROUTES.map(([name]) => name),
    tuning: { gravity: GRAVITY, walkSpeed: 56, walkFps: 7, maxHorizontalJumpSpeed: 230 },
    get route() { return currentRoute; },
    get enabled() { return enabled; },
    get reducedMotion() { return reduced; },
    platforms: () => { measure(); return platforms.map((p) => ({ ...p })); },
    solids: () => solids.map((s) => ({ ...s })),
    sprites: () => sprites.map((s) => ({
      name: s.name, x: s.x, y: s.y, cx: s.cx, feet: s.feet, size: s.s,
      vx: s.vx, vy: s.vy, action: s.action, mode: s.mode,
      platform: s.grounded ? s.grounded.name : null, waiters: s.waiters.length,
    })),
    goto: async (name, platform, frac = 0.5) => {
      const s = sprites.find((sp) => sp.name === name);
      if (!s) return false;
      manual = true; generation += 1;
      try { await s.goto(platform, frac, 56, generation); } finally { manual = false; }
      return true;
    },
    runRoute: (name) => {
      const route = ROUTES.find(([n]) => n === name);
      if (!route || reduced) return Promise.resolve(false);
      manual = true;
      generation += 1;               // cancel whatever the director was doing
      currentRoute = name; lastRoute = name;
      const gen = generation;
      return route[1](scoped(aris, gen), scoped(hana, gen)).then(() => { manual = false; return true; },
                             () => { manual = false; return false; });
    },
  };

  measure();
  applyEnabled();
})();
