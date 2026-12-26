'use strict';

(() => {
  const book = document.querySelector('.portfolio-book');
  const serviceDialog = document.querySelector('#service-dialog');
  if (!book || typeof serviceDialog?.showModal !== 'function') return;

  const stage = book.querySelector('.book-stage');
  const position = book.querySelector('.book-position');
  const ground = book.querySelector('.book-ground');
  const scene = book.querySelector('.book-scene');
  const index = document.querySelector('#services .service-grid');
  const previous = book.querySelector('[data-book-prev]');
  const next = book.querySelector('[data-book-next]');
  const count = book.querySelector('.book-count');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const canAnimate = typeof stage.animate === 'function';
  const arrowDuration = 900;
  const easeInOut = 'cubic-bezier(0.77, 0, 0.175, 1)';
  const stripCount = 4;
  const dragSlop = 8;
  const projectionLimit = .98;
  const projectionStart = Math.acos(projectionLimit);
  const projectionSpan = Math.PI - 2 * projectionStart;
  const maxHingeSlope = 2 * Math.PI * projectionLimit / (Math.sin(projectionStart) * projectionSpan);
  const maxTravelSpeed = 3;
  const settleRate = 20; // Critical damping: about half a second of travel, without bounce.
  const spreads = [
    { service: 'fences', photo: 'book-facade', layout: 'bleed' },
    { service: 'gates', photo: 'book-driveway', layout: 'print-layout' },
    { service: 'canopies', photo: 'book-terrace', companion: 'book-facade', layout: 'pair' },
  ].map((spread) => ({ ...spread, article: document.getElementById(spread.service) }));

  let current = 0;
  let opening;
  let observer;
  let turn;
  let gesture;
  const blockedClicks = new Set();
  let lastPointerType = 'mouse';
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const smooth = (value) => value * value * (3 - 2 * value);

  function make(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  const number = (n) => String(n).padStart(2, '0');

  function photoPrint(id, spread, drawing, title, summary) {
    const source = document.getElementById(id);
    const print = make('figure', summary ? 'book-print book-service-print' : 'book-print');
    const mount = make('button', 'book-photo');
    mount.type = 'button';
    mount.dataset.bookService = spread.service;
    mount.setAttribute('aria-haspopup', 'dialog');
    mount.setAttribute('aria-controls', serviceDialog.id);
    mount.setAttribute('aria-label', `Подробнее: ${title}`);

    function showDrawing() {
      mount.replaceChildren(drawing.cloneNode(false));
      mount.classList.add('book-photo-fallback');
    }
    if (!source || source.hidden || (source.complete && !source.naturalWidth)) showDrawing();
    else {
      const image = source.cloneNode(false);
      for (const attribute of ['id', 'class', 'style', 'fetchpriority']) image.removeAttribute(attribute);
      image.loading = 'lazy';
      image.decoding = 'async';
      image.draggable = false;
      image.sizes = '(max-width: 42rem) 46vw, (max-width: 83rem) 43vw, 33rem';
      image.addEventListener('error', showDrawing, { once: true });
      mount.append(image);
    }

    const caption = make('figcaption', summary ? 'book-service-copy' : 'book-photo-caption');
    if (summary) caption.append(make('h3', 'book-chapter-title', title), make('p', 'book-service-summary', summary));
    else {
      const credit = source?.closest('figure')?.querySelector('figcaption');
      caption.textContent = credit?.querySelector('span')?.textContent || credit?.textContent || drawing.alt;
    }
    print.append(mount, caption);
    return print;
  }

  function buildSpread(spread, i) {
    const left = make('div', `book-page book-page-left book-${spread.layout}`);
    const right = make('div', `book-page book-page-right book-${spread.layout}`);
    const title = spread.article.querySelector('h3').textContent;
    const description = spread.article.querySelector('.service-description').textContent;
    const summary = description.match(/^.+?\.(?=\s|$)/)?.[0] || description;
    const note = make('p', 'book-chapter-note', spread.article.querySelector('.service-annotation').textContent);
    const drawing = spread.article.querySelector('.service-media img').cloneNode(false);
    drawing.draggable = false;
    const illustration = spread.companion ? photoPrint(spread.companion, spread, drawing, title) : drawing;
    if (!spread.companion) illustration.className = 'book-sketch';
    left.append(note, illustration, make('span', 'book-folio', number(i * 2 + 1)));
    right.append(photoPrint(spread.photo, spread, drawing, title, summary), make('span', 'book-folio', number(i * 2 + 2)));
    if (i > 0) left.append(corner(-1));
    if (i < spreads.length - 1) right.append(corner(1));
    stage.append(left, right);
    return [left, right];
  }

  function corner(direction) {
    const button = make('button', 'book-corner');
    button.type = 'button';
    button.tabIndex = -1; // The adjacent navigation offers the same action by keyboard.
    button.dataset.bookCorner = direction;
    button.setAttribute('aria-label', direction === 1 ? next.getAttribute('aria-label') : previous.getAttribute('aria-label'));
    return button;
  }

  const pages = spreads.map(buildSpread);

  function showPages(left, right, interactive = false) {
    for (const page of pages.flat()) {
      page.hidden = page !== left && page !== right;
      page.inert = !interactive;
    }
  }

  function warmSpread(spread) {
    spread?.forEach((page) => page.querySelectorAll('img').forEach((image) => { image.loading = 'eager'; }));
  }

  function canNavigate(direction) {
    if (!turn) return Boolean(pages[current + direction]);
    if (turn.commit === undefined) return true;
    // Reversal acts on the active sheet, not on a neighboring spread.
    if ((direction === turn.direction) !== turn.commit) return true;
    const destination = turn.commit ? turn.target : current;
    return !turn.queued && Boolean(pages[destination + direction]);
  }

  function updateNavigation() {
    previous.setAttribute('aria-disabled', String(!canNavigate(-1)));
    next.setAttribute('aria-disabled', String(!canNavigate(1)));
  }

  function render(target) {
    current = target;
    showPages(...pages[current], true);
    if (book.dataset.state === 'open') {
      warmSpread(pages[current]);
      warmSpread(pages[current - 1]);
      warmSpread(pages[current + 1]);
    }
    updateNavigation();
    count.textContent = `Разворот ${number(current + 1)} / ${number(pages.length)}`;
  }

  function face(content, className, column) {
    const side = make('div', `book-face ${className}`);
    const copy = content.cloneNode(true);
    copy.hidden = false;
    if (column !== undefined) copy.querySelectorAll('img').forEach((image) => { image.loading = 'eager'; });
    // A turning face is only a visual copy, not a second set of controls or viewer triggers.
    copy.querySelectorAll('button').forEach((button) => {
      if (button.classList.contains('book-photo')) {
        const print = make('div', button.className);
        print.append(...button.childNodes);
        button.replaceWith(print);
      } else button.remove();
    });
    const shade = make('div', 'book-leaf-shade');
    if (column === undefined) side.append(copy, shade);
    else {
      const skin = make('div', 'book-face-skin');
      // Bleed the print across internal joins without changing its scale or crop.
      const before = column > 0 ? .35 : 0;
      const after = column < stripCount - 1 ? .35 : 0;
      side.style.left = `${-before}px`;
      side.style.right = `${-after}px`;
      // Flip the back around the strip itself, not around the asymmetric bleed box.
      side.style.transformOrigin = `calc(50% + ${(before - after) / 2}px) center`;
      skin.style.width = 'var(--sheet-width)';
      skin.style.left = `calc(${before}px - var(--sheet-width) * ${column / stripCount})`;
      skin.append(copy, shade);
      side.append(skin);
    }
    return side;
  }

  function leaf(front, back, side, cover = false) {
    const node = make('div', `book-leaf book-leaf-${side}${cover ? ' book-cover' : ''}`);
    node.setAttribute('aria-hidden', 'true');
    node.inert = true;
    const strips = [];
    if (cover) {
      node.append(face(front, 'book-face-front'), face(back, 'book-face-back'));
    } else {
      for (let i = 0; i < stripCount; i++) {
        const strip = make('div', 'book-strip');
        const frontColumn = side === 'right' ? i : stripCount - 1 - i;
        strip.style.width = `${100 / stripCount}%`;
        strip.append(face(front, 'book-face-front', frontColumn), face(back, 'book-face-back', stripCount - 1 - frontColumn));
        strips.push(strip);
        node.append(strip);
      }
    }
    stage.append(node);
    return { node, strips, shades: [...node.querySelectorAll('.book-leaf-shade')] };
  }

  function coverFront() {
    const cover = make('div', 'book-cover-front');
    const brand = document.querySelector('.site-header .brand');
    const mark = brand.querySelector('img').cloneNode(false);
    cover.append(mark, make('span', 'book-cover-brand', brand.textContent.trim()), make('span', 'book-cover-label', 'Альбом работ'));
    return cover;
  }

  function lift(progress) {
    return progress === 0 || progress === 1 ? 0 : Math.sin(Math.PI * progress);
  }

  function animateCover(cover, options) {
    const arc = Array.from({ length: 17 }, (_, i) => lift(i / 16));
    const hinge = arc.map((height, i) => ({ transform: `translateZ(${2 + 1.5 * height}px) rotateY(${-180 * i / 16}deg)` }));
    const light = arc.map((height) => ({ opacity: .38 * height }));
    return [cover.node.animate(hinge, options), ...cover.shades.map((shade) => shade.animate(light, options))];
  }

  function openImmediately(target = current) {
    observer?.disconnect();
    const initial = opening;
    opening = null;
    initial?.animations?.forEach((animation) => animation.cancel());
    initial?.leaf.node.remove();
    book.dataset.state = 'open';
    render(target);
  }

  function openCover() {
    if (book.dataset.state !== 'closed') return;
    observer?.disconnect();
    if (reduced.matches) { openImmediately(); return; }
    const initial = opening;
    book.dataset.state = 'opening';
    const duration = 1180;
    const options = { duration, easing: easeInOut, fill: 'forwards' };
    initial.animations = animateCover(initial.leaf, options);
    initial.animations.push(position.animate([
      { transform: 'translateX(-25%)' }, { transform: 'translateX(0)' },
    ], options));
    initial.animations.push(ground.animate([
      { transform: 'translateX(0) scaleX(.5)' }, { transform: 'translateX(0) scaleX(1)' },
    ], options));
    warmSpread(pages[current + 1]);
    initial.animations[0].onfinish = () => { if (opening === initial) openImmediately(); };
  }

  function beginTurn(target) {
    const direction = Math.sign(target - current);
    const [oldLeft, oldRight] = pages[current];
    const [newLeft, newRight] = pages[target];
    const moving = direction === 1 ? leaf(oldRight, newLeft, 'right') : leaf(oldLeft, newRight, 'left');
    const sides = direction === 1 ? ['right', 'left'] : ['left', 'right'];
    const casts = sides.map((side) => {
      const shadow = make('div', `book-cast book-cast-${side}`);
      shadow.setAttribute('aria-hidden', 'true');
      stage.append(shadow);
      return shadow;
    });
    const width = parseFloat(getComputedStyle(moving.node).width);
    moving.node.style.setProperty('--sheet-width', `${width}px`);
    if (stage.contains(document.activeElement)) (direction === 1 ? next : previous).focus({ preventScroll: true });
    const underlay = direction === 1 ? [oldLeft, newRight] : [newLeft, oldRight];
    // Leave the original spread in view until the cloned sheet actually lifts.
    showPages(oldLeft, oldRight);
    moving.node.hidden = true;
    book.dataset.turning = direction === 1 ? 'forward' : 'back';
    turn = { target, direction, moving, casts, width, underlay, flat: true, travel: 0, velocity: 0 };
    updateNavigation();
    poseTurn(0);
  }

  function poseTurn(travel) {
    turn.travel = travel;
    const { direction, width, moving, casts } = turn;
    const flat = travel === 0;
    if (turn.flat !== flat) {
      turn.flat = flat;
      moving.node.hidden = flat;
      showPages(...(flat ? pages[current] : turn.underlay));
    }
    // Stay close to the inverse projection without its steep jump at either flat pose.
    const progress = travel === 0 || travel === 1 ? travel :
      (Math.acos(projectionLimit * (1 - 2 * travel)) - projectionStart) / projectionSpan;
    const height = lift(progress);
    const hinge = Math.PI * progress;
    const bend = .48 * height ** 2;
    const length = width / stripCount;
    let x = 0;
    let z = 0;
    // Keep the hinge above the receiving pages but below the fixed gutter at laydown.
    moving.node.style.transform = `translateZ(${.62 + .1 * height}px) rotateY(${-direction * hinge}rad)`;

    // Build outwards from the binding. Each strip starts at the exact end of the previous one.
    for (let i = 0; i < stripCount; i++) {
      const angle = bend * (smooth((i + .5) / stripCount) - .5);
      moving.strips[i].style.transform = `translate3d(${direction * x}px, 0, ${z}px) rotateY(${-direction * angle}rad)`;
      x += length * Math.cos(angle);
      z += length * Math.sin(angle);
      const incidence = Math.sin(hinge + angle);
      moving.shades[i * 2].style.opacity = height * (.24 + .17 * incidence);
      moving.shades[i * 2 + 1].style.opacity = height * (.17 + .14 * incidence);
    }

    // Project the fore edge onto the spread and hand the shadow across the gutter.
    const reach = clamp((x * Math.cos(hinge) - z * Math.sin(hinge)) / width, -1, 1);
    const receiving = smooth(clamp(.5 - reach * 1.25, 0, 1));
    const spread = Math.hypot(reach, .12);
    casts.forEach((cast, i) => {
      // Keep both footprints changing continuously as the fore edge crosses the spine.
      const extent = (spread + (i === 0 ? reach : -reach)) * .5;
      cast.style.transform = `translateZ(.4px) scaleX(${.14 + .76 * extent})`;
      cast.style.opacity = height * .34 * (i === 0 ? 1 - receiving : receiving);
    });
  }

  function schedulePose(active, update) {
    const frame = requestAnimationFrame((now) => {
      if (turn !== active || active.frame !== frame) return;
      active.frame = null;
      update(now);
    });
    active.frame = frame;
  }

  function stopPose(active) {
    if (active.frame != null) cancelAnimationFrame(active.frame);
    active.frame = null;
  }

  function applyDrag(travel) {
    const active = turn;
    if (!active) return;
    active.dragTravel = travel;
    if (active.frame == null) schedulePose(active, () => poseTurn(active.dragTravel));
  }

  function finishTurn(commit, advance = false) {
    const active = turn;
    if (!active) return;
    turn = null;
    stopPose(active);
    render(commit ? active.target : current);
    active.moving.node.remove();
    active.casts.forEach((cast) => cast.remove());
    delete book.dataset.turning;
    if (advance && active.queued) move(active.queued, false, true);
  }

  function settle(commit, velocity = turn.velocity) {
    const active = turn;
    stopPose(active);
    active.commit = commit;
    updateNavigation();
    const to = commit ? 1 : 0;
    const offset = active.travel - to;
    if (reduced.matches || offset === 0) { finishTurn(commit, true); return; }

    // Start at the last rendered pose. Bound inherited momentum so the spring can
    // reverse smoothly without overshooting either flat pose.
    const direction = -Math.sign(offset);
    const distance = Math.abs(offset);
    active.velocity = direction * clamp(direction * velocity,
      -Math.min(maxTravelSpeed, settleRate * (1 - distance)), Math.min(maxTravelSpeed, settleRate * distance));
    const drift = active.velocity + settleRate * offset;
    const started = performance.now();
    // A small travel delta can still lift the fore edge several pixels near a flat pose.
    const landingTolerance = Math.min(.0005, .5 / (active.width * maxHingeSlope));
    const tick = (now) => {
      const time = Math.max(0, (now - started) / 1000);
      const decay = Math.exp(-settleRate * time);
      const remaining = (offset + drift * time) * decay;
      active.velocity = drift * decay - settleRate * remaining;
      if (Math.abs(remaining) < landingTolerance && Math.abs(active.velocity) < .015) finishTurn(commit, true);
      else {
        poseTurn(clamp(to + remaining, 0, 1));
        schedulePose(active, tick);
      }
    };
    schedulePose(active, tick);
  }

  function turnFromArrow() {
    const active = turn;
    active.commit = true;
    updateNavigation();
    const started = performance.now();
    const tick = (now) => {
      const time = clamp((now - started) / arrowDuration, 0, 1);
      if (time === 1) { finishTurn(true, true); return; }
      // Ease the hinge angle, then convert to projected travel so the shared pose stays in sync.
      const angle = projectionStart + projectionSpan * smooth(time);
      const travel = (1 - Math.cos(angle) / projectionLimit) / 2;
      active.velocity = Math.sin(angle) * projectionSpan * 3 * time * (1 - time) * 1000 / (projectionLimit * arrowDuration);
      poseTurn(clamp(travel, 0, 1));
      schedulePose(active, tick);
    };
    schedulePose(active, tick);
  }

  function move(direction, immediate = false, arrow = false) {
    if (!canNavigate(direction)) return;
    if (gesture) {
      const start = releaseGesture(true);
      if (turn) {
        const commit = direction === turn.direction;
        if (immediate) finishTurn(commit);
        else settle(commit, start.velocity);
        return;
      }
    }
    if (turn) {
      const commit = direction === turn.direction;
      const reversing = commit !== turn.commit;
      if (immediate) {
        finishTurn(commit);
        if (!reversing) move(direction, true);
      } else if (reversing) {
        turn.queued = null;
        settle(commit);
      } else {
        turn.queued = direction;
        updateNavigation();
      }
      return;
    }
    const target = current + direction;
    if (book.dataset.state !== 'open') openImmediately();
    if (stage.contains(document.activeElement)) (direction === 1 ? next : previous).focus({ preventScroll: true });
    if (immediate || reduced.matches || !canAnimate) render(target);
    else {
      beginTurn(target);
      if (arrow) turnFromArrow();
      else settle(true);
    }
  }

  const fromPointer = (event) => event.detail > 0 || Boolean(event.pointerType);

  for (const [button, direction] of [[previous, -1], [next, 1]]) {
    button.addEventListener('focus', () => {
      if (book.dataset.state !== 'open' && button.matches(':focus-visible')) openImmediately();
    });
    button.addEventListener('click', (event) => move(direction, !fromPointer(event), true));
  }

  book.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    move(event.key === 'ArrowRight' ? 1 : -1, true);
  });

  stage.addEventListener('click', (event) => {
    const pointerType = event.pointerType || lastPointerType;
    if (fromPointer(event) && (gesture || turn || blockedClicks.has(pointerType))) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const button = event.target.closest('[data-book-corner]');
    if (button) move(Number(button.dataset.bookCorner), !fromPointer(event));
  }, true);

  stage.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const pointerType = event.pointerType || 'mouse';
    lastPointerType = pointerType;
    if (!event.isPrimary || gesture || turn || book.dataset.state !== 'open') {
      blockedClicks.add(pointerType);
      return;
    }
    blockedClicks.delete(pointerType);
    if (!event.target.closest('.book-page')) return;
    const corner = event.target.closest('[data-book-corner]');
    const listeners = new AbortController();
    gesture = {
      id: event.pointerId, pointerType, x: event.clientX, y: event.clientY,
      width: stage.getBoundingClientRect().width, corner, listeners,
      travel: 0, velocity: 0, sampledAt: event.timeStamp,
    };
    corner?.setAttribute('data-pressed', '');

    const options = { signal: listeners.signal, passive: true };
    window.addEventListener('pointermove', trackGesture, options);
    window.addEventListener('pointerup', (end) => endGesture(end, false), options);
    window.addEventListener('pointercancel', (end) => endGesture(end, true), options);
    window.addEventListener('pointerdown', (contact) => {
      if (pointerType === 'touch' && contact.pointerType === 'touch' && !contact.isPrimary) cancelGesture();
    }, options);
    stage.addEventListener('lostpointercapture', (end) => {
      if (end.target === stage && !stage.hasPointerCapture(end.pointerId)) endGesture(end, true);
    }, options);
  });

  function horizontalDirection(dx, dy) {
    return Math.abs(dx) >= dragSlop && Math.abs(dx) >= Math.abs(dy) * 1.25 ? (dx < 0 ? 1 : -1) : 0;
  }

  function sampleDrag(start, dx, time) {
    const span = Math.max(1, start.width - dragSlop);
    const pull = clamp(-dx * start.direction - dragSlop, 0, span);
    const give = dragSlop / 2;
    // Take up slack near the grab point without adding speed-dependent lag.
    const travel = clamp((pull / span) * (pull / (pull + give)) * (1 + give / span), 0, 1);
    const elapsed = time - start.sampledAt;
    if (elapsed > 0) {
      const speed = clamp((travel - start.travel) * 1000 / elapsed, -maxTravelSpeed, maxTravelSpeed);
      start.velocity += (speed - start.velocity) * -Math.expm1(-elapsed / 40);
      start.sampledAt = time;
    }
    start.travel = travel;
    return travel;
  }

  function validDirection(direction, start) {
    return direction !== 0 && pages[current + direction] && (!start.corner || Number(start.corner.dataset.bookCorner) === direction);
  }

  function releaseGesture(blockClick = false) {
    const start = gesture;
    gesture = null;
    start.listeners.abort();
    if (blockClick) blockedClicks.add(start.pointerType);
    stage.removeAttribute('data-pressed');
    start.corner?.removeAttribute('data-pressed');
    if (stage.hasPointerCapture(start.id)) stage.releasePointerCapture(start.id);
    return start;
  }

  function trackGesture(event) {
    if (gesture?.id !== event.pointerId) return;
    if (gesture.pointerType === 'mouse' && !(event.buttons & 1)) { cancelGesture(); return; }
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.direction) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < dragSlop) return;
      blockedClicks.add(gesture.pointerType);
      const direction = horizontalDirection(dx, dy);
      if (!direction) {
        if (Math.abs(dy) >= Math.abs(dx)) releaseGesture();
        return;
      }
      if (!validDirection(direction, gesture)) { releaseGesture(); return; }
      gesture.direction = direction;
      stage.setAttribute('data-pressed', '');
      stage.setPointerCapture(event.pointerId);
      if (!reduced.matches && canAnimate) beginTurn(current + direction);
    }
    applyDrag(sampleDrag(gesture, dx, event.timeStamp));
  }

  function endGesture(event, cancelled) {
    if (gesture?.id !== event.pointerId) return;
    if (cancelled) { cancelGesture(); return; }
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    const start = releaseGesture(Math.max(Math.abs(dx), Math.abs(dy)) >= dragSlop);
    const direction = start.direction || horizontalDirection(dx, dy);
    const commit = validDirection(direction, start) && -dx * direction >= clamp(start.width * .13, 28, 78);
    if (turn) {
      sampleDrag(start, dx, event.timeStamp);
      settle(commit, start.velocity);
    } else if (commit) move(direction, !canAnimate || reduced.matches);
  }

  function cancelGesture() {
    if (!gesture) return;
    releaseGesture(true);
    if (turn) settle(false, 0);
  }

  window.addEventListener('blur', cancelGesture);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelGesture(); });
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && gesture) cancelGesture();
  });
  if ('ResizeObserver' in window) {
    let width;
    const resize = new ResizeObserver(([entry]) => {
      const nextWidth = entry.contentRect.width;
      if (width !== undefined && width !== nextWidth) {
        if (gesture) releaseGesture(true);
        if (turn) finishTurn(turn.commit ?? false);
      }
      width = nextWidth;
    });
    resize.observe(stage);
  }

  function followServiceHash() {
    const target = spreads.findIndex(({ service }) => `#${service}` === window.location.hash);
    if (target < 0) return false;
    if (gesture) releaseGesture(true);
    if (turn) finishTurn(false);
    openImmediately(target);
    book.scrollIntoView({ block: 'start' });
    return true;
  }

  window.addEventListener('hashchange', () => followServiceHash());
  document.querySelector('.rail-links')?.addEventListener('click', (event) => {
    const link = event.target.closest('a');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (link.hash === window.location.hash && followServiceHash()) event.preventDefault();
  });

  index.classList.add('service-book-index');
  index.hidden = true;
  book.hidden = false;
  render(current);
  if (!followServiceHash() && !reduced.matches && canAnimate && 'IntersectionObserver' in window) {
    book.dataset.state = 'closed';
    opening = { leaf: leaf(coverFront(), pages[current][0], 'right', true) };
    showPages(null, pages[current][1]);
    observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting && entry.intersectionRatio >= .24) openCover(); }, { threshold: .24 });
    observer.observe(scene);
  } else if (!book.dataset.state) openImmediately();

  reduced.addEventListener('change', () => {
    if (!reduced.matches) return;
    if (turn) {
      if (gesture) releaseGesture(true);
      finishTurn(turn.commit ?? false);
    }
    if (opening) openImmediately();
  });
})();
