(() => {
  const scroller = document.querySelector('.hm-recognition-scroll');
  if (!scroller) return;

  const rows = Array.from(scroller.querySelectorAll('li'));
  if (!rows.length) return;
  const phone = matchMedia('(max-width: 767px)');
  const dots = document.querySelector('.hm-recognition-dots');
  const indicators = rows.map(() => dots.appendChild(document.createElement('span')));
  const pages = rows.filter((_, index) => index % 2 === 0);
  const pagination = document.querySelector('.hm-recognition-pagination');
  const previousPage = pagination.querySelector('[data-recognition-page="previous"]');
  const nextPage = pagination.querySelector('[data-recognition-page="next"]');
  const pageStatus = pagination.querySelector('[role="status"]');

  const stops = () => phone.matches ? rows : pages;
  const offsetTo = row => {
    const card = row.getBoundingClientRect();
    const viewport = scroller.getBoundingClientRect();
    return phone.matches ? (card.left + card.right - viewport.left - viewport.right) / 2 : card.left - viewport.left;
  };
  const currentStop = () => {
    const items = stops();
    return items.reduce((nearest, item, index) =>
      Math.abs(offsetTo(item)) < Math.abs(offsetTo(items[nearest])) ? index : nearest, 0);
  };
  const goTo = index => {
    const items = stops();
    const at = Math.max(0, Math.min(items.length - 1, index));
    scroller.scrollTo({ left: scroller.scrollLeft + offsetTo(items[at]), behavior: 'instant' });
  };
  const updateCarousel = () => {
    const index = currentStop();
    if (phone.matches) {
      indicators.forEach((dot, at) => dot.classList.toggle('is-current', at === index));
      return;
    }
    const status = `${index + 1} of ${pages.length}`;
    if (pageStatus.textContent !== status) pageStatus.textContent = status;
    previousPage.setAttribute('aria-disabled', index === 0);
    nextPage.setAttribute('aria-disabled', index === pages.length - 1);
  };
  const syncCarousel = () => {
    pagination.hidden = phone.matches || pages.length < 2;
    updateCarousel();
  };
  scroller.addEventListener('scroll', updateCarousel, { passive: true });
  scroller.addEventListener('keydown', event => {
    if (event.target !== scroller) return;
    const index = currentStop();
    const targets = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: stops().length - 1 };
    if (!Object.hasOwn(targets, event.key)) return;
    event.preventDefault();
    goTo(targets[event.key]);
  });
  previousPage.addEventListener('click', () => goTo(currentStop() - 1));
  nextPage.addEventListener('click', () => goTo(currentStop() + 1));
  phone.addEventListener('change', syncCarousel);
  syncCarousel();

  const dialog = document.querySelector('#recognition-viewer');
  if (!dialog?.showModal) return;

  const certificates = rows.flatMap(row => {
    const thumbLink = row.querySelector('.hm-recognition-open');
    if (!thumbLink) return [];
    const textLink = row.querySelector('[data-certificate-link]');
    const citation = document.createElement('button');
    citation.type = 'button';
    citation.className = 'hm-recognition-action';
    citation.textContent = 'Read citation';
    citation.hidden = true;
    textLink.after(citation);
    return [{ row, thumbLink, textLink, citation }];
  });
  const desktop = matchMedia('(min-width: 768px) and (any-pointer: fine)');
  const title = dialog.querySelector('#certificate-title');
  const description = dialog.querySelector('#certificate-description');
  const issuer = dialog.querySelector('.hm-certificate-issuer');
  const frame = dialog.querySelector('.hm-certificate-image');
  const image = document.createElement('img');
  image.alt = '';
  image.hidden = true;
  frame.prepend(image);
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
    if (at < 0 || at >= certificates.length) return;
    index = at;
    const { row, thumbLink } = certificates[index];
    renderCitation(row, false);
    image.alt = title.textContent;
    image.hidden = false;
    error.hidden = true;
    setZoom(false);
    zoom.disabled = true;
    image.src = thumbLink.href;
    if (image.complete && image.naturalWidth) zoom.disabled = false;
    count.textContent = `${index + 1} of ${certificates.length}`;
    previous.setAttribute('aria-disabled', index === 0);
    next.setAttribute('aria-disabled', index === certificates.length - 1);
  }

  function renderCitation(row, textOnly) {
    title.textContent = row.querySelector('h3').textContent;
    issuer.textContent = row.querySelector('.hm-recognition-issuer').textContent;
    description.textContent = (row.querySelector('.hm-recognition-citation') || row.querySelector('.hm-recognition-summary')).textContent;
    dialog.classList.toggle('is-citation', textOnly);
  }

  function bindCitation(button, row) {
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', dialog.id);
    button.addEventListener('click', () => {
      opener = button;
      index = -1;
      renderCitation(row, true);
      dialog.showModal();
    });
  }

  certificates.forEach(({ row, thumbLink, textLink, citation }, at) => {
    bindCitation(citation, row);
    [thumbLink, textLink].forEach(link => {
      link.addEventListener('click', event => {
        if (!desktop.matches || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        opener = link;
        show(at);
        dialog.showModal();
      });
    });
  });
  scroller.querySelectorAll('[data-citation-action]').forEach(button => {
    bindCitation(button, button.closest('li'));
    button.hidden = false;
  });

  function syncOpeners() {
    if (!desktop.matches && dialog.open && index !== -1) dialog.close();
    certificates.forEach(({ thumbLink, textLink, citation }) => {
      citation.hidden = desktop.matches;
      [thumbLink, textLink].forEach(link => {
        if (desktop.matches) {
          link.setAttribute('aria-haspopup', 'dialog');
          link.setAttribute('aria-controls', dialog.id);
        } else {
          link.removeAttribute('aria-haspopup');
          link.removeAttribute('aria-controls');
        }
      });
    });
  }

  image.addEventListener('load', () => {
    image.width = image.naturalWidth;
    image.height = image.naturalHeight;
    zoom.disabled = false;
  });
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
    if (index === -1 || (zoomed && frame.contains(event.target))) return;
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
