'use strict';

(() => {
  const name = 'setline-pressure';
  if (!window.CSS?.highlights || !CSS.supports(`selector(::highlight(${name}))`) ||
      !window.Highlight || !window.Intl?.Segmenter) return;

  const media = window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) and (forced-colors: none)');
  const dialog = document.querySelector('#service-dialog');
  const eligible = 'h1, h2, h3, p, dt, dd, figcaption, a, button, .rail-label, .footer-base > span, .site-footer address > span';
  const stable = 'svg, input, textarea, select, option, label, legend, [contenteditable]:not([contenteditable="false"]), ' +
    '[aria-hidden="true"], [aria-live], [role="status"], [hidden], .skip-link, .field-error, .form-note, ' +
    'a[href^="mailto:"], a[href^="tel:"]';
  const typesetting = [
    'font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'font-kerning',
    'font-feature-settings', 'font-variation-settings', 'font-optical-sizing', 'font-variant',
    'letter-spacing', 'text-transform', 'direction',
  ];
  const segmenter = new Intl.Segmenter('ru', { granularity: 'grapheme' });
  const highlight = new Highlight();
  const layer = document.createElement('div');
  layer.className = 'pressure-layer';
  layer.setAttribute('aria-hidden', 'true');
  layer.inert = true;

  const springs = new Map();
  const bases = new Map();
  let profiles = new WeakMap();
  let listeners;
  let modalWatch;
  let host;
  let frame = 0;
  let lastFrame = 0;
  let pointer;
  let hoverDirty = false;
  let hovered = null;
  let impulse = 0;
  let targets = new Map();
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function clear() {
    cancelAnimationFrame(frame);
    frame = lastFrame = impulse = 0;
    pointer = null;
    hovered = null;
    hoverDirty = false;
    targets.clear();
    springs.clear();
    highlight.clear();
    layer.remove();
    layer.replaceChildren();
    host = null;
  }

  function invalidate() {
    profiles = new WeakMap();
    clear();
  }

  function glyphSpan(text, descriptor) {
    const span = document.createElement('span');
    span.className = 'pressure-glyph';
    for (const [property, value] of descriptor.font) span.style.setProperty(property, value);
    span.style.color = descriptor.color;
    span.textContent = text;
    return span;
  }

  // Measure the top of an unshifted text range, not the top of its line box.
  function basis(descriptor) {
    if (bases.has(descriptor.key)) return bases.get(descriptor.key);
    const probe = glyphSpan('Н', descriptor);
    probe.style.visibility = 'hidden';
    layer.append(probe);
    const range = document.createRange();
    range.selectNodeContents(probe);
    const rect = range.getBoundingClientRect();
    const box = probe.getBoundingClientRect();
    const offset = { x: rect.left - box.left, y: rect.top - box.top };
    probe.remove();
    bases.set(descriptor.key, offset);
    return offset;
  }

  function profile(owner) {
    const value = owner.textContent;
    const saved = profiles.get(owner);
    if (saved?.value === value) return saved.groups;
    const groups = [];
    const walker = document.createTreeWalker(owner, NodeFilter.SHOW_TEXT);
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      const parent = text.parentElement;
      if (!text.data.trim() || parent.closest(stable) || parent.isContentEditable) continue;
      const style = getComputedStyle(parent);
      const size = parseFloat(style.fontSize);
      if (size < 13 || style.visibility !== 'visible') continue;
      const font = typesetting.map((property) => [property, style.getPropertyValue(property)]);
      const descriptor = { font, color: style.color, key: JSON.stringify(font), size };
      const box = parent.getBoundingClientRect();
      const glyphs = [];
      for (const { segment, index } of segmenter.segment(text.data)) {
        if (!segment.trim()) continue;
        const range = document.createRange();
        range.setStart(text, index);
        range.setEnd(text, index + segment.length);
        const rect = range.getBoundingClientRect();
        if (rect.width < .5 || rect.height < 1) continue;
        glyphs.push({ text: segment, range, descriptor, rect, parent });
      }
      if (glyphs.length) groups.push({ parent, box, glyphs });
    }
    profiles.set(owner, { value, groups });
    return groups;
  }

  function sourceAt(x, y) {
    const modal = dialog?.open ? dialog : null;
    // The overlay joins the dialog's top layer only once its opening transform has settled.
    if (modal && (!modal.hasAttribute('data-visible') || getComputedStyle(modal).transform !== 'none')) return null;
    if (host !== (modal || document.body)) {
      clearInk();
      host = modal || document.body;
    }
    const candidates = new Set();
    for (const hit of document.elementsFromPoint(x, y).slice(0, 12)) {
      if (modal && !modal.contains(hit)) continue;
      const owner = hit.closest(eligible);
      if (owner && !hit.closest(stable)) candidates.add(owner);
      // The service button covers the visual card; its title and description remain independent text.
      if (hit.matches('.service-open, .service-open *')) {
        hit.closest('.service').querySelectorAll('.service-copy h3, .service-copy p').forEach((item) => candidates.add(item));
      }
    }
    let source = null;
    let best = 7;
    for (const owner of candidates) {
      const points = [];
      let nearest = Infinity;
      for (const { parent, box, glyphs } of profile(owner)) {
        const current = parent.getBoundingClientRect();
        const dx = current.left - box.left;
        const dy = current.top - box.top;
        for (const glyph of glyphs) {
          const { rect, descriptor } = glyph;
          const gx = rect.left + dx + rect.width / 2;
          const gy = rect.top + dy + rect.height / 2;
          const edgeX = Math.max(0, Math.abs(x - gx) - rect.width / 2);
          const edgeY = Math.max(0, Math.abs(y - gy) - rect.height / 2);
          nearest = Math.min(nearest, Math.hypot(edgeX, edgeY));
          const radius = clamp(descriptor.size * 1.25, 32, 116);
          const horizontal = (gx - x) / radius;
          const vertical = Math.max(0, Math.abs(y - gy) - rect.height * .24) * 1.8 / radius;
          const distance = Math.hypot(horizontal, vertical);
          if (distance < 1) points.push({ glyph, horizontal, distance });
        }
      }
      if (nearest < best) {
        best = nearest;
        source = points;
      }
    }
    if (!source) return null;
    return source.sort((a, b) => a.distance - b.distance).slice(0, 32);
  }

  function inkOpacity(parent, memo) {
    if (!parent || parent === host) return 1;
    if (!memo.has(parent)) {
      memo.set(parent, Number(getComputedStyle(parent).opacity) * inkOpacity(parent.parentElement, memo));
    }
    return memo.get(parent);
  }

  function clearInk() {
    springs.clear();
    highlight.clear();
    layer.replaceChildren();
    layer.remove();
  }

  function updateTargets() {
    targets = new Map();
    for (const { glyph, horizontal, distance } of hovered || []) {
      const core = (1 - distance ** 2) ** 2;
      const rim = distance > .60 ? Math.sin(Math.PI * (distance - .60) / .40) ** 2 : 0;
      const amplitude = clamp(glyph.descriptor.size * .17, 2.2, 12);
      const pressure = amplitude * (core * (1 + impulse * .24) - rim * (.13 + impulse * .10));
      if (Math.abs(pressure) > .12) targets.set(glyph, { pressure, lean: clamp(horizontal * 1.8, -1, 1) });
    }
  }

  function retire(glyph, spring) {
    if (spring.span) {
      highlight.delete(glyph.range);
      spring.span.remove();
    }
    springs.delete(glyph);
  }

  function step(now) {
    frame = 0;
    const dt = lastFrame ? clamp((now - lastFrame) / 1000, .001, .034) : 1 / 60;
    lastFrame = now;
    if (hoverDirty) {
      hovered = pointer ? sourceAt(pointer.x, pointer.y) : null;
      hoverDirty = false;
    }
    if (!hovered?.length && !springs.size) {
      lastFrame = impulse = 0;
      return;
    }
    if (impulse) {
      impulse *= Math.exp(-dt * 11);
      if (impulse < .02) impulse = 0;
    }
    updateTargets();
    for (const [glyph, target] of targets) {
      if (springs.has(glyph)) continue;
      if (springs.size >= 56) {
        const idle = [...springs].find(([key]) => !targets.has(key));
        if (idle) retire(...idle);
      }
      springs.set(glyph, { y: 0, v: 0, lean: target.lean, span: null });
    }

    let moving = false;
    const draw = [];
    const opacity = new Map();
    const clip = host && host === dialog ? dialog.getBoundingClientRect() : null;
    for (const [glyph, spring] of springs) {
      const target = targets.get(glyph);
      const goal = target?.pressure ?? 0;
      if (target) spring.lean = target.lean;
      const steps = Math.ceil(dt * 120);
      const tick = dt / steps;
      for (let i = 0; i < steps; i++) {
        spring.v += (100 * (goal - spring.y) - 10 * spring.v) * tick;
        spring.y += spring.v * tick;
      }
      const rest = Math.abs(goal - spring.y) < .045 && Math.abs(spring.v) < .40;
      if (rest) { spring.y = goal; spring.v = 0; }
      else moving = true;
      if (!target && rest) { retire(glyph, spring); continue; }
      if (Math.abs(spring.y) < .10 && !spring.span) continue;
      const rect = glyph.range.getBoundingClientRect();
      if (!rect.width || !rect.height || (clip && (rect.top < clip.top + 1 || rect.bottom > clip.bottom - 1))) {
        retire(glyph, spring);
        continue;
      }
      draw.push({ glyph, spring, rect, alpha: inkOpacity(glyph.parent, opacity) });
    }

    if (draw.length && !layer.isConnected) host.append(layer);
    for (const { glyph, spring, rect, alpha } of draw) {
      if (!spring.span) {
        spring.span = glyphSpan(glyph.text, glyph.descriptor);
        spring.basis = basis(glyph.descriptor);
        layer.append(spring.span);
        highlight.add(glyph.range);
      }
      const depth = clamp(spring.y / Math.max(3, glyph.descriptor.size * .25), -.38, 1);
      const x = rect.left - spring.basis.x + spring.lean * depth * .8;
      const y = rect.top - spring.basis.y + spring.y;
      spring.span.style.opacity = alpha === 1 ? '' : alpha.toFixed(3);
      spring.span.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${(spring.lean * depth * .9).toFixed(2)}deg) scaleY(${(1 - depth * .09).toFixed(3)})`;
    }
    if (!draw.length && layer.isConnected) layer.remove();
    if (moving || impulse) schedule();
    else lastFrame = 0;
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(step);
  }

  function move(event) {
    if (event.pointerType !== 'mouse' || event.buttons || !window.getSelection()?.isCollapsed) { clear(); return; }
    const time = performance.now();
    if (pointer && time - pointer.time < 95) {
      const speed = Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) / Math.max(time - pointer.time, 8);
      impulse = Math.max(impulse, clamp(speed / 1.45, 0, 1));
    }
    pointer = { x: event.clientX, y: event.clientY, time };
    hoverDirty = true;
    schedule();
  }

  function leave(event) {
    if (event.relatedTarget) return;
    pointer = null;
    hoverDirty = true;
    schedule();
  }

  function sync() {
    listeners?.abort();
    modalWatch?.disconnect();
    invalidate();
    CSS.highlights.delete(name);
    if (!media.matches) return;
    CSS.highlights.set(name, highlight);
    listeners = new AbortController();
    const options = { signal: listeners.signal, passive: true };
    document.addEventListener('pointermove', move, options);
    document.addEventListener('pointerout', leave, options);
    document.addEventListener('pointerdown', clear, { ...options, capture: true });
    document.addEventListener('selectionchange', clear, options);
    document.addEventListener('visibilitychange', clear, options);
    document.addEventListener('keydown', clear, options);
    window.addEventListener('blur', clear, options);
    window.addEventListener('pagehide', clear, options);
    window.addEventListener('scroll', invalidate, { ...options, capture: true });
    window.addEventListener('resize', invalidate, options);
    document.fonts?.addEventListener('loadingdone', () => { bases.clear(); invalidate(); }, options);
    if (dialog) {
      modalWatch = new MutationObserver(invalidate);
      modalWatch.observe(dialog, { attributes: true, attributeFilter: ['open', 'data-visible'] });
    }
  }

  media.addEventListener('change', sync);
  sync();
})();
