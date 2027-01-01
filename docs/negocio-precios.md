# Precios: competitivos y rentables

Regla: cada precio es **igual o más bajo** que el de Meru y Revolut para el
mismo servicio, y **nunca deja pérdida**. La prueba
`lib/negocio/tarifas.test.ts` lo revisa para el cambio a bolivianos: si alguien
sube una tarifa por encima de Meru o la baja por debajo del costo, falla.

Las tarifas de la competencia salen de páginas públicas y de comparativas de
diciembre de 2026. Cambian seguido: hay que confirmarlas en sus apps antes de
usarlas en publicidad.

## Comparación

| Servicio | Meru | Revolut | PrimerPaso |
| --- | --- | --- | --- |
| Abrir y mantener la cuenta | Gratis | Standard gratis | Gratis |
| Enviar entre usuarios | Gratis | Gratis | Gratis |
| Cobrar por QR o enlace | QR gratis (según la fuente) | — | Gratis |
| Pasar dólares a Bs | 1% + US$1 | Gratis hasta US$1.000 al mes; después 0,5% (no opera en Bs) | 1%, mínimo US$1. Plan Familia: 0,6%, mínimo US$0,80 (llega con Stereum) |
| Enviar a otra billetera | 1% + US$1 | — | US$0,50. Plan Familia: 3 gratis al mes (todavía no está en la app) |
| Plan pagado | — | Plus: US$3,99 por persona al mes | Familia: US$2,99 al mes para 5 personas, gratis en el piloto |
| Crédito | No ofrece | No ofrece en Bolivia | 8% al año + 1% de apertura, con garantía |

Referencia de crédito en Bolivia: bancos múltiples entre 7% y 17% al año;
cooperativas y microfinancieras, muchas por encima de 20% (tablas del BCB,
2026).

## Margen del cambio a bolivianos

Costo supuesto por operación: US$0,75 (US$0,60 del proveedor y US$0,15 de red
y operación). Se reemplaza por la cotización real de Stereum cuando llegue.

| Monto | Meru | PrimerPaso | Margen | Plan Familia | Margen |
| --- | --- | --- | --- | --- | --- |
| US$50 | 1,50 | 1,00 | 0,25 | 0,80 | 0,05 |
| US$100 | 2,00 | 1,00 | 0,25 | 0,80 | 0,05 |
| US$200 | 3,00 | 2,00 | 1,25 | 1,20 | 0,45 |
| US$500 | 6,00 | 5,00 | 4,25 | 3,00 | 2,25 |

Consecuencias:

- PrimerPaso es más barato que Meru en todos los montos y en los dos planes.
- Los montos chicos casi no dejan margen. Conviene que la gente guarde su saldo
  y pague dentro de la app, donde no hay costo de proveedor.
- Si el costo real supera US$0,80, el plan Familia pierde en montos chicos: la
  prueba falla y hay que subir su mínimo.

## Plan Familia

- US$2,99 al mes para hasta 5 personas: US$0,60 por persona, frente a US$3,99
  por persona de Revolut Plus.
- Gratis hasta terminar el piloto. Se empieza a cobrar solo cuando el 30% de
  las familias lo usa en el mes y hay al menos 10 familias (con menos, el
  porcentaje no dice nada). Las reglas están en `lib/negocio/planes.ts`.
- Beneficios: cambio a Bs más barato, 3 envíos gratis a otras billeteras,
  límites por miembro para padres y un reporte mensual de la familia.

## Pendiente de decisión

El modelo de negocio original decía crédito al 12% al año + 2% de apertura
(1% con plan Familia). El contrato, la web y las preguntas frecuentes usan 8% +
1% para todos. El 8% + 1% es más competitivo (entra en el rango de los bancos y
muy por debajo de las microfinancieras) y, como cada préstamo tiene garantía
del 125%, el riesgo es bajo. Cambiar la tasa o tener una comisión distinta por
plan exige tocar el contrato: lo decide Dilan.

## Fuentes

- [Meru vs Takenos (blog de Meru)](https://getmeru.com/blog/comparativas/meru-vs-takenos/)
- [Meru en billeteras.io](https://billeteras.io/billeteras/meru)
- [Cuentas en dólares desde Bolivia 2026 (Paralelo Bolivia)](https://paralelobolivia.com/cuentas-en-dolares-bolivia)
- [Revolut Review 2026 (wellkeptwallet)](https://wellkeptwallet.com/revolut-review/)
- [Revolut Review 2026 (jeangalea)](https://jeangalea.com/revolut-review/)
- [Tasas de interés de hogares, BCB, julio de 2026](https://www.bcb.gob.bo/webdocs/tasas_interes/Tss_Nominales_HOGAR_08.07.26.pdf)
