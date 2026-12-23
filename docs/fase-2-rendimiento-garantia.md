# Fase 2: rendimiento de la garantía

## Objetivo

Permitir que una parte elegible de la garantía genere rendimiento en Stellar
Testnet mediante una bóveda DeFindex con una estrategia Blend. El reparto de
referencia es 75% del rendimiento neto realizado para el depositante y 25% para
PrimerPaso (`yield_share_platform_bps = 2500`). El rendimiento es variable y no
se debe presentar como una tasa garantizada.

Esta fase no cambia la red Testnet a Mainnet ni mueve fondos reales.

## Estado actual del software

**Implementación local completada el 6 de diciembre de 2026; no desplegada ni aceptada en Testnet.**

- El contrato puede habilitar una sola bóveda DeFindex inmutable. Al configurarla,
  consulta get_assets() y acepta únicamente una bóveda de un activo cuyo contrato
  coincida con el USDC del préstamo. Sin configuración, el préstamo conserva la
  ruta existente y no intenta invertir garantías.
- Al abrir un préstamo, calcula una reserva usando el principal pendiente, el
  interés impago más el interés simple de los periodos contratados que quedan y un
  recargo conservador. Solo deposita en la bóveda el excedente sobre esa reserva,
  y únicamente si supera 1.000 stroops. El depósito usa invest = true; la bóveda
  y sus estrategias se administran según su propia configuración.
- Los pagos liberan primero efectivo que excede la nueva reserva necesaria. La
  parte liberada que siga respaldada por participaciones se convierte en un
  reclamo identificable del depositante. En una liquidación, la reserva cubre el
  cobro; el efectivo sobrante se devuelve y las participaciones restantes quedan
  como reclamo.
- El depositante firma claim_collateral para rescatar su reclamo. Si la bóveda
  está pausada o no puede entregar liquidez, la transacción revierte y el reclamo
  sigue pendiente. La pausa de PrimerPaso no bloquea un rescate firmado por el
  depositante. El rescate solo se completa al recibir un importe positivo en USDC. Si la bóveda no puede entregar una cantidad positiva, el reclamo permanece pendiente y puede quedar así indefinidamente tras una pérdida total; la plataforma no cobra rendimiento sobre pérdidas.
- El contrato registra ganancia solo al recibir USDC. Del rendimiento positivo
  realizado asigna 75% al depositante y 25% a la plataforma por defecto. Cada
  reclamo conserva el porcentaje vigente al abrir el préstamo.
- Para que la reserva tenga un límite, el interés simple deja de devengarse al
  completarse los periodos contratados. El recargo de mora sigue su regla aparte.
  Este cambio afecta la política de préstamos y debe quedar aprobado antes de
  actualizar un despliegue existente.
- La migración 0006_rendimiento_defindex.sql agrega posiciones, reclamos,
  movimientos de reserva, permisos de servidor y un resumen administrativo. El
  indexador registra los eventos con claves únicas; si reintenta una proyección,
  recalcula reservas e ingresos desde filas idempotentes.
- El detalle del préstamo muestra los reclamos al depositante y permite firmar
  el rescate con su wallet. El panel admin reúne reserva líquida registrada,
  rendimiento realizado, reparto, ingresos de plataforma y reclamos pendientes.
  La lectura de DeFindex sigue siendo de solo lectura y no presenta APY.

## Modelo de liquidez implementado

La reserva se calcula en stroops, con redondeo hacia abajo por periodo igual al
cálculo de interés del contrato:

1. capital_pendiente = principal - principal_pagado.
2. periodos_restantes = cuotas_contratadas - periodos_devengados.
3. interes_maximo = interes_impago + interes_por_periodo(capital_pendiente) × periodos_restantes.
4. deuda_maxima = capital_pendiente + interes_maximo + recargo_conservador(deuda).
5. invertible = max(0, garantia_bloqueada - deuda_maxima).

Si el excedente invertible no supera 1.000 stroops, se mantiene toda la garantía
en el contrato. La reserva cubre el máximo bajo los términos y límites guardados
para ese préstamo; no evita pérdidas del activo invertido ni reemplaza la
verificación de colateral suficiente.

En un pago, el efectivo se libera solo hasta reserva_actual - reserva_requerida.
Si la garantía proporcional a devolver supera ese efectivo, el remanente se
representa con participaciones y un reclamo separado. El monto pagado por ese
reclamo puede ser menor o mayor que su base nominal y puede tardar si la bóveda o
la estrategia no tiene liquidez.

## Compatibilidad y aceptación en Testnet

La implementación no elimina el bloqueo de activo descubierto en la inspección
anterior. El préstamo actual usa el token USDC de prueba de PrimerPaso
(CAPMNKFCRHNSIVOSQU3M65NEOYTYWT5VZJXQT5YAG3LYKKKMMZGKDX7J), mientras que la
bóveda DeFindex USDC consultada en Testnet reportó BlendUSDC
(CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU). Son contratos
distintos; el contrato rechazará esa bóveda si se intenta configurarla. Se
conserva el NEXT_PUBLIC_USDC_CONTRACT_ID actual.

Por ese motivo, el cambio queda opcional y el contrato existente no debe recibir
la dirección de esa bóveda. Para habilitar la integración se requiere primero
crear o seleccionar una bóveda con el mismo activo que use el préstamo, comprobar
su estrategia, roles, comisiones, liquidez de retiro y activo vigente, y desplegar
una instancia aislada con ese USDC. Las direcciones de Testnet son temporales;
la guía de DeFindex anuncia un reinicio de la red el 16 de diciembre de 2026, por
lo que deben verificarse de nuevo después del reinicio.

Las pruebas añadidas usan un contrato mock local de bóveda para verificar activo
incompatible, depósito, pago parcial, rendimiento, pausa, pérdida, liquidación y
reintento del indexador. No se enviaron operaciones a Testnet. Antes de aceptar
esta fase en Testnet faltan pruebas integradas con una bóveda compatible para
pago parcial y total, mora, liquidación, estrategia pausada, falta de liquidez,
pérdida, recuperación y rescate posterior.

## Límites y riesgos que siguen abiertos

- Las estrategias de Blend y la propia bóveda pueden sufrir pérdidas o quedarse
  sin liquidez para retiros; el reclamo no equivale a efectivo disponible.
- La comisión se calcula solo sobre la ganancia positiva que se realizó en USDC;
  no se estima rendimiento futuro ni APY.
- Un error del adaptador o un cambio en la interfaz de DeFindex puede revertir la
  transacción que abre el préstamo. La bóveda queda fija para evitar que una
  actualización de dirección deje participaciones aisladas.
- El límite de interés al plazo contractual cambia el tratamiento de deuda
  vencida. Revisar esa política, los límites de parámetros y el tratamiento
  legal/contable antes de cualquier actualización de un contrato desplegado.
- La instancia local no está auditada. No debe migrarse a Mainnet sin revisión
  independiente del contrato, estrategia, economía, permisos y UI de rescates.
## Referencias técnicas

- [Integración de Blend: selección de pool, datos y depósitos/retiros](https://docs.blend.capital/tech-docs/integrations/integrate-pool)
- [Retiros de Blend y disponibilidad de liquidez](https://docs.blend.capital/users/lending-borrowing/lending)
- [DeFindex Sandbox: activo, red y contratos Testnet](https://docs.defindex.io/integration-guide/sandbox)
- [Bóvedas DeFindex: estrategias, retiros y rescates](https://docs.defindex.io/products/vaults)
- [Riesgos y auditorías de DeFindex](https://docs.defindex.io/advanced-documentation/risks-and-audits)
