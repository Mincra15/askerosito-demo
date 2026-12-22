# Askerosito — demo de pedidos al panel del local

Web de **demostración** para comida callejera. El cliente arma el pedido y lo envía a un panel **privado** que el establecimiento ve en su computadora o celular. **No usa WhatsApp** para enviar el pedido.

> Productos, precios, colores y tiempos son **ejemplos**, no datos verificados del negocio.

## Cómo arrancar

Requiere Node.js (sin instalar dependencias).

```bash
cd "C:\Users\jerem\askerosito-demo"
node server.js
# o: npm start
```

Al arrancar se genera un PIN y se muestra en la terminal:

```text
PIN del panel: 123456
PIN guardado en ...\panel-pin.txt
```

Abre:

- Cliente (público): http://localhost:4173/
- Acceso del local: http://localhost:4173/panel → pide el PIN.

El enlace al panel **no aparece** en la web del cliente. Si un cliente escribe `/panel`, es redirigido a `/login`. El PIN también se puede fijar antes de arrancar:

```bash
set PANEL_PIN=123456
node server.js
```

En PowerShell: `$env:PANEL_PIN="123456"; node server.js`.

## Acceso exclusivo del establecimiento

- `/panel`, `/panel.html`, `/panel.css` y `/panel.js` exigen sesión.
- `GET /api/pedidos`, `PATCH /api/pedidos/:id` y `GET /api/stream` exigen sesión.
- `POST /api/pedidos` sigue siendo público: es lo que usa el cliente para pedir.
- La sesión se guarda en una cookie `HttpOnly`, `SameSite=Lax` con duración de 12 h. JavaScript no puede leerla.
- Botón **Salir** en el panel para cerrar la sesión.
- Es protección de demo. Para un local real, añadir HTTPS, usuarios nominales y un gestor de contraseñas/identidad.

Para probarlo bien, abre **dos ventanas o dispositivos**: una con la web del cliente y otra con el panel. Al enviar un pedido, aparece en el panel al instante. Si el celular del local está en la misma Wi-Fi, usa la IP de la computadora, por ejemplo `http://192.168.1.20:4173/panel`.

## Flujo

1. El cliente elige categoría y agrega productos.
2. Ajusta cantidades en el carrito.
3. Escribe nombre, teléfono y dirección, o usa **punto actual / en tiempo real**.
4. Pulsa **Enviar pedido al local**.
5. El pedido llega al panel por **SSE** (Server-Sent Events), con aviso sonoro opcional.
6. El local cambia el estado: pendiente → en preparación → listo → entregado (o cancelado).

## Qué incluye

- Menú por categorías: hamburguesas, perros calientes, pepitos, acompañamientos y bebidas.
- Efecto CSS de baba verde neón goteando desde el título **Tóxica**.
- Carrito con cantidades editables, subtotal, total y ETA de ejemplo.
- Formulario de delivery con dirección escrita o geolocalización; el enlace al mapa viaja con el pedido.
- Acceso con PIN y sesión para el panel.
- Panel responsive con lista de pedidos, filtros por estado, contadores, total del día y cambio de estado.
- Actualización por SSE con respaldo de consulta cada 4 s: si un túnel/proxy buffers el SSE, el panel sigue recibiendo pedidos.
- Persistencia local en `pedidos.json`.
- Servidor Node sin dependencias.
- Accesibilidad básica: foco visible, `aria-pressed`, `aria-live` y `prefers-reduced-motion`.

## API de la demo

| Método | Ruta | Acceso | Uso |
| --- | --- | --- | --- |
| `POST` | `/api/pedidos` | público | Crear pedido |
| `GET` | `/api/session` | público | Consultar si hay sesión |
| `POST` | `/api/login` | público | Verificar PIN y crear sesión |
| `POST` | `/api/logout` | público | Cerrar sesión |
| `GET` | `/api/pedidos` | privado | Listar pedidos guardados |
| `PATCH` | `/api/pedidos/:id` | privado | Cambiar `estado` |
| `GET` | `/api/stream` | privado | SSE con actualizaciones en tiempo real |

## Puntos de configuración para producción

1. `app.js`: reemplazar `MENU`, `CURRENCY` y `etaFor()` por la carta y política reales.
2. `server.js`: sustituir `pedidos.json` por una base de datos.
3. Servir por **HTTPS**; la cookie se marca `Secure` automáticamente detrás de HTTPS/proxy.
4. Reemplazar el PIN único por cuentas, roles y bloqueo tras intentos fallidos.
5. Cambiar el puerto con `PORT=xxxx node server.js` si hace falta.
6. Si se quiere un aviso fuera de la pestaña, añadir notificaciones del navegador o un bot; el panel ya avisa con sonido mientras esté abierto.

## Ubicación

- `getCurrentPosition()` para **punto actual** y `watchPosition()` para **en tiempo real** (demo).
- El seguimiento se detiene al cerrar el carrito, cambiar de modo o enviar el pedido.
- La geolocalización requiere `https` o `localhost`; con `file://` muchos navegadores la bloquean. Por eso hay que usar el servidor.
- Un seguimiento real compartido tipo WhatsApp requiere backend y permiso explícito del usuario; aquí se envía la última coordenada y su enlace de Google Maps.

## Investigación previa

Se intentó verificar información pública real del restaurante sin éxito: el buscador integrado requiere créditos, DuckDuckGo mostró anti-bots, Bing devolvió resultados irrelevantes y el perfil de Instagram `askerosito` aparece sin datos útiles de carta. Por eso todo el contenido visible está marcado como demo.
