/* Quiet companion mascots: one small character at a time sits on the hero
 * frame's bottom line, mostly still (daydream / read / sleep), like a cat
 * keeping you company. Rarely she walks in along the line, sits down, and
 * much later gets up and walks out. Sometimes nobody is there.
 *
 * Sheets: assets/<name>-quiet.webp, 12-column atlas of 60x80 cells at 1x
 * (standing height 58px = two text lines). The feet/seat anchor inside a
 * cell is (26, 59); the element is placed so the anchor sits exactly on
 * the hero frame bottom line, legs dangling below it.
 * Sequence offsets are shared by both characters (hana has one extra
 * stretch sequence; aris wakes by picking her book back up instead,
 * because her stretch frames lose the hair bun briefly).
 */
(() => {
  'use strict';
  const hero = document.querySelector('.quest-hero');
  if (!hero) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let enabled = true;
  try { enabled = localStorage.getItem('sprite-mascots') !== 'off'; } catch (e) { /* ignore */ }

  const CELL_W = 60, CELL_H = 80, ANCHOR_X = 26, ANCHOR_Y = 59, COLS = 12, ROWS = 8;
  const SEQ = {
    route:     { start: 0,  count: 51 },  // walk in (24) -> sit down (18) -> settle (9)
    daydream:  { start: 51, count: 8 },
    read:      { start: 59, count: 12 },  // turn, pick up book, read
    sleep:     { start: 71, count: 7 },   // close book, nod off
    sit:       { start: 78, count: 8 },   // front sit, legs sway loop
    readidle:  { start: 86, count: 1 },
    sleepidle: { start: 87, count: 1 },
    stretch:   { start: 88, count: 7 },   // hana only
  };
  const FRAME_MS = { daydream: 300, read: 340, sleep: 280, sit: 333, stretch: 340 };
  // Tea-table scene (aris only for now; hana keeps the quiet behaviours
  // above): props fade in first, she walks over, sits reading, sips
  // occasionally, pours from the teapot after a few sips, and now and
  // then stands to stretch before sitting back down or wandering off.
  // Atlas assets/aris-tea.webp: 10-col, 115x75 cells at 1x, seat anchor
  // (37.5, 62.5); segments share the sit-read pose node so they compose
  // in any order. Only loaded when a tea visit is chosen.
  const TEA = { cols: 10, rows: 21, w: 115, h: 75, ax: 37.5, ay: 62.5 };
  const TEA_SEQ = {
    prop: { start: 0, count: 1 },
    enter: { start: 1, count: 33 },
    readidle: { start: 34, count: 8 },
    sip: { start: 42, count: 40 },
    pour: { start: 82, count: 43 },
    stretch: { start: 125, count: 41 },
    sitback: { start: 166, count: 16 },
    walkaway: { start: 182, count: 24 },
  };
  const TEA_MS = { enter: 200, readidle: 520, sip: 250, pour: 250, stretch: 250, sitback: 250, walkaway: 250 };
  const routeFrameMs = (i) => (i < 24 ? 200 : i < 42 ? 167 : 333);

  const layer = document.createElement('div');
  layer.className = 'sprite-layer'; layer.setAttribute('aria-hidden', 'true');
  const el = document.createElement('div');
  el.className = 'sprite'; el.dataset.sprite = 'none'; el.dataset.state = 'none';
  const breath = document.createElement('div');
  breath.className = 'sprite-breath';
  const frames = [document.createElement('div'), document.createElement('div')];
  for (const f of frames) { f.className = 'sprite-frame'; breath.appendChild(f); }
  el.appendChild(breath);
  layer.appendChild(el);
  hero.appendChild(layer);

  const rand = (lo, hi) => lo + Math.random() * (hi - lo);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  let generation = 0;
  const alive = (gen) => gen === generation && enabled;
  let char = null;          // 'aris' | 'hana' | null (nobody there)
  let state = 'none';       // none|route-in|sit|daydream|read|sleep|route-out
  let dir = 1;              // 1 walks right (sheet facing), -1 mirrored
  let seatX = 0;            // anchor x inside the layer
  let seatFrac = 0.18;
  let opacity = 0;
  let frameIdx = SEQ.sit.start;
  let teaMode = false;
  let activeFrame = 0;
  const loaded = {};

  const heroW = () => layer.clientWidth;
  const heroH = () => layer.clientHeight;
  const scale = () => (heroW() < 560 ? 0.85 : 1); // standing 58px, ~49px on mobile

  function setFrame(div, idx) {
    const s = scale();
    const cw = teaMode ? TEA.w : CELL_W, ch = teaMode ? TEA.h : CELL_H;
    const cols = teaMode ? TEA.cols : COLS, rows = teaMode ? TEA.rows : ROWS;
    const w = cw * s, h = ch * s;
    div.style.backgroundSize = `${cols * w}px ${rows * h}px`;
    div.style.backgroundPosition = `${-(idx % cols) * w}px ${-Math.floor(idx / cols) * h}px`;
  }
  function render() {
    const s = scale();
    const cw = teaMode ? TEA.w : CELL_W, ch = teaMode ? TEA.h : CELL_H;
    const ax = teaMode ? TEA.ax : ANCHOR_X, ay = teaMode ? TEA.ay : ANCHOR_Y;
    const w = cw * s, h = ch * s;
    el.style.width = `${w}px`; el.style.height = `${h}px`;
    el.style.transform = `translate(${seatX - ax * s}px, ${heroH() - ay * s}px)`;
    el.style.opacity = String(opacity);
    el.style.visibility = char && opacity > 0 ? 'visible' : 'hidden';
    el.dataset.sprite = char || 'none';
    el.dataset.state = state;
    breath.style.transform = `scaleX(${dir})`;
    breath.classList.toggle('breathing', state === 'read' || state === 'sleep' || state === 'tea-read');
    setFrame(frames[activeFrame], frameIdx);
  }
  function showFrame(idx) { frameIdx = idx; render(); }

  async function crossfadeTo(idx, gen) {
    const next = 1 - activeFrame;
    setFrame(frames[next], idx);
    frames[next].style.transition = 'none';
    frames[next].style.opacity = '0';
    void frames[next].offsetWidth;
    frames[next].style.transition = 'opacity .7s ease';
    frames[activeFrame].style.transition = 'opacity .7s ease';
    frames[next].style.opacity = '1';
    frames[activeFrame].style.opacity = '0';
    activeFrame = next;
    frameIdx = idx;
    render();
    await sleep(720);
    return alive(gen);
  }

  function preload(name) {
    if (!loaded[name]) {
      loaded[name] = new Promise((resolve) => {
        const img = new Image();
        img.onload = img.onerror = () => resolve();
        img.src = `assets/${name}-quiet.webp`;
      });
    }
    return loaded[name];
  }
  function useChar(name) {
    teaMode = false;
    char = name;
    for (const f of frames) f.style.backgroundImage = `url("assets/${name}-quiet.webp")`;
    frames[0].style.opacity = '1'; frames[1].style.opacity = '0';
    activeFrame = 0;
  }

  function preloadTea() {
    if (!loaded.tea) {
      loaded.tea = new Promise((resolve) => {
        const img = new Image();
        img.onload = img.onerror = () => resolve();
        img.src = 'assets/aris-tea.webp';
      });
    }
    return loaded.tea;
  }
  function useTea() {
    teaMode = true;
    char = 'aris';
    for (const f of frames) f.style.backgroundImage = 'url("assets/aris-tea.webp")';
    frames[0].style.opacity = '1'; frames[1].style.opacity = '0';
    activeFrame = 0;
  }
  async function playTea(name, gen, onStep = null) {
    const seq = TEA_SEQ[name];
    for (let i = 0; i < seq.count; i += 1) {
      if (!alive(gen)) return false;
      if (onStep) onStep(i, i / seq.count);
      showFrame(seq.start + i);
      await sleep(TEA_MS[name]);
    }
    return alive(gen);
  }
  async function teaIdle(gen, ms) {
    const deadline = performance.now() + ms;
    let i = 0;
    while (alive(gen) && performance.now() < deadline) {
      showFrame(TEA_SEQ.readidle.start + (i % TEA_SEQ.readidle.count));
      i += 1;
      await sleep(Math.min(TEA_MS.readidle, Math.max(0, deadline - performance.now())));
    }
    return alive(gen);
  }
  async function fadeOpacity(gen, to, ms) {
    const from = opacity, t0 = performance.now();
    while (alive(gen) && performance.now() - t0 < ms) {
      opacity = from + (to - from) * Math.min(1, (performance.now() - t0) / ms);
      render();
      await sleep(50);
    }
    opacity = to; render();
    return alive(gen);
  }

  // One tea-table visit. Props (table, teapot, cup, book) fade in first,
  // then she walks over and sits reading. Long still stretches dominate;
  // a small sip now and then, a pour after a few sips, an occasional
  // stand-up stretch that either sits back down or wanders off (props
  // fade out after she leaves). Segments compose at the sit-read node.
  async function teaVisit(gen, { enter = true } = {}) {
    await preloadTea();
    if (!alive(gen)) return false;
    useTea();
    dir = 1;
    seatFrac = rand(0.3, 0.55);
    seatX = seatFrac * heroW();
    if (enter) {
      state = 'tea-prop'; opacity = 0;
      showFrame(TEA_SEQ.prop.start);
      if (!(await fadeOpacity(gen, 1, 1500))) return false;
      await sleep(500);
      if (!alive(gen)) return false;
      state = 'tea-enter';
      if (!(await playTea('enter', gen))) return false;
    } else {
      opacity = 1;
    }
    state = 'tea-read';
    let sips = 0;
    const pourAfter = 2 + Math.floor(Math.random() * 2); // pour after 2-3 sips
    while (alive(gen)) {
      if (!(await teaIdle(gen, rand(30000, 90000)))) return false;
      const roll = Math.random();
      if (sips >= pourAfter) {
        state = 'tea-pour';
        if (!(await playTea('pour', gen))) return false;
        sips = 0; state = 'tea-read';
      } else if (roll < 0.45) {
        state = 'tea-sip';
        if (!(await playTea('sip', gen))) return false;
        sips += 1; state = 'tea-read';
      } else if (roll < 0.75) {
        state = 'tea-stretch';
        if (!(await playTea('stretch', gen))) return false;
        if (Math.random() < 0.55) {
          state = 'tea-sitback';
          if (!(await playTea('sitback', gen))) return false;
          state = 'tea-read';
        } else {
          state = 'tea-walkaway';
          if (!(await playTea('walkaway', gen, (i, t) => {
            opacity = t < 0.75 ? 1 : Math.max(0, 1 - (t - 0.75) / 0.25);
          }))) return false;
          // Props linger a moment, then fade out on their own.
          opacity = 1; state = 'tea-prop';
          showFrame(TEA_SEQ.prop.start);
          await sleep(1200);
          if (!(await fadeOpacity(gen, 0, 1500))) return false;
          char = null; state = 'none'; teaMode = false; render();
          return true;
        }
      }
      // else: just keep reading
    }
    return false;
  }

  // Play a sequence once (optionally reversed). onStep(i, t) runs each frame
  // for route translation/fading. Returns false if interrupted.
  async function play(name, gen, { reverse = false, onStep = null, walkMsScale = 1 } = {}) {
    const seq = SEQ[name];
    const order = [...Array(seq.count).keys()];
    if (reverse) order.reverse();
    for (let k = 0; k < order.length; k += 1) {
      if (!alive(gen)) return false;
      const i = order[k];
      if (onStep) onStep(i, k / order.length);
      showFrame(seq.start + i);
      await sleep(name === 'route' ? routeFrameMs(i) * (i < 24 ? walkMsScale : 1) : FRAME_MS[name]);
    }
    return alive(gen);
  }

  // Loop the leg-sway sit until the deadline; body stays still, only the
  // dangling legs move (baked into the frames).
  async function sitLoop(gen, ms) {
    const deadline = performance.now() + ms;
    let i = 0;
    while (alive(gen) && performance.now() < deadline) {
      showFrame(SEQ.sit.start + (i % SEQ.sit.count));
      i += 1;
      await sleep(Math.min(FRAME_MS.sit, Math.max(0, deadline - performance.now())));
    }
    return alive(gen);
  }
  async function still(gen, ms, idx) {
    showFrame(idx);
    const deadline = performance.now() + ms;
    while (alive(gen) && performance.now() < deadline) {
      await sleep(Math.min(1000, deadline - performance.now()));
    }
    return alive(gen);
  }

  function sideSpot(side) {
    // Route visits sit near the side she came from, so the walk stays short
    // and slow. Anchor distance from that edge, in px.
    const w = heroW();
    const inset = w < 560 ? rand(84, 120) : rand(165, 235);
    return side === 'left' ? inset : w - inset;
  }

  async function routeIn(name, side, gen) {
    await preload(name);
    if (!alive(gen)) return false;
    useChar(name);
    dir = side === 'left' ? 1 : -1;
    const target = sideSpot(side);
    const startX = side === 'left' ? 30 : heroW() - 30;
    seatX = startX; seatFrac = target / heroW();
    state = 'route-in'; opacity = 0;
    const ok = await play('route', gen, {
      onStep: (i) => {
        // Walk phase (first 24 frames) travels to the seat spot; then she
        // sits down in place. Gentle fade-in over the first steps.
        const t = Math.min(1, i / 23);
        seatX = startX + (target - startX) * t;
        opacity = Math.min(1, i / 5);
      },
    });
    if (!ok) return false;
    seatX = target; opacity = 1; state = 'sit';
    return crossfadeTo(SEQ.sit.start, gen);
  }

  async function routeOut(gen) {
    // Head for the nearer edge if the facing exit is far away: a soft
    // crossfade turn while still seated, then get up and walk out.
    const exitDist = dir === 1 ? heroW() - 30 - seatX : seatX - 30;
    const otherDist = dir === 1 ? seatX - 30 : heroW() - 30 - seatX;
    if (exitDist > 280 && otherDist < exitDist) {
      dir = -dir;
      if (!(await crossfadeTo(SEQ.sit.start, gen))) return false;
    }
    state = 'route-out';
    const fromX = seatX;
    const endX = dir === 1 ? heroW() - 30 : 30;
    const dist = Math.abs(endX - fromX);
    const ok = await play('route', gen, {
      reverse: true,
      walkMsScale: Math.min(1.6, Math.max(1, dist / 220)),
      onStep: (i, t) => {
        if (i < 24) { // walk phase, continuing in her facing direction
          const wt = 1 - i / 23;
          seatX = fromX + (endX - fromX) * wt;
        }
        opacity = t < 0.72 ? 1 : Math.max(0, 1 - (t - 0.72) / 0.28);
      },
    });
    char = null; state = 'none'; opacity = 0; render();
    return ok;
  }

  // --- quiet state transitions (continuous segments where possible) ---
  async function toRead(gen) {
    if (!(await play('read', gen))) return false;
    state = 'read';
    return still(gen, rand(60000, 150000), SEQ.readidle.start);
  }
  async function readToSit(gen) {
    if (!(await play('read', gen, { reverse: true }))) return false;
    state = 'sit';
    return crossfadeTo(SEQ.sit.start, gen);
  }
  async function toSleep(gen) {
    if (!(await play('sleep', gen))) return false;
    state = 'sleep';
    return still(gen, rand(60000, 180000), SEQ.sleepidle.start);
  }
  async function wake(gen) {
    if (char === 'hana' && Math.random() < 0.75) {
      if (!(await play('stretch', gen))) return false;
      state = 'sit';
      return crossfadeTo(SEQ.sit.start, gen);
    }
    // Pick the book back up (sleep segment reversed) and read a while.
    if (!(await play('sleep', gen, { reverse: true }))) return false;
    state = 'read';
    return still(gen, rand(45000, 120000), SEQ.readidle.start);
  }

  async function visit(gen) {
    // One visit: long quiet stretches, occasional small change, then leave.
    // Still time dominates; transitions take a few seconds at most.
    while (alive(gen)) {
      if (state === 'sit') {
        if (!(await sitLoop(gen, rand(35000, 90000)))) return;
        const roll = Math.random();
        if (roll < 0.42) { if (!(await toRead(gen))) return; }
        else if (roll < 0.58) {
          state = 'daydream';
          if (!(await play('daydream', gen))) return;
          state = 'sit';
          if (!(await crossfadeTo(SEQ.sit.start, gen))) return;
        } else if (roll < 0.72) {
          // Doze off from sitting; fade to the sleep pose.
          state = 'sleep';
          if (!(await crossfadeTo(SEQ.sleepidle.start, gen))) return;
          if (!(await still(gen, rand(60000, 180000), SEQ.sleepidle.start))) return;
        } else break; // leave
      } else if (state === 'read') {
        const roll = Math.random();
        if (roll < 0.55) { if (!(await toSleep(gen))) return; }
        else if (roll < 0.85) { if (!(await readToSit(gen))) return; }
        else { if (!(await readToSit(gen))) return; break; }
      } else if (state === 'sleep') {
        if (!(await wake(gen))) return;
      } else break;
    }
    if (!alive(gen)) return;
    if (state === 'read') { if (!(await readToSit(gen))) return; }
    if (state === 'sleep') {
      if (!(await wake(gen))) return;
      if (state === 'read' && !(await readToSit(gen))) return;
    }
    await sitLoop(gen, rand(4000, 9000));
    if (alive(gen)) await routeOut(gen);
  }

  async function director(gen) {
    // Opening: usually she is already there sitting quietly, sometimes the
    // frame is empty, sometimes she walks in shortly after load.
    const roll = Math.random();
    if (roll < 0.55) {
      const name = Math.random() < 0.6 ? 'aris' : 'hana';
      if (name === 'aris' && Math.random() < 0.3) {
        await teaVisit(gen, { enter: false });
      } else {
      await preload(name);
      if (!alive(gen)) return;
      useChar(name);
      dir = Math.random() < 0.5 ? 1 : -1;
      seatFrac = pick([0.14, 0.2, 0.3, 0.62, 0.78]);
      seatX = seatFrac * heroW();
      opacity = 1;
      const opening = pick(['sit', 'sit', 'read', 'sleep']);
      state = opening;
      showFrame(opening === 'read' ? SEQ.readidle.start
        : opening === 'sleep' ? SEQ.sleepidle.start : SEQ.sit.start);
      const rested = opening === 'sit'
        ? await sitLoop(gen, rand(35000, 90000))
        : await still(gen, rand(60000, 150000), frameIdx);
      if (!rested) return;
      await visit(gen);
      }
    } else if (roll < 0.8) {
      await sleep(rand(900, 2200));
      if (!alive(gen)) return;
      const name = Math.random() < 0.6 ? 'aris' : 'hana';
      if (name === 'aris' && Math.random() < 0.35) {
        await teaVisit(gen);
      } else {
        if (!(await routeIn(name, Math.random() < 0.5 ? 'left' : 'right', gen))) return;
        await visit(gen);
      }
    } else {
      state = 'none'; render();
      await sleep(rand(12000, 35000));
      if (!alive(gen)) return;
    }
    // Afterwards: empty frame for a while, then someone (often the other
    // one) walks in. Never both at once.
    let last = char;
    while (alive(gen)) {
      await sleep(rand(25000, 90000));
      if (!alive(gen)) return;
      const name = last && Math.random() < 0.7 ? (last === 'aris' ? 'hana' : 'aris')
        : pick(['aris', 'hana']);
      if (name === 'aris' && Math.random() < 0.35) {
        await teaVisit(gen);
      } else {
        if (!(await routeIn(name, Math.random() < 0.5 ? 'left' : 'right', gen))) return;
        await visit(gen);
      }
      last = name;
    }
  }

  function placeReduced() {
    useChar('aris');
    dir = 1; seatFrac = 0.18; seatX = seatFrac * heroW();
    state = 'sit'; opacity = 1;
    showFrame(SEQ.sit.start);
  }

  function applyEnabled() {
    layer.hidden = !enabled;
    generation += 1;
    if (!enabled) { char = null; state = 'none'; opacity = 0; render(); return; }
    if (reduced) { placeReduced(); return; }
    director(generation);
  }
  document.addEventListener('sprite-mascots-toggle', (e) => {
    enabled = e.detail.enabled;
    applyEnabled();
  });
  let resizeTimer = null, lastW = heroW();
  addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (Math.abs(heroW() - lastW) < 40) { seatX = seatFrac * heroW(); render(); return; }
      lastW = heroW();
      if (enabled) applyEnabled();
    }, 300);
  });

  render();
  applyEnabled();

  // Small inspection/control surface for tests and manual checks.
  window.__quietCompanion = {
    reducedMotion: reduced,
    info: () => ({
      char, state, dir, frame: frameIdx, teaMode,
      visible: Boolean(char && opacity > 0 && enabled),
      seatX, seatFrac, heroW: heroW(), heroH: heroH(),
      scale: scale(), standingPx: 58 * scale(),
      cellW: CELL_W * scale(), cellH: CELL_H * scale(),
    }),
    show: async (name, opening = 'sit', frac = 0.2) => {
      generation += 1;
      if (opening === 'tea') {
        await preloadTea();
        useTea(); dir = 1; seatFrac = frac; seatX = frac * heroW();
        opacity = 1; state = 'tea-read';
        showFrame(TEA_SEQ.readidle.start);
        return state;
      }
      await preload(name);
      useChar(name); dir = 1; seatFrac = frac; seatX = frac * heroW();
      opacity = 1; state = opening;
      showFrame(opening === 'read' ? SEQ.readidle.start
        : opening === 'sleep' ? SEQ.sleepidle.start : SEQ.sit.start);
      return state;
    },
    enter: (name, side = 'left') => {
      generation += 1;
      return routeIn(name, side, generation).then(() => state);
    },
    setState: async (next) => {
      generation += 1; const gen = generation;
      if (!char) return state;
      if (teaMode && TEA_SEQ[next]) { state = `tea-${next}`; await playTea(next, gen); state = 'tea-read'; showFrame(TEA_SEQ.readidle.start); return state; }
      if (next === 'read' && state === 'sit') await play('read', gen);
      else if (next === 'sleep' && state === 'read') await play('sleep', gen);
      else if (next === 'sit' && state === 'read') await play('read', gen, { reverse: true });
      else if (next === 'sit' && state === 'sleep') await crossfadeTo(SEQ.sit.start, gen);
      state = next;
      showFrame(next === 'read' ? SEQ.readidle.start
        : next === 'sleep' ? SEQ.sleepidle.start : SEQ.sit.start);
      return state;
    },
    leave: () => { generation += 1; return routeOut(generation).then(() => state); },
  };
})();
