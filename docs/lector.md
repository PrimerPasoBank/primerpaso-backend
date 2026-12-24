# Lector único de la red

Un proceso permanente lee **una sola vez** todos los movimientos del USDC en
Stellar y guarda los de nuestras cuentas en `account_movements`. La web y la
app los reciben al instante por Supabase Realtime. Así nadie consulta la red
por cada persona, por más usuarios que haya.

```
Stellar ──► lector (scripts/lector.ts) ──► Postgres ──► Realtime ──► web y app
```

## Qué hace cada ronda

1. Lee el cursor `usdc` de `chain_cursors`.
2. Pide a la red los eventos `transfer` y `mint` del contrato del USDC desde
   ese cursor (hasta 10 páginas por ronda).
3. Se queda con los de nuestras cuentas (directorio en memoria: carga solo las
   cuentas nuevas y todo cada 10 minutos).
4. Guarda los movimientos (repetirlos no los duplica).
5. Confirma los envíos de la app que ya están en la red y avisa a quien recibe
   (una sola vez, aunque la app lo confirme a la vez).
6. Deja en `eventos` un `movimiento_recibido` por cada entrada.
7. Recién entonces avanza el cursor, y solo si nadie lo movió.

Si algo falla, la ronda se repite desde el mismo punto. Dos lectores a la vez
no rompen nada (solo gastan el doble).

## Correrlo

```sh
npm run lector                  # local, con .env.local
```

En producción, con la imagen `Dockerfile.lector` en un servicio de procesos
permanentes (Railway o Fly.io). Vercel no admite procesos permanentes.

Variables: `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SECRET_KEY`,
`NEXT_PUBLIC_STELLAR_NETWORK`, `NEXT_PUBLIC_STELLAR_RPC_URL`,
`NEXT_PUBLIC_USDC_CONTRACT_ID` y, opcional, `LECTOR_PAUSA_MS`.

Con el lector corriendo, en la API (Vercel) va `LECTOR_ACTIVO=true`: deja de
leer la red por cada persona.

## Vigilarlo

- `chain_cursors.ledger` y `updated_at` del cursor `usdc`: si `updated_at`
  tiene más de un minuto, el lector está detenido o fallando.
- El registro muestra una línea por cada ronda con movimientos y una de cada
  100 sin ellos, con el ledger al que llegó.

## Si estuvo detenido

El RPC guarda unos 7 días. Si el lector estuvo detenido menos que eso, al
volver se pone al día solo. Si fue más, retoma desde lo más antiguo que guarda
el RPC y `importarTodas` (cron diario `/api/cron/indexer`) completa cada cuenta
con su propio cursor.
