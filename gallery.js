'use strict';

(() => {
  const gallery = document.querySelector('#projects');
  if (!gallery) return;

  const root = document.documentElement;
  const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
  const dialog = document.querySelector('#gallery-viewer');
  const canOpen = typeof dialog?.showModal === 'function';
  const shots = [];
  const pending = new Map();
  const exposure = .08;
  const observer = motion.matches && 'IntersectionObserver' in window &&
    window.CSS?.supports('clip-path', 'polygon(0 0, 100% 0, 100% 100%, 0 100%)')
    ? new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const shot = pending.get(entry.target);
        if (!shot) continue;
        shot.inView = entry.isIntersecting && entry.intersectionRatio >= exposure;
        reveal(shot);
      }
    }, { threshold: exposure }) : null;

  function finish(shot) {
    if (pending.delete(shot.media)) observer.unobserve(shot.media);
    delete shot.frame.dataset.reveal;
  }

  async function reveal(shot) {
    const { media, image, frame } = shot;
    if (!shot.inView || shot.preparing || !image.complete || !image.naturalWidth) return;

    shot.preparing = true;
    try {
      await image.decode?.();
    } catch {
      // A responsive source can change mid-decode; verify the current image below.
    }
    shot.preparing = false;

    if (!pending.has(media) || !shot.inView || !image.complete || !image.naturalWidth) return;
    finish(shot);
    if (motion.matches) frame.dataset.reveal = 'playing';
  }

  gallery.querySelectorAll('.project').forEach((project) => {
    const media = project.querySelector('.media');
    const image = media.querySelector('img');
    if (!image) return;

    const caption = project.querySelector('figcaption');
    const title = caption.querySelector('span').textContent;
    const description = caption.querySelector('small').textContent;
    const frame = document.createElement('div');
    frame.className = 'gallery-frame';
    const photo = document.createElement('div');
    photo.className = 'gallery-photo';
    image.before(frame);
    frame.append(photo);
    photo.append(image);

    const overlay = document.createElement('div');
    overlay.className = 'gallery-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    const overlayTitle = document.createElement('strong');
    const overlayDescription = document.createElement('small');
    overlayTitle.textContent = title;
    overlayDescription.textContent = description;
    overlay.append(overlayTitle, overlayDescription);
    frame.append(overlay);

    const shot = { media, image, frame, title, description };
    shots.push(shot);
    // Don't mask a shot the visitor can already see on a deep link or restored scroll.
    if (observer && media.getBoundingClientRect().top >= window.innerHeight) {
      frame.dataset.reveal = 'queued';
      pending.set(media, shot);
      observer.observe(media);
      image.addEventListener('load', () => {
        if (pending.has(media)) reveal(shot);
      });
      photo.addEventListener('animationend', ({ target, animationName }) => {
        if (target === photo && animationName === 'gallery-dolly') finish(shot);
      });
    }

    if (canOpen) {
      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'gallery-open';
      trigger.setAttribute('aria-haspopup', 'dialog');
      trigger.setAttribute('aria-controls', dialog.id);
      trigger.setAttribute('aria-label', `Рассмотреть фотографию: ${title}`);
      trigger.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#arrow"/></svg>';
      media.append(trigger);
      shot.trigger = trigger;
      trigger.addEventListener('focus', () => finish(shot));
      trigger.addEventListener('click', () => open(shot));
    }

    image.addEventListener('error', () => {
      finish(shot);
      if (shot.trigger) shot.trigger.hidden = true;
      overlay.remove();
    }, { once: true });
  });

  motion.addEventListener('change', () => {
    if (motion.matches) return;
    shots.forEach(finish);
  });

  if (!canOpen) return;
  const title = dialog.querySelector('#gallery-viewer-title');
  const description = dialog.querySelector('#gallery-viewer-description');
  const stage = dialog.querySelector('.gallery-viewer-stage');
  const count = dialog.querySelector('.gallery-viewer-count');
  const previous = dialog.querySelector('[data-gallery-prev]');
  const next = dialog.querySelector('[data-gallery-next]');
  let origin;
  let current;
  let position;
  let swipe;
  let collection = shots;

  const available = () => collection.filter(({ image }) => image.isConnected && (!image.complete || image.naturalWidth));
  const facade = document.querySelector('#book-facade');
  const bookShots = shots.filter(({ image }) => image.id.startsWith('book-'));
  if (facade) bookShots.unshift({
    image: facade,
    title: facade.alt,
    description: facade.closest('figure').querySelector('figcaption').textContent,
  });

  const serviceDialog = document.querySelector('#service-dialog');
  serviceDialog?.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-gallery-source]');
    if (!trigger) return;
    const shot = bookShots.find(({ image }) => image.id === trigger.dataset.gallerySource);
    if (shot) open(shot, trigger, bookShots);
  });

  function show(shot) {
    current = shot;
    const list = available();
    title.textContent = shot.title;
    description.textContent = shot.description;
    count.textContent = `${list.indexOf(shot) + 1} / ${list.length}`;
    previous.hidden = next.hidden = list.length < 2;
    const photo = new Image();
    photo.alt = shot.image.alt;
    photo.width = shot.image.width;
    photo.height = shot.image.height;
    photo.decoding = 'async';
    photo.draggable = false;
    photo.addEventListener('error', () => {
      if (!stage.contains(photo)) return;
      const fallback = document.createElement('p');
      fallback.className = 'media-fallback';
      fallback.setAttribute('role', 'status');
      fallback.textContent = 'Не удалось загрузить фотографию';
      photo.replaceWith(fallback);
    }, { once: true });
    stage.replaceChildren(photo);
    photo.src = shot.image.src;
  }

  function open(shot, trigger = shot.trigger, source = shots) {
    if (dialog.open) return;
    collection = source;
    if (!available().includes(shot)) return;
    if (shot.frame) finish(shot);
    origin = trigger;
    show(shot);
    // The service dialog already owns the document scroll lock when opened from its photo.
    if (!serviceDialog?.open) {
      position = { top: window.scrollY, left: window.scrollX };
      root.style.setProperty('--gallery-scroll-top', `${-position.top}px`);
      root.style.setProperty('--gallery-scroll-gutter', `${window.innerWidth - root.clientWidth}px`);
      root.classList.add('gallery-viewing');
    }
    dialog.showModal();
  }

  function unlock() {
    if (dialog.open || !origin) return;
    if (position) {
      root.classList.remove('gallery-viewing');
      root.style.removeProperty('--gallery-scroll-top');
      root.style.removeProperty('--gallery-scroll-gutter');
      window.scrollTo({ ...position, behavior: 'instant' });
    }
    origin.focus({ preventScroll: true });
    position = origin = swipe = null;
  }

  function close() {
    dialog.close();
    unlock();
  }

  function move(direction) {
    const list = available();
    if (list.length < 2) return;
    const index = list.indexOf(current);
    show(list[(index + direction + list.length) % list.length]);
  }

  dialog.querySelector('[data-gallery-close]').addEventListener('click', close);
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener('close', unlock);
  previous.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    move(event.key === 'ArrowLeft' ? -1 : 1);
  });
  stage.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    swipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }, { passive: true });
  stage.addEventListener('pointerup', (event) => {
    if (swipe?.id !== event.pointerId) return;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.35) move(dx < 0 ? 1 : -1);
  }, { passive: true });
  stage.addEventListener('pointercancel', () => { swipe = null; });
})();
