'use strict';

(() => {
  const dialog = document.querySelector('#service-dialog');
  if (!dialog || typeof dialog.showModal !== 'function') return;

  const catalog = {
    fences: {
      photo: 'book-facade',
      caption: 'Архитектурный контекст: фасад дома',
      intro: 'Ограждение обозначает границу участка и закрывает его от взглядов с улицы. Высоту, материал и просветы между планками подбираем под нужную степень приватности и с учётом фасада дома.',
      features: [
        ['Приватность', 'Обсудим высоту ограждения и то, насколько открытым должен остаться участок.'],
        ['Материал и отделка', 'Подберём их с учётом архитектуры дома и условий эксплуатации.'],
        ['Сочетание с въездом', 'Согласуем внешний вид ограждения с воротами и калиткой.'],
      ],
    },
    gates: {
      photo: 'book-driveway',
      caption: 'Архитектурный контекст: подъезд к дому',
      intro: 'Ворота и калитка продолжают линию ограждения. При выборе способа открывания учитываем ширину и уклон проезда, свободное место у проёма и то, как вы будете заезжать на участок.',
      features: [
        ['Планировка въезда', 'Учитываем ширину проёма и место для манёвра.'],
        ['Заполнение полотна', 'В эскизе откатных ворот можно сравнить вертикальные планки, горизонтальные ламели и сплошное полотно.'],
        ['Ворота и калитка', 'Подбираем отделку так, чтобы въезд сочетался с ограждением.'],
      ],
    },
    canopies: {
      photo: 'book-terrace',
      caption: 'Архитектурный контекст: терраса под кровлей',
      intro: 'Навес защищает машину, вход или террасу от солнца и осадков. Пропорции и отделку подбираем с учётом линии крыши, фасада и назначения площадки.',
      features: [
        ['Место установки', 'Уточняем, что нужно укрыть: парковку, вход или зону отдыха.'],
        ['Пропорции', 'Сопоставляем размер навеса с площадкой и архитектурой дома.'],
        ['Отделка', 'Обсуждаем внешний вид и условия ухода за конструкцией.'],
      ],
    },
  };

  const grid = document.querySelector('.service-grid');
  const cards = new Map([...grid.querySelectorAll('.service')].map((card) => [card.id, card]));
  const book = document.querySelector('.portfolio-book:not([hidden])');

  const gallery = document.querySelector('#gallery-viewer');
  const root = document.documentElement;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const pointerMotion = window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
  const title = dialog.querySelector('h2');
  const label = dialog.querySelector('.dossier-label');
  const summary = dialog.querySelector('.dossier-summary');
  const intro = dialog.querySelector('.dossier-intro');
  const specs = dialog.querySelector('.dossier-specs');
  const photo = dialog.querySelector('.dossier-photo');
  const sketch = dialog.querySelector('.dossier-sketch');
  const credit = dialog.querySelector('.dossier-credit');
  const photoViewer = dialog.querySelector('.dossier-view-photo');
  const cta = dialog.querySelector('.dossier-cta');
  const contactTitle = document.querySelector('#contact-title');
  let origin = null;
  let activeService = null;
  let scrollPosition = null;
  let closeTimer = 0;
  let closing = false;
  let quoteLink = null;
  let backdropPress = false;
  let activeCard = null;
  let pointerFrame = 0;
  let pointerX = 0;
  let pointerY = 0;

  function placePointer() {
    pointerFrame = 0;
    if (!activeCard) return;
    const { aperture, plane, glint } = activeCard;
    const rect = aperture.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const normalize = (current, start, size) => Math.max(-1, Math.min(1, (current - start) / size * 2 - 1));
    const x = normalize(pointerX, rect.left, rect.width);
    const y = normalize(pointerY, rect.top, rect.height);
    // This plane moves independently of the image's existing scroll-driven translation.
    plane.style.translate = `${(-x * 5).toFixed(2)}px ${(-y * 3.25).toFixed(2)}px`;
    glint.style.translate = `${(x * 44).toFixed(2)}px ${(y * 33).toFixed(2)}px`;
  }

  function resetPointer() {
    cancelAnimationFrame(pointerFrame);
    pointerFrame = 0;
    if (!activeCard) return;
    activeCard.plane.style.removeProperty('translate');
    activeCard.glint.style.removeProperty('translate');
    activeCard = null;
  }

  function populate(card, content) {
    title.textContent = card.querySelector('h3').textContent;
    label.textContent = card.querySelector('.service-annotation').textContent;
    summary.textContent = card.querySelector('.service-description').textContent;

    intro.textContent = content.intro;
    specs.replaceChildren(...content.features.map(([term, description]) => {
      const row = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = term;
      dd.textContent = description;
      row.append(dt, dd);
      return row;
    }));

    const drawing = card.querySelector('.service-media img');
    const thumbnail = drawing.cloneNode(false);
    thumbnail.alt = '';
    thumbnail.loading = 'eager';
    sketch.replaceChildren(thumbnail);
    sketch.hidden = false;
    photo.removeAttribute('data-sketch');
    credit.textContent = content.caption;
    photoViewer.hidden = true;

    function showDrawing() {
      const fallback = drawing.cloneNode(false);
      fallback.loading = 'eager';
      photo.dataset.sketch = '';
      photo.replaceChildren(fallback);
      sketch.hidden = true;
      credit.textContent = 'Эскиз решения';
      photoViewer.hidden = true;
    }

    const source = document.getElementById(content.photo);
    if (!source || source.hidden || (source.complete && !source.naturalWidth)) {
      showDrawing();
      return;
    }
    const image = source.cloneNode(false);
    image.loading = 'eager';
    image.removeAttribute('id');
    image.removeAttribute('class');
    image.removeAttribute('style');
    image.removeAttribute('fetchpriority');
    image.sizes = '(max-width: 28rem) calc(100vw - 1.25rem), (max-width: 47rem) 90vw, min(45vw, 575px)';
    image.addEventListener('error', () => {
      if (image.parentNode === photo) showDrawing();
    }, { once: true });
    photoViewer.dataset.gallerySource = content.photo;
    photoViewer.hidden = typeof gallery?.showModal !== 'function';
    photo.replaceChildren(image);
    if (image.complete && !image.naturalWidth) showDrawing();
  }

  function lockScroll() {
    scrollPosition = { top: window.scrollY, left: window.scrollX };
    root.style.setProperty('--service-scroll-top', `${-scrollPosition.top}px`);
    root.style.setProperty('--service-scroll-gutter', `${window.innerWidth - root.clientWidth}px`);
    root.classList.add('service-modal-open');
  }

  function unlockScroll() {
    root.classList.remove('service-modal-open');
    root.style.removeProperty('--service-scroll-top');
    root.style.removeProperty('--service-scroll-gutter');
    if (scrollPosition) window.scrollTo({ ...scrollPosition, behavior: 'instant' });
    scrollPosition = null;
  }

  function open(card, trigger) {
    if (dialog.open) return;
    resetPointer();
    origin = trigger;
    activeService = card;
    populate(card, catalog[card.id]);
    lockScroll();
    dialog.showModal();
    dialog.scrollTop = 0;
    // Commit the closed style once so the CSS transition starts from the same pose as the exit.
    dialog.getBoundingClientRect();
    dialog.dataset.visible = '';
  }

  function finishClose() {
    clearTimeout(closeTimer);
    const trigger = origin;
    const next = quoteLink;
    origin = activeService = quoteLink = null;
    backdropPress = false;
    closing = false;
    delete dialog.dataset.visible;
    if (dialog.open) dialog.close();
    unlockScroll();
    if (next) {
      // Follow the existing service quote path, including its validation and preselection.
      next.click();
      contactTitle.tabIndex = -1;
      contactTitle.focus({ preventScroll: true });
    } else if (trigger) {
      trigger.focus({ preventScroll: true });
    }
  }

  function dismiss(next = null) {
    if (!dialog.open || closing) return;
    closing = true;
    quoteLink = next;
    delete dialog.dataset.visible;
    if (reduced.matches) finishClose();
    else closeTimer = window.setTimeout(finishClose, 280);
  }

  book?.addEventListener('click', (event) => {
    const trigger = event.target.closest('button[data-book-service]');
    const card = cards.get(trigger?.dataset.bookService);
    if (card) open(card, trigger);
  });

  for (const card of book ? [] : cards.values()) {
    const trigger = card.querySelector('.service-open');
    if (!catalog[card.id] || !trigger) continue;
    trigger.addEventListener('click', () => open(card, trigger));
    trigger.hidden = false;

    const layers = {
      aperture: card.querySelector('.service-media'),
      plane: card.querySelector('.service-image-plane'),
      glint: card.querySelector('.service-glint'),
    };
    card.addEventListener('pointermove', (event) => {
      if (!pointerMotion.matches || event.pointerType !== 'mouse' || dialog.open) return;
      if (activeCard !== layers) { resetPointer(); activeCard = layers; }
      pointerX = event.clientX;
      pointerY = event.clientY;
      if (!pointerFrame) pointerFrame = requestAnimationFrame(placePointer);
    }, { passive: true });
    card.addEventListener('pointerleave', () => {
      if (activeCard === layers) resetPointer();
    });
  }

  function onBackdrop(event) {
    if (event.target !== dialog) return false;
    const { left, top, right, bottom } = dialog.getBoundingClientRect();
    return event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom;
  }

  dialog.addEventListener('pointerdown', (event) => { backdropPress = onBackdrop(event); });
  dialog.addEventListener('pointercancel', () => { backdropPress = false; });
  dialog.addEventListener('click', (event) => {
    if (backdropPress && onBackdrop(event)) dismiss();
    backdropPress = false;
  });
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    dismiss();
  });
  dialog.addEventListener('close', () => {
    if (!dialog.open && origin) finishClose();
  });
  dialog.addEventListener('transitionend', (event) => {
    if (closing && event.target === dialog && event.propertyName === 'opacity' && !event.pseudoElement) finishClose();
  });
  dialog.querySelector('.dossier-close').addEventListener('click', () => dismiss());
  cta.addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !activeService) return;
    event.preventDefault();
    dismiss(activeService.querySelector('[data-service]'));
  });
  pointerMotion.addEventListener('change', resetPointer);
  reduced.addEventListener('change', () => {
    if (closing && reduced.matches) finishClose();
  });
})();
