# API de familia

Una familia es un grupo de hasta 5 personas, contando a quien la creó. Dentro
de la familia se puede pedir dinero a otro miembro. Una persona está en una
sola familia a la vez.

Las reglas que no pueden romperse aunque lleguen dos pedidos a la vez las
cuida la base (migración `0018`): nadie está en dos familias, no entra un sexto
miembro y la familia siempre tiene dueño.

## Rutas

Todas responden JSON. Un error trae `{ "error": "<mensaje para mostrar>" }`.
Una cuenta congelada recibe `423` al crear, invitar o pedir dinero; puede ver,
aceptar, salir y rechazar.

| Ruta | Qué hace |
| --- | --- |
| `GET /api/familia` | Mi familia y las invitaciones que recibí |
| `POST /api/familia` | Crea mi familia: `{ "nombre": "Los Rojas" }` |
| `POST /api/familia/invitaciones` | Invita por usuario: `{ "handle": "carlos" }`. Solo el dueño |
| `POST /api/familia/invitaciones/<familiaId>/aceptar` | Acepta una invitación |
| `POST /api/familia/invitaciones/<familiaId>/rechazar` | Rechaza una invitación |
| `DELETE /api/familia/miembros/<perfilId>` | Quita a un miembro o cancela su invitación. Solo el dueño |
| `POST /api/familia/salir` | Salgo de la familia |
| `GET /api/familia/pedidos` | Pedidos de dinero recibidos y hechos |
| `POST /api/familia/pedidos` | Pide dinero a un miembro |
| `POST /api/familia/pedidos/<codigo>/rechazar` | Rechaza un pedido que me hicieron |
| `GET /api/familia/garantes` | Familiares que pueden ser garantes de mi crédito (ver [api-credito.md](api-credito.md)) |

Las rutas que cambian la familia responden con la familia actualizada, igual que
`GET /api/familia`.

### Mi familia

```json
{
  "familia": {
    "id": "8f9a2c34-…",
    "nombre": "Los Rojas",
    "creada": "2026-12-01T12:00:00Z",
    "soyDueno": true,
    "maximo": 5,
    "miembros": [
      { "id": "…", "nombre": "Ana Rojas", "handle": "ana", "rol": "dueno", "estado": "activo", "desde": "…", "yo": true },
      { "id": "…", "nombre": "Carlos", "handle": "carlos", "rol": "miembro", "estado": "invitado", "desde": "…", "yo": false }
    ]
  },
  "invitaciones": [
    { "familiaId": "…", "nombre": "Los Quispe", "invitadoPor": { "nombre": "Luis", "handle": "luis" }, "creada": "…" }
  ]
}
```

`familia` es `null` si la persona no está en ninguna. Las invitaciones
pendientes cuentan para el máximo de 5.

Si el dueño sale, pasa a ser dueño quien entró primero. Si sale el último, la
familia se borra. Al aceptar una invitación se borran las demás.

### Pedir dinero

```json
POST /api/familia/pedidos
{ "handle": "ana", "monto": "50", "concepto": "Pasaje a Cochabamba", "dias": 7 }
```

- Solo a un miembro activo de mi familia. El monto es obligatorio.
- `dias`, de 1 a 30. Si falta, 7.
- Hasta 10 pedidos abiertos a la vez.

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
  "para": { "nombre": "Ana Rojas", "handle": "ana" }
}
```

`estado` es `abierto`, `pagado`, `rechazado`, `cancelado` o `vencido`.

Un pedido es un cobro con destinatario. **Se paga como cualquier cobro**, con
`POST /api/cobros/<codigo>/preparar` y luego `POST /api/pagos/enviar` (ver
[api-cobros.md](api-cobros.md)). Solo puede pagarlo la persona a quien se le
pidió; para otra persona responde `409`. Quien pidió puede cancelarlo con
`POST /api/cobros/<codigo>/cancelar`.

## Avisos

| Tipo | Para quién | Datos |
| --- | --- | --- |
| `family_invited` | quien fue invitado | `familia`, `por` |
| `family_joined` | los miembros | `quien` |
| `family_left` | los que quedan | `quien` |
| `family_removed` | quien fue quitado | `familia` |
| `money_requested` | a quien se le pide | `codigo`, `stroops`, `concepto`, `por` |
| `money_request_declined` | quien pidió | `codigo`, `concepto`, `por` |
| `guarantor_chosen` | el familiar elegido como garante | `por`, `monto` |
