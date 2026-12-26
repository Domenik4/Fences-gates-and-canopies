'use strict';

const header = document.querySelector('.site-header');
const menu = document.querySelector('.menu-toggle');
const nav = document.querySelector('#site-nav');
const compact = window.matchMedia('(max-width: 43.75rem)');

function setMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  nav.hidden = compact.matches && !open;
}

function syncMenu() {
  const focusWasInNav = nav.contains(document.activeElement);
  const focusWasOnToggle = document.activeElement === menu;
  menu.hidden = !compact.matches;
  setMenu(false);
  if (compact.matches && focusWasInNav) menu.focus();
  if (!compact.matches && focusWasOnToggle) nav.querySelector('a').focus();
}

header.classList.add('menu-ready');
syncMenu();
compact.addEventListener('change', syncMenu);
menu.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') !== 'true'));
header.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    setMenu(false);
    menu.focus();
  }
});
nav.addEventListener('click', (event) => {
  const link = event.target.closest('a');
  if (!link || !compact.matches || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const destination = document.getElementById(link.hash.slice(1));
  if (destination) {
    destination.tabIndex = -1;
    destination.focus({ preventScroll: true });
  }
  setMenu(false);
});
document.addEventListener('pointerdown', (event) => {
  if (!header.contains(event.target) && menu.getAttribute('aria-expanded') === 'true') {
    if (nav.contains(document.activeElement)) menu.focus({ preventScroll: true });
    setMenu(false);
  }
});

const study = document.querySelector('#gate-study');
const studyControls = study.querySelector('.study-controls');
const gateOpen = study.querySelector('#gate-open');
const drawingDesc = study.querySelector('#drawing-desc');
const finishes = {
  vertical: 'вертикальными планками',
  horizontal: 'горизонтальными ламелями',
  solid: 'сплошным полотном',
};

function syncStudy() {
  const finish = studyControls.querySelector('input[name="gate-finish"]:checked').value;
  const open = gateOpen.checked;
  study.dataset.finish = finish;
  study.classList.toggle('is-open', open);
  drawingDesc.textContent = `Ворота с ${finishes[finish]} ${open ? 'сдвинуты вправо, проезд свободен.' : 'закрывают проезд.'}`;
}

studyControls.addEventListener('pointerdown', () => study.classList.add('study-motion'));
studyControls.addEventListener('keydown', () => study.classList.remove('study-motion'));
studyControls.addEventListener('change', syncStudy);
window.addEventListener('pageshow', syncStudy);
syncStudy();
studyControls.hidden = false;

const form = document.querySelector('.quote-form');
const nameField = form.querySelector('#quote-name');
const emailField = form.querySelector('#quote-email');
const serviceField = form.querySelector('#quote-service');
const detailsField = form.querySelector('#quote-details');
const formStatus = form.querySelector('.form-status');
const validators = new Map([
  [nameField, () => nameField.value.trim() ? '' : 'Укажите ваше имя.'],
  [emailField, () => {
    if (emailField.validity.valueMissing) return 'Укажите адрес электронной почты.';
    if (emailField.validity.typeMismatch) return 'Проверьте адрес: в нём должны быть знак @ и домен.';
    return '';
  }],
  [serviceField, () => serviceField.value ? '' : 'Выберите услугу из списка.'],
]);

function validateField(field) {
  const message = validators.get(field)();
  const error = document.getElementById(field.getAttribute('aria-describedby'));
  error.textContent = message;
  error.hidden = !message;
  if (message) field.setAttribute('aria-invalid', 'true');
  else field.removeAttribute('aria-invalid');
  return !message;
}

for (const field of validators.keys()) {
  field.addEventListener(field === serviceField ? 'change' : 'input', () => {
    if (field.hasAttribute('aria-invalid')) validateField(field);
  });
}
form.addEventListener('input', () => { formStatus.textContent = ''; });
document.querySelectorAll('[data-service]').forEach((link) => {
  link.addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    serviceField.value = link.dataset.service;
    validateField(serviceField);
    formStatus.textContent = '';
  });
});
form.addEventListener('submit', (event) => {
  event.preventDefault();
  formStatus.textContent = '';
  const invalidFields = [...validators.keys()].filter((field) => !validateField(field));
  if (invalidFields.length) {
    invalidFields[0].focus();
    return;
  }

  const service = serviceField.selectedOptions[0].textContent.trim();
  const subject = `Запрос расчёта — ${service}`;
  const body = [
    'Здравствуйте!', '',
    'Прошу рассчитать стоимость работ.', '',
    `Услуга: ${service}`,
    `Имя: ${nameField.value.trim()}`,
    `Электронная почта: ${emailField.value.trim()}`,
    `Детали проекта: ${detailsField.value.trim() || 'Не указаны'}`,
  ].join('\r\n');
  const params = new URLSearchParams({ subject, body });
  const mailto = `${form.getAttribute('action')}?${params.toString().replace(/\+/g, '%20')}`;
  formStatus.textContent = 'Черновик подготовлен. Если почтовое приложение не открылось, воспользуйтесь адресом в разделе контактов.';
  window.location.href = mailto;
});
form.noValidate = true;


const processSection = document.querySelector('#process');
const processStages = [...processSection.querySelectorAll('.steps li')];
const processMotion = window.matchMedia('(min-width: 53.01rem) and (prefers-reduced-motion: no-preference)');
const processStageMs = 560;
const processStaggerMs = 120;
const processSequenceMs = processStageMs + processStaggerMs * 4;
let processStageCount = 1;
let processAnimations = [];
let processDirection = 0;
let processFinishedAnimations = new Set();
let processScrollY = window.scrollY;

function paintProcessStages() {
  processStages.forEach((stage, index) => {
    stage.style.opacity = index < processStageCount ? '1' : '0';
    if (index > 0) stage.style.removeProperty('transform');
    stage.classList.remove('is-current');
  });
}

function processIntersectsViewport() {
  const bounds = processSection.getBoundingClientRect();
  return bounds.bottom > 0 && bounds.top < window.innerHeight;
}

function finishProcessSequence(direction) {
  processAnimations.forEach((animation) => animation.cancel());
  processAnimations = [];
  processDirection = 0;
  processStageCount = direction > 0 ? processStages.length : 1;
  paintProcessStages();
}

function startProcessSequence(direction) {
  if (processAnimations.length) {
    if (direction !== processDirection) {
      processDirection = direction;
      processFinishedAnimations = new Set();
      processAnimations.forEach((animation) => animation.reverse());
    }
    return true;
  }

  processDirection = direction;
  const animations = processStages.slice(1).map((stage, index) => {
    const origin = processStages[index];
    const dx = origin.offsetLeft - stage.offsetLeft;
    const dy = origin.offsetTop - stage.offsetTop;
    const start = { transform: `translate(${dx}px, ${dy}px)`, opacity: 0 };
    const end = { transform: 'translate(0, 0)', opacity: 1 };
    stage.classList.add('is-current');
    return stage.animate([start, end], {
      duration: processStageMs,
      delay: index * processStaggerMs,
      easing: 'cubic-bezier(0.77, 0, 0.175, 1)',
      fill: 'both',
    });
  });
  processAnimations = animations;
  processFinishedAnimations = new Set();
  if (direction < 0) {
    animations.forEach((animation) => {
      animation.currentTime = processSequenceMs;
      animation.playbackRate = -1;
      animation.play();
    });
  }
  animations.forEach((animation) => {
    animation.onfinish = () => {
      processFinishedAnimations.add(animation);
      if (processFinishedAnimations.size !== animations.length || !processAnimations.length) return;
      finishProcessSequence(processDirection);
    };
  });
  return true;
}

function processCanMove(direction) {
  if (processAnimations.length) return true;
  return direction > 0 ? processStageCount === 1 : processStageCount === processStages.length;
}

window.addEventListener('scroll', () => {
  const scrollY = window.scrollY;
  const direction = Math.sign(scrollY - processScrollY);
  processScrollY = scrollY;
  if (!processMotion.matches || !direction || direction === processDirection ||
      !processCanMove(direction) || !processIntersectsViewport()) return;
  startProcessSequence(direction);
}, { passive: true });

processMotion.addEventListener('change', () => {
  processAnimations.forEach((animation) => animation.cancel());
  processAnimations = [];
  processDirection = 0;
  processStageCount = 1;
  processStages.forEach((stage) => {
    stage.classList.remove('is-current');
    stage.style.removeProperty('transform');
    stage.style.removeProperty('opacity');
  });
  if (processMotion.matches) paintProcessStages();
});
if (processMotion.matches) paintProcessStages();

function handleImageError(image, onError) {
  image.addEventListener('error', onError, { once: true });
  if (image.complete && image.naturalWidth === 0) onError();
}

const heroFrame = document.querySelector('.hero-frame');
const heroImage = heroFrame.querySelector('.hero-image');

handleImageError(heroImage, () => {
  heroImage.hidden = true;
  heroFrame.querySelector('.hero-note').textContent = 'Эскиз въездной группы';
});

document.querySelectorAll('.project .media').forEach((frame) => {
  const image = frame.querySelector('img');
  handleImageError(image, () => {
    if (!image.isConnected) return;
    const fallback = document.createElement('p');
    fallback.className = 'media-fallback';
    fallback.textContent = 'Не удалось загрузить фотографию';
    image.replaceWith(fallback);
  });
});

