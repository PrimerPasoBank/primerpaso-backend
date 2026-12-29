# API de movimientos

El historial de la cuenta: lista con filtros y búsqueda, detalle, resumen del
mes y exportación a CSV. Todas las rutas son de cliente: piden sesión (cookie
en la web, `Authorization: Bearer` en la app) y responden `401` sin ella.
Los montos viajan en **stroops como texto** (1 USD = 10.000.000) y con signo:
negativo es dinero que salió.

## Tipos de movimiento

Cada movimiento trae `tipo`, para elegir el ícono y el texto alternativo:

| `tipo` | Qué fue |
| --- | --- |
| `envio_enviado` / `envio_recibido` | Envío entre personas de PrimerPaso (el título es el nombre de la otra persona) |
| `credito_recibido` | El dinero del préstamo |
| `cuota_pagada` | Pago de una cuota |
| `garantia_bloqueada` / `garantia_devuelta` | Garantía del crédito |
| `dinero_de_prueba` | USDC de prueba (solo testnet) |
| `externo_recibido` / `externo_enviado` | Desde o hacia una cuenta fuera de PrimerPaso |

## `GET /api/movimientos`

Una página, del más nuevo al más antiguo.

| Parámetro | Valores | |
| --- | --- | --- |
| `antesDe` | id del último movimiento que se ve | Cursor de la página siguiente |
| `filtro` | `todos` (por defecto), `entradas`, `salidas`, `credito` | `credito` = préstamo, cuotas y garantía |
| `q` | hasta 40 letras | Busca en el nombre de la otra persona, la nota y la cuenta. Si es un monto (`10`, `10,50`), también ese monto exacto |
| `mes` | `2026-12` | Solo ese mes, en hora de La Paz |

Los filtros se repiten en cada página (`?antesDe=…&filtro=…`).

```json
{
  "movimientos": [
    { "id": "0000123456789012345-0000000001", "tipo": "envio_enviado", "titulo": "Ana Rojas", "nota": "pasaje",
      "stroops": "-105000000", "fecha": "2026-12-28T15:00:00Z", "link": "https://stellar.expert/…" }
  ],
  "hayMas": true
}
```

`400` si un parámetro no es válido (el cuerpo trae `error` con el motivo).
La cabecera `Server-Timing` muestra `busqueda` cuando hay filtros y `base`
cuando no.

## `GET /api/movimientos/{id}`

El detalle de un movimiento propio. Suma a lo de la lista:

```json
{
  "movimiento": {
    "…": "lo mismo que en la lista",
    "codigo": "PP-1A2B3C4D",
    "contraparte": { "nombre": "Ana Rojas", "handle": "ana" },
    "envioId": "uuid del envío o null",
    "hash": "hash de la transacción"
  }
}
```

- `codigo`: el del recibo si fue un envío; si no, el de la transacción. Es el
  que se dicta a soporte.
- `contraparte`: `{ nombre, handle }` si es alguien de PrimerPaso,
  `{ cuenta: "GABCDE…UVWXYZ" }` si es de afuera, `null` para dinero de prueba.
- Con `envioId` se puede pedir el recibo: `GET /api/pagos/{envioId}/recibo`.

Un movimiento de otra persona, uno que no existe o un id con otro formato dan
el mismo `404`.

## `GET /api/movimientos/resumen?mes=2026-12`

Sin `mes`, el mes actual en La Paz.

```json
{ "resumen": { "mes": "2026-12", "entro": "3000000000", "salio": "1250000000", "diferencia": "1750000000", "cantidad": 7 } }
```

## `GET /api/movimientos/exportar?mes=2026-12`

Descarga un CSV (`text/csv`, `Content-Disposition: attachment`) para Excel o
Google Sheets con la configuración de Bolivia: separador `;`, coma decimal,
hora de La Paz y UTF-8 con BOM. Columnas: Fecha, Movimiento, Detalle,
Monto (USD), Comprobante.

- Tope de **1000 filas** por archivo. `X-Filas` dice cuántas trae y
  `X-Recortado: true` avisa si el mes tenía más.
- Límite por minuto por IP y por correo: `429` si se supera.
- Las notas que empiezan con `=`, `+`, `-` o `@` llevan un apóstrofo delante
  para que la hoja de cálculo no las ejecute como fórmula.

## Base de datos

| Migración | Qué agrega |
| --- | --- |
| `0030_movimientos_filtros` | Filtros en `movimientos_de` (parámetros opcionales; la llamada de tres sigue igual) e índices (perfil, dirección, evento) y (perfil, fecha) |
| `0031_resumen_movimientos` | `resumen_movimientos(perfil, desde, hasta)` |
| `0032_movimiento_detalle` | `movimiento_detalle(perfil, evento)` |

Las tres funciones solo las puede ejecutar `service_role`.
