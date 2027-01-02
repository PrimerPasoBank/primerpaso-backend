# Plan de mejoras: 26 de diciembre de 2026 al 10 de enero de 2027

Un tema por día, en los tres repositorios:

- **[C]** `primerpaso-contracts`
- **[B]** `primerpaso-backend`
- **[F]** `primerpaso-frontend`

Cada línea de la lista de un día es un cambio con sentido propio y su propio
commit (algunas llevan además su prueba en el mismo commit). La meta es un
mínimo de 30 commits por día y, cuando el trabajo real lo permita, entre 50 y 80.

## Reglas para todos los días

1. **Commits reales.** Un commit es un cambio que se puede revisar, aprobar o
   rechazar por sí solo. Nada se parte a propósito para sumar commits. Si el
   trabajo real de un día no llega al mínimo, se dice y se compensa con el
   tema del día siguiente.
2. **Al empezar el día** se lee el código que toca el tema y se ajusta la
   lista: se quita lo que ya existe y se agrega lo que aparezca.
3. **Cada cambio de comportamiento lleva su prueba** (vitest, `cargo test` o
   e2e). Antes de cerrar el día: suites completas, tsc, eslint y build en
   verde.
4. **Autor: Dilan, sin coautor.** Mensajes con prefijo convencional y en tono
   de tarea ya hecha ("se agregó…"). El push lo hace Dilan.
5. **Contratos:** los cambios mantienen la compatibilidad del almacenamiento
   y del ABI que usa el backend. Desplegar o actualizar (`upgrade`) en
   testnet lo decide Dilan; no se hace por cuenta propia.
6. **UI:** antes de tocar código de Next se leen las guías de
   `node_modules/next/dist/docs/`. Se mantienen los colores y la tipografía
   de la marca. La web del cliente es de escritorio y debe seguir siendo
   usable en pantallas angostas.

## Principios de la UI (para todos los días)

- **Palabras de todos los días.** "Enviar", "Cobrar", "Tu dinero", "Te
  pidieron". Nunca "transacción", "wallet", "stroops", "XDR" ni "trustline"
  en la vista del cliente.
- **Una acción principal por pantalla.** Siempre visible, con un verbo que
  diga qué pasa: "Enviar Bs 50 a Ana", no "Confirmar".
- **Montos y fechas como en Bolivia.** `Bs 1.234,50`, `25 dic`, "hoy",
  "ayer".
- **Cada error dice qué hacer.** "Tu saldo no alcanza: te faltan $ 3,20",
  nunca "Error 400".
- **Pantallas vacías que invitan a actuar**, no que solo dicen "no hay nada".
- **Patrones conocidos** de las apps de banca y billeteras que la gente ya
  usa: saldo arriba, accesos rápidos, lista de movimientos por día, recibo
  después de pagar.

---

## Día 1 · Vie 26 dic: lenguaje claro en toda la app

**Objetivo:** que cualquier persona entienda cada texto sin explicación.

1. [F] Glosario de la app (`lib/negocio/textos.ts`): un único nombre para cada concepto.
2. [F] Inicio: títulos y descripciones con el glosario.
3. [F] Enviar: textos de cada paso y del botón final con el monto y el nombre.
4. [F] Recibir: explicar en una línea cómo te pagan.
5. [F] Cobrar: texto del enlace y del QR en lenguaje simple.
6. [F] Movimientos: nombres de cada tipo de movimiento ("Te envió", "Pagaste cuota").
7. [F] Familia: textos de invitar, pedir y aceptar.
8. [F] Crédito: explicar la garantía y la cuota sin términos financieros.
9. [F] Perfil: secciones con nombres de todos los días.
10. [F] Avisos: revisar el texto de cada aviso (`lib/creditos/avisos.ts`).
11. [F] Errores de la API: traducir los códigos conocidos a frases accionables.
12. [F] Estados de carga con texto ("Buscando tu saldo…") en lugar de "…".
13. [F] Estados vacíos de Movimientos con una acción para empezar.
14. [F] Estados vacíos de Cobrar, Familia y Crédito.
15. [F] Formato de montos: miles con punto y decimales con coma en toda la app.
16. [F] Fechas relativas ("hoy", "ayer", "hace 3 días") en las listas.
17. [B] Mensajes de error de Enviar con el dato que falta ("te faltan $ X").
18. [B] Mensajes de error de Cobros con la siguiente acción posible.
19. [B] Mensajes de error de Familia (cupo lleno, ya estás en otra).
20. [B] Mensajes de error de Crédito (KYC, garante, monto fuera de rango).
21. [B] Mensajes del ingreso y el registro sin términos técnicos.
22. [B] Prueba que impide palabras técnicas en los mensajes dirigidos al usuario.
23. [F] Prueba que impide palabras técnicas en los textos de las pantallas del cliente.
24. [F] Landing: titular y beneficios con la misma voz que la app.
25. [F] FAQ: preguntas reales (¿es seguro?, ¿cuánto cuesta?, ¿qué pasa si pierdo el celular?).
26. [F] Correos y avisos: tratamiento de "tú" en todos los textos.
27. [B] Avisos del servidor (`notificar`): payload con el texto listo y el dato clave.
28. [F] Panel del equipo: textos internos claros para el operador.
29. [B] `docs/voz-y-tono.md`: guía de escritura para la app y la web.
30. [F] Accesibilidad de textos: `aria-label` descriptivos en los botones con ícono.

## Día 2 · Sáb 27 dic: Inicio y navegación

**Objetivo:** abrir la app y saber en 3 segundos cuánto tengo y qué puedo hacer.

1. [F] Inicio: saldo grande con opción de ocultarlo (ojo), que se recuerda.
2. [F] Accesos rápidos: Enviar, Recibir, Cobrar, Pedir, en el orden de uso.
3. [F] "Pendientes" en el Inicio: pedidos por pagar, cuota próxima, KYC.
4. [F] Últimos movimientos agrupados por día con "Ver todos".
5. [F] Barra lateral: sección activa clara y atajos de teclado.
6. [F] Encabezado: nombre, @usuario copiable y campana.
7. [F] Navegación angosta: barra inferior con las 4 secciones principales.
8. [F] Migas de pan en las pantallas de segundo nivel (detalle de préstamo).
9. [F] Volver atrás conserva el lugar en la lista (scroll restaurado).
10. [F] Primer ingreso: recorrido guiado de 3 pasos que se puede saltar.
11. [F] Cuenta sin passkey: tarjeta única que explica por qué crearla.
12. [F] Cuenta congelada: aviso con el motivo y cómo contactar.
13. [F] Skeletons con la forma real del Inicio en lugar de spinners.
14. [F] Prefetch de las secciones de la barra lateral.
15. [B] `/api/cuenta/resumen` incluye los pendientes en el mismo viaje.
16. [B] Prueba de que los pendientes respetan la privacidad entre familiares.
17. [F] Indicador "sin conexión" y reintento automático al volver.
18. [F] Saldo en Bs aproximado debajo del saldo en USD (cotización configurable).
19. [B] `/api/cotizacion`: cotización USD→Bs con caché y su fuente.
20. [B] Parámetro de cotización en `platform_settings` con auditoría al cambiarlo.
21. [F] Saludo según la hora ("Buenos días, Ana").
22. [F] Perfil: datos de la cuenta, seguridad y ayuda separados.
23. [F] Ayuda: página con contacto y preguntas frecuentes dentro de la app.
24. [F] Página 404 y de error con un camino de vuelta al Inicio.
25. [F] Títulos de pestaña por sección (`metadata`).
26. [F] e2e: Inicio con saldo, pendientes y movimientos.
27. [F] e2e: navegación completa en escritorio y en angosto.
28. [F] Prueba unitaria del agrupado por día.
29. [F] Prueba unitaria de la conversión a Bs y su redondeo.
30. [F] Foco visible y orden de tabulación en la barra lateral.

## Día 3 · Dom 28 dic: Enviar y Recibir

**Objetivo:** enviar dinero como en las apps que la gente ya conoce: a quién, cuánto, listo.

1. [F] Enviar en 3 pasos: a quién → cuánto → confirmar.
2. [F] Contactos recientes (las últimas 8 personas) como primera opción.
3. [B] `/api/pagos/recientes`: personas a las que enviaste, con índice.
4. [B] Migración: índice de los destinatarios recientes por remitente.
5. [F] Buscar por @usuario con sugerencias mientras escribes.
6. [B] Búsqueda de usuarios por prefijo con índice y límite.
7. [F] Teclado de monto con botones rápidos ($ 5, $ 10, $ 20, Todo).
8. [F] Validación en vivo del saldo antes de seguir.
9. [F] Nota opcional con sugerencias ("Almuerzo", "Pasaje").
10. [F] Pantalla de confirmación con foto o iniciales y nombre completo.
11. [F] Recibo después de enviar: monto, a quién, fecha y código.
12. [F] Compartir el recibo (texto o imagen).
13. [B] `/api/pagos/[id]/recibo`: datos del recibo con permiso por persona.
14. [F] Enviar de nuevo a la misma persona desde el recibo.
15. [F] Estado "en camino" con explicación si la red tarda.
16. [F] Recibir: QR grande, @usuario y enlace para compartir.
17. [F] Recibir: monto opcional en el QR.
18. [F] Descargar el QR como imagen.
19. [B] Límites diarios por persona configurables (anti-fraude).
20. [B] Aviso al receptor con el nombre de quien envió y la nota.
21. [B] Idempotencia de enviar documentada y probada con doble clic.
22. [F] Evitar doble envío: botón bloqueado mientras se firma.
23. [F] Mensajes de passkey cancelada o fallida con reintento.
24. [B] Prueba: no se puede enviar a una cuenta congelada.
25. [B] Prueba: no se puede enviar a uno mismo.
26. [F] e2e: enviar a un contacto reciente.
27. [F] e2e: enviar buscando un @usuario nuevo.
28. [F] e2e: recibir y ver el aviso.
29. [F] Prueba del teclado de monto (decimales, máximo, coma).
30. [B] `docs/api-pagos.md` con ejemplos para la app móvil.

## Día 4 · Lun 29 dic: Movimientos

**Objetivo:** encontrar cualquier movimiento en segundos.

1. [F] Lista agrupada por día con el total del día.
2. [F] Filtros: todos, entradas, salidas, crédito.
3. [B] Filtro por tipo en `movimientos_de` con índice.
4. [F] Búsqueda por nombre, nota o monto.
5. [B] Búsqueda en movimientos con límite y keyset.
6. [F] Detalle de un movimiento en panel lateral.
7. [B] `/api/movimientos/[id]`: detalle con permiso.
8. [F] Exportar el mes a CSV.
9. [B] `/api/movimientos/exportar`: CSV con tope de filas y de frecuencia.
10. [F] Resumen del mes: entró, salió, diferencia.
11. [B] Función de la base para el resumen mensual.
12. [F] Scroll infinito con "Cargar más" accesible.
13. [F] Íconos por tipo con texto alternativo.
14. [F] Movimiento nuevo resaltado unos segundos al llegar por Realtime.
15. [B] Prueba del cursor en los bordes (mismo segundo, último de la página).
16. [B] Migración: índice para el filtro por dirección.
17. [F] Enlace "ver en la red" solo dentro del detalle y con explicación.
18. [F] Copiar el código del movimiento.
19. [F] Estado vacío por filtro ("No enviaste dinero este mes").
20. [B] Tipos de movimiento como enum en el dominio (`lib/pagos/describir.ts`).
21. [B] Refactor de `describir` en funciones puras por tipo.
22. [B] Prueba de cada tipo de movimiento con un caso real.
23. [F] e2e: filtrar y buscar.
24. [F] e2e: abrir el detalle y volver.
25. [F] e2e: exportar CSV.
26. [F] Prueba del agrupado con zona horaria de La Paz.
27. [B] Prueba de permisos del detalle (otro usuario da 404).
28. [B] Medición del endpoint de búsqueda con `Server-Timing`.
29. [B] `docs/api-movimientos.md`.
30. [F] Teclado: flechas para recorrer la lista y Enter para abrir el detalle.

## Día 5 · Mar 30 dic: Cobrar y pagar un cobro

**Objetivo:** que cobrar sea tan fácil como compartir un enlace.

1. [F] Crear cobro en una sola pantalla: concepto, monto y vencimiento.
2. [F] Plantillas de cobro frecuentes (repetir el último).
3. [F] Compartir por WhatsApp con el texto listo.
4. [F] QR del cobro listo para imprimir (tamaño de mostrador).
5. [F] Lista de cobros con estados de colores y texto.
6. [F] Cancelar un cobro con confirmación clara.
7. [F] Página pública de pago: quién cobra, por qué y cuánto, sin distracciones.
8. [F] Pagar sin cuenta: explicar en un paso cómo crearla.
9. [F] Cobro vencido o pagado: mensaje claro en la página pública.
10. [B] Cobro con monto abierto (el que paga elige).
11. [B] Migración: cobros con monto abierto.
12. [B] Totales cobrados del mes en una consulta.
13. [F] Resumen de lo cobrado en el mes.
14. [B] Aviso al cobrador cuando le pagan, con el nombre.
15. [B] Prueba: un cobro no se paga dos veces (carrera).
16. [B] Prueba: un cobro cancelado no se puede pagar.
17. [B] Límite de cobros abiertos configurable.
18. [F] Copiar el enlace con confirmación visible.
19. [F] Página pública con metadatos para la vista previa en WhatsApp.
20. [B] `/api/cobros/[codigo]` cacheable sin datos personales.
21. [B] Rate limit de la página pública por IP.
22. [F] e2e: crear, compartir y cancelar.
23. [F] e2e: pagar desde la página pública.
24. [F] e2e: cobro vencido.
25. [B] Prueba del código del cobro (no adivinable, sin caracteres confusos).
26. [F] Accesibilidad del QR (texto alternativo con el enlace).
27. [B] Refactor del módulo de cobros: dominio sin dependencias de la base.
28. [B] Actualizar `docs/api-cobros.md`.
29. [F] Prueba del formato del mensaje para compartir.
30. [F] Estado vacío con ejemplo de uso ("Cobra el almuerzo a tus compañeros").

## Día 6 · Mié 31 dic: Familia

**Objetivo:** que una familia se arme y se use en un minuto.

1. [F] Crear familia con nombre sugerido (apellido).
2. [F] Invitar por @usuario con sugerencias.
3. [F] Invitación recibida: aceptar o rechazar desde el Inicio.
4. [F] Miembros con iniciales, rol y botón de enviar.
5. [F] Pedir dinero a un familiar en 2 pasos.
6. [F] Pedido recibido: pagar con un toque o rechazar con motivo.
7. [B] Motivo opcional al rechazar un pedido.
8. [B] Migración: motivo de rechazo.
9. [F] Salir de la familia con explicación de lo que pasa.
10. [B] Transferir la administración antes de salir (dueño).
11. [B] Prueba: el dueño no sale sin transferir.
12. [F] Historial de pedidos de la familia.
13. [B] Límite mensual opcional por miembro (control para padres).
14. [B] Migración: límites por miembro.
15. [F] Configurar límites en la pantalla de la familia.
16. [B] Prueba: el límite bloquea el pedido que lo pasa.
17. [B] Avisos a la familia con el nombre de quien hizo cada cosa.
18. [F] Estado vacío que explica para qué sirve la familia.
19. [B] Refactor: reglas de familia en el dominio puro.
20. [B] Prueba de privacidad: un miembro no ve los saldos de los otros.
21. [F] e2e: crear, invitar y aceptar.
22. [F] e2e: pedir y pagar.
23. [F] e2e: salir de la familia.
24. [B] RLS de `family_members` revisada con prueba.
25. [B] Índices de familia revisados con `explain`.
26. [B] Actualizar `docs/api-familia.md`.
27. [F] Accesibilidad de la lista de miembros.
28. [F] Confirmaciones con el nombre de la persona.
29. [B] Garante desde la familia: aviso al familiar.
30. [F] Ayuda contextual "¿Qué puede ver mi familia?".

## Día 7 · Jue 1 ene: Crédito para quien nunca pidió uno

**Objetivo:** pedir un crédito entendiendo cada número.

1. [F] Simulador con la cuota en Bs y en USD.
2. [F] Explicación visual de la garantía (qué se bloquea y cuándo vuelve).
3. [F] Pasos del crédito como línea de tiempo con el paso actual.
4. [F] Requisitos en una lista con su estado (KYC, garante, saldo).
5. [F] Resumen antes de firmar: total a pagar, cuotas y fechas.
6. [F] Calendario de cuotas.
7. [F] Pagar cuota con el monto ya puesto.
8. [F] Pago adelantado con el ahorro de interés visible.
9. [B] Cotización de pago adelantado en la API.
10. [B] Recordatorio de cuota 3 días antes (aviso).
11. [B] Cron de recordatorios con índice de cuotas por vencer.
12. [B] Migración: marca de recordatorio enviado.
13. [F] Atraso: cuánto debes, el recargo y cómo ponerte al día.
14. [F] Historial crediticio (puntaje del contrato `history`) explicado.
15. [B] `/api/credito/historial` con el puntaje y su explicación.
16. [F] Garante: qué respalda y qué pasa si el estudiante no paga.
17. [B] Prueba: el cálculo de la cuota coincide con el contrato.
18. [B] Prueba: redondeo de centavos en todas las cuotas.
19. [F] Prueba del simulador contra casos del contrato.
20. [F] e2e: pedir crédito completo con garante de la familia.
21. [F] e2e: pagar una cuota.
22. [F] e2e: cuota atrasada.
23. [B] Refactor: casos de uso de crédito en `lib/modulos/credito/aplicacion`.
24. [B] Mover `lib/creditos/*` al módulo de crédito.
25. [B] Prueba de arquitectura: el dominio no importa adaptadores.
26. [B] Actualizar `docs/api-credito.md`.
27. [F] Textos legales mínimos (tasa, costo total) visibles antes de firmar.
28. [F] Accesibilidad del calendario de cuotas.
29. [B] Aviso cuando la garantía se libera.
30. [F] Estado "crédito pagado" con felicitación y próximo paso.

## Día 8 · Vie 2 ene: sistema de diseño y accesibilidad

**Objetivo:** que todo se vea y se use igual en todas las pantallas.

1. [F] Inventario de componentes en `components/comun/ui.tsx`.
2. [F] Botón: variantes, tamaños y estado de carga unificados.
3. [F] Campo: etiqueta, ayuda y error en todos los formularios.
4. [F] Campo de monto reutilizable.
5. [F] Campo de @usuario reutilizable.
6. [F] Tarjeta y lista con el mismo espaciado.
7. [F] Modal accesible (foco atrapado, Escape, retorno del foco).
8. [F] Toast de confirmación unificado.
9. [F] Tokens de espaciado y radio en `globals.css`.
10. [F] Contraste AA revisado en todos los colores de texto.
11. [F] `prefers-reduced-motion` respetado.
12. [F] Tamaño mínimo de objetivo táctil.
13. [F] Navegación completa con teclado.
14. [F] Lectores de pantalla: regiones y encabezados.
15. [F] Formularios: autocompletado correcto (`autocomplete`).
16. [F] Mensajes de error asociados (`aria-describedby`).
17. [F] e2e con axe en cada pantalla del cliente.
18. [F] Prueba de que no hay desbordamiento horizontal en 320 px.
19. [F] Página interna de componentes (solo en desarrollo).
20. [F] Íconos en un solo componente con nombres.
21. [F] Fuentes cargadas con `next/font` y sin saltos de diseño.
22. [F] Imágenes con tamaños y `loading` adecuados.
23. [F] Revisión del bundle: dependencias pesadas fuera del cliente.
24. [F] División de código por sección.
25. [F] Métricas de Web Vitals enviadas al backend.
26. [B] `/api/vitals`: recibe métricas con tope y muestreo.
27. [F] Modo de alto contraste (forced-colors).
28. [F] Formato de números con `Intl` en un solo lugar.
29. [F] Prueba de cada componente común.
30. [F] `docs/ui.md`: cómo usar los componentes.

## Día 9 · Sáb 3 ene: contrato de préstamos

**Objetivo:** un contrato más seguro y más fácil de auditar, sin cambiar lo que ya usa el backend.

1. [C] Errores tipados (`#[contracterror]`) en lugar de `panic!` con texto.
2. [C] Validación de parámetros en `initialize` y `set_params`.
3. [C] Prueba: parámetros fuera de rango se rechazan.
4. [C] Eventos con datos completos en `open_loan`, `repay` y `liquidate`.
5. [C] Prueba de cada evento emitido.
6. [C] `checked_*` en toda la aritmética de montos.
7. [C] Prueba de desbordamiento en montos grandes.
8. [C] Revisión de `require_auth` en cada función que mueve dinero.
9. [C] Prueba de que cada función protegida rechaza a un tercero.
10. [C] `pause` bloquea todo lo que mueve dinero (prueba por función).
11. [C] TTL: extensión en las lecturas frecuentes revisada.
12. [C] Prueba de expiración y restauración del almacenamiento.
13. [C] Refactor: cálculos de cuota en un módulo puro.
14. [C] Pruebas de propiedades de los cálculos (proptest).
15. [C] Refactor: almacenamiento en un módulo con claves tipadas.
16. [C] Constantes con nombre en lugar de números sueltos.
17. [C] `quote_next_payment` coincide con `repay` (prueba).
18. [C] Liquidación: casos límite (justo en la gracia, un segundo después).
19. [C] Rescate de rendimiento: casos de pérdida parcial y total.
20. [C] Documentación de cada función pública (`///`).
21. [C] `docs/contrato-prestamos.md`: estados y transiciones.
22. [C] Diagrama de estados del préstamo.
23. [C] Script de build reproducible con hash del wasm.
24. [C] CI: `cargo test`, `clippy` y `fmt`.
25. [C] `clippy` sin advertencias.
26. [C] Tamaño del wasm medido y reducido.
27. [C] Costos de cada función medidos en pruebas (budget).
28. [B] Backend: lectura de los errores tipados del contrato con mensajes claros.
29. [B] Prueba de la traducción de cada error del contrato.
30. [C] Checklist de auditoría en `docs/`.

## Día 10 · Dom 4 ene: contrato de historial, despliegue y red

**Objetivo:** el historial crediticio confiable y un despliegue repetible.

1. [C] `history`: errores tipados.
2. [C] `history`: solo el contrato de préstamos registra (prueba).
3. [C] `history`: el puntaje explicado en la documentación.
4. [C] `history`: eventos de cada registro.
5. [C] `history`: pruebas de puntaje en casos límite.
6. [C] `history`: TTL de registros revisado.
7. [C] Script de despliegue en testnet idempotente.
8. [C] `deploy-testnet.json` con versión y hash del wasm.
9. [C] Script de verificación posterior al despliegue.
10. [C] Guía de `upgrade` segura (pasos y vuelta atrás).
11. [B] Backend: versión del contrato leída y mostrada en Operación.
12. [B] Lector: reintentos con espera creciente y límite.
13. [B] Lector: prueba de reanudación desde el cursor.
14. [B] Lector: métricas de atraso expuestas.
15. [B] Simulaciones al RPC con caché corta por clave.
16. [B] Cliente RPC con tiempo límite y reintentos medidos.
17. [B] Prueba de que un RPC lento no bloquea la API.
18. [B] Cuentas con passkey: prueba completa en testnet (script).
19. [B] Comisiones de red: estimación y tope configurables.
20. [B] Alertas si la cuenta que paga comisiones baja de un saldo.
21. [B] Operación: saldo de la cuenta de comisiones visible.
22. [F] Panel de operación: estado de los contratos.
23. [B] `docs/red.md`: RPC, lector, comisiones y contratos.
24. [C] README con cómo compilar, probar y desplegar.
25. [C] Pruebas de integración entre `loan` y `history`.
26. [C] Fixtures compartidas para las pruebas.
27. [C] Snapshots de prueba limpios y versionados.
28. [B] Prueba de contrato (ABI) entre el backend y el wasm actual.
29. [B] Script que compara el ABI del wasm con lo que usa el backend.
30. [C] Licencia y metadatos del contrato (`contractmeta`).

## Día 11 · Lun 5 ene: arquitectura del backend

**Objetivo:** módulos claros que crezcan sin enredarse.

1. [B] Value object `Monto` (stroops, sin flotantes) en el dominio común.
2. [B] Value object `Handle` con su validación.
3. [B] Value object `Cuenta` (G… o C…).
4. [B] Usar `Monto` en pagos.
5. [B] Usar `Monto` en cobros.
6. [B] Usar `Monto` en familia.
7. [B] Usar `Monto` en crédito.
8. [B] Resultado tipado de los casos de uso en lugar de lanzar errores.
9. [B] Catálogo de errores del dominio con código y mensaje.
10. [B] Outbox: tipos de evento con esquema zod.
11. [B] Outbox: prueba de cada evento.
12. [B] Puertos (interfaces) para repositorios en cada módulo.
13. [B] Adaptadores en memoria para pruebas rápidas.
14. [B] Prueba de arquitectura: ningún módulo importa a otro por dentro.
15. [B] Mover `lib/pagos` a `lib/modulos/pagos`.
16. [B] Mover `lib/cadena` a `lib/infra/cadena`.
17. [B] Configuración validada con zod al iniciar.
18. [B] Prueba de configuración inválida.
19. [B] Reloj inyectable en todos los casos de uso.
20. [B] Generador de ids inyectable.
21. [B] Logger estructurado sin datos personales.
22. [B] Prueba de que el logger oculta correos y direcciones.
23. [B] Request id en cada respuesta y en los logs.
24. [B] Rutas finas: solo validan y llaman al caso de uso.
25. [B] Esquemas zod compartidos para las respuestas.
26. [B] Tipos de la API exportados para el front y la app.
27. [F] Front: usar los tipos de la API compartidos.
28. [B] `docs/arquitectura.md` actualizado con el mapa de módulos.
29. [B] ADRs (decisiones) de los cambios grandes.
30. [B] Plantilla para crear un módulo nuevo.

## Día 12 · Mar 6 ene: seguridad (parte 2)

**Objetivo:** cerrar lo que falta antes de pensar en mainnet.

1. [F] Content Security Policy estricta con nonce.
2. [F] Prueba e2e de las cabeceras de seguridad.
3. [B] CORS limitado a los orígenes configurados (prueba).
4. [B] Rate limit por ruta sensible con valores propios.
5. [B] Rate limit por usuario además de por IP.
6. [B] Bloqueo temporal tras intentos fallidos de passkey.
7. [B] Auditoría de cambios de configuración y de roles.
8. [B] Auditoría de acceso a datos de KYC.
9. [B] Enlaces firmados de KYC con vida corta (prueba).
10. [B] Sesiones del staff: cierre por inactividad.
11. [B] MFA obligatoria para el admin (prueba).
12. [B] Revisión de RLS de cada tabla con prueba de acceso cruzado.
13. [B] Secretos: verificación al iniciar de que no faltan ni sobran.
14. [B] Dependencias: `npm audit` en CI.
15. [F] Dependencias: `npm audit` en CI.
16. [B] Validación de direcciones Stellar en todas las entradas.
17. [B] Prueba de inyección en búsquedas (caracteres especiales).
18. [B] Límites de tamaño en todos los textos libres.
19. [B] Detección de envíos inusuales (monto o frecuencia) con aviso al equipo.
20. [B] Migración: tabla de alertas de riesgo.
21. [F] Panel: lista de alertas de riesgo.
22. [B] Congelar automáticamente ante una alerta grave (configurable).
23. [B] Prueba de la regla de riesgo.
24. [F] Perfil: dispositivos y sesiones activas.
25. [B] `/api/sesiones`: listar y cerrar sesiones propias.
26. [F] Perfil: cerrar las otras sesiones.
27. [B] Prueba de cierre de sesiones.
28. [B] `docs/seguridad.md` actualizado.
29. [B] Modelo de amenazas en `docs/amenazas.md`.
30. [C] Revisión de autorizaciones del contrato documentada.

## Día 13 · Mié 7 ene: velocidad (parte 2)

**Objetivo:** que todo responda rápido también con mucha gente a la vez.

1. [B] Sesión: caché corta del resultado de `sesion_de` por token.
2. [B] Prueba de que la caché de sesión se invalida al congelar.
3. [B] Paginación keyset en avisos.
4. [B] Paginación keyset en cobros.
5. [B] Paginación keyset en el panel de clientes.
6. [B] `explain` automatizado de las consultas clave en pruebas (PGlite).
7. [B] Migración: índices que salgan del `explain`.
8. [B] Prueba de carga con 200 usuarios simulados (script).
9. [B] Reporte de la prueba de carga en `docs/escala.md`.
10. [B] Compresión de respuestas grandes.
11. [B] ETag en las respuestas de solo lectura.
12. [F] Uso del ETag (304) en la caché de consultas.
13. [F] Realtime: una sola suscripción compartida.
14. [F] Menos recargas: actualizar solo la fila que llega por Realtime.
15. [F] Prefetch de datos al pasar el mouse por una sección.
16. [F] Imágenes y QR generados en el cliente sin bloquear.
17. [F] Medición de la carga del Inicio (Web Vitals) antes y después.
18. [B] `Server-Timing` también en las fases de la base.
19. [B] Panel de latencias por ruta (p50/p95) en Operación.
20. [B] Migración: tabla de latencias agregadas por hora.
21. [F] Gráfico de latencias en el panel.
22. [B] Limpieza de latencias viejas en el cron.
23. [B] Lecturas del panel en la réplica (resto de rutas).
24. [B] Revisión de N+1 en todas las rutas (prueba que cuenta consultas).
25. [B] Corrección de los N+1 que aparezcan.
26. [B] Tiempo límite en cada consulta a la base.
27. [B] Prueba del tiempo límite.
28. [F] Reintento con espera en la caché de consultas.
29. [F] Prueba del reintento.
30. [B] `docs/escala.md` con los números nuevos.

## Día 14 · Jue 8 ene: panel del equipo

**Objetivo:** que atender a un cliente tome un minuto.

1. [F] Ficha del cliente: todo en una pantalla (cuenta, KYC, crédito, familia).
2. [B] `/api/admin/clientes/[id]` en un solo viaje.
3. [F] Línea de tiempo del cliente (registro, envíos, crédito, avisos).
4. [B] Función de la base para la línea de tiempo.
5. [F] KYC: revisión lado a lado con atajos de teclado.
6. [F] KYC: motivos de rechazo predefinidos.
7. [B] Motivos de rechazo como catálogo.
8. [F] Notas internas en la ficha del cliente.
9. [B] Migración: notas internas con autor.
10. [F] Métricas con comparación y explicación de cada número.
11. [F] Exportar métricas a CSV.
12. [F] Operación: estado del lector, la red y las comisiones.
13. [F] Mora: lista ordenada por riesgo con acción.
14. [B] Orden por riesgo en la API de mora.
15. [F] Búsqueda global (Ctrl+K) en el panel.
16. [F] Permisos visibles: qué puede hacer cada rol.
17. [B] Prueba de permisos de cada ruta del panel por rol.
18. [F] Auditoría con filtros por persona y acción.
19. [B] Filtros de auditoría con índice.
20. [F] Estados vacíos y errores del panel.
21. [F] e2e: atender un cliente de principio a fin.
22. [F] e2e: revisar un KYC.
23. [F] e2e: congelar y descongelar.
24. [B] `docs/api-admin.md` actualizado.
25. [F] Accesibilidad del panel.
26. [F] Tablas con columnas ordenables.
27. [F] Paginación del panel con keyset.
28. [B] Rate limit del panel por miembro del equipo.
29. [F] Manual corto del operador dentro del panel.
30. [B] Prueba: un operador no ve lo que solo ve el admin.

## Día 15 · Vie 9 ene: confiabilidad y observabilidad

**Objetivo:** saber antes que el cliente cuando algo falla.

1. [B] `/api/salud` con chequeo de la base y de la red (modo detallado protegido).
2. [B] Prueba del modo detallado.
3. [B] Métricas de negocio por hora (envíos, cobros, fallos).
4. [B] Alertas por correo al equipo ante fallos repetidos.
5. [B] Circuit breaker para el RPC de Stellar.
6. [B] Prueba del circuit breaker.
7. [B] Reintento de avisos que fallaron.
8. [B] Cola de avisos con estado.
9. [B] Migración: estado de envío de avisos.
10. [B] Reconciliación diaria: saldos de la base contra la red.
11. [B] Reporte de diferencias en el panel.
12. [F] Vista de reconciliación en Operación.
13. [B] Prueba de la reconciliación.
14. [B] Backups: documentación de restauración.
15. [B] Script de restauración probado en una base de prueba.
16. [B] Feature flags simples en `platform_settings`.
17. [F] Lectura de feature flags en el front.
18. [B] Prueba de los feature flags.
19. [B] Modo mantenimiento con mensaje para el cliente.
20. [F] Pantalla de mantenimiento.
21. [B] Registro de errores del front (con tope).
22. [F] Captura de errores con boundary y envío al backend.
23. [B] Runbook de incidentes en `docs/`.
24. [B] Pruebas de humo después de desplegar (script).
25. [F] Pruebas de humo del front.
26. [B] CI: pruebas, tipos, lint y build en cada push.
27. [F] CI: pruebas, tipos, lint, build y e2e.
28. [C] CI: pruebas y clippy.
29. [B] Badge de estado en el README.
30. [F] Badge de estado en el README.

## Día 16 · Sáb 10 ene: documentación, app móvil y evidencia para el Instaward

**Objetivo:** que Dante, un evaluador o alguien nuevo entienda todo rápido.

1. [B] `docs/api-app.md`: guía completa para la app móvil.
2. [B] Autenticación para la app: ejemplos.
3. [B] Passkey en la app: desafío y firma con ejemplos.
4. [B] Saldo, movimientos y Realtime para la app.
5. [B] Enviar, cobrar y familia para la app.
6. [B] Crédito y KYC para la app.
7. [B] Errores y códigos para la app.
8. [B] Colección de pedidos de ejemplo (`.http`).
9. [B] Esquema OpenAPI generado desde zod.
10. [B] Prueba de que el OpenAPI está al día.
11. [B] README del backend: qué es, cómo correrlo, arquitectura.
12. [F] README del front: pantallas, cómo correrlo, diseño.
13. [C] README de contratos: funciones, despliegue y auditoría.
14. [F] Guía de uso para clientes (página de ayuda).
15. [F] Capturas actualizadas de cada pantalla para la documentación.
16. [B] Guion de la demo de 2 minutos.
17. [B] Datos de demostración en el seed (familia, cobros, crédito).
18. [B] Script para reiniciar la demo en testnet.
19. [F] Modo demo con avisos de que es testnet.
20. [B] Métricas del proyecto para la propuesta (pruebas, latencia, cobertura).
21. [B] Cobertura de pruebas medida y publicada.
22. [F] Cobertura de pruebas medida y publicada.
23. [C] Cobertura de pruebas medida.
24. [B] Hoja de ruta a mainnet en `docs/`.
25. [B] Changelog de diciembre y enero.
26. [F] Changelog de diciembre y enero.
27. [C] Changelog.
28. [B] Revisión final de todo `docs/`.
29. [B] Revisión final de seguridad con la lista de salida.
30. [B] Cierre del plan: qué se hizo, qué quedó y por qué.

---

## Cómo se lleva el control

Al terminar cada día se agrega abajo una línea con los commits por
repositorio, las suites en verde y lo que pasó al día siguiente.

| Día | [C] | [B] | [F] | Total | Notas |
|---|---|---|---|---|---|
| 1 · 26 dic | 0 | 26 | 37 | 63 | Back: 536 pruebas, tsc y eslint en verde. Front: 146 pruebas, build y 33 e2e (Edge) en verde. Quedan para otros días: correos de Supabase (26) para el día 16; el panel del equipo (28) para el día 14; el texto listo en el payload de `notificar` (27) no hace falta, porque el front ya arma el aviso en `textoAviso()`. |
| 2 · 27 dic | 0 | 9 | 41 | 50 | Back: 551 pruebas, tsc y eslint en verde; la migración `0027_cotizacion_bs` ya está aplicada en testnet (6,96). Front: 173 pruebas, build y 62 e2e (Edge; 7 se saltan porque son de otro ancho) en verde. Las e2e de `/app` usan `e2e/servidor-falso.mjs` en lugar de Supabase y del backend. Se agregó la tarjeta para cambiar la cotización en Parámetros del panel. Hay que configurar `NEXT_PUBLIC_SOPORTE_CORREO` y `NEXT_PUBLIC_SOPORTE_WHATSAPP` en Vercel. |
| 3 · 28 dic | 0 | 15 | 19 | 34 | Back: 590 pruebas, tsc y eslint en verde; `0028_enviar_recientes` y `0029_limite_diario_envio` ya están aplicadas en testnet (límite de $ 1.000 cada 24 h). Front: 193 pruebas, build y 80 e2e (Edge con `next dev`, como en CI; 7 se saltan por ancho) en verde. La firma con passkey no se prueba en e2e (no hay autenticador en el navegador de pruebas): se cubre con pruebas unitarias de `pagarConPasskey` y `mensajeDePasskey`. Compartir el recibo es como texto; como imagen queda para el Día 4. Ya están `docs/api-pagos.md` para Dante y la tarjeta del límite en Parámetros. |
| 4 · 29 dic | 0 | 20 | 19 | 39 | Back: 657 pruebas, tsc y eslint en verde; `0030_movimientos_filtros`, `0031_resumen_movimientos` y `0032_movimiento_detalle` ya están aplicadas en testnet (la búsqueda tarda 4,6 ms). Se corrigió CORS: la web no podía leer `X-Filas` ni `Content-Disposition`. Front: 219 pruebas, build y 107 e2e (Edge con `next dev`; 10 se saltan por ancho) en verde. También se dejó lista la guía para los evaluadores del Instaward (README de back y front, más el paquete privado de variables) y se arregló el saldo, que fallaba si faltaba `STELLAR_READ_SOURCE`. Pasan al Día 5: compartir el recibo como imagen y la firma con passkey en e2e. |
| 5 · 30 dic | 0 | 10 | 19 | 29 | Back: 675 pruebas, tsc y eslint en verde; `0033_resumen_cobros` y `0034_maximo_cobros_abiertos` ya están aplicadas en testnet. Front: 253 pruebas, eslint, build y 149 e2e (Edge con `next dev`; 10 se saltan por ancho) en verde. Se cerraron los dos pendientes del Día 4: la firma con passkey ya se prueba en e2e (autenticador virtual, se verifica la firma que llega al backend) y el recibo se comparte como imagen. En `next dev`, `/pagar/[codigo]` registra un aviso de Next ("did not produce a static shell") por la vista previa de WhatsApp; en producción (`next build` y `next start`) no pasa. Faltó 1 commit para los 30: se compensa en el Día 6. |
| 6 · 31 dic | 0 | 29 | 24 | 53 | Familia y negocio. Se revisaron los precios contra Meru y Revolut: cada tarifa es igual o más barata y sigue dejando ganancia (`docs/negocio-precios.md`, con prueba). Plan Familia: US$2,99 al mes para hasta 5 personas, gratis en el piloto; se cobra cuando lo use el 30% de las familias (mínimo 10), y el admin lo ve en el panel. Back: 749 pruebas, tsc y eslint en verde. Ya aplicadas en testnet: `0035_uso_familias`, `0036_motivo_rechazo`, `0038_limite_miembros`, `0039_resumen_familia` y `0040_envios_por_fecha`. **`0037_pasar_familia` se aplica después de subir el código**: cambia lo que responde salir de la familia. Front: 286 pruebas, eslint, build y 197 e2e (Edge con `next dev`) en verde. Se agregaron nombre sugerido, sugerencias al invitar, invitaciones en el Inicio, Enviar desde cada miembro, pedir dinero en 2 pasos, rechazo con motivo, pasar la administración antes de salir, límites con lo usado, resumen del mes, plan Familia, la ayuda "¿Qué puede ver mi familia?", y avisos con nombre. Se compensa el commit que faltó el Día 5. Queda para Dilan: el crédito usa 8% + 1% y el modelo viejo decía 12% + 2%; cambiarlo exige tocar el contrato. |
| 7 · 1 ene | 0 | 29 | 21 | 50 | Crédito para quien nunca pidió uno. Back: 814 pruebas, tsc, eslint y build en verde. Nuevo: pago adelantado (`GET /api/loans/adelanto`, con el interés que se ahorra), el puntaje explicado en `/api/credit`, recordatorio de cuota 3 días antes (cron diario a las 13:00 UTC) y avisos de garantía devuelta y crédito pagado, una sola vez cada uno. `0041_recordatorio_cuotas` ya está aplicada en testnet. `lib/creditos` pasó a `lib/modulos/credito`, y una prueba revisa que el dominio no use la base, la red ni Next. Los montos propios de un pago tienen tope. Front: 304 pruebas, eslint, build y 260 e2e (Edge con `next dev`) en verde. Nuevo: cuota en bolivianos en el simulador y en el Inicio, la garantía explicada en pasos, requisitos con su estado, resumen antes de firmar con tasa y costo total, botón "Pagar $ X", pagar todo hoy, cómo ponerse al día si hay atraso, el puntaje explicado, qué significa respaldar y el calendario legible con lector de pantalla. Se corrigieron textos que tenían la comisión (1%) y el recargo (2%) fijos, y el de crédito pagado, que daba la garantía al estudiante aunque la hubiera puesto el garante. Sigue pendiente para Dilan: 8% + 1% o 12% + 2%. |
