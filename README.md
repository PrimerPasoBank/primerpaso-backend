# PrimerPaso · Backend

PrimerPaso API: a digital dollar (USDC) account on Stellar, transfers by
@username, and student loans backed by the user's own savings.

Next.js 16 (API routes only) · Supabase (Postgres with RLS) · Stellar RPC and
Soroban contracts.

## Run it (for the jury)

You need [Git](https://git-scm.com) and [Node.js](https://nodejs.org) 22.12 or newer.
There is nothing to deploy: the database and contracts are already on **Stellar
Testnet**, and all money is test money.

**1. Clone both repos**

```sh
git clone https://github.com/PrimerPasoBank/primerpaso-backend.git
git clone https://github.com/PrimerPasoBank/primerpaso-frontend.git
```

**2. Add the environment files** from this
[Drive folder](https://drive.google.com/drive/folders/10z6VcMzWkpR8wzvzT1bnrTJo89CmB-zS?usp=sharing)

| Download | Save it as |
| --- | --- |
| `backend-env-local.txt` | `primerpaso-backend/.env.local` |
| `frontend-env-local.txt` | `primerpaso-frontend/.env.local` |

The name must be exactly `.env.local`, without `.txt` at the end.

**3. Start the API** (terminal 1)

```sh
cd primerpaso-backend
npm ci
npm run dev
```

**4. Start the web app** (terminal 2)

```sh
cd primerpaso-frontend
npm ci
npm run dev
```

**5. Open <http://localhost:3000/ingresar>** and sign in as
`carlos@primerpaso.test`. The password is in `README.txt` in the Drive folder.
The ES | EN button changes the language.

If sign-in fails, check that the API answers at <http://localhost:3100/api/salud>.

## Test accounts

All of them use the password in `README.txt` in the Drive folder.

| Email | What it shows |
| --- | --- |
| `carlos@primerpaso.test` | Customer with balance, transactions and a loan |
| `maria@primerpaso.test` | Customer: send money to `@carlos_mamani` and back |
| `lucia@primerpaso.test`, `ana@primerpaso.test` | Customers |
| `operador@primerpaso.test` | Operator panel (`/panel`): applications and identity checks |
| `admin@primerpaso.test` | Admin panel: settings, limits and metrics |

To **send money**, each customer first creates their passkey account in
**Perfil** (Profile) using Windows Hello, a fingerprint or their phone. The
passkey stays on the device where it was created, so if several people are
evaluating, each one should use a different customer or sign up with their
own email.

## Structure

| Folder | Contents |
| --- | --- |
| `app/api/` | API routes, by domain: `auth`, `cuenta`, `pagos`, `cobros`, `movimientos`, `loans`, `applications`, `admin`, `cron`… |
| `app/auth/callback` | Return from Google sign-in and email links |
| `lib/seguridad` | Session (cookie or Bearer), staff with MFA, rate limits, CORS, validation |
| `lib/cadena` | Stellar RPC, Soroban contracts, indexer |
| `lib/pagos`, `lib/cuenta`, `lib/negocio` | Business rules for each domain |
| `lib/modulos/<module>/` | Layered modules (`credito`, `cuenta`, `cobros`, `familia`, `cotizacion`, `admin`): `dominio` is pure logic, `aplicacion` holds the use cases, `adaptadores` talk to the database. A test checks that `dominio` never imports the database, the network or Next |
| `supabase/migrations/` | Database migrations, in order |
| `scripts/` | Testnet seed, database types, indexer and testnet checks |

## Clients

- **Web** (primerpaso-frontend): session in the Supabase cookie. If the web
  runs on another domain, add its origin to `CORS_ORIGINS` and, if they share
  a root domain, set `COOKIE_DOMAIN`.
- **Mobile app** (primerpaso-mobile): signs in with `POST /api/auth/login`
  and the `X-Cliente: app` header; sign-up, the email code and Google are
  available at `/api/auth/register`, `/api/auth/code`, `/api/auth/verify-email`
  and `/api/auth/google`. Calls that open a session return `access_token` and
  `refresh_token`. The app sends `Authorization: Bearer <access_token>` and
  renews the session with `POST /api/auth/refresh`.

## Checks

```sh
npm run lint
npm run typecheck
npm test          # unit tests and migrations with PGlite
npm run build
```

With the testnet database and network: `npm run db:seed`, `npm run pagos:probar`,
`npm run indexar`, `npm run renovar`.

## Documentation (in Spanish)

- [Security](docs/seguridad.md)
- [Operations and testing](docs/operacion-y-pruebas.md)
- [Single network reader](docs/lector.md)
- [Transactions API](docs/api-movimientos.md)
- [Payment requests API](docs/api-cobros.md)
- [Family API: group and money requests](docs/api-familia.md)
- [Loans in the app API: family guarantor and next installment](docs/api-credito.md)
- [Team API: customers, metrics and operations](docs/api-admin.md)
- [Collateral yield](docs/fase-2-rendimiento-garantia.md)
- [E3b design: passkey account](docs/diseno/e3b-cuenta-passkey.md) (draft)

## Related repos

- [primerpaso-contracts](https://github.com/PrimerPasoBank/primerpaso-contracts):
  the Soroban contracts this API uses.
- [PrimerPaso](https://github.com/PrimerPasoBank/PrimerPaso): the original repo
  where the project started, with the full history.
