(() => {
  const dialog = document.querySelector('#recognition-viewer');
  const thumbs = Array.from(document.querySelectorAll('.hm-recognition-thumb[data-full-src]'));
  if (!dialog?.showModal || !thumbs.length) return;

  const desktop = matchMedia('(min-width: 768px) and (any-pointer: fine)');
  const title = dialog.querySelector('#certificate-title');
  const description = dialog.querySelector('#certificate-description');
  const frame = dialog.querySelector('.hm-certificate-image');
  const image = frame.querySelector('img');
  const error = frame.querySelector('.hm-certificate-error');
  const count = dialog.querySelector('.hm-certificate-count');
  const action = name => dialog.querySelector(`[data-certificate-action="${name}"]`);
  const previous = action('previous');
  const next = action('next');
  const zoom = action('zoom');
  let index = 0;
  let opener;
  let zoomed = false;
  let swipe;
  let wheelTimer;
  let wheelDistance = 0;
  let wheelUsed = false;
  let startedOnBackdrop = false;

  function setZoom(value) {
    zoomed = value;
    frame.classList.toggle('is-zoomed', value);
    const label = value ? 'Fit certificate' : 'Actual size';
    zoom.setAttribute('aria-label', label);
    zoom.title = label;
    zoom.firstElementChild.className = value ? 'bi bi-zoom-out' : 'bi bi-zoom-in';
    frame.scrollTo(0, 0);
  }

  function show(at) {
    if (at < 0 || at >= thumbs.length) return;
    index = at;
    const thumb = thumbs[index];
    const row = thumb.closest('li');
    title.textContent = row.querySelector('h3').textContent;
    description.textContent = row.querySelector('p:not(.hm-recognition-issuer)').textContent;
    image.alt = title.textContent;
    image.hidden = false;
    error.hidden = true;
    setZoom(false);
    zoom.disabled = true;
    image.src = thumb.dataset.fullSrc;
    if (image.complete && image.naturalWidth) zoom.disabled = false;
    count.textContent = `${index + 1} of ${thumbs.length}`;
    previous.setAttribute('aria-disabled', index === 0);
    next.setAttribute('aria-disabled', index === thumbs.length - 1);
  }

  const openers = thumbs.map((thumb, at) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'hm-recognition-open';
    button.title = 'View certificate';
    button.setAttribute('aria-label', `View certificate: ${thumb.closest('li').querySelector('h3').textContent}`);
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', dialog.id);
    const icon = document.createElement('i');
    icon.className = 'bi bi-zoom-in';
    icon.setAttribute('aria-hidden', 'true');
    button.append(icon);
    button.addEventListener('click', () => {
      opener = button;
      show(at);
      dialog.showModal();
    });
    return button;
  });

  function syncOpeners() {
    if (!desktop.matches && dialog.open) dialog.close();
    thumbs.forEach((thumb, at) => {
      const button = openers[at];
      if (desktop.matches && !button.isConnected) {
        thumb.before(button);
        button.prepend(thumb);
      } else if (!desktop.matches && button.isConnected) {
        button.replaceWith(thumb);
      }
    });
  }

  image.addEventListener('load', () => { zoom.disabled = false; });
  image.addEventListener('error', () => {
    zoom.disabled = true;
    image.hidden = true;
    error.hidden = false;
  });
  previous.addEventListener('click', () => show(index - 1));
  next.addEventListener('click', () => show(index + 1));
  zoom.addEventListener('click', () => setZoom(!zoomed));
  action('close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('pointerdown', event => { startedOnBackdrop = event.target === dialog; });
  dialog.addEventListener('click', event => {
    if (startedOnBackdrop && event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    opener = null;
    swipe = undefined;
  });
  dialog.addEventListener('keydown', event => {
    if (zoomed && frame.contains(event.target)) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    show(index + (event.key === 'ArrowRight' ? 1 : -1));
  });

  frame.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch' && !zoomed) swipe = [event.clientX, event.clientY];
  });
  frame.addEventListener('pointercancel', () => { swipe = undefined; });
  frame.addEventListener('pointerup', event => {
    if (!swipe) return;
    const dx = event.clientX - swipe[0];
    const dy = event.clientY - swipe[1];
    if (Math.abs(dx) > Math.max(48, Math.abs(dy))) show(index + (dx < 0 ? 1 : -1));
    swipe = undefined;
  });
  frame.addEventListener('wheel', event => {
    if (zoomed || event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
    event.preventDefault();
    clearTimeout(wheelTimer);
    // Treat the trackpad's momentum events as part of the same gesture.
    wheelTimer = setTimeout(() => { wheelDistance = 0; wheelUsed = false; }, 180);
    if (wheelUsed) return;
    wheelDistance += event.deltaX * (event.deltaMode === 1 ? 16 : 1);
    if (Math.abs(wheelDistance) < 45) return;
    wheelUsed = true;
    show(index + (wheelDistance > 0 ? 1 : -1));
  }, { passive: false });

  desktop.addEventListener('change', syncOpeners);
  syncOpeners();
})();
