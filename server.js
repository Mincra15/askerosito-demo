/**
 * Askerosito — servidor de demo sin dependencias.
 *
 * - Sirve la web pública del cliente (/) y el panel privado del local (/panel).
 * - El panel exige PIN y cookie de sesión HttpOnly; los clientes NO pueden verlo.
 * - API pública: POST /api/pedidos. API privada: GET/PATCH pedidos y /api/stream.
 *
 * Los pedidos se guardan en pedidos.json. Es una demo: para producción usar
 * una base de datos real, HTTPS y una solución de identidad adecuada.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const WRITABLE = process.env.VERCEL ? path.join('/tmp', 'askerosito-demo') : ROOT;
if (process.env.VERCEL) {
  try { fs.mkdirSync(WRITABLE, { recursive: true }); } catch (_) {}
}
const DATA_FILE = path.join(WRITABLE, 'pedidos.json');
const PIN_FILE = path.join(WRITABLE, 'panel-pin.txt');
const COOKIE_NAME = 'askerosito_panel';
const SESSION_MAX_AGE = 60 * 60 * 12; // 12 horas
const PORT = Number(process.env.PORT) || 4173;
const clients = new Set();
const sessions = new Set();
const PANEL_FILES = new Set(['/panel', '/panel/', '/panel.html', '/panel.css', '/panel.js']);
const STATUSES = ['pendiente', 'en_preparacion', 'listo', 'entregado', 'cancelado'];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

let pedidos = [];
try {
  const saved = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  if (Array.isArray(saved)) pedidos = saved;
} catch (_) {
  // Primer arranque: aún no hay pedidos guardados.
}

/* -------------------------- Utilidades --------------------------- */
function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(data));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error('Cuerpo demasiado grande'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}'));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function persist() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(pedidos, null, 2), 'utf8');
}

function broadcast() {
  const payload = `event: pedidos\ndata: ${JSON.stringify(pedidos)}\n\n`;
  for (const res of clients) {
    try { res.write(payload); } catch (_) { clients.delete(res); }
  }
}

function nextNumber() {
  const year = new Date().getFullYear();
  const last = pedidos.reduce((max, order) => {
    const tail = Number(String(order.number || '').split('-').pop());
    return Number.isFinite(tail) ? Math.max(max, tail) : max;
  }, 0);
  return `${year}-${String(last + 1).padStart(3, '0')}`;
}

const clean = (value, max = 120) => String(value == null ? '' : value).trim().slice(0, max);

/* ------------------ Acceso exclusivo del establecimiento ------------------ */
function getPanelPin() {
  const configured = process.env.PANEL_PIN ? String(process.env.PANEL_PIN).trim() : '';
  if (configured) return configured;

  try {
    const saved = fs.readFileSync(PIN_FILE, 'utf8').trim();
    if (/^\d{4,12}$/.test(saved)) return saved;
  } catch (_) {
    // Todavía no existe el archivo del PIN.
  }

  const generated = String(100000 + (crypto.randomBytes(4).readUInt32BE(0) % 900000));
  fs.writeFileSync(PIN_FILE, `${generated}\n`, 'utf8');
  try { fs.chmodSync(PIN_FILE, 0o600); } catch (_) { /* Windows no siempre lo soporta. */ }
  return generated;
}

const panelPin = getPanelPin();

function parseCookies(req) {
  return String(req.headers.cookie || '').split(';').reduce((acc, part) => {
    const index = part.indexOf('=');
    if (index === -1) return acc;
    const key = part.slice(0, index).trim();
    const raw = part.slice(index + 1).trim();
    if (!key) return acc;
    try { acc[key] = decodeURIComponent(raw); } catch (_) { acc[key] = raw; }
    return acc;
  }, {});
}

function isAuthenticated(req) {
  const token = parseCookies(req)[COOKIE_NAME];
  return Boolean(token && sessions.has(token));
}

function secureFlag(req) {
  return req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
}

function setSessionCookie(res, token, req) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE}${secureFlag(req)}`);
}

function clearSessionCookie(res, req) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag(req)}`);
}

function redirectToLogin(res, next) {
  res.writeHead(302, {
    Location: `/login?next=${encodeURIComponent(next || '/panel')}`,
    'Cache-Control': 'no-store'
  });
  res.end();
}

function normalizeOrder(body) {
  if (!body || !Array.isArray(body.items) || body.items.length === 0) {
    return { error: 'El pedido debe tener al menos un producto.' };
  }

  const items = body.items.slice(0, 60).map((item) => {
    const qty = Math.min(99, Math.max(1, Math.floor(Number(item.qty))));
    const unitPrice = Math.max(0, Number(item.unitPrice));
    return {
      id: clean(item.id, 40),
      name: clean(item.name, 80),
      qty: Number.isFinite(qty) ? qty : 1,
      unitPrice: Number.isFinite(unitPrice) ? unitPrice : 0,
      subtotal: Number(((Number.isFinite(qty) ? qty : 1) * (Number.isFinite(unitPrice) ? unitPrice : 0)).toFixed(2))
    };
  }).filter((item) => item.name);

  if (!items.length) return { error: 'Los productos no son válidos.' };

  const customer = body.customer || {};
  const name = clean(customer.name, 80);
  const phone = clean(customer.phone, 40);
  if (!name || !phone) return { error: 'Nombre y teléfono son obligatorios.' };

  const address = clean(customer.address, 160);
  let location = null;
  const loc = body.location;
  if (loc && Number.isFinite(Number(loc.lat)) && Number.isFinite(Number(loc.lng))) {
    location = {
      lat: Number(loc.lat),
      lng: Number(loc.lng),
      accuracy: Number.isFinite(Number(loc.accuracy)) ? Number(loc.accuracy) : null,
      mode: loc.mode === 'live' ? 'live' : 'actual',
      updatedAt: clean(loc.updatedAt, 40),
      mapUrl: `https://www.google.com/maps?q=${Number(loc.lat)},${Number(loc.lng)}`
    };
  }
  if (!address && !location) return { error: 'Falta dirección o ubicación.' };

  const units = items.reduce((sum, item) => sum + item.qty, 0);
  const total = Number(items.reduce((sum, item) => sum + item.subtotal, 0).toFixed(2));

  return {
    order: {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      number: nextNumber(),
      createdAt: new Date().toISOString(),
      status: 'pendiente',
      items,
      units,
      total,
      eta: clean(body.eta, 40) || '25–35 min',
      customer: {
        name,
        phone,
        address,
        reference: clean(customer.reference, 160)
      },
      location,
      demo: true
    }
  };
}

/* --------------------------- Servidor ---------------------------- */
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);

  try {
    /* --- Sesión del panel --- */
    if (pathname === '/api/session' && req.method === 'GET') {
      return sendJson(res, 200, { authenticated: isAuthenticated(req) });
    }

    if (pathname === '/api/login' && req.method === 'POST') {
      const body = await readJson(req);
      const pin = clean(body.pin, 32);
      if (!pin || pin !== panelPin) return sendJson(res, 401, { error: 'PIN incorrecto.' });

      const token = crypto.randomBytes(24).toString('hex');
      sessions.add(token);
      setSessionCookie(res, token, req);
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/logout' && req.method === 'POST') {
      const token = parseCookies(req)[COOKIE_NAME];
      if (token) sessions.delete(token);
      clearSessionCookie(res, req);
      return sendJson(res, 200, { ok: true });
    }

    /* --- API --- */
    if (pathname === '/api/pedidos' && req.method === 'GET') {
      if (!isAuthenticated(req)) return sendJson(res, 401, { error: 'Acceso restringido.' });
      return sendJson(res, 200, pedidos);
    }

    if (pathname === '/api/pedidos' && req.method === 'POST') {
      const body = await readJson(req);
      const result = normalizeOrder(body);
      if (result.error) return sendJson(res, 400, { error: result.error });

      pedidos.unshift(result.order);
      if (pedidos.length > 500) pedidos = pedidos.slice(0, 500);
      persist();
      broadcast();
      return sendJson(res, 201, result.order);
    }

    const patchMatch = pathname.match(/^\/api\/pedidos\/([^/]+)$/);
    if (patchMatch && req.method === 'PATCH') {
      if (!isAuthenticated(req)) return sendJson(res, 401, { error: 'Acceso restringido.' });
      const id = patchMatch[1];
      const body = await readJson(req);
      const order = pedidos.find((item) => item.id === id);
      if (!order) return sendJson(res, 404, { error: 'Pedido no encontrado.' });
      if (!STATUSES.includes(body.estado)) return sendJson(res, 400, { error: 'Estado no válido.' });

      order.status = body.estado;
      order.updatedAt = new Date().toISOString();
      persist();
      broadcast();
      return sendJson(res, 200, order);
    }

    if (pathname === '/api/stream' && req.method === 'GET') {
      if (!isAuthenticated(req)) return sendJson(res, 401, { error: 'Acceso restringido.' });
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      res.write(': conectado\n\n');
      res.write(`event: pedidos\ndata: ${JSON.stringify(pedidos)}\n\n`);
      clients.add(res);

      const heartbeat = setInterval(() => {
        try { res.write(': ping\n\n'); } catch (_) { clearInterval(heartbeat); }
      }, 25000);

      req.on('close', () => {
        clearInterval(heartbeat);
        clients.delete(res);
      });
      return;
    }

    if (pathname.startsWith('/api/')) {
      return sendJson(res, 404, { error: 'Ruta no encontrada.' });
    }

    /* --- Archivos estáticos --- */
    if (PANEL_FILES.has(pathname) && !isAuthenticated(req)) {
      return redirectToLogin(res, pathname);
    }

    let file = pathname === '/' ? '/index.html' : pathname;
    if (file === '/panel' || file === '/panel/') file = '/panel.html';
    if (file === '/login' || file === '/login/') file = '/login.html';
    if (file === '/pedidos.json' || file === `/${path.basename(PIN_FILE)}`) {
      return sendJson(res, 403, { error: 'No disponible.' });
    }

    const fullPath = path.join(ROOT, file);
    if (!fullPath.startsWith(ROOT + path.sep)) {
      res.writeHead(403);
      return res.end('Acceso denegado');
    }

    fs.readFile(fullPath, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('No encontrado');
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(fullPath)] || 'application/octet-stream',
        'Cache-Control': 'no-cache'
      });
      res.end(data);
    });
  } catch (err) {
    if (!res.headersSent) sendJson(res, 500, { error: 'Error interno del servidor.' });
    else res.end();
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`Askerosito demo en http://localhost:${PORT}`);
    console.log(`Panel privado en http://localhost:${PORT}/panel`);
    console.log(`PIN del panel: ${panelPin}`);
    console.log(`PIN guardado en ${PIN_FILE} (o define PANEL_PIN antes de arrancar)`);
    console.log(`Pedidos guardados: ${pedidos.length}`);
  });
}

module.exports = server;
