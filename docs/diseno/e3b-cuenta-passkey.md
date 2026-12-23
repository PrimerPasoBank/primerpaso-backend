# E3b · Cuenta con passkey, sin Pollar

Estado: borrador para aprobar · 2026-12-22 · repositorio `primerpaso-backend`

Versión adaptada a los repositorios separados. La original está en
`PrimerPaso/docs/superpowers/specs/2026-12-20-cuenta-passkey-design.md`, que
queda como historial. Cambios respecto a la original:

- El servidor arma todo. La web y la app Flutter solo hacen la ceremonia de
  la passkey (crear o firmar) y devuelven lo que entrega el teléfono.
- Se agrega la estructura en capas de cada módulo.
- La configuración pasa a ser del servidor (sin `NEXT_PUBLIC_`).

## Decisiones abiertas (las define Dilan)

1. **Dominio definitivo** (rpId de las passkeys). Si cambia después, las
   passkeys existentes dejan de servir.
2. **Clave de Channels de testnet** en `.env.local` (`CHANNELS_API_KEY`).
3. **Dónde corre el lector de eventos**: Railway o Fly.io. Vercel no admite
   procesos permanentes.
4. **Aprobar este diseño.**

## Para qué

Pollar sirve para un hackathon o un MVP, pero no para producción ni para el
Instaward. Esta entrega reemplaza **la wallet y la firma** por una cuenta
inteligente de Stellar que el usuario controla con su huella o su cara
(passkey). Así la app puede salir a mainnet.

Éxito significa que una persona nueva, desde la web o desde la app:

1. crea su cuenta con correo o Google;
2. crea su cuenta de dinero con una passkey, en un toque y sin pagar nada;
3. recibe USDC, envía a un @usuario con su huella y ve sus movimientos.

Todo esto sin Pollar, sin frase secreta y sin XLM.

## Objetivos

- La cuenta de dinero es una **smart account de OpenZeppelin** (dirección
  `C…`, stellar-accounts v0.8.0) con un firmante passkey.
- Las comisiones de red las pagamos nosotros, con **OpenZeppelin Channels**
  (servicio administrado), llamado solo desde el servidor.
- Se mantienen las garantías de los envíos: el servidor arma la operación, el
  usuario firma exactamente eso, el servidor lo comprueba, y nunca se paga dos
  veces.
- Una sola API sirve a la web (frontend del compañero) y a la app Flutter
  (`primerpaso-mobile`).
- Recuperación con una **segunda passkey** de respaldo.
- Quitar Pollar del backend.

## Fuera de esta entrega

- **Crédito con la cuenta nueva** queda para la **E3c**. El contrato de
  préstamos pide la firma de quien deposita, y hay que llevar esas firmas al
  mismo modelo. Mientras tanto, la API responde "Muy pronto" a las cuentas
  passkey en Crédito.
- Entrar a la app con passkey. El login sigue en Supabase: correo, contraseña
  o Google.
- Las pantallas. Las hace el frontend; este repositorio solo expone la API.

## Lo que no puede pasar (anti-objetivos)

- Que el servidor pueda mover el dinero de un usuario. Solo firma la passkey.
- Que un error o un corte de internet produzca un pago doble.
- Que se marque como fallido un envío que sí salió.
- Que una persona quede atada a una cuenta de dinero que no creó ella.

## Restricciones

- `@stellar/stellar-sdk` 17 (ya en uso) y Node 22.12 o superior.
- **El kit, el relayer y el indexador no tienen auditoría independiente.**
  Los contratos de OpenZeppelin sí la tienen, aunque en una versión anterior a
  la desplegada. Por eso el piloto lleva un tope de gasto por cuenta y empieza
  con montos chicos.
- Las passkeys quedan atadas al **dominio** (rpId). La app Flutter necesita
  que ese dominio publique `/.well-known/assetlinks.json` (Android) y
  `/.well-known/apple-app-site-association` (iOS).
- Contratos (testnet y mainnet, stellar-accounts v0.8.0):
  - Cuenta: WASM `c514d35e…b9e1`.
  - Verificador WebAuthn y política de tope de gasto: IDs del manifiesto
    `docs/deployments-stellar-accounts-0.8-2026-10-25.md` del kit.
- Se usa el deployer compartido del kit. Su clave es pública, firma solo la
  creación y **nunca** se le pone saldo.

## Enfoques considerados

| Enfoque | A favor | En contra |
|---|---|---|
| **A. Smart account con passkey (elegido)** | No custodial, sin frase ni XLM, lo que recomienda Stellar, cuenta para el Instaward | Kit en 0.x sin auditar; la cuenta pasa a `C…`; entrega grande |
| B. Llave clásica cifrada con passkey | Casi no cambia el código | La custodia la armamos nosotros; soporte desigual en teléfonos |
| C. Wallet externa (Freighter, etc.) | Lista hoy | Casi nadie la tiene en Bolivia; queda como complemento |

Dilan eligió A el 2026-12-20.

**Quién arma la transacción:**

| Opción | A favor | En contra |
|---|---|---|
| El cliente usa `smart-account-kit` y el servidor valida | Menos código en el servidor | El kit es JavaScript: Flutter no puede usarlo. Habría dos clientes con lógica de dinero |
| **El servidor arma todo y el cliente solo usa la passkey (elegido)** | Un solo lugar con lógica de dinero; la web y Flutter quedan delgados; el servidor no tiene que adivinar qué armó el cliente | Más código en el servidor |

## Arquitectura: hecha para escalar desde el inicio

Objetivo de Dilan: la app se usará en todo el mundo, por millones de personas a
la vez. La arquitectura queda definitiva desde esta entrega. Más adelante solo
se agrega **capacidad** (planes, réplicas, nodos), sin reescribir.

Se llama **monolito modular orientado a eventos**: un solo programa, partido
en módulos con fronteras claras y capas por dentro, que se avisan entre sí con
eventos guardados en la base.

```
Stellar ──► Lector único (worker) ──► Postgres ──► Realtime ──► web y app
                                         ▲
          API (sin estado, N copias) ────┘   envía y confirma; casi no lee la red
```

**Reglas:**

1. **Nadie consulta la red por usuario.** Un proceso permanente (`worker/`, en
   este repositorio) lee **una sola vez** todos los eventos del contrato de
   USDC (y los de Crédito). Se queda con los de nuestras cuentas, usando un
   conjunto de direcciones en memoria que se refresca al crear cada cuenta, y
   los guarda en `account_movements`. Su cursor vive en la base y avanza solo
   después de guardar.
2. **Los clientes no preguntan cada 10 s.** Se suscriben con Supabase Realtime
   a sus propias filas de `account_movements` y `transfers` (RLS de lectura
   propia). Al llegar un aviso se vuelve a leer el saldo. Una consulta de
   respaldo cada 60 s cubre una conexión caída.
3. **La API no tiene estado.** Nada vive en la memoria de una copia del
   servidor: se elimina la caché por instancia de `actualizarCuenta`, y
   `importarMovimientos` por usuario queda solo como herramienta de
   reparación.
4. **El estado de un envío sale de la base, no de la red.** Envío confirmado
   significa que el lector guardó su evento (o que Channels devolvió éxito).
   Solo un envío dudoso consulta la red, por hash o por nonce.
5. **Los servicios externos están detrás de interfaces.** El límite de
   intentos (`Limitador`), el envío de transacciones (`Remitente`: Channels
   ahora, relayer propio después) y el RPC (`RPC_URL`, varios con respaldo) se
   cambian por configuración.
6. **Las tablas grandes nacen preparadas.** `account_movements` ya tiene
   índice por `(profile_id, event_id desc)`. Partirla por mes queda como paso
   de capacidad, sin cambiar las consultas.
7. **Los módulos se avisan por eventos.** Un cambio que le importa a otro
   módulo (cuenta creada, envío confirmado) se guarda en la tabla `eventos`
   en la misma transacción que el cambio (outbox). Quien lo necesita lo lee
   de ahí. Ningún módulo escribe en las tablas de otro.

### Capas de cada módulo

Módulos: `cuenta`, `pagos`, `credito`, `admin`, y los compartidos
`seguridad`, `cadena` y `comun`.

```
lib/modulos/<modulo>/
  entrada/       lo que llega por HTTP: esquemas zod y armado de la respuesta
  aplicacion/    casos de uso (crearCuenta, prepararEnvio, enviar…)
  dominio/       reglas puras sin red ni base: montos, estados, validaciones
  adaptadores/   Supabase, Stellar RPC, Channels, WebAuthn
  index.ts       lo único que otros módulos pueden importar
```

- `app/api/**/route.ts` queda delgado: llama a `entrada/` y nada más.
- `dominio/` no importa nada de afuera. Se prueba sin mocks.
- `aplicacion/` usa interfaces (`Remitente`, `Limitador`, repositorios), y
  `adaptadores/` las implementa.
- Una regla de ESLint (`no-restricted-imports`) prohíbe importar el interior
  de otro módulo.
- El código actual de `lib/` se mueve a esta estructura módulo por módulo,
  sin cambiar su comportamiento y con las pruebas en verde en cada paso.
  Primero `pagos` y `cuenta`, que son los que toca esta entrega.

**Capacidad para después (configuración o pago, sin reescribir):**

- Supabase Pro con pooler y réplicas.
- RPC pagado o propio en varias regiones.
- Redis para `Limitador`.
- Relayer propio de OpenZeppelin con más cuentas pagadoras.
- Partición de `account_movements`.
- Más copias del worker repartidas por rango de direcciones.

**Lo que ninguna arquitectura resuelve:**

- La cantidad de pagos por segundo la limita la red Stellar.
- Crear cada cuenta tiene un costo en la red que pagamos nosotros. Se mide en
  testnet y entra al modelo de negocio.

## Diseño

### 1. Crear la cuenta de dinero

1. `POST /api/cuenta/passkey/opciones`: el servidor devuelve las opciones de
   registro de WebAuthn (`rpId`, un desafío de un solo uso que vence en
   5 minutos y el @usuario como nombre).
2. El cliente crea la passkey: `navigator.credentials.create` en la web y el
   paquete de passkeys nativo en Flutter. Envía la respuesta tal cual a
   `POST /api/cuenta/crear`.
3. El servidor:
   - verifica la respuesta de registro (desafío, `rpId`, origen permitido) y
     saca de ella la clave pública secp256r1 y el `credentialId`;
   - arma él mismo el `createContractV2` con el WASM de la cuenta, el
     verificador WebAuthn y esa clave como único firmante, con la sal
     derivada de la credencial, y lo firma con el deployer compartido;
   - calcula la dirección `C…`, la envía con Channels y espera la
     confirmación;
   - registra la wallet para ese usuario y guarda el evento `cuenta_creada`.
4. La cuenta queda vinculada a quien la creó desde su sesión, sin SEP-10: el
   servidor solo vincula una dirección que él mismo desplegó en ese pedido.

Los orígenes permitidos (`PASSKEY_ORIGINS`) son el del frontend web y los de
la app (`android:apk-key-hash:…` en Android; iOS usa el del dominio).

**Tope de gasto (piloto):** si la política de tope de gasto (v0.8.0) funciona
con la regla por defecto, se instala al crear la cuenta. Valor inicial: 500
USDC por día. Si en testnet no encaja, el tope se aplica en el servidor (no
se preparan envíos por encima) y se deja anotado.

### 2. Saldo y movimientos

- Una cuenta `C…` guarda el USDC dentro del contrato de USDC (entrada
  `Balance(dirección)`), no en una trustline. `saldoEnLedger` lee esa entrada
  cuando la dirección es `C…` y conserva la lectura actual para `G…`.
- Sin entrada de saldo, el saldo es 0, no "sin activar": **ya no existe el
  paso de activar la cuenta**.
- Los movimientos no cambian: los eventos `transfer` del contrato de USDC ya
  traen direcciones `C…`.

### 3. Enviar

1. **Preparar** (`POST /api/pagos/preparar`):
   - El servidor arma `transfer(de, para, monto)` del contrato de USDC, la
     simula y obtiene la autorización sin firmar.
   - Guarda la función, la autorización, su `nonce` y el ledger en que vence
     la firma (unos 30 minutos).
   - Devuelve el **desafío**: el hash de la autorización en base64url, más el
     `credentialId` de la persona.
2. **Firmar**: el cliente pide la passkey con ese desafío
   (`navigator.credentials.get` o el paquete nativo) y la persona pone su
   huella. Envía `authenticatorData`, `clientDataJSON` y `signature`.
3. **Enviar** (`POST /api/pagos/enviar`):
   - El servidor comprueba que `clientDataJSON` traiga ese desafío, el tipo
     `webauthn.get` y un origen permitido.
   - Comprueba la firma con la clave pública guardada antes de gastar
     comisión, y la normaliza a S bajo.
   - Arma la firma en el formato de la cuenta v0.8 sobre **su propia copia**
     de la autorización: el cliente nunca manda la autorización.
   - La envía con `Remitente` (Channels) y guarda el hash que le devuelven.

**Por qué no se paga dos veces:** la red acepta cada nonce una sola vez.
Repetir el envío nunca ejecuta dos transferencias.

**Qué pasó con un envío** (reemplaza a `estadoEnRed`):

- Lo normal: el lector único guarda el evento de la transferencia y el envío
  se marca confirmado desde la base, sin consultar la red.
- Si el envío sigue dudoso, con hash conocido: `getTransaction(hash)`.
- Sin hash (por ejemplo, si se cortó la respuesta de Channels) y con la firma
  todavía vigente: si existe en la red la entrada temporal del nonce, el envío
  se ejecutó.
- Si la firma ya venció y no hay nonce ni hash: se busca entre los
  movimientos una salida al mismo destino y por el mismo monto dentro de la
  ventana. Si no aparece, el envío **no salió y ya no puede salir**, y se
  marca como fallido.

### 4. Recuperación

- Las passkeys se sincronizan con iCloud o Google, así que cambiar de teléfono
  no pierde la cuenta.
- "Agregar una llave de respaldo": el servidor arma `add_signer` con la nueva
  passkey (registrada como en el paso 1), la persona lo firma con la passkey
  actual (como en el paso 3) y Channels paga la comisión.
- La API marca `recomendar_respaldo` cuando el saldo pasa de US$50.

### 5. Datos (migración `0011_cuenta_contrato`)

- `wallets`: `kind` (`clasica` | `contrato`), `credential_id` y
  `public_key`.
- `passkey_challenges`: desafío, usuario, propósito y vencimiento. Se borra
  al usarse.
- `transfers`:
  - `func_xdr` y `auth_xdr` reemplazan a `unsigned_xdr`;
  - se agregan `auth_nonce` y `auth_expiration_ledger`;
  - `tx_hash` pasa a ser nullable, pero sigue siendo único cuando existe.
- `eventos` (outbox): id, tipo, módulo, datos jsonb, creado.
- Las migraciones planeadas (cobros, familia, rampas, grupos) corren un
  número: de la 0012 a la 0015.

### 6. Configuración nueva (servidor)

- `CHANNELS_API_KEY` y `CHANNELS_URL` (en testnet,
  `https://channels.openzeppelin.com/testnet`).
- `ACCOUNT_WASM_HASH`, `WEBAUTHN_VERIFIER` y `SPENDING_LIMIT_POLICY`.
- `PASSKEY_RP_ID` (el dominio) y `PASSKEY_ORIGINS`.

### 7. Qué se va del backend

- `abrirSesionPorWallet`, `emailDeWallet` y las rutas SEP-10. Antes se
  avisa a quienes entran con Pollar para que pongan contraseña.
- El fondeo con XLM y trustline del registro.

El registro queda en dos pasos: crear la cuenta de dinero y elegir @usuario.

### 8. Abuso y costos

- Cada envío cuesta comisión que paga nuestra clave de Channels, y Channels
  pone un límite diario por clave.
- Para no agotarlo: el límite actual de 10 preparaciones por minuto, más un
  máximo de 50 envíos al día por persona y 3 creaciones de cuenta al día por
  IP.

## Pruebas

- Unitarias (`dominio/`, sin mocks):
  - armar el `createContractV2` con el WASM, el verificador y la sal
    esperados;
  - rechazar un desafío vencido, usado, de otro usuario o de otro propósito;
  - rechazar un `clientDataJSON` con otro desafío, otro tipo u otro origen;
  - rechazar una firma que no corresponde a la clave guardada;
  - normalizar una firma con S alto;
  - el estado del envío con hash, con nonce, vencido sin rastro y vencido con
    movimiento;
  - el saldo de una cuenta `C…`.
- En la base (PGlite): la migración 0011.
- Testnet real (script como `pagos:probar`), con una passkey simulada en
  Node:
  - crear dos cuentas;
  - enviar entre ellas;
  - repetir el envío y comprobar que no se paga dos veces;
  - firmar otro desafío y comprobar que se rechaza.

## Qué queda a criterio de quien construye

- La librería de WebAuthn del servidor (por ejemplo `@simplewebauthn/server`).
- Si se reutilizan funciones de `smart-account-kit` en Node para armar la
  creación y la firma, o se escriben con `stellar-sdk`.
- Los textos de los errores, con el tono actual.

## Orden de construcción

0. Estructura en capas: mover `pagos` y `cuenta` a `lib/modulos/`, sin cambiar
   comportamiento, y agregar la regla de ESLint.
1. Lector único y Realtime, sobre las cuentas actuales. La API deja de
   consultar la red para los movimientos.
2. Interfaces `Limitador` y `Remitente`, y la tabla `eventos`.
3. Creación de la cuenta con passkey y su saldo.
4. Envíos con autorización firmada.
5. Llave de respaldo y salida de Pollar.

## Decisiones tomadas por Claude (revisar)

- El servidor arma todo y el cliente solo usa la passkey, porque Flutter no
  puede usar el kit de JavaScript.
- El worker vive en este repositorio y se despliega en un servicio de procesos
  permanentes.
- Comisiones con el servicio administrado de Channels, no con un relayer
  propio.
- Crédito pasa a la E3c.
- Tope de gasto de 500 USDC por día en el piloto.
- Las cuentas `G…` de prueba de Pollar no se migran.
- El login sigue en Supabase.
