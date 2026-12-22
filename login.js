/**
 * Acceso privado del panel. Envía el PIN al servidor; la sesión queda en una
 * cookie HttpOnly que el JavaScript del cliente no puede leer.
 */
(() => {
  'use strict';

  const form = document.querySelector('#loginForm');
  const input = document.querySelector('#pinInput');
  const errorEl = document.querySelector('#loginError');
  const card = document.querySelector('#loginCard');
  const button = form.querySelector('button[type="submit"]');

  const requested = new URLSearchParams(window.location.search).get('next') || '/panel';
  const next = requested.startsWith('/panel') && !requested.startsWith('//') ? requested : '/panel';

  function showError(message) {
    errorEl.textContent = message;
    input.classList.add('is-invalid');
    input.setAttribute('aria-invalid', 'true');
  }

  function clearError() {
    errorEl.textContent = '';
    input.classList.remove('is-invalid');
    input.removeAttribute('aria-invalid');
  }

  input.addEventListener('input', clearError);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearError();

    const pin = input.value.trim();
    if (!pin) {
      showError('Ingresa el PIN del panel.');
      input.focus();
      return;
    }

    card.classList.add('is-loading');
    button.disabled = true;

    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'No se pudo iniciar sesión.');
      }
      window.location.href = next;
    } catch (err) {
      showError(err.message || 'PIN incorrecto.');
      input.select();
      input.focus();
      card.classList.remove('is-loading');
      button.disabled = false;
    }
  });
})();
