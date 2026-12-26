# Escala: cómo responde la API con millones de personas

Lo que hace lenta a la API no es Postgres: cada consulta tarda menos de 1 ms
dentro de la base (`pg_stat_statements`). Lo que pesa es **cuántos viajes en
serie** hace cada pedido (cada uno cuesta lo que tarde la red hasta Supabase,
unos 200 ms desde Bolivia) y **cuántas filas viajan**. Las reglas de abajo
salen de eso.

## Reglas del código

1. **Un pedido, la menor cantidad de viajes.** Si una pantalla necesita datos
   de varias tablas, se juntan en una función de la base (`sesion_de`,
   `movimientos_de`, `resumen_cartera`) o se piden en paralelo. Nunca uno
   después de otro si no dependen entre sí.
2. **Las sumas y conteos los hace la base.** No se traen filas para sumarlas
   en el servidor. Si la lista puede crecer, lleva `.limit()`.
3. **Cada consulta usa un índice.** Filtros por persona: índice que empieza
   por `profile_id`/`student_id`/`collector_id` y sigue por la fecha del
   orden. Estados que se consultan poco y crecen (pendientes, abiertos, sin
   leer): índice parcial (`where status = 'pending'`), que solo guarda lo vivo.
4. **Sin `case` en el `where`.** Postgres no elige índice así: una consulta
   por caso (ver `buscar_clientes`, 0023). Para buscar texto en medio de un
   nombre, trigramas (`pg_trgm` + GIN).
5. **Despliegue sin orden.** Una función nueva de la base se usa con
   respaldo: si responde `PGRST202` (todavía no existe) se lee por partes
   como antes. Se puede desplegar la API antes que la migración.
6. **Llamadas a la red con tope.** Listas que consultan Stellar por fila usan
   `mapearConTope` (8 a la vez) para no disparar el límite del RPC.
7. **Lo que casi no cambia, en memoria.** `cachePorClave`/`cacheUnica`
   (`lib/comun/cache.ts`): parámetros del negocio 30 s, una sola carga a la vez
   por clave. Al cambiarlos se olvida la copia.
8. **Las tablas no crecen sin límite.** `limpiar_datos_viejos` (cron diario)
   borra por lotes desafíos vencidos, intentos, avisos leídos viejos y eventos
   ya procesados.

## Medir

Toda respuesta lleva `Server-Timing` con el total y las fases (`sesion`,
`limite`, `red`). En el navegador se ve en la pestaña Red → Tiempos.

```bash
npm run build && npx next start -p 3100
MEDIR_EMAIL=... MEDIR_PASSWORD=... node scripts/medir-latencia.mjs http://localhost:3100 15 1
```

El script muestra p50 y p95 por ruta y por fase. Cerrar después la sesión de
la cuenta de prueba.

## Infraestructura (cuando haga falta)

El código ya está listo para esto: no hay que tocarlo, solo configurar.

| Necesidad | Qué hacer | Qué usa el código |
|---|---|---|
| Muchas funciones abiertas a la vez | Conectar por PostgREST (ya es así) o, para scripts, por el pooler de Supabase en modo transacción (puerto 6543) | La API no abre conexiones directas: todo va por HTTP a PostgREST |
| El panel compite con los pagos | Crear una réplica de lectura y poner su URL en `SUPABASE_READ_URL` | `supabaseLectura()`: métricas, búsqueda, auditoría, operación |
| Varias instancias de la API | Ninguna: la API no guarda estado entre pedidos. Las cachés en memoria son por instancia y vencen solas | `lib/comun/cache.ts` |
| Leer la red una sola vez | `LECTOR_ACTIVO=true` con el lector corriendo | `docs/lector.md` |
| Tablas de historial enormes (`audit_logs`, `account_movements`, `eventos`) | Particionar por mes, por su columna de fecha, cuando pasen de ~50 millones de filas | Las consultas ya filtran por persona y fecha: siguen sirviendo con particiones |

### Particionado

Hoy no conviene: con pocas filas solo agrega trabajo. Cuando una tabla de
historial pase de decenas de millones de filas, el plan es:

1. Crear la tabla nueva `... partition by range (<fecha>)` con particiones
   mensuales y una por defecto.
2. Copiar por lotes, cambiar el nombre en una transacción corta.
3. Borrar meses viejos es `drop table` de la partición: instantáneo, sin
   `delete` masivo.

Las llaves únicas de una tabla particionada deben incluir la columna de
partición: revisar `eventos.clave` y `account_movements` antes de hacerlo.
