# API del equipo: clientes, métricas y operación

Rutas para operación (`operator`) y administración (`admin`). Todas exigen la
sesión del equipo con sus reglas (MFA si está activo, 12 horas, sin Google).

| Ruta | Rol | Qué hace |
| --- | --- | --- |
| `GET /api/admin/clientes?q=` | operator, admin | Busca clientes |
| `GET /api/admin/clientes/<id>` | operator, admin | Detalle de un cliente (queda en la auditoría) |
| `POST /api/admin/clientes/<id>/congelar` | operator, admin | Congela la cuenta, con `{ "motivo": "..." }` |
| `POST /api/admin/clientes/<id>/descongelar` | admin | La descongela |
| `GET /api/admin/metricas?dias=30` | operator, admin | Métricas de 7, 30 o 90 días |
| `GET /api/admin/operacion` | operator, admin | Salud del lector y envíos sin resolver |

## Buscar

`q` puede ser un `@usuario`, un correo, un id, una cuenta (`G…` o `C…`) o al
menos 3 letras del nombre. Devuelve hasta 20 resultados, los más nuevos
primero. El correo sale de `auth.users` por una función que solo puede llamar
el servidor (`buscar_clientes`, migración `0016`).

## Congelar

Una cuenta congelada **no puede**: enviar, crear cobros, pagar cobros, pedir
préstamos ni rescatar su garantía. Esas rutas responden `423` con
`codigo: "CUENTA_CONGELADA"`.

**Sí puede**: entrar, ver su saldo y sus movimientos, recibir dinero y pagar
sus cuotas (para que la deuda no crezca).

Congelar no toca la red: el dinero sigue en la cuenta de la persona. Al
congelar y al descongelar, el cliente recibe un aviso (`account_frozen`,
`account_unfrozen`) y queda el registro en `audit_logs` con quién y por qué.
No se congela al equipo (se desactiva desde Equipo) ni la propia cuenta.

## Métricas

Los días son de Bolivia (`America/La_Paz`). La base las calcula
(`metricas_por_dia` y `metricas_clientes`, migración `0017`), con índices
parciales para que sigan siendo rápidas con millones de envíos.

- `periodo`: envíos confirmados, volumen (en stroops, como texto), cobros
  creados y pagados, tasa de cobro y altas.
- `periodo.variacion`: cambio en % frente al período anterior de igual largo;
  `null` si antes no había nada.
- `serie`: un dato por día, sin huecos.
- `clientes`: total, con @usuario, con cuenta de passkey y congeladas.

## Operación

- `lector.estado`: `al_dia` (hasta 12 ledgers, 1 minuto), `atrasado`,
  `detenido` (el cursor no avanzó en 5 minutos) o `sin_datos`.
- `envios.vencidosSinResolver`: envíos pendientes con la firma ya vencida. Si
  crece, el lector no está confirmando: revisar [el lector](lector.md).
