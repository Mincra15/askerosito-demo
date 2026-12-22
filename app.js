/**
 * Askerosito — demo interactiva
 * Menú por datos, carrito, delivery y envío al panel del local.
 * Sin frameworks. Los datos son EJEMPLOS, no información verificada del negocio.
 */
(() => {
  'use strict';

  /* ------------------------------------------------------------------
     DATOS DE EJEMPLO — reemplazar por la carta real antes de publicar
     ------------------------------------------------------------------ */
  const CURRENCY = '$';
  const MENU = [
    {
      category: 'hamburguesas',
      items: [
        { id: 'toxica', name: 'Tóxica', emoji: '🥬', price: 9.5, desc: 'Doble carne, queso cheddar, salsa verde neón y lechuga crocante. La que engancha.', tag: 'Especial', tagType: 'toxic', toxic: true },
        { id: 'askerosito', name: 'Askerosito Doble', emoji: '🍔', price: 8.5, desc: 'Doble smash, doble queso, salsa de la casa y pepinillos.', tag: 'Favorita', tagType: 'hot' },
        { id: 'callejera', name: 'Callejera', emoji: '🌯', price: 7.5, desc: 'Carne, papas, queso, cebolla y nuestra salsa picante.' },
        { id: 'pollo', name: 'Pollo Crokante', emoji: '🍗', price: 7.9, desc: 'Pollo frito, coleslaw, queso y mayonesa de ajo.' }
      ]
    },
    {
      category: 'perros calientes',
      items: [
        { id: 'perro-clasico', name: 'Perro Clásico', emoji: '🌭', price: 5.5, desc: 'Salchicha, pan suave, kétchup, mostaza y cebolla.' },
        { id: 'perro-doble', name: 'Doble Queso', emoji: '🧀', price: 6.5, desc: 'Doble salchicha, doble cheddar y salsa de la casa.', tag: 'Popular', tagType: 'hot' },
        { id: 'perro-italiano', name: 'Italiano', emoji: '🍅', price: 6.2, desc: 'Salsa de tomate, queso, orégano y aceitunas.' }
      ]
    },
    {
      category: 'pepitos',
      items: [
        { id: 'pepito-askerosito', name: 'Pepito Askerosito', emoji: '🥖', price: 8.0, desc: 'Carne a la plancha, queso, tomate, lechuga y salsa especial.', tag: 'Favorito', tagType: 'hot' },
        { id: 'pepito-doble', name: 'Pepito Doble', emoji: '🥩', price: 9.2, desc: 'Doble carne, doble queso y vegetales frescos.' },
        { id: 'pepito-pollo', name: 'Pepito de Pollo', emoji: '🍖', price: 7.8, desc: 'Pollo a la plancha, queso y mayonesa de la casa.' }
      ]
    },
    {
      category: 'acompañamientos',
      items: [
        { id: 'papas', name: 'Papas Fritas', emoji: '🍟', price: 3.0, desc: 'Crocantes, con sal y especias.' },
        { id: 'papas-queso', name: 'Papas con Queso', emoji: '🧀', price: 4.2, desc: 'Papas bañadas en queso cremoso.', tag: 'Combo', tagType: 'hot' },
        { id: 'alitas', name: 'Alitas BBQ', emoji: '🍗', price: 5.8, desc: '6 unidades con salsa barbacoa.' }
      ]
    },
    {
      category: 'bebidas',
      items: [
        { id: 'gaseosa', name: 'Gaseosa', emoji: '🥤', price: 2.0, desc: 'Lata 330 ml. Según disponibilidad.' },
        { id: 'limonada', name: 'Limonada', emoji: '🍋', price: 2.5, desc: 'Natural, con hielo. Refrescante.' },
        { id: 'agua', name: 'Agua', emoji: '💧', price: 1.5, desc: 'Botella 500 ml.' }
      ]
    }
  ];

  const CATEGORY_LABELS = {
    hamburguesas: 'Hamburguesas',
    'perros calientes': 'Perros calientes',
    pepitos: 'Pepitos',
    acompañamientos: 'Acompañamientos',
    bebidas: 'Bebidas'
  };

  // El pedido se envía al servidor local y aparece en /panel en tiempo real.
  const API_ORDERS = '/api/pedidos';

  /* ---------------------------- Estado ---------------------------- */
  const cart = new Map(); // id -> { item, qty }
  let activeCategory = 'hamburguesas';
  let lastFocused = null;

  // Ubicación compartida (demo): punto actual o seguimiento en vivo.
  const locationState = {
    lat: null,
    lng: null,
    accuracy: null,
    updatedAt: null,
    mode: 'actual',
    watchId: null
  };

  /* ---------------------------- DOM ------------------------------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const menuGrid = $('#menuGrid');
  const categoryTabs = $('#categoryTabs');
  const modal = $('#cartModal');
  const cartItems = $('#cartItems');
  const cartCount = $('#cartCount');
  const cartSubtotal = $('#cartSubtotal');
  const cartTotal = $('#cartTotal');
  const cartEta = $('#cartEta');
  const etaValue = $('#etaValue');
  const etaBar = $('#etaBar');
  const etaHero = $('#etaHero');
  const sendNote = $('#sendNote');
  const useLocationBtn = $('#useLocation');
  const geoStatus = $('#geoStatus');
  const geoMapLink = $('#geoMapLink');

  const money = (n) => `${CURRENCY}${n.toFixed(2).replace(/\.00$/, '')}`;

  /* --------------------- Render de categorías --------------------- */
  function renderTabs() {
    categoryTabs.innerHTML = '';
    MENU.forEach((group, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tab' + (group.category === activeCategory ? ' is-active' : '');
      btn.textContent = CATEGORY_LABELS[group.category] || group.category;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(group.category === activeCategory));
      btn.dataset.category = group.category;
      btn.addEventListener('click', () => {
        activeCategory = group.category;
        renderTabs();
        renderMenu();
      });
      categoryTabs.appendChild(btn);
    });
  }

  /* ----------------------- Render del menú ------------------------ */
  function renderMenu() {
    const group = MENU.find((g) => g.category === activeCategory) || MENU[0];
    menuGrid.innerHTML = '';

    group.items.forEach((item) => {
      const card = document.createElement('article');
      card.className = 'product-card reveal' + (item.toxic ? ' is-toxic' : '');

      const tagHtml = item.tag
        ? `<span class="product-tag ${item.tagType === 'hot' ? 'is-hot' : ''} ${item.tagType === 'toxic' ? 'is-toxic-tag' : ''}">${item.tag}</span>`
        : '<span class="product-tag">Menú</span>';

      const nameHtml = item.toxic
        ? `<span class="toxic-title">Tóxica<span class="drip drip-1"></span><span class="drip drip-2"></span><span class="drip drip-3"></span></span>`
        : item.name;

      card.innerHTML = `
        <div class="product-top">
          ${tagHtml}
          <span class="product-emoji" aria-hidden="true">${item.emoji}</span>
        </div>
        <h3 class="product-name">${nameHtml}</h3>
        <p class="product-desc">${item.desc}</p>
        <div class="product-bottom">
          <span class="product-price">${money(item.price)}</span>
          <button class="add-btn" type="button" data-id="${item.id}" aria-label="Agregar ${item.name} al carrito">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
            Agregar
          </button>
        </div>
      `;
      menuGrid.appendChild(card);
    });

    observeReveals(menuGrid);
  }

  /* ---------------------------- Carrito --------------------------- */
  function findItem(id) {
    for (const group of MENU) {
      const found = group.items.find((i) => i.id === id);
      if (found) return found;
    }
    return null;
  }

  function addToCart(id) {
    const item = findItem(id);
    if (!item) return;
    const current = cart.get(id);
    if (current) current.qty += 1;
    else cart.set(id, { item, qty: 1 });
    renderCart();
    bumpCount();
  }

  function changeQty(id, delta) {
    const line = cart.get(id);
    if (!line) return;
    line.qty += delta;
    if (line.qty <= 0) cart.delete(id);
    renderCart();
  }

  function bumpCount() {
    cartCount.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1)' }],
      { duration: 260, easing: 'cubic-bezier(0.2, 1.25, 0.4, 1)' }
    );
  }

  function cartTotals() {
    let units = 0;
    let subtotal = 0;
    cart.forEach(({ item, qty }) => {
      units += qty;
      subtotal += item.price * qty;
    });
    return { units, subtotal };
  }

  function etaFor(units) {
    if (units === 0) return { label: '25–35 min', pct: 30 };
    if (units <= 3) return { label: '20–30 min', pct: 34 };
    if (units <= 7) return { label: '25–35 min', pct: 58 };
    return { label: '30–45 min', pct: 88 };
  }

  function renderCart() {
    const { units, subtotal } = cartTotals();
    const eta = etaFor(units);

    cartCount.textContent = String(units);
    cartSubtotal.textContent = money(subtotal);
    cartTotal.textContent = money(subtotal);
    cartEta.textContent = eta.label;
    etaValue.innerHTML = `${eta.label.split(' ')[0]} <span>${eta.label.split(' ')[1]}</span>`;
    etaBar.style.width = `${eta.pct}%`;
    etaHero.textContent = eta.label;

    if (cart.size === 0) {
      cartItems.innerHTML = `
        <div class="cart-empty">
          <strong>Tu carrito está vacío</strong>
          Agrega algo del menú para empezar.
        </div>`;
      return;
    }

    cartItems.innerHTML = '';
    cart.forEach(({ item, qty }, id) => {
      const line = document.createElement('div');
      line.className = 'cart-line';
      line.innerHTML = `
        <div>
          <p class="cart-line-name">${item.name}</p>
          <p class="cart-line-price">${money(item.price)} c/u · ${money(item.price * qty)}</p>
        </div>
        <div class="qty-control">
          <button class="qty-btn" type="button" data-action="dec" data-id="${id}" aria-label="Quitar uno de ${item.name}">−</button>
          <span class="qty-value" aria-live="polite">${qty}</span>
          <button class="qty-btn" type="button" data-action="inc" data-id="${id}" aria-label="Agregar uno de ${item.name}">+</button>
          <button class="remove-btn" type="button" data-action="remove" data-id="${id}" aria-label="Eliminar ${item.name}">Quitar</button>
        </div>`;
      cartItems.appendChild(line);
    });
  }

  /* ---------------------------- Modal ----------------------------- */
  function openCart() {
    lastFocused = document.activeElement;
    modal.hidden = false;
    document.body.classList.add('modal-open');
    clearSendNote();
    $('#closeCart').focus();
  }

  function closeCart() {
    stopWatching();
    modal.hidden = true;
    document.body.classList.remove('modal-open');
    if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
  }

  function clearSendNote() {
    sendNote.textContent = '';
    sendNote.className = 'send-note';
  }

  $('#cartTrigger').addEventListener('click', openCart);
  $('#heroCartBtn').addEventListener('click', openCart);
  $('#contactCartBtn').addEventListener('click', openCart);
  $('#closeCart').addEventListener('click', closeCart);

  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeCart();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) closeCart();
    if (e.key === 'Tab' && !modal.hidden) trapFocus(e);
  });

  function trapFocus(e) {
    const focusables = $$('button, input, a[href]', modal).filter((el) => !el.disabled && el.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  /* --------------------- Eventos delegados ------------------------ */
  menuGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('.add-btn');
    if (btn) addToCart(btn.dataset.id);
  });

  cartItems.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const { action, id } = btn.dataset;
    if (action === 'inc') changeQty(id, 1);
    if (action === 'dec') changeQty(id, -1);
    if (action === 'remove') { cart.delete(id); renderCart(); }
  });

  /* ----------------------- Validación form ------------------------ */
  const form = $('#deliveryForm');
  const addressInput = $('#fieldAddress');
  const requiredIds = ['fieldName', 'fieldPhone'];

  function hasLocation() {
    return locationState.lat !== null && locationState.lng !== null;
  }

  function validateForm() {
    let ok = true;
    requiredIds.forEach((id) => {
      const input = document.getElementById(id);
      const errorEl = $(`[data-error-for="${id}"]`);
      const value = input.value.trim();
      let error = '';

      if (!value) error = 'Este campo es obligatorio.';
      else if (id === 'fieldPhone' && value.replace(/\D/g, '').length < 7) error = 'Ingresa un teléfono válido.';

      input.classList.toggle('is-invalid', Boolean(error));
      input.setAttribute('aria-invalid', String(Boolean(error)));
      if (errorEl) errorEl.textContent = error;
      if (error) ok = false;
    });

    // La dirección puede ser escrita o sustituida por la ubicación compartida.
    const addressError = !addressInput.value.trim() && !hasLocation()
      ? 'Escribe la dirección o usa tu ubicación.'
      : '';
    addressInput.classList.toggle('is-invalid', Boolean(addressError));
    addressInput.setAttribute('aria-invalid', String(Boolean(addressError)));
    const addressErrorEl = $('[data-error-for="fieldAddress"]');
    if (addressErrorEl) addressErrorEl.textContent = addressError;
    if (addressError) ok = false;

    return ok;
  }

  requiredIds.concat('fieldAddress').forEach((id) => {
    const input = document.getElementById(id);
    input.addEventListener('input', () => {
      if (input.classList.contains('is-invalid')) validateForm();
    });
  });

  /* ------------------ Ubicación: actual / en vivo ------------------ */
  function mapsUrl() {
    return `https://www.google.com/maps?q=${locationState.lat},${locationState.lng}`;
  }

  function locationLabel() {
    return locationState.mode === 'live' ? 'en tiempo real (demo)' : 'actual';
  }

  function setGeoStatus(text, type) {
    geoStatus.textContent = text;
    geoStatus.className = 'geo-status' + (type ? ` is-${type}` : '');
  }

  function stopWatching() {
    if (locationState.watchId !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(locationState.watchId);
      locationState.watchId = null;
    }
  }

  function onPosition(position) {
    const { latitude, longitude, accuracy } = position.coords;
    locationState.lat = latitude;
    locationState.lng = longitude;
    locationState.accuracy = accuracy;
    locationState.updatedAt = new Date();

    if (!addressInput.value.trim()) {
      addressInput.value = `Ubicación ${locationLabel()} (${latitude.toFixed(5)}, ${longitude.toFixed(5)})`;
    }

    geoMapLink.href = mapsUrl();
    geoMapLink.hidden = false;

    const time = locationState.updatedAt.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const precision = Number.isFinite(accuracy) ? ` ±${Math.round(accuracy)} m` : '';
    setGeoStatus(
      locationState.mode === 'live'
        ? `Siguiendo tu punto en tiempo real (demo) · actualizado ${time}${precision}.`
        : `Punto actual listo · ${time}${precision}. Se incluirá el enlace al mapa.`,
      'ok'
    );
    addressInput.classList.remove('is-invalid');
    const addressErrorEl = $('[data-error-for="fieldAddress"]');
    if (addressErrorEl) addressErrorEl.textContent = '';
  }

  function onPositionError(error) {
    const messages = {
      1: 'Permiso denegado. Puedes escribir la dirección a mano.',
      2: 'No se pudo obtener tu ubicación. Escribe la dirección a mano.',
      3: 'Se agotó el tiempo buscando tu ubicación. Inténtalo otra vez.'
    };
    stopWatching();
    setGeoStatus(messages[error.code] || 'No se pudo obtener la ubicación.', 'error');
  }

  function shareLocation() {
    if (!navigator.geolocation) {
      setGeoStatus('Este navegador no permite geolocalización. Escribe la dirección a mano.', 'error');
      return;
    }

    stopWatching();
    locationState.mode = $('#deliveryForm input[name="locationMode"]:checked').value || 'actual';
    setGeoStatus('Obteniendo tu ubicación… revisa el permiso del navegador.');
    useLocationBtn.disabled = true;

    const options = { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 };
    const done = () => { useLocationBtn.disabled = false; };

    if (locationState.mode === 'live') {
      locationState.watchId = navigator.geolocation.watchPosition(
        (pos) => { onPosition(pos); done(); },
        (err) => { onPositionError(err); done(); },
        options
      );
    } else {
      navigator.geolocation.getCurrentPosition(
        (pos) => { onPosition(pos); done(); },
        (err) => { onPositionError(err); done(); },
        options
      );
    }
  }

  useLocationBtn.addEventListener('click', shareLocation);

  $$('input[name="locationMode"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      stopWatching();
      if (geoMapLink.hidden === false) {
        setGeoStatus('Modo cambiado. Pulsa “Usar mi ubicación” para actualizar el punto.');
      }
    });
  });

  /* ---------------------- Envío al panel del local ----------------- */
  function resetLocation() {
    stopWatching();
    locationState.lat = null;
    locationState.lng = null;
    locationState.accuracy = null;
    locationState.updatedAt = null;
    locationState.mode = 'actual';
    geoMapLink.hidden = true;
    geoMapLink.removeAttribute('href');
    setGeoStatus('Elige un modo y pulsa “Usar mi ubicación”. El mapa viaja con el pedido al local.');
  }

  const sendBtn = $('#sendOrder');
  sendBtn.addEventListener('click', async () => {
    clearSendNote();

    if (cart.size === 0) {
      showNote('Agrega al menos un producto antes de enviar.', 'error');
      return;
    }
    if (!validateForm()) {
      showNote('Revisa los campos marcados en rojo.', 'error');
      const firstInvalid = $('.is-invalid', form);
      if (firstInvalid) firstInvalid.focus();
      return;
    }

    const { units, subtotal } = cartTotals();
    const items = Array.from(cart.values()).map(({ item, qty }) => ({
      id: item.id,
      name: item.name,
      qty,
      unitPrice: item.price,
      subtotal: Number((item.price * qty).toFixed(2))
    }));

    const payload = {
      items,
      units,
      total: Number(subtotal.toFixed(2)),
      eta: etaFor(units).label,
      customer: {
        name: $('#fieldName').value.trim(),
        phone: $('#fieldPhone').value.trim(),
        address: $('#fieldAddress').value.trim(),
        reference: $('#fieldRef').value.trim()
      },
      location: hasLocation() ? {
        lat: locationState.lat,
        lng: locationState.lng,
        accuracy: locationState.accuracy,
        mode: locationState.mode,
        updatedAt: locationState.updatedAt.toISOString(),
        mapUrl: mapsUrl()
      } : null,
      demo: true
    };

    const originalLabel = sendBtn.innerHTML;
    sendBtn.disabled = true;
    sendBtn.textContent = 'Enviando…';

    try {
      const res = await fetch(API_ORDERS, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const order = await res.json();

      showNote(`Pedido #${order.number} enviado. El local ya lo tiene en su panel.`, 'ok');
      cart.clear();
      renderCart();
      form.reset();
      resetLocation();
    } catch (err) {
      showNote('No se pudo enviar. Inicia el servidor con “node server.js” y recarga la página.', 'error');
    } finally {
      sendBtn.disabled = false;
      sendBtn.innerHTML = originalLabel;
    }
  });

  function showNote(text, type) {
    sendNote.textContent = text;
    sendNote.className = `send-note is-${type}`;
  }

  /* ------------------------- Reveal ------------------------------- */
  function observeReveals(root = document) {
    const items = $$('.reveal:not(.is-visible)', root);
    if (!items.length) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
      items.forEach((el) => el.classList.add('is-visible'));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });
    items.forEach((el) => observer.observe(el));
  }

  /* -------------------------- Init -------------------------------- */
  renderTabs();
  renderMenu();
  renderCart();
  observeReveals();
})();
