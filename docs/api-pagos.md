# API de pagos (enviar y recibir)

Un envío va de un cliente a otro por su @usuario. Se hace en tres llamadas:
**preparar** (el servidor arma el envío y lo guarda), **firmar** con la passkey
en el dispositivo y **enviar** (el servidor lo manda a la red). Si la red
tarda, se pregunta por el envío hasta saber qué pasó.

La web y la app móvil usan las mismas rutas. La web manda la sesión en la
cookie; la app, en `Authorization: Bearer <access_token>`.

## Rutas

Todas responden JSON. Un error trae `{ "error": "<mensaje para mostrar>" }`;
ese texto ya está escrito para la persona y se muestra tal cual.

| Ruta | Sesión | Qué hace |
| --- | --- | --- |
| `GET /api/pagos/recientes` | cliente | Las últimas 8 personas a las que les enviaste |
| `GET /api/usuarios/buscar?prefijo=<texto>` | cliente | Hasta 5 sugerencias mientras se escribe |
| `GET /api/usuarios/buscar?handle=<usuario>` | cliente | Una persona por su @usuario exacto |
| `POST /api/pagos/preparar` | cliente activo | Prepara un envío |
| `POST /api/pagos/enviar` | cliente activo | Manda a la red el envío firmado |
| `GET /api/pagos/<id>` | cliente | Estado de un envío propio |
| `GET /api/pagos/<id>/recibo` | cliente | Recibo de un envío (lo ve quien envió y quien recibió) |
| `GET /api/admin/limite-diario` | admin | Límite de envío por persona cada 24 horas |
| `PUT /api/admin/limite-diario` | admin | Cambia ese límite (queda en la auditoría) |

"Cliente activo" quiere decir que la cuenta no está congelada. Una cuenta
congelada recibe `423` con `{ "error": "...", "codigo": "CUENTA_CONGELADA" }`:
puede ver y recibir, pero no enviar.

## 1. A quién

### Recientes

```http
GET /api/pagos/recientes
```

```json
{ "personas": [{ "handle": "luis_p", "nombre": "Luis Pérez", "ultimo": "2026-12-20T15:04:05Z" }] }
```

- Una vez por persona, la más reciente primero, solo envíos confirmados.
- No se guarda en caché (`private, no-store`).
- La consulta usa el índice `transfers_recientes` (migración `0028`).

### Sugerencias mientras se escribe

```http
GET /api/usuarios/buscar?prefijo=lu
```

```json
{ "sugerencias": [{ "handle": "luis_p", "nombre": "Luis Pérez" }] }
```

- Busca por el comienzo del @usuario: de 2 a 20 caracteres, `a-z`, `0-9` y `_`.
  Con menos de 2 o con otros caracteres responde `{ "sugerencias": [] }` sin
  consultar la base.
- No incluye la propia cuenta ni las del equipo.
- Tope: 60 por minuto por persona. En la app, espera unos 250 ms después de la
  última tecla antes de pedir.

### Persona exacta

```http
GET /api/usuarios/buscar?handle=luis_p
```

```json
{ "usuario": { "handle": "luis_p", "nombre": "Luis Pérez", "esTuyo": false } }
```

`404` si no existe. Si `esTuyo` es `true`, no dejes seguir.

## 2. Preparar

```http
POST /api/pagos/preparar
{ "handle": "luis_p", "monto": "10.50", "nota": "Almuerzo", "clave": "6f1c2d3e-…" }
```

- `monto` va como texto, en dólares, con punto o coma y hasta 2 decimales:
  `"10"`, `"10,5"` o `"10.50"`. Sin separador de miles.
- `nota` es opcional, hasta 140 caracteres. Le llega a quien recibe en el aviso.
- `clave` es un UUID que genera la app **una vez por envío**. Repetir el pedido
  con la misma clave (doble toque, se cortó internet) devuelve el mismo envío:
  nunca crea otro.

Responde:

```json
{
  "id": "1a2b3c4d-…",
  "estado": "pending",
  "hash": null,
  "passkey": { "desafio": "…", "credencialId": "…", "rpId": "primerpaso.app" },
  "vence": "2026-12-28T12:05:00Z",
  "para": { "handle": "luis_p", "nombre": "Luis Pérez" }
}
```

Si `estado` ya es `confirmed` o `failed`, el envío ya se resolvió (era un
reintento): muestra el resultado y no pidas la firma.

Errores comunes, todos con el mensaje listo:

| Estado | Cuándo |
| --- | --- |
| `400` | Monto mal escrito, enviarse a uno mismo, saldo que no alcanza |
| `404` | El @usuario no existe |
| `409` | Quien recibe todavía no puede recibir; pasa el límite de 24 horas; la clave ya se usó con otros datos |
| `423` | La cuenta está congelada |
| `429` | Demasiados intentos en un minuto |

### Límite de 24 horas

Cada persona puede enviar hasta `limite_diario_envio_usd` (por defecto
$ 1.000) en 24 horas móviles. Cuenta lo confirmado y lo que está en camino.
El mensaje dice cuánto le queda: _"Por seguridad puedes enviar hasta
$ 1.000,00 cada 24 horas. Hoy te quedan $ 100,00"_. Un reintento con la misma
clave no vuelve a contar.

## 3. Firmar y enviar

Con `passkey` se pide la firma en el dispositivo (WebAuthn `get` con
`challenge = desafio`, `rpId` y `allowCredentials = [credencialId]`). Luego:

```http
POST /api/pagos/enviar
{ "id": "1a2b3c4d-…", "asercion": { "authenticatorData": "…", "clientDataJSON": "…", "signature": "…" } }
```

Los tres campos van en base64url, tal como los entrega la passkey.

Responde `{ "id", "estado", "hash", "link" }`:

- `confirmed`: listo. Muestra el recibo.
- `pending`: la red todavía no respondió. Pregunta con `GET /api/pagos/<id>`
  cada 4 segundos y dile a la persona que **no lo repita**.
- `failed`: no salió. El dinero sigue en la cuenta.

Si la persona cancela la passkey, no llames a `enviar`: el dinero no se movió
y puede reintentar con la **misma** clave.

Dos llamadas a `enviar` a la vez con el mismo `id` dejan un solo envío
confirmado y un solo aviso (está probado en `lib/pagos/transferencias.test.ts`).

## 4. Recibo

```http
GET /api/pagos/1a2b3c4d-…/recibo
```

```json
{
  "recibo": {
    "id": "1a2b3c4d-…",
    "codigo": "PP-1A2B3C4D",
    "rol": "enviado",
    "estado": "confirmed",
    "stroops": "105000000",
    "costoStroops": "0",
    "nota": "Almuerzo",
    "fecha": "2026-12-28T12:00:06Z",
    "de": { "nombre": "Ana Rojas", "handle": "ana" },
    "para": { "nombre": "Luis Pérez", "handle": "luis_p" },
    "hash": "…",
    "link": "https://stellar.expert/explorer/testnet/tx/…"
  }
}
```

- Lo ve quien envió, siempre, y quien recibió, solo si se confirmó. A
  cualquier otra persona se le responde `404`, igual que si no existiera.
- Los montos van en stroops (7 decimales) como texto: `"105000000"` = $ 10,50.
- `codigo` sirve para dictarlo por teléfono o buscarlo en soporte.

## Recibir

No hace falta una ruta: el QR y el enlace llevan a la pantalla de enviar de
quien paga.

```
https://<web>/app/enviar?a=<usuario>&monto=<monto opcional>
```

- Si quien abre el enlace no tiene sesión, entra a `/ingresar?volver=…` y
  vuelve al mismo envío (`lib/sesion/volver.ts` solo acepta esta forma).
- En la app móvil, lee `a` y `monto` del enlace y salta al paso del monto.

Cuando un envío se confirma, quien recibe tiene un aviso `transfer_received`
con `{ transfer_id, de, handle, stroops, nota }`.
