# Pruebas y validación

## Pruebas automáticas

El proyecto usa el ejecutor de pruebas integrado de Node.js; no necesita instalar dependencias externas.

Requisitos: Node.js 20 o superior.

```bash
npm test
```

La suite cubre:

- Escape de contenido HTML.
- Formato de fecha, etiquetas, slug y normalización de teléfonos.
- Traducción de errores frecuentes.
- Sintaxis de los módulos JavaScript.
- Sintaxis de los scripts de las cuatro páginas.
- Existencia de importaciones locales.
- Inclusión de los módulos de la aplicación privada en la precarga del Service Worker.
- Aplicación efectiva del filtro de datos del barbero en el módulo de ventas.

GitHub Actions ejecuta estas pruebas al enviar cambios a `main` o a `refactor/arquitectura-modular`, y en pull requests dirigidos a `main`.

## Pruebas manuales obligatorias antes de integrar

Las pruebas automáticas no sustituyen una ejecución real con Supabase y navegador. Verificar en un entorno de prueba:

1. Iniciar sesión, cerrar sesión y recuperar sesión al recargar.
2. Crear un negocio y completar onboarding mediante invitación.
3. Verificar restricciones de menú por rol (administrador, supervisor y barbero).
4. Crear, editar, desactivar y reactivar clientes, barberos, servicios y productos.
5. Guardar horarios de un barbero y comprobar disponibilidad.
6. Crear, confirmar, atender y cancelar citas; revisar recordatorios de WhatsApp.
7. Registrar una venta con uno o varios medios de pago, abonar un saldo y anular una venta.
8. Abrir caja, registrar gastos, liquidar comisiones y cerrar caja.
9. Verificar indicadores e informe gerencial con distintos periodos.
10. Probar reserva pública y enlace de gestión de cita en una ventana privada.
11. Instalar la PWA, actualizarla y comprobar su comportamiento sin conexión.
12. Confirmar que la experiencia sigue funcionando en móvil y escritorio.
13. Probar errores de lectura en inicio, informes, equipo, caja y comisiones; la interfaz no debe presentar resultados parciales como completos.
14. Probar doble envío de reserva pública y acciones simultáneas de confirmar, cancelar y reprogramar una cita.
15. Probar cambios rápidos de fecha, barbero y servicio en la reserva pública; solo deben mostrarse horas de la última selección.

La matriz ampliada y los riesgos que requieren validación manual están en `docs/REVISION_TECNICA.md`.

No se deben probar escrituras destructivas sobre datos reales. Usar un negocio y registros de prueba.

## Cambios de ventas: edición y anulación

Antes de habilitar estas opciones en producción, aplicar el SQL de
`supabase/migrations/20261118000000_editar_anular_ventas.sql` desde el
SQL Editor del proyecto Supabase. La migración crea dos RPC protegidas por
rol y negocio; no modifica ventas existentes al instalarse.

Validar con ventas de prueba y productos con control de stock:

1. Editar cliente, barbero, servicios, productos, cantidades, precios y descuento.
2. Confirmar que el total bruto, total de venta y saldo se recalculan mediante las columnas generadas y triggers existentes.
3. Confirmar que todos los pagos anteriores siguen registrados y que no se permite un nuevo total inferior a lo ya pagado.
4. Editar una venta con productos y comprobar que el inventario refleja únicamente los nuevos detalles, incluso al editar la misma venta más de una vez.
5. Confirmar que una venta con comisión liquidada no se puede editar y que su historial permanece intacto.
6. Confirmar que una venta anulada no se puede editar ni anular por segunda vez.
7. Anular una venta con productos y verificar que el trigger devuelve las existencias una sola vez.
8. Intentar ejecutar ambas RPC como BARBERO y con una venta de otro negocio; ambas operaciones deben rechazarse.
9. Confirmar que la edición y anulación no eliminan pagos ni registros históricos.
10. Repetir los flujos con ADMINISTRADOR y SUPERVISOR.

No ejecutar estas pruebas destructivas sobre ventas reales. Usar registros de prueba.

## Criterio de salida

La rama solo debe integrarse cuando:

- La suite de GitHub Actions esté verde.
- Los flujos manuales anteriores estén revisados.
- Las rutas públicas y la PWA se hayan probado.
- El diff final se haya revisado y no incluya cambios no relacionados.


## Productos, proveedores y compras de inventario

Antes de habilitar la nueva pantalla, aplicar en Supabase SQL Editor la migración
`supabase/migrations/20261119000000_compras_proveedores_inventario.sql`. La migración crea tablas nuevas para proveedores, compras, detalle y pagos; agrega `compra_id` a movimientos de inventario y `caja_id` a pagos de compras. No altera productos, ventas, pagos de clientes ni movimientos existentes.

Pruebas funcionales con datos de prueba:

1. Crear, editar, desactivar y reactivar un proveedor.
2. Crear y editar un producto; comprobar costo, precio, control de stock y stock mínimo.
3. Registrar una compra con varios productos, cantidades y costos distintos, número de factura y fecha de vencimiento.
4. Confirmar que se crea una compra, sus detalles y movimientos `ENTRADA` relacionados por `compra_id`.
5. Confirmar que `stock_actual` aumenta una sola vez y que el costo de referencia se actualiza por promedio ponderado.
6. Registrar compra pagada, compra a crédito y compra con abono parcial; comprobar total, pagado y saldo.
7. Registrar abonos adicionales y comprobar que no se puede superar el saldo.
8. Pagar una compra en efectivo con caja abierta y verificar que el efectivo esperado disminuye al cerrar caja; pagos por transferencia/tarjeta no deben reducir el efectivo esperado.
9. Anular una compra sin pagos y verificar el movimiento inverso; comprobar que no se puede anular si ya hay pagos o si el stock disponible no alcanza.
10. Verificar historial de movimientos, proveedor, referencia, fechas y permisos por negocio.
11. Intentar llamar las RPC como BARBERO y con IDs de otro negocio; todas deben rechazarse.
12. Registrar ajustes de entrada y salida con motivo; comprobar que una salida superior al stock se rechaza.
13. Repetir en móvil y escritorio, y probar doble clic en los formularios.

Las compras de inventario no se registran como gastos operativos para no duplicar el costo de los productos cuando se venden. Los pagos a proveedores sí se consideran salidas de efectivo de la caja cuando se asocian a una caja abierta. Las compras registradas sin caja abierta quedan en el historial de pagos, pero no se asignan retrospectivamente a un cierre.


## Catálogo visual y pedidos públicos de productos

Antes de habilitar esta parte, ejecutar en Supabase SQL Editor la migración
`supabase/migrations/20261119030000_catalogo_visual_pedidos_productos.sql`.

1. Crear un producto con fotografía JPG, PNG y WEBP; comprobar la vista previa y la tarjeta del catálogo.
2. Intentar cargar un archivo mayor de 5 MB o un formato no permitido; la interfaz debe rechazarlo.
3. Verificar que la fotografía se almacena en el bucket público `productos`, bajo una carpeta con el ID del negocio.
4. Abrir el enlace público `reservar.html?n=<slug>`; comprobar que aparecen los productos activos con precio e imagen, incluso si la barbería no tiene servicios de reserva configurados.
5. Enviar un pedido como cliente sin iniciar sesión; comprobar que se solicita nombre y teléfono y que el pedido aparece en la bandeja interna.
6. Confirmar que el pedido no crea una venta, no registra pagos, no mueve caja y no descuenta inventario.
7. Atender el pedido desde el rol administrador, supervisor y barbero; cambiar los estados Nuevo, En preparación, Listo, Entregado y Cancelado.
8. Intentar enviar cantidades superiores al stock; Supabase debe rechazar el pedido.
9. Probar con otro negocio y confirmar que ningún usuario puede consultar pedidos ajenos ni cargar imágenes en carpetas de otro negocio.
10. Confirmar que una venta real de producto sigue usando el flujo de ventas y descuenta el inventario según las reglas existentes.


## Comisiones y perfiles de barberos

Antes de publicar:
1. Ejecutar `supabase/migrations/20261121000000_comisiones_perfiles_barberos.sql` en el SQL Editor del proyecto Supabase.
2. Crear un barbero nuevo y confirmar que el formulario propone modelo COMISION y 65 %; comprobar que el porcentaje acepta únicamente valores entre 0 y 100.
3. Editar un barbero existente, cargar una fotografía JPG/PNG/WEBP de hasta 5 MB y comprobar que aparece en su ficha.
4. Iniciar sesión con el usuario BARBERO vinculado y abrir **Mi perfil**; comprobar que ve su foto y sus datos, sin controles de edición.
5. Registrar una factura con servicios y productos, aplicar descuento y verificar que la comisión corresponde al 65 % (o al porcentaje configurado) de la base del servicio después del descuento proporcional. Confirmar que los productos generan cero comisión.
6. Completar el pago de la factura, liquidar la comisión y comprobar que el valor base de la liquidación coincide con la base neta del servicio.
7. Cambiar el porcentaje del barbero y crear otra venta: la venta anterior debe conservar su porcentaje y la nueva usar el porcentaje actualizado.
8. Comprobar que una factura con comisión liquidada no se puede editar ni anular.
9. Comprobar que una factura histórica anterior a la migración conserva sus valores; si tiene servicios y carece de snapshot, la edición queda bloqueada para evitar recalcularla con un porcentaje nuevo.
10. Probar aislamiento entre dos negocios y permisos de Storage: solo administración puede cargar o reemplazar fotos; el barbero solo puede leer su propia ficha.

La migración conserva NULL en los snapshots históricos deliberadamente; no reconstruye porcentajes pasados a partir de precios actuales.


## Validación del control financiero por etapas

Apertura y cierre se ejecutan mediante RPC transaccionales. La base se valida contra Efectivo oficina; el cierre recalcula el efectivo esperado en el servidor y rechaza la operación si los movimientos cambiaron desde que se mostró el arqueo.

Ventas y abonos usan operaciones transaccionales: cabecera, detalle, pagos, inventario, estado de cita y saldo se confirman juntos o se revierten juntos. Los métodos permitidos son efectivo y transferencia a Nequi.

Los pagos a proveedores y las liquidaciones/anticipos usan funciones con fuente explícita (CAJA, OFICINA, NEQUI). Las migraciones de pagos por fuente se instalaron y verificaron en Supabase.

La anulación devuelve inventario mediante el trigger existente y conserva el historial. Las anulaciones nuevas conservan el cobro original en el saldo financiero; las anulaciones históricas mantienen su tratamiento anterior para no reinterpretar importes pasados. Si se devuelve dinero al cliente, se registra por separado como egreso desde la fuente real (Caja, Efectivo oficina o Nequi), con la categoría DEVOLUCION_VENTA y el número de venta en la descripción. Así el reembolso aparece en el flujo de caja sin borrar el ingreso original ni descontarse dos veces de la utilidad operativa. La automatización de reembolsos parciales queda pendiente de definir autorizaciones y límites.

Pruebas manuales pendientes para certificar el cierre integral:
- Apertura con saldo suficiente, saldo insuficiente y doble apertura simultánea.
- Cierre cuadrado, faltante, sobrante y movimiento concurrente durante el arqueo.
- Venta de servicios, productos y mixta; pago completo, fiado autorizado y abonos parciales.
- Dos ventas concurrentes que intenten consumir el mismo stock.
- Pagos a proveedores y liquidaciones desde Caja, Efectivo oficina y Nequi.
- Anulación de venta con devolución de stock y verificación separada del efectivo realmente reembolsado.
- Conciliación posterior y comparación de saldos de Efectivo oficina y Nequi con los saldos reales.

## Antes de publicar cambios que toquen la base de datos (obligatorio)

1. **Todo cambio de la base va en `supabase/migrations/` del repositorio** (mismo contenido que se aplica en Supabase). Nada se aplica "solo en vivo".
2. Ejecutar `supabase/tests/smoke_registrar_venta.sql` completo en Supabase (SQL editor o `execute_sql`). Registra una venta pagada y una fiada con la función real y revierte todo. **Debe terminar con el error `SMOKE_OK ...`**. Cualquier otro error (`SMOKE_FALLO`, un error de columna, etc.) significa que **no se debe publicar**: el negocio no podría cobrar.
3. `npm test` debe pasar.
4. El cálculo de ganancia vive solo en `src/lib/ganancia-calculo.js`. Las pantallas (Ganancia neta, panel gerencial, Inicio) lo importan; no se vuelve a copiar la fórmula.
