# Voz y tono de PrimerPaso

Esta guía es para quien escribe un texto que ve un cliente: errores de la API, pantallas de la web y de la app y notificaciones. La API devuelve el mensaje en `error`, y las apps lo muestran tal cual. Por eso el texto se escribe bien una sola vez, aquí.

## Cómo hablamos

- **De tú, en español de Bolivia.** "Tu saldo", "ingresa", "pide un código".
- **Palabras de todos los días.** Si una palabra no la diría un cajero de banco, no va.
- **Primero qué pasó, después qué hacer.** "Tu saldo no alcanza para este envío: te faltan $ 2,50."
- **Frases cortas y sin culpa.** Sin "error", sin "inválido" y sin disculpas largas.
- **Montos completos.** `dinero()` da `$ 1.234,50`. Cuando falta dinero, se dice cuánto.

## Palabras

| No decimos | Decimos |
|---|---|
| wallet, dirección Stellar | tu cuenta |
| USDC, stablecoin | dólares |
| trustline | activar la cuenta para recibir dólares |
| transacción, XDR, hash | operación, envío, pago |
| firmar la transacción | confirmar con tu passkey |
| blockchain, on-chain | registro público |
| pool, liquidez | fondos para prestar |
| email | correo |
| KYC | verificar tu identidad |
| stroops | nunca se muestra; se convierte con `dinero()` |

"Passkey" se queda: es el nombre que el teléfono le muestra al cliente.

## Errores

1. **El mensaje dice qué hacer.** No sirve "Código inválido". Sirve "Ese código no sirve o ya venció. Pide uno nuevo y usa el último que llegue".
2. **Lo interno no se muestra.** Un `Error` común llega como 500 con un texto genérico; el detalle va a `console.error`. Solo `ErrorApi` lleva texto para el cliente.
3. **Los fallos de la red dicen si se movió dinero.** Por ejemplo: "No pudimos completar el pago. No se movió dinero; intenta de nuevo".
4. **Validación:** `mensajeDeValidacion()` da el primer problema en español, como "Revisa el monto", y nunca el texto de zod.
5. **Los errores del contrato** pasan por `traducirError()` en `lib/cadena/soroban.ts`. Un código sin traducir da un mensaje genérico, nunca `#número`.

## Lo que lo comprueba

- `lib/comun/textos-cliente.test.ts` falla si un `ErrorApi` o un `errorJson` de una ruta de clientes lleva jerga. Las rutas del equipo (admin, settings, revisión) pueden usar términos técnicos.
- `lib/comun/api.test.ts` revisa que los errores de contrato lleguen traducidos.

## Para el equipo

En el panel del equipo sí se usan términos técnicos (hash, liquidez, KYC), porque quien lo usa los necesita para operar. Aun así, cada mensaje dice qué hacer.
