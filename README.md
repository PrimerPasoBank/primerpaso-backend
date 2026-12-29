# PrimerPaso · Backend

API de PrimerPaso: cuenta en dólares digitales (USDC) sobre Stellar, envíos
por @usuario y crédito universitario con garantía.

Next.js 16 (solo rutas de API) · Supabase (Postgres con RLS) · Stellar RPC y
contratos Soroban.

> [!IMPORTANT]
> ## 🔑 Para probar el proyecto: variables de entorno y cuentas
>
> **Todo lo necesario está en esta carpeta de Drive:**
> **<https://drive.google.com/drive/folders/10z6VcMzWkpR8wzvzT1bnrTJo89CmB-zS?usp=sharing>**
>
> - `backend-env-local.txt` → guárdalo como `.env.local` en la raíz de este repo.
> - `frontend-env-local.txt` → guárdalo como `.env.local` en la raíz del [frontend](https://github.com/PrimerPasoBank/primerpaso-frontend).
> - `LEEME.txt` → los pasos para correrlo, las cuentas de prueba y su contraseña.
>
> Todo es de **prueba (Stellar Testnet)**. Los pasos están abajo, en
> [Para evaluar el proyecto](#para-evaluar-el-proyecto).

## Para evaluar el proyecto

Se necesitan el backend y el [frontend](https://github.com/PrimerPasoBank/primerpaso-frontend),
con Node 22.12 o más. Los dos usan la base y los contratos ya desplegados en
**Stellar Testnet**: no hay que desplegar nada.

1. Descarga `backend-env-local.txt` de la
   [carpeta de Drive](https://drive.google.com/drive/folders/10z6VcMzWkpR8wzvzT1bnrTJo89CmB-zS?usp=sharing)
   y guárdalo como `.env.local` en la raíz de este repo (la lista completa,
   sin valores, está en `.env.example`).
2. Instala, compila y levanta la API:

   ```sh
   npm ci
   npm run build
   npm start -- -p 3100     # o, para desarrollo: npm run dev
   ```

3. Comprueba que responde: <http://localhost:3100/api/salud> devuelve
   `{"ok":true,"red":"testnet"}`.
4. Levanta el frontend (ver su README) y entra en <http://localhost:3000/ingresar>
   con el correo y la contraseña de una de las cuentas de prueba.

### Cuentas de prueba

La contraseña está en el `LEEME.txt` de la
[carpeta de Drive](https://drive.google.com/drive/folders/10z6VcMzWkpR8wzvzT1bnrTJo89CmB-zS?usp=sharing).

| Correo | Qué permite ver |
| --- | --- |
| `carlos@primerpaso.test` | Cliente con saldo, movimientos y crédito |
| `maria@primerpaso.test` | Cliente: sirve para enviarle dinero a `@carlos_mamani` y al revés |
| `lucia@primerpaso.test`, `ana@primerpaso.test` | Clientes |
| `operador@primerpaso.test` | Panel del operador (`/panel`): solicitudes y verificación |
| `admin@primerpaso.test` | Panel de administración: parámetros, límites y métricas |

Para **enviar dinero**, cada cliente crea primero su cuenta con passkey en
**Perfil** (Windows Hello, huella o el celular). La passkey queda en el
dispositivo donde se crea, así que si varias personas evalúan, conviene que
cada una use un cliente distinto o se registre con su propio correo.

## Estructura

| Carpeta | Contenido |
| --- | --- |
| `app/api/` | Rutas de la API, por dominio: `auth`, `cuenta`, `pagos`, `cobros`, `movimientos`, `loans`, `applications`, `admin`, `cron`… |
| `app/auth/callback` | Vuelta del login con Google y de los enlaces de correo |
| `lib/seguridad` | Sesión (cookie o Bearer), staff con MFA, límite de intentos, CORS, validaciones |
| `lib/cadena` | Stellar RPC, contratos Soroban, indexador |
| `lib/pagos`, `lib/cuenta`, `lib/creditos`, `lib/negocio` | Reglas de cada dominio |
| `lib/modulos/<módulo>/` | Módulos nuevos por capas: `dominio`, `aplicacion` y `adaptadores` (`cuenta`, `cobros`) |
| `supabase/migrations/` | Migraciones de la base, en orden |
| `scripts/` | Semilla de testnet, tipos de la base, indexador y pruebas en testnet |

## Clientes

- **Web** (primerpaso-frontend): sesión en la cookie de Supabase. Con la web en
  otro dominio, agregar su origen a `CORS_ORIGINS` y, si comparten dominio
  raíz, fijar `COOKIE_DOMAIN`.
- **App móvil** (primerpaso-mobile): ingresa en `POST /api/auth/login` con la
  cabecera `X-Cliente: app`; el registro, el código de correo y Google están
  disponibles en `/api/auth/register`, `/api/auth/code`, `/api/auth/verify-email`
  y `/api/auth/google`. Las operaciones que abren sesión devuelven
  `access_token` y `refresh_token`. La app envía `Authorization: Bearer
  <access_token>` y renueva la sesión con `POST /api/auth/refresh`.

## Uso local

```sh
cp .env.example .env.local   # completar los valores
npm ci
npm run dev                  # http://localhost:3100/api/salud
```

## Comprobaciones

```sh
npm run lint
npm run typecheck
npm test          # unitarias y migraciones con PGlite
npm run build
```

Con la base y la red de testnet: `npm run db:seed`, `npm run pagos:probar`,
`npm run indexar`, `npm run renovar`.

## Documentación

- [Seguridad](docs/seguridad.md)
- [Operación y pruebas](docs/operacion-y-pruebas.md)
- [Lector único de la red](docs/lector.md)
- [API de movimientos](docs/api-movimientos.md)
- [API de cobros](docs/api-cobros.md)
- [API de familia: grupo y pedidos de dinero](docs/api-familia.md)
- [API de crédito en la app: garante de la familia y próxima cuota](docs/api-credito.md)
- [API del equipo: clientes, métricas y operación](docs/api-admin.md)
- [Rendimiento de la garantía](docs/fase-2-rendimiento-garantia.md)
- [Diseño de la E3b: cuenta con passkey](docs/diseno/e3b-cuenta-passkey.md) (borrador)

## Ramas

- `dev`: aquí se trabaja.
- `main`: lo que está listo. Solo recibe cambios por pull request desde `dev`,
  con las comprobaciones en verde.

## Relación con los demás repos

- [primerpaso-contracts](https://github.com/PrimerPasoBank/primerpaso-contracts):
  contratos Soroban que usa esta API.
- [PrimerPaso](https://github.com/PrimerPasoBank/PrimerPaso): el repo original
  donde empezó el proyecto, con el historial completo.
