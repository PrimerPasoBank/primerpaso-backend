# PrimerPaso · Backend

PrimerPaso API: a digital dollar (USDC) account on Stellar, transfers by
@username, and student loans backed by the user's own savings.

Next.js 16 (API routes only) · Supabase (Postgres with RLS) · Stellar RPC and
Soroban contracts.

> [!IMPORTANT]
> ## 🔑 To test the project: environment variables and accounts
>
> **Everything you need is in this Google Drive folder:**
> **<https://drive.google.com/drive/folders/10z6VcMzWkpR8wzvzT1bnrTJo89CmB-zS?usp=sharing>**
>
> - `backend-env-local.txt` → save it as `.env.local` in the root of this repo.
> - `frontend-env-local.txt` → save it as `.env.local` in the root of the [frontend](https://github.com/PrimerPasoBank/primerpaso-frontend).
> - `README.txt` → how to run it, the test accounts and their password.
>
> Everything is **test data (Stellar Testnet)**. The steps are below, in
> [How to evaluate the project](#how-to-evaluate-the-project).

## How to evaluate the project

You need both the backend and the [frontend](https://github.com/PrimerPasoBank/primerpaso-frontend),
with Node 22.12 or newer. Both use the database and contracts already deployed
on **Stellar Testnet**: there is nothing to deploy.

1. Download `backend-env-local.txt` from the
   [Drive folder](https://drive.google.com/drive/folders/10z6VcMzWkpR8wzvzT1bnrTJo89CmB-zS?usp=sharing)
   and save it as `.env.local` in the root of this repo (the full list of
   variables, without values, is in `.env.example`).
2. Install, build and start the API:

   ```sh
   npm ci
   npm run build
   npm start -- -p 3100     # or, for development: npm run dev
   ```

3. Check that it responds: <http://localhost:3100/api/salud> returns
   `{"ok":true,"red":"testnet"}`.
4. Start the frontend (see its README) and go to <http://localhost:3000/ingresar>
   with the email and password of one of the test accounts.

### Test accounts

The password is in the `README.txt` of the
[Drive folder](https://drive.google.com/drive/folders/10z6VcMzWkpR8wzvzT1bnrTJo89CmB-zS?usp=sharing).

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

## Local development

```sh
cp .env.example .env.local   # fill in the values
npm ci
npm run dev                  # http://localhost:3100/api/salud
```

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

## Branches

- `dev`: day-to-day work.
- `main`: what is ready. It only receives changes through pull requests from
  `dev`, with all checks passing.

## Related repos

- [primerpaso-contracts](https://github.com/PrimerPasoBank/primerpaso-contracts):
  the Soroban contracts this API uses.
- [PrimerPaso](https://github.com/PrimerPasoBank/PrimerPaso): the original repo
  where the project started, with the full history.
