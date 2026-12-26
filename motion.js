'use strict';

(() => {
  if (!('IntersectionObserver' in window) || !window.matchMedia) return;

  const root = document.documentElement;
  const hero = document.querySelector('.hero');
  const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  const compact = window.matchMedia('(max-width: 43.75rem), (pointer: coarse)');
  const stackedHero = window.matchMedia('(max-width: 52rem)');
  const clamp = (value, min = -1, max = 1) => Math.min(max, Math.max(min, value));
  const wrap = (value, range) => ((value % range) + range) % range;
  const element = (className, parent, tag = 'div') => {
    const node = document.createElement(tag);
    node.className = className;
    node.setAttribute('aria-hidden', 'true');
    parent.append(node);
    return node;
  };

  // Reveals enhance visible content rather than hiding it pending JavaScript or an observer callback.
  const entrances = new Map();
  const playing = new Map();
  const easing = getComputedStyle(root).getPropertyValue('--ease-out').trim();
  const rise = (distance, opacity) => [
    { transform: `translateY(${distance}px)`, opacity },
    { transform: 'none', opacity: 1 },
  ];
  const lateral = (distance, opacity) => [
    { transform: `translateX(${distance}px)`, opacity },
    { transform: 'none', opacity: 1 },
  ];
  const plane = (distance, scale, opacity) => [
    { transform: `translateY(${distance}px) scale(${scale})`, opacity },
    { transform: 'none', opacity: 1 },
  ];


  function play(target, frames, duration, delay = 0) {
    if (!motion.matches || !target.animate || target.matches(':focus-within')) return;
    const animation = target.animate(frames, { duration, delay, easing, fill: 'backwards' });
    playing.set(target, animation);
    const clean = () => playing.delete(target);
    animation.finished.then(clean, clean);
  }

  const reveal = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      reveal.unobserve(target);
      const config = entrances.get(target);
      entrances.delete(target);
      if (config) play(target, ...config);
    }
  });

  function cue(selector, recipe, duration, stagger = 0, groupSize = Infinity) {
    document.querySelectorAll(selector).forEach((target, index) => {
      const rect = target.getBoundingClientRect();
      if (rect.top < window.innerHeight && rect.bottom > 0) return;
      entrances.set(target, [recipe, duration, (index % groupSize) * stagger]);
      reveal.observe(target);
    });
  }

  if (Element.prototype.animate) {
    cue('#services h2, #projects h2, .process h2', rise(26, .48), 760);
    cue('.section-head > .intro', rise(14, .64), 640);
    cue('.service-grid:not(.service-book-index) .service', plane(26, .97, .56), 800, 70);
    cue('#services .gate-study h3', rise(20, .48), 720);
    cue('#services .study-figure', plane(18, .97, .63), 840);
    cue('.approach h2', lateral(-18, .49), 740);
    cue('.approach .intro', rise(14, .64), 660);
    cue('.principles > div', lateral(20, .57), 690, 65);

    cue('.project figcaption', rise(13, .6), 650, 65);
    cue('.steps > li', rise(18, .58), 690, 65, 3);
    cue('.contact h2', rise(22, .47), 780);
    cue('.contact .intro', rise(13, .65), 660);

    if (window.scrollY < 16 && !location.hash && !document.hidden) {
      const title = stackedHero.matches ? '.hero h1' : '.hero h1 span';
      play(hero.querySelector('.hero-kicker'), lateral(-10, .6), 570);
      hero.querySelectorAll(title).forEach((line, index) => play(line, rise(23, .46), 800, 45 + index * 65));
      play(hero.querySelector('.hero-description'), rise(12, .69), 720, 160);
      play(hero.querySelector('.hero-aperture'), [{ opacity: .72 }, { opacity: 1 }], 920);
    }

    document.addEventListener('focusin', ({ target }) => {
      for (const [node, animation] of playing) {
        if (node.contains(target)) animation.cancel();
      }
    });
  }

  const scenes = new Map();
  const visible = new Set();
  let frame = 0;
  let lastFrame = 0;
  let lastPaint = 0;
  let scrollDirty = true;
  let lightTime = 0;
  const pointer = { toX: 0, toY: 0, x: 0, y: 0 };

  function requestFrame() {
    if (!frame && motion.matches && !document.hidden && visible.size) frame = requestAnimationFrame(tick);
  }

  const sight = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      const scene = scenes.get(target);
      if (isIntersecting) {
        scene.snap = true;
        visible.add(scene);
      } else {
        visible.delete(scene);
      }
    }
    invalidate();
  });

  function sceneFor(anchor) {
    if (!scenes.has(anchor)) {
      scenes.set(anchor, { anchor, tracks: [], field: null, progress: 0, target: 0, snap: true });
      sight.observe(anchor);
    }
    return scenes.get(anchor);
  }

  function track(scene, node, x, y, kind = 'image') {
    if (node) scene.tracks.push({ node, x, y, kind, last: '' });
  }

  // Bake every blur profile once. Normal frames only composite small sprites into visible canvases.
  const palettes = {
    paper: ['108, 123, 89', '65, 81, 51', '118, 137, 84', '255, 255, 231'],
    light: ['235, 239, 202', '255, 245, 211', '255, 242, 192', '249, 236, 183'],
  };
  const depth = [
    { fraction: .54, size: 1.55, spread: 1.3, speed: 4.8, shift: 8, opacity: .38 },
    { fraction: .32, size: 2.65, spread: 1.8, speed: 9, shift: 19, opacity: .67 },
    { fraction: .14, size: 5.1, spread: 3.3, speed: 15, shift: 34, opacity: .52 },
    { size: 13.5, spread: 9, speed: 7, shift: 26, opacity: .20 },
  ];
  const sprites = new Map();

  function sprite(palette, level) {
    const key = `${palette}${level}`;
    if (sprites.has(key)) return sprites.get(key);
    const image = document.createElement('canvas');
    image.width = image.height = 48;
    const ctx = image.getContext('2d');
    const color = palettes[palette][level];
    const radius = 24;
    const glow = ctx.createRadialGradient(radius, radius, 0, radius, radius, radius);
    glow.addColorStop(0, `rgba(${color}, 1)`);
    glow.addColorStop(level < 2 ? .46 : .19, `rgba(${color}, .86)`);
    glow.addColorStop(level < 2 ? .76 : .50, `rgba(${color}, .24)`);
    glow.addColorStop(1, `rgba(${color}, 0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 48, 48);
    sprites.set(key, image);
    return image;
  }

  function field(scene, parent, palette, density, seed) {
    const canvas = element('motion-field', parent, 'canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) { canvas.remove(); return; }
    scene.field = { canvas, ctx, palette, density, seed, w: 0, h: 0, dirty: true, time: 0, dots: [] };
  }

  function sizeField(surface) {
    const { canvas, ctx, density, palette } = surface;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return false;
    const mobile = compact.matches;
    const dpr = Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.5, Math.sqrt(1500000 / (w * h)));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    Object.assign(surface, { w, h, dirty: false });
    const count = Math.round(clamp(w * h * density, mobile ? 16 : 28, mobile ? 34 : 71));
    let seed = surface.seed;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    surface.dots = depth.flatMap((layer, level) => {
      const quantity = layer.fraction ? Math.round(count * layer.fraction) : (mobile ? 2 : 4);
      const columns = Math.ceil(Math.sqrt(quantity * w / h));
      const rows = Math.ceil(quantity / columns);
      const image = sprite(palette, level);
      return Array.from({ length: quantity }, (_, index) => {
        const heading = (random() * 2 - 1) * 1.18 + (index % 4 === 0 ? Math.PI : 0);
        const speed = layer.speed * (.65 + random() * .72);
        return {
          image, layer,
          x: ((index % columns) + random()) * (w / columns),
          y: (Math.floor(index / columns) + random()) * (h / rows),
          vx: Math.cos(heading) * speed * .8,
          vy: -Math.sin(heading + .6) * speed * .7,
          size: layer.size + random() * layer.spread,
          opacity: layer.opacity * (.58 + random() * .42),
          phase: random() * Math.PI * 2,
          frequency: .21 + random() * .33,
        };
      });
    });
    return true;
  }

  function paint(surface, progress, elapsed, pointerX, pointerY) {
    if (surface.dirty && !sizeField(surface)) return;
    const { ctx, w, h, dots } = surface;
    const time = surface.time += elapsed;
    ctx.clearRect(0, 0, w, h);
    for (const dot of dots) {
      const { size, phase, frequency, layer } = dot;
      const wave = time * frequency + phase;
      const x = wrap(dot.x + time * dot.vx + Math.sin(wave) * layer.shift * .39 + pointerX * layer.shift * .5, w);
      const y = wrap(dot.y + time * dot.vy + Math.cos(wave * .7) * layer.shift * .35 - progress * layer.shift + pointerY * layer.shift * .4, h);
      // The wrap is invisible even when foreground motes cross an edge.
      const edge = Math.min(x, y, w - x, h - y, 24) / 24;
      ctx.globalAlpha = dot.opacity * edge * (.8 + Math.sin(wave) * .2);
      ctx.drawImage(dot.image, x - size / 2, y - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
  }

  const aperture = hero.querySelector('.hero-aperture');
  const atmosphere = hero.querySelector('.hero-atmosphere');
  const rear = sceneFor(hero);
  const front = sceneFor(aperture);
  track(rear, element('motion-sweep', atmosphere), 5, 11, 'rear-light');
  track(front, aperture.querySelector('.hero-image'), 1.35, 3.1, 'hero-image');
  track(front, aperture.querySelector('.hero-reflection'), 7, 10, 'reflection');
  field(rear, atmosphere, 'paper', .000067, 37);
  field(front, aperture, 'light', .00017, 481);

  document.querySelectorAll('.service-grid:not(.service-book-index) .service-media, .project .media').forEach((media) => {
    track(sceneFor(media), media.querySelector('img'), 0, media.closest('.project') ? 3.75 : 2.65);
  });

  document.querySelectorAll('.service-rail, .approach, .process, .contact, .site-footer').forEach((section) => {
    const scene = sceneFor(section);
    const backdrop = element('motion-plane', section);
    const isApproach = section.classList.contains('approach');
    track(scene, element('motion-sweep', backdrop), isApproach ? -9 : 12, isApproach ? 8 : 4, 'seam');
    if (isApproach) field(scene, backdrop, 'light', .000065, 679);
  });

  function invalidate() {
    scrollDirty = true;
    requestFrame();
  }

  function resized() {
    for (const scene of scenes.values()) {
      if (scene.field) scene.field.dirty = true;
    }
    invalidate();
  }

  function place(track, progress, time, small) {
    const { x, y, kind, node } = track;
    const exposure = kind === 'reflection' ? Math.sin(time * .34) : Math.sin(time * .24);
    let dx = 0;
    let dy = -progress * y;
    if (kind === 'seam') {
      dx = progress * x;
    } else if (kind !== 'image') {
      dx = pointer.x * x;
      dy += pointer.y * y * .35;
      if (kind !== 'hero-image') {
        dx += exposure * x * 1.8;
        dy += Math.cos(time * .27) * 4;
      }
    }
    const strength = small ? .68 : 1;
    const position = `${(dx * strength).toFixed(2)}% ${(dy * strength).toFixed(2)}%`;
    if (track.last !== position) {
      node.style.translate = position;
      track.last = position;
    }
  }

  function tick(now) {
    frame = 0;
    if (!motion.matches || document.hidden || !visible.size) return;
    const dt = lastFrame ? Math.min((now - lastFrame) / 1000, .05) : 1 / 60;
    lastFrame = now;
    if (scrollDirty) {
      const viewport = window.innerHeight;
      for (const scene of visible) {
        const { top, height } = scene.anchor.getBoundingClientRect();
        scene.target = clamp((viewport - 2 * top - height) / (viewport + height));
        if (scene.snap) { scene.progress = scene.target; scene.snap = false; }
      }
      scrollDirty = false;
    }

    const small = compact.matches;
    const interval = small ? 1000 / 24 : 1000 / 30;
    const paintDue = !lastPaint || now - lastPaint >= interval - 2;
    const elapsed = lastPaint ? Math.min((now - lastPaint) / 1000, .06) : 0;
    if (paintDue) lastPaint = now;
    if (paintDue && (visible.has(front) || visible.has(rear))) lightTime += elapsed;

    const smooth = 1 - Math.exp(-dt * 11);
    pointer.x += (pointer.toX - pointer.x) * smooth;
    pointer.y += (pointer.toY - pointer.y) * smooth;
    let moving = false;
    let ambient = visible.has(front) || visible.has(rear);
    for (const scene of visible) {
      if (Math.abs(scene.target - scene.progress) < .001) scene.progress = scene.target;
      else { scene.progress += (scene.target - scene.progress) * smooth; moving = true; }
      for (const layer of scene.tracks) {
        if (!paintDue && (layer.kind === 'rear-light' || layer.kind === 'reflection')) continue;
        place(layer, scene.progress, lightTime, small);
      }
      if (scene.field) {
        ambient = true;
        if (paintDue) {
          const inHero = scene === front || scene === rear;
          paint(scene.field, scene.progress, elapsed, inHero ? pointer.x : 0, inHero ? pointer.y : 0);
        }
      }
    }
    if (ambient || moving) requestFrame();
    else lastFrame = lastPaint = 0;
  }

  function resetPointer() {
    pointer.toX = pointer.toY = 0;
    requestFrame();
  }

  function syncMotion() {
    root.classList.toggle('motion-active', motion.matches);
    if (motion.matches) { resized(); return; }
    for (const animation of playing.values()) animation.cancel();
    for (const scene of scenes.values()) {
      for (const layer of scene.tracks) {
        layer.node.style.removeProperty('translate');
        layer.last = '';
      }
      scene.snap = true;
    }
    pointer.toX = pointer.toY = pointer.x = pointer.y = 0;
    cancelAnimationFrame(frame);
    frame = lastFrame = lastPaint = 0;
  }

  hero.addEventListener('pointermove', (event) => {
    if (!motion.matches || !fine.matches || event.pointerType !== 'mouse') return;
    pointer.toX = clamp(event.clientX / window.innerWidth * 2 - 1);
    pointer.toY = clamp(event.clientY / window.innerHeight * 2 - 1);
    requestFrame();
  }, { passive: true });
  hero.addEventListener('pointerleave', resetPointer);
  fine.addEventListener('change', resetPointer);
  motion.addEventListener('change', syncMotion);
  compact.addEventListener('change', resized);
  window.addEventListener('scroll', invalidate, { passive: true });
  window.addEventListener('resize', resized, { passive: true });
  if ('ResizeObserver' in window) {
    const sizes = new ResizeObserver(resized);
    for (const scene of scenes.values()) sizes.observe(scene.anchor);
  }
  document.addEventListener('visibilitychange', () => {
    lastFrame = lastPaint = 0;
    if (document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
    } else invalidate();
  });
  syncMotion();
})();
