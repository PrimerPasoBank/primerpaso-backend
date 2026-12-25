# API de cobros

Un cliente crea un cobro, comparte su enlace o su QR, y otro cliente lo paga.
El pago es un envío como cualquier otro: se firma igual y aparece en los
movimientos de los dos. La base cierra el cobro cuando se confirma el primer
envío que lo paga (migración `0015`).

El enlace para compartir es `https://<web>/pagar/<codigo>`. El código tiene 10
letras y números y no lleva datos de la persona.

## Rutas

Todas responden JSON. Un error trae `{ "error": "<mensaje para mostrar>" }`.

| Ruta | Sesión | Qué hace |
| --- | --- | --- |
| `POST /api/cobros` | cliente | Crea un cobro |
| `GET /api/cobros` | cliente | Los cobros propios, del más nuevo al más viejo (hasta 50) |
| `GET /api/cobros/<codigo>` | no hace falta | Un cobro, para mostrarlo antes de pagar |
| `POST /api/cobros/<codigo>/preparar` | cliente | Prepara el envío que lo paga |
| `POST /api/cobros/<codigo>/cancelar` | cliente | Cancela un cobro propio abierto |

### Crear

```json
POST /api/cobros
{ "concepto": "Almuerzo del viernes", "monto": "25.50", "dias": 7 }
```

- `monto` es opcional. Sin él, quien paga elige cuánto (una vaquita, una propina).
- `dias`, de 1 a 30, es cuánto dura abierto. Si falta, 7.
- Una persona puede tener hasta 20 cobros abiertos a la vez.

Responde `201` con `{ "cobro": Cobro }`.

### Cobro

```json
{
  "codigo": "Hx7kPq2mZr",
  "concepto": "Almuerzo del viernes",
  "stroops": "255000000",
  "estado": "abierto",
  "vence": "2026-12-31T12:00:00.000Z",
  "cobrador": { "nombre": "Ana Rojas", "handle": "ana" }
}
```

- `stroops` es el monto en la unidad mínima del USDC (7 decimales), como texto.
  `null` si lo elige quien paga.
- `estado`: `abierto`, `pagado`, `cancelado` o `vencido`. "Vencido" no se
  guarda: se calcula con la fecha.
- En `GET /api/cobros` cada cobro trae además `creado`, `pagadoEn` y
  `pagadoPor` (`{ nombre, handle }` de quien pagó, o `null`).

### Pagar

1. `POST /api/cobros/<codigo>/preparar` con `{ "clave": "<uuid>", "monto": "10" }`.
   - `clave` es un UUID que genera la app para este pago. Si se repite el
     pedido con la misma clave, devuelve el mismo envío: un doble toque no
     paga dos veces.
   - `monto` solo cuenta si el cobro no fija uno.
   - La respuesta es la misma que la de `POST /api/pagos/preparar`: el envío
     y, con cuenta de passkey, `passkey: { desafio, credencialId, rpId }`.
2. Firmar con la passkey y confirmar con `POST /api/pagos/enviar`, igual que un
   envío.
3. `GET /api/pagos/<id>` dice si se confirmó. Al confirmarse, el cobro pasa a
   `pagado`.

No se puede pagar un cobro propio, pagado, cancelado o vencido: la respuesta
es `409` con el motivo.

Si dos personas pagan el mismo cobro a la vez, el primero que se confirma lo
cierra. El segundo pago igual llega a quien cobra; se ve en sus movimientos.

## Avisos en vivo

`payment_requests` está en Supabase Realtime: quien cobra puede escuchar sus
cobros (RLS solo le deja ver los suyos) y mostrar "pagado" en cuanto pasa.
