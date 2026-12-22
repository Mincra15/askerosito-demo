/**
 * Panel del local — recibe pedidos por SSE y permite organizarlos por estado.
 * Sin frameworks. Los productos/precios siguen siendo datos de demo.
 */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const ordersEl = $('#orders');
  const filtersEl = $('#panelFilters');
  const countEl = $('#panelCount');
  const lastEventEl = $('#lastEvent');
  const livePill = $('#livePill');
  const liveText = $('#liveText');
  const soundToggle = $('#soundToggle');

  const statusMeta = {
    pendiente: 'Pendiente',
    en_preparacion: 'En preparación',
    listo: 'Listo',
    entregado: 'Entregado',
    cancelado: 'Cancelado'
  };

  const statusOrder = ['pendiente', 'en_preparacion', 'listo', 'entregado', 'cancelado'];

  let orders = [];
  let filter = 'todos';
  let knownIds = new Set();
  let highlightIds = new Set();
  let initialized = false;
  let soundOn = true;
  let source = null;
  let pollTimer = null;
  let polling = false;

  const money = (n) => `$${Number(n || 0).toFixed(2).replace(/\.00$/, '')}`;

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[char]);
  }

  function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString('es', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
  }

  function setConnection(online, text) {
    livePill.classList.toggle('is-off', !online);
    liveText.textContent = text;
  }

  function notify(text, isError = false) {
    lastEventEl.textContent = text;
    lastEventEl.classList.toggle('is-error', isError);
    lastEventEl.style.animation = 'none';
    void lastEventEl.offsetWidth;
    lastEventEl.style.animation = '';
  }

  function playBeep() {
    if (!soundOn) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      const ctx = new AudioContextClass();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1180, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.3);

      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.32);
      osc.onended = () => ctx.close();
    } catch (_) {
      // El navegador puede bloquear el audio hasta que haya interacción.
    }
  }

  function renderStats() {
    const active = orders.filter((order) => order.status !== 'cancelado');
    $('#statPendientes').textContent = active.filter((o) => o.status === 'pendiente').length;
    $('#statPreparacion').textContent = active.filter((o) => o.status === 'en_preparacion').length;
    $('#statListos').textContent = active.filter((o) => o.status === 'listo').length;
    $('#statTotal').textContent = money(active.reduce((sum, o) => sum + Number(o.total || 0), 0));
  }

  function orderCard(order) {
    const customer = order.customer || {};
    const location = order.location;
    const items = Array.isArray(order.items) ? order.items : [];
    const statusLabel = statusMeta[order.status] || order.status;
    const highlight = highlightIds.has(order.id) ? ' is-new' : '';

    const mapLink = location && location.mapUrl
      ? `<a class="order-map" href="${escapeHtml(location.mapUrl)}" target="_blank" rel="noopener noreferrer">🗺️ Ver punto ${location.mode === 'live' ? 'en vivo' : 'actual'}${Number.isFinite(location.accuracy) ? ` · ±${Math.round(location.accuracy)} m` : ''} ↗</a>`
      : '';

    const buttons = statusOrder.map((estado) => `
      <button class="status-btn${order.status === estado ? ' is-active' : ''}" type="button"
        data-estado="${estado}" aria-pressed="${order.status === estado}">
        ${escapeHtml(statusMeta[estado])}
      </button>`).join('');

    return `
      <article class="order-card${highlight}" data-id="${escapeHtml(order.id)}">
        <div class="order-head">
          <div>
            <p class="order-title">#${escapeHtml(order.number || '—')}</p>
            <p class="order-time">
              ${escapeHtml(formatDate(order.createdAt))} · ${Number(order.units || 0)} prod.
              <span class="order-status status-${escapeHtml(order.status)}">${escapeHtml(statusLabel)}</span>
            </p>
          </div>
          <div>
            <p class="order-total">${money(order.total)}</p>
            <p class="order-eta">ETA ${escapeHtml(order.eta || '—')}</p>
          </div>
        </div>

        <div class="status-actions" role="group" aria-label="Cambiar estado del pedido #${escapeHtml(order.number || '')}">
          ${buttons}
        </div>

        <div class="order-items">
          ${items.map((item) => `
            <div class="order-item">
              <strong>${Number(item.qty || 0)} × ${escapeHtml(item.name)}</strong>
              <span>${money(item.subtotal)}</span>
            </div>`).join('')}
        </div>

        <div class="order-customer">
          <span><strong>${escapeHtml(customer.name)}</strong> · ${escapeHtml(customer.phone)}</span>
          ${customer.address ? `<span>📍 ${escapeHtml(customer.address)}</span>` : ''}
          ${customer.reference ? `<span>Referencia: ${escapeHtml(customer.reference)}</span>` : ''}
          ${mapLink}
        </div>

        ${order.demo ? '<p class="order-note">Pedido de demostración · datos y precios de ejemplo.</p>' : ''}
      </article>`;
  }

  function renderOrders() {
    const filtered = filter === 'todos' ? orders : orders.filter((order) => order.status === filter);
    countEl.textContent = String(filtered.length);

    if (!filtered.length) {
      ordersEl.innerHTML = `
        <div class="empty-state">
          <strong>Sin pedidos por aquí</strong>
          Cuando un cliente envíe un pedido, aparecerá en esta pantalla al instante.
        </div>`;
      return;
    }

    ordersEl.innerHTML = filtered.map(orderCard).join('');
  }

  function render() {
    renderStats();
    renderOrders();
  }

  function handleOrders(incoming) {
    if (!Array.isArray(incoming)) return;

    const fresh = initialized ? incoming.filter((order) => !knownIds.has(order.id)) : [];
    incoming.forEach((order) => knownIds.add(order.id));
    initialized = true;
    orders = incoming;

    if (fresh.length) {
      highlightIds = new Set(fresh.map((order) => order.id));
      const first = fresh[0];
      notify(`🔔 ${fresh.length} ${fresh.length === 1 ? 'pedido nuevo' : 'pedidos nuevos'} · #${escapeHtml(first.number || '—')} · ${money(first.total)}`);
      playBeep();
      window.setTimeout(() => {
        highlightIds.clear();
        renderOrders();
      }, 9000);
    }

    render();
  }

  /**
   * Respaldo cuando el proxy/túnel buffers el SSE: consulta la API cada 4s.
   * knownIds evita avisos duplicados si luego llega el evento por SSE.
   */
  async function refreshFromApi() {
    if (polling) return;
    polling = true;
    try {
      const res = await fetch('/api/pedidos', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.href = '/login?next=/panel';
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      handleOrders(await res.json());
    } catch (err) {
      console.error('No se pudo actualizar la lista de pedidos:', err);
    } finally {
      polling = false;
    }
  }

  function startPolling() {
    if (pollTimer) return;
    refreshFromApi();
    pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') refreshFromApi();
    }, 4000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') refreshFromApi();
    });
  }

  function connect() {
    if (!('EventSource' in window)) {
      setConnection(false, 'Actualizando cada 4 s');
      startPolling();
      return;
    }

    source = new EventSource('/api/stream');
    source.onopen = () => setConnection(true, 'En vivo');
    source.onerror = async () => {
      setConnection(false, 'Reconectando…');
      try {
        const res = await fetch('/api/session');
        const session = await res.json().catch(() => ({}));
        if (!session.authenticated) window.location.href = '/login?next=/panel';
      } catch (_) {
        // Si es solo un corte de red, EventSource seguirá reintentando.
      }
    };
    source.addEventListener('pedidos', (event) => {
      try {
        handleOrders(JSON.parse(event.data));
      } catch (err) {
        console.error('No se pudo leer el evento de pedidos:', err);
      }
    });
  }

  filtersEl.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-filter]');
    if (!btn) return;
    filter = btn.dataset.filter;
    $$('button[data-filter]', filtersEl).forEach((el) => {
      el.classList.toggle('is-active', el === btn);
      el.setAttribute('aria-pressed', String(el === btn));
    });
    renderOrders();
  });

  ordersEl.addEventListener('click', async (event) => {
    const btn = event.target.closest('button[data-estado]');
    if (!btn) return;

    const card = btn.closest('.order-card');
    const id = card && card.dataset.id;
    const estado = btn.dataset.estado;
    if (!id || !estado) return;

    btn.disabled = true;
    try {
      const res = await fetch(`/api/pedidos/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ estado })
      });
      if (res.status === 401) {
        window.location.href = '/login?next=/panel';
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const updated = await res.json();
      const index = orders.findIndex((order) => order.id === id);
      if (index >= 0) orders[index] = updated;
      notify(`Pedido #${updated.number} → ${statusMeta[updated.status] || updated.status}`);
      render();
    } catch (err) {
      notify('No se pudo actualizar el estado. Inténtalo de nuevo.', true);
      btn.disabled = false;
    }
  });

  soundToggle.addEventListener('click', () => {
    soundOn = !soundOn;
    soundToggle.setAttribute('aria-pressed', String(soundOn));
    soundToggle.textContent = soundOn ? '🔔' : '🔕';
    soundToggle.title = soundOn ? 'Silenciar aviso de nuevo pedido' : 'Activar aviso de nuevo pedido';
  });

  const logoutBtn = document.querySelector('#logoutBtn');
  logoutBtn.addEventListener('click', async () => {
    try {
      await fetch('/api/logout', { method: 'POST' });
    } finally {
      window.location.href = '/login';
    }
  });

  window.addEventListener('beforeunload', () => {
    if (source) source.close();
    if (pollTimer) window.clearInterval(pollTimer);
  });

  setConnection(false, 'Conectando…');
  connect();
  startPolling();
})();
