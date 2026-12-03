const pageMetadata = 'meta[name="description"], meta[name="robots"], link[rel="canonical"], link[rel="alternate"][hreflang]';
let pendingNavigation;
let printLibrary;

async function navigate(url, addHistoryEntry) {
  pendingNavigation?.abort();
  const controller = new AbortController();
  pendingNavigation = controller;

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error('Page unavailable');

    const next = new DOMParser().parseFromString(await response.text(), 'text/html');
    if (controller.signal.aborted) return;

    const main = next.querySelector('main');
    const header = next.querySelector('#pageHeader');
    const footer = next.querySelector('footer');
    if (!main || !header || !footer) throw new Error('Invalid page');

    if (addHistoryEntry) history.pushState(null, '', url);

    if (document.documentElement.lang !== next.documentElement.lang) {
      header.querySelector('#logo-disc').classList.add('logo-interactive');
      document.querySelector('#pageHeader').replaceWith(header);
      document.querySelector('footer').replaceWith(footer);
      document.documentElement.lang = next.documentElement.lang;
    } else {
      for (const languageLink of document.querySelectorAll('footer a[hreflang]')) {
        const alternate = footer.querySelector(`a[hreflang="${languageLink.hreflang}"]`);
        languageLink.setAttribute('href', alternate.getAttribute('href'));
      }
    }

    document.title = next.title;
    document.head.querySelectorAll(pageMetadata).forEach((tag) => tag.remove());
    document.head.append(...next.head.querySelectorAll(pageMetadata));
    document.querySelector('main').replaceWith(main);
    window.scrollTo(0, 0);
    queuePortraitFade();
    main.tabIndex = -1;
    main.focus({ preventScroll: true });
  } catch {
    if (!controller.signal.aborted) {
      if (addHistoryEntry) location.assign(url);
      else location.reload();
    }
  } finally {
    if (pendingNavigation === controller) pendingNavigation = undefined;
  }
}

function loadPrintLibrary() {
  printLibrary ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://printjs-4de6.kxcdn.com/print.min.js';
    script.addEventListener('load', resolve, { once: true });
    script.addEventListener('error', reject, { once: true });
    document.head.append(script);
  });
  return printLibrary;
}

document.addEventListener('click', async (event) => {
  if (event.defaultPrevented || event.button !== 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

  const link = event.target.closest('a[data-page-link], a[data-print]');
  if (!link || link.target || link.origin !== location.origin) return;

  event.preventDefault();
  if (link.hasAttribute('data-print')) {
    try {
      await loadPrintLibrary();
      window.printJS({ printable: link.href, type: 'pdf' });
    } catch {
      location.assign(link.href);
    }
  } else if (link.href !== location.href || pendingNavigation) {
    navigate(link.href, true);
  }
});

window.addEventListener('popstate', () => navigate(location.href, false));

let portraitFrame;

function queuePortraitFade() {
  if (portraitFrame !== undefined || !document.getElementById('wam')) return;
  portraitFrame = requestAnimationFrame(() => {
    portraitFrame = undefined;
    const portrait = document.getElementById('wam');
    const sticky = portrait?.closest('#photo-container');
    if (!sticky) return;

    const image = portrait.getBoundingClientRect();
    const pin = parseFloat(getComputedStyle(sticky).top);
    const released = scrollY > 0 && sticky.getBoundingClientRect().top < pin - 1;
    const fade = released && image.bottom > 0
      ? Math.min(96, image.height * .24, Math.max(0, innerHeight - image.bottom))
      : 0;
    if (fade > 0) portrait.style.setProperty('--portrait-fade', `${fade}px`);
    else portrait.style.removeProperty('--portrait-fade');
  });
}

window.addEventListener('scroll', queuePortraitFade, { passive: true });
window.addEventListener('resize', queuePortraitFade, { passive: true });
window.addEventListener('pageshow', queuePortraitFade);
document.addEventListener('load', (event) => {
  if (event.target.id === 'wam') queuePortraitFade();
}, true);
queuePortraitFade();

const logoHoldDelay = 90;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let logoPress;
let suppressLogoClickUntil = 0;
let logoInertia;

document.querySelector('#logo-disc')?.classList.add('logo-interactive');

function pointerAngle(event, center) {
  const x = event.clientX - center.x;
  const y = event.clientY - center.y;
  return x === 0 && y === 0 ? undefined : Math.atan2(y, x);
}

function showLogoAngle(logo, angle) {
  logo.style.transform = `rotate(${angle}deg)`;
}

function freezeLogo(press) {
  const { logo } = press;
  if (!logo.isConnected) return;

  // Sample the painted orientation before removing the hover animation or stopping inertia.
  const transform = new DOMMatrixReadOnly(getComputedStyle(logo).transform);
  cancelAnimationFrame(logoInertia);
  const bounds = press.grip.getBoundingClientRect();
  press.center = { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
  press.radius = Math.min(bounds.width, bounds.height) / 2;
  press.pointerAngle = pointerAngle(press, press.center);
  press.angle = Math.atan2(transform.b, transform.a) * 180 / Math.PI;
  press.lastMove = performance.now();
  press.velocity = 0;
  press.samples = [{
    time: press.lastMove, angle: press.angle, x: press.clientX, y: press.clientY,
  }];
  logo.classList.replace('logo-coasting', 'logo-controlled');
  logo.classList.add('logo-controlled');
  showLogoAngle(logo, press.angle);
  press.grip.setPointerCapture(press.pointerId);
}

function startLogoDrag(press) {
  press.held = true;
  press.grip.classList.add('logo-held');
}

document.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || !event.isPrimary) return;
  suppressLogoClickUntil = 0;
  const grip = event.target.closest('#logo-grip');
  if (!grip) return;
  const logo = grip.parentElement.querySelector('#site-logo');

  const press = {
    logo, grip, pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY,
  };
  logoPress = press;
  freezeLogo(press);
  press.timer = setTimeout(() => startLogoDrag(press), logoHoldDelay);
});

function moveLogo(press, event) {
  const angle = pointerAngle(event, press.center);
  if (angle === undefined) return;
  const previousAngle = press.pointerAngle ?? angle;
  press.pointerAngle = angle;
  const delta = Math.atan2(Math.sin(angle - previousAngle), Math.cos(angle - previousAngle));
  const degrees = delta * 180 / Math.PI;
  const now = event.timeStamp;
  press.angle += degrees;
  const samples = press.samples;
  samples.push({ time: now, angle: press.angle, x: event.clientX, y: event.clientY });
  while (samples.length > 2 && samples[1].time < now - 80) samples.shift();

  const first = samples[0];
  const angularTravel = press.angle - first.angle;
  const duration = Math.max(4, now - first.time);
  if (Math.abs(angularTravel) >= 1) press.direction = Math.sign(angularTravel);

  // Keep the tangential speed as the pointer moves beyond the rim.
  const radialX = first.x - press.center.x;
  const radialY = first.y - press.center.y;
  const radius = Math.hypot(radialX, radialY);
  const tangentTravel = radius > 0
    ? (radialX * (event.clientY - first.y) - radialY * (event.clientX - first.x)) / radius
    : 0;
  const lever = Math.max(press.radius / 2, Math.min(radius, press.radius));
  const rimTravel = tangentTravel / lever * 180 / Math.PI;
  const launchTravel = Math.max(Math.abs(angularTravel), rimTravel * (press.direction ?? 0));
  press.velocity = Math.min(3.2, launchTravel / duration);
  press.lastMove = now;
}

const logoMoveEvent = 'onpointerrawupdate' in window ? 'pointerrawupdate' : 'pointermove';
document.addEventListener(logoMoveEvent, (event) => {
  const press = logoPress;
  if (press?.pointerId !== event.pointerId) return;

  if (!press.held && Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) >= 5) {
    clearTimeout(press.timer);
    startLogoDrag(press);
  }

  const previousAngle = press.angle;
  const samples = event.getCoalescedEvents?.();
  for (const sample of samples?.length ? samples : [event]) moveLogo(press, sample);
  if (press.angle !== previousAngle) showLogoAngle(press.logo, press.angle);
});

function releaseLogo(event) {
  const press = logoPress;
  if (press?.pointerId !== event.pointerId) return;
  logoPress = undefined;
  clearTimeout(press.timer);
  if (press.held) suppressLogoClickUntil = performance.now() + 500;
  const { logo } = press;
  press.grip.classList.remove('logo-held');
  const releasedAt = performance.now();
  const age = releasedAt - press.lastMove;
  const speed = event.type === 'pointerup'
    ? press.velocity * Math.max(0, 1 - age / 100)
    : 0;

  function finish() {
    logo.classList.remove('logo-coasting');
    if (!logo.closest('#home-brand').matches(':hover')) logo.classList.remove('logo-controlled');
  }

  const initialAngle = press.angle;
  const nearestUpright = Math.round(initialAngle / 360) * 360;
  const direction = press.direction || Math.sign(nearestUpright - initialAngle) || 1;
  // Choose an upright position ahead of the disc, near its natural stopping point.
  const forwardAngle = direction * initialAngle;
  const firstUpright = Math.ceil(forwardAngle / 360);
  const projectedUpright = Math.round((forwardAngle + speed * 420) / 360);
  const stopAngle = direction * Math.max(firstUpright, projectedUpright) * 360;
  const distance = stopAngle - initialAngle;

  if (reducedMotion.matches || distance === 0) {
    showLogoAngle(logo, stopAngle);
    finish();
    return;
  }

  // The cubic ease-out starts at 3 × distance / duration and ends at zero.
  // Only a near-stationary release needs a minimum speed to return upright.
  const launchSpeed = Math.max(speed, 0.35);
  const duration = 3 * Math.abs(distance) / launchSpeed;
  function coast(now) {
    if (!logo.isConnected) return;
    const progress = Math.min((now - releasedAt) / duration, 1);
    const eased = 1 - (1 - progress) ** 3;
    showLogoAngle(logo, progress === 1 ? stopAngle : initialAngle + distance * eased);
    if (progress === 1) finish();
    else logoInertia = requestAnimationFrame(coast);
  }

  logo.classList.add('logo-coasting');
  logoInertia = requestAnimationFrame(coast);
}

document.addEventListener('pointerup', releaseLogo);
document.addEventListener('pointercancel', releaseLogo);
document.addEventListener('lostpointercapture', releaseLogo);
document.addEventListener('pointerout', (event) => {
  const home = event.target.closest('#home-brand');
  if (!home || home.contains(event.relatedTarget)) return;
  const logo = home.querySelector('#site-logo');
  if (logoPress?.logo !== logo && !logo.classList.contains('logo-coasting')) logo.classList.remove('logo-controlled');
});
document.addEventListener('dragstart', (event) => {
  if (event.target.closest('#home-brand')) event.preventDefault();
});
document.addEventListener('contextmenu', (event) => {
  if (event.target.closest('#logo-grip') && logoPress) event.preventDefault();
});
document.addEventListener('click', (event) => {
  const grip = event.target.closest('#logo-grip');
  if (!grip || event.defaultPrevented) return;
  if (event.detail && performance.now() < suppressLogoClickUntil) return;
  grip.parentElement.querySelector('#logo-link').click();
});
