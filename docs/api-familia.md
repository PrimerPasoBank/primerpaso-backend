# API de familia

Una familia es un grupo de hasta 5 personas, contando a quien la creó. Dentro
de la familia se puede pedir dinero a otro miembro. Una persona está en una
sola familia a la vez.

Las reglas que no pueden romperse aunque lleguen dos pedidos a la vez las
cuida la base (migraciones `0018` y `0037`): nadie está en dos familias, no
entra un sexto miembro y la familia siempre tiene dueño.

Quien está en una familia tiene el **plan Familia**: US$2,99 al mes para hasta
5 personas, gratis mientras dure el piloto (ver
[negocio-precios.md](negocio-precios.md)). Incluye los límites por miembro y el
resumen del mes.

## Rutas

Todas responden JSON. Un error trae `{ "error": "<mensaje para mostrar>" }`.
Una cuenta congelada recibe `423` al crear, invitar o pedir dinero; puede ver,
aceptar, salir y rechazar.

| Ruta | Qué hace |
| --- | --- |
| `GET /api/familia` | Mi familia y las invitaciones que recibí |
| `POST /api/familia` | Crea mi familia: `{ "nombre": "Familia Rojas" }` |
| `POST /api/familia/invitaciones` | Invita por usuario: `{ "handle": "carlos" }`. Solo el dueño |
| `POST /api/familia/invitaciones/<familiaId>/aceptar` | Acepta una invitación |
| `POST /api/familia/invitaciones/<familiaId>/rechazar` | Rechaza una invitación |
| `DELETE /api/familia/miembros/<perfilId>` | Quita a un miembro o cancela su invitación. Solo el dueño |
| `PUT /api/familia/miembros/<perfilId>` | Pone o quita el límite mensual de un miembro. Solo el dueño |
| `POST /api/familia/administracion` | Pasa la administración a otro miembro: `{ "perfilId": "…" }`. Solo el dueño |
| `POST /api/familia/salir` | Salgo de la familia |
| `GET /api/familia/resumen?mes=2026-12` | Resumen del mes de mi familia |
| `GET /api/familia/pedidos` | Pedidos de dinero recibidos y hechos |
| `POST /api/familia/pedidos` | Pide dinero a un miembro |
| `POST /api/familia/pedidos/<codigo>/rechazar` | Rechaza un pedido que me hicieron, con un motivo opcional |
| `GET /api/familia/garantes` | Familiares que pueden ser garantes de mi crédito (ver [api-credito.md](api-credito.md)) |
| `GET /api/admin/plan-familia?mes=2026-12` | Solo el admin: uso del plan Familia en el mes y si ya se puede cobrar |

Las rutas que cambian la familia responden con la familia actualizada, igual que
`GET /api/familia`.

Las invitaciones pendientes también llegan en `GET /api/cuenta/resumen`, en
`pendientes.invitaciones`, para responderlas desde el Inicio.

### Mi familia

```json
{
  "familia": {
    "id": "8f9a2c34-…",
    "nombre": "Familia Rojas",
    "creada": "2026-12-01T12:00:00Z",
    "soyDueno": true,
    "maximo": 5,
    "plan": { "nombre": "Familia", "precioCentavos": 299, "enPiloto": true, "cobroMensual": 0 },
    "miembros": [
      { "id": "…", "nombre": "Ana Rojas", "handle": "ana", "rol": "dueno", "estado": "activo", "desde": "…", "yo": true, "limite": null, "usado": null },
      { "id": "…", "nombre": "Carlos", "handle": "carlos", "rol": "miembro", "estado": "activo", "desde": "…", "yo": false, "limite": "500000000", "usado": "120000000" }
    ]
  },
  "invitaciones": [
    { "familiaId": "…", "nombre": "Familia Quispe", "invitadoPor": { "nombre": "Luis", "handle": "luis" }, "creada": "…" }
  ],
  "sugerido": null
}
```

- `familia` es `null` si la persona no está en ninguna. Entonces `sugerido`
  trae un nombre para empezar, con su apellido paterno ("Familia Rojas"), o
  `null` si no tiene apellido.
- Las invitaciones pendientes cuentan para el máximo de 5.
- Al aceptar una invitación se borran las demás.
- Ningún miembro ve la cuenta, el correo ni el saldo de otro: la vista solo
  trae nombre, usuario, rol y estado.

### Límite mensual (control para padres)

```json
PUT /api/familia/miembros/<perfilId>
{ "limite": "50" }
```

- El dueño fija cuánto puede pedir un miembro en un mes, en dólares. `null`
  lo quita. El dueño no tiene límite.
- Cuentan los pedidos abiertos y los pagados desde el 1 del mes (hora de La
  Paz); los rechazados y cancelados no.
- Un pedido que lo pasa responde `409`: "Tu familia te puso un límite de
  $ 50,00 al mes para pedir. Este mes te quedan $ 20,00".
- `limite` y `usado` (lo pedido este mes) solo los ven el dueño y el propio
  miembro; para los demás vienen en `null`.

### Pasar la administración y salir

- El dueño pasa la administración con `POST /api/familia/administracion` y
  queda como miembro. El nuevo dueño recibe un aviso.
- Si el dueño quiere salir y hay más miembros, responde `409`: "Antes de
  salir, elige quién va a administrar la familia".
- Si sale el último, la familia se borra con sus invitaciones.

### Resumen del mes

```json
GET /api/familia/resumen?mes=2026-12
{ "resumen": { "mes": "2026-12", "envios": 3, "movido": "16000000", "pedidos": 3, "pagados": 1, "rechazados": 1 } }
```

Solo totales de lo que se movió entre los miembros activos: no dice el saldo
de nadie. Sin `mes`, el mes actual en La Paz.

### Pedir dinero

```json
POST /api/familia/pedidos
{ "handle": "ana", "monto": "50", "concepto": "Pasaje a Cochabamba", "dias": 7 }
```

- Solo a un miembro activo de mi familia. El monto es obligatorio.
- `dias`, de 1 a 30. Si falta, 7.
- Hasta 10 pedidos abiertos a la vez, y dentro del límite mensual si lo hay.

Responde `201` con `{ "pedido": Pedido }`:

```json
{
  "codigo": "Hx7kPq2mZr",
  "concepto": "Pasaje a Cochabamba",
  "stroops": "500000000",
  "estado": "abierto",
  "vence": "…",
  "creado": "…",
  "de": { "nombre": "Carlos", "handle": "carlos" },
  "para": { "nombre": "Ana Rojas", "handle": "ana" },
  "motivo": null
}
```

`estado` es `abierto`, `pagado`, `rechazado`, `cancelado` o `vencido`.
`motivo` es lo que dijo quien lo rechazó, si dijo algo.

Un pedido es un cobro con destinatario. **Se paga como cualquier cobro**, con
`POST /api/cobros/<codigo>/preparar` y luego `POST /api/pagos/enviar` (ver
[api-cobros.md](api-cobros.md)). Solo puede pagarlo la persona a quien se le
pidió; para otra persona responde `409`. Quien pidió puede cancelarlo con
`POST /api/cobros/<codigo>/cancelar`.

Para rechazarlo: `POST /api/familia/pedidos/<codigo>/rechazar` con
`{ "motivo": "Ya te pagué en efectivo" }` (opcional, hasta 140 caracteres).

## Avisos

Cada aviso donde alguien actúa trae su `nombre` además del usuario (`por` o
`quien`), para decir "Ana Rojas te pidió…". Los avisos viejos solo traen el
usuario.

| Tipo | Para quién | Datos |
| --- | --- | --- |
| `family_invited` | quien fue invitado | `familia`, `por`, `nombre` |
| `family_joined` | los miembros | `quien`, `nombre` |
| `family_left` | los que quedan | `quien`, `nombre` |
| `family_removed` | quien fue quitado | `familia` |
| `family_owner_changed` | el nuevo dueño | `familia`, `por`, `nombre` |
| `family_limit_changed` | el miembro | `limite` (o `null`), `por`, `nombre` |
| `money_requested` | a quien se le pide | `codigo`, `stroops`, `concepto`, `por`, `nombre` |
| `money_request_declined` | quien pidió | `codigo`, `concepto`, `por`, `nombre`, `motivo` |
| `guarantor_chosen` | el familiar elegido como garante | `por`, `nombre`, `monto` |

## Índices

Revisados con `explain` y volumen en `lib/indices-familia.test.ts`: buscar la
familia de alguien, sus miembros, sus invitaciones, los pedidos y lo pedido en
el mes usan su índice y tardan menos de 1 ms con 3.000 personas y 30.000
pedidos. El uso del plan Familia lee solo los envíos del mes
(`transfers_confirmados_por_fecha`, migración `0040`).
