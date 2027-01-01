# API de crédito en la app

Lo que la app y la web necesitan para la pestaña Crédito y el Inicio (E6). El
resto del crédito (préstamos, pagos, garantía) sigue en las rutas de siempre:
`/api/applications`, `/api/loans/*`, `/api/payments`, `/api/invitations`.

## Elegir garante desde la familia

Un familiar que ya aceptó la familia puede respaldar sin código. El código de
invitación sigue sirviendo para quien todavía no tiene cuenta.

### Quiénes pueden respaldar

```
GET /api/familia/garantes
```

```json
{
  "garantes": [
    { "id": "8f9a2c34-…", "nombre": "Carlos Mamani", "handle": "carlos", "puede": true, "motivo": null },
    { "id": "1b6d4e2a-…", "nombre": "Sofía Rojas", "handle": "sofia", "puede": false, "motivo": "Primero tiene que verificar su identidad" }
  ]
}
```

Son los miembros activos de mi familia, sin mí. `puede` es `false` si la
persona no envió su identidad o se la rechazaron; conviene mostrarla
deshabilitada con el `motivo`.

### Pedir el crédito con ese garante

`POST /api/applications` acepta un campo nuevo, opcional:

```json
{ "amountUsd": 900, "installments": 6, "purpose": "tuition", "garanteId": "8f9a2c34-…" }
```

- Con `garanteId`, el garante es ese familiar. Si no puede respaldar, responde
  `409` con el motivo y no se crea la solicitud (no se usa otro garante a
  escondidas).
- Sin `garanteId`, se usa el de la última invitación aceptada, como antes; si no
  hay, la solicitud queda sin garante.
- La solicitud guarda de dónde salió el garante en `guarantor_source`:
  `family` o `invitation` (migración `0019`). `GET /api/applications` lo
  devuelve.
- El familiar elegido recibe el aviso `guarantor_chosen` con `por` y `monto`.

Salir de la familia no cambia una solicitud ni un préstamo en curso: el
garante ya quedó guardado en la solicitud.

## Próxima cuota en el Inicio

`GET /api/cuenta/resumen` trae un campo nuevo:

```json
{
  "activa": true,
  "saldo": "1000000000",
  "movimientos": [],
  "proximaCuota": {
    "prestamoId": "…",
    "numero": 2,
    "total": 6,
    "vence": "2026-12-15T12:00:00Z",
    "monto": 51.25,
    "atrasada": false,
    "dias": 5
  }
}
```

- Es la cuota sin pagar que vence primero entre los préstamos activos.
- `monto` es capital más interés, en USD con centavos.
- `dias` son los que faltan, o los que pasaron si `atrasada` es `true`.
- `null` si no hay préstamos activos o están al día. Si la base falla también
  llega `null`: la cuota no debe impedir ver el saldo.

## Pagar todo por adelantado

```
GET /api/loans/adelanto?loanId=7
```

```json
{ "adelanto": { "capital": 800, "interes": 5.33, "total": 805.33, "ahorro": 21.33 } }
```

- `loanId` es el número del crédito en la cadena (el de `/api/loans`).
- `capital` es todo lo que falta devolver e `interes`, el del mes que ya corre
  (y los atrasados, si hay). `total` es lo que se paga hoy.
- `ahorro` es el interés de los meses que todavía no empezaron: no se cobra si
  se paga hoy. Es la misma cuenta del simulador (una prueba lo comprueba).
- Para pagarlo: `POST /api/payments/prepare` con
  `{ "loanId": 7, "principalUsd": 800, "interestUsd": 5.33 }` y luego
  `/api/payments/submit`, como una cuota normal.
- Errores: `404` si el crédito no existe, `403` si no es tuyo, `400` si ya no
  está activo y `502` si no se pudo leer la red (se puede reintentar).
- Respuesta con `Cache-Control: private, no-store`: el monto cambia cada mes.

## Puntaje explicado

`GET /api/credit` trae, además de `perfil` y `saldoUsdc`, un campo nuevo:

```json
{
  "explicacion": {
    "puntaje": 520,
    "nivel": "En construcción",
    "partes": [
      { "texto": "Todos empiezan con 500", "puntos": 500 },
      { "texto": "3 cuotas a tiempo", "puntos": 60 },
      { "texto": "1 cuota con atraso", "puntos": -40 }
    ],
    "consejo": "Un atraso resta 40 puntos: paga antes de la fecha y recuperas 20 por cuota."
  }
}
```

- El puntaje es el del contrato `history`; `partes` solo explica de dónde
  sale. Si la suma pasa de 850 o baja de 300, el puntaje queda en el tope.
- `nivel`: `Sin historial todavía`, `Por mejorar` (< 500), `En construcción`
  (500–599), `Bueno` (600–699) o `Muy bueno` (700 o más).
- Los puntos (+20 a tiempo, −40 por atraso, −150 por crédito sin pagar) salen
  de las constantes del contrato; una prueba avisa si cambian.

## Avisos nuevos

Llegan por `/api/notifications` como los demás; la app elige el texto por `type`.

| `type` | Cuándo | `payload` |
| --- | --- | --- |
| `installment_due_soon` | 3 días antes de que venza una cuota sin pagar | `{ "prestamo": 7, "numero": 2, "total": 6, "monto": 51.25, "vence": "2027-01-04T12:00:00Z" }` |
| `collateral_released` | Cuando la cadena devuelve parte o toda la garantía | `{ "prestamo": 7, "monto": 125 }` |
| `loan_repaid` | Cuando se paga la última cuota (o todo por adelantado) | `{ "prestamo": 7 }` |

- El recordatorio lo manda el cron `/api/cron/recordatorios` una vez al día
  (13:00 UTC, 9:00 en Bolivia). Cada cuota se marca en `installments.reminded_at`
  (migración `0041`) antes de avisar, así que nunca llega dos veces aunque el
  cron corra de nuevo.
- `collateral_released` le llega a quien puso la garantía (el estudiante o su
  garante). Sale del lector de la cadena y se manda una sola vez por evento.
- `loan_repaid` le llega a quien pidió el crédito, una sola vez por préstamo,
  aunque el lector vuelva a pasar por el evento o se ponga al día tarde.
- Los montos van en USD con centavos.
