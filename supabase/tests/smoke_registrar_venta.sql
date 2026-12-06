-- PRUEBA DE HUMO: registra una venta pagada y una fiada con la función real y lo revierte TODO.
-- Debe terminar con un error que empiece por SMOKE_OK. Cualquier otro error = NO publicar.
-- Si no hay caja abierta, abre una de ensayo (saldo 0) dentro de la misma transacción.
-- No deja ningún dato guardado (termina siempre con una excepción que revierte).
-- Uso: ejecutar el archivo completo con execute_sql / SQL editor de Supabase antes de cada despliegue.
do $$
declare
  neg uuid := '8bc917cd-8c50-49b0-a56d-eca06747d29d';
  adm uuid := 'a9f83dea-6332-4ac2-aa23-1f770bff9e99';
  s record; b uuid; c uuid; v1 uuid; v2 uuid; j1 jsonb; j2 jsonb;
  r1 record; r2 record; r3 record; j3 jsonb; v3 uuid; prod uuid; movs int; caja_ok boolean; caja_nueva uuid;
begin
  perform set_config('request.jwt.claims', json_build_object('sub',adm,'role','authenticated')::text, true);
  select exists(select 1 from cajas where negocio_id=neg and estado_caja='ABIERTA') into caja_ok;
  if not caja_ok then
    insert into cajas(negocio_id, usuario_apertura, saldo_inicial, estado_caja)
      values (neg, adm, 0, 'ABIERTA') returning id into caja_nueva;
    -- el trigger de apertura fija la hora con clock_timestamp(); se retrasa 1 h para que la venta de ensayo caiga dentro del turno
    set local session_replication_role = replica;
    update cajas set fecha_apertura = now() - interval '1 hour' where id = caja_nueva;
    set local session_replication_role = origin;
  end if;
  set local role authenticated;
  select id, precio into s from servicios where negocio_id=neg and precio>0 limit 1;
  select id into b from barberos where negocio_id=neg limit 1;
  select id into c from clientes where negocio_id=neg limit 1;

  -- 1) venta pagada en efectivo
  j1 := registrar_venta_transaccional(c,b,0,null,
    jsonb_build_array(jsonb_build_object('tipo_item','SERVICIO','servicio_id',s.id,'producto_id',null,'cantidad',1)),
    jsonb_build_array(jsonb_build_object('metodo_pago','EFECTIVO','valor_pago',s.precio,'cuenta_id',null)));
  v1 := (j1->>'venta_id')::uuid;
  select estado_venta,total_venta,total_pagado,saldo_pendiente into r1 from ventas where id=v1;
  if r1.estado_venta<>'PAGADA' or r1.saldo_pendiente<>0 or r1.total_pagado<>s.precio then
    raise exception 'SMOKE_FALLO pagada: %', row_to_json(r1); end if;

  -- 2) venta fiada (sin pagos)
  j2 := registrar_venta_transaccional(c,b,0,null,
    jsonb_build_array(jsonb_build_object('tipo_item','SERVICIO','servicio_id',s.id,'producto_id',null,'cantidad',1)),
    '[]'::jsonb);
  v2 := (j2->>'venta_id')::uuid;
  select estado_venta,total_venta,total_pagado,saldo_pendiente into r2 from ventas where id=v2;
  if r2.estado_venta<>'PENDIENTE' or r2.saldo_pendiente<>s.precio then
    raise exception 'SMOKE_FALLO fiada: %', row_to_json(r2); end if;

  -- 3) producto SIN inventario (control_stock=false): se vende sin existencias y no mueve inventario
  insert into productos(negocio_id,nombre,categoria,tipo_inventario,unidad_medida,vendible,control_stock,precio_venta,costo_unitario,stock_minimo,estado)
    values (neg,'SMOKE producto sin inventario','Sin inventario','PRODUCTO_VENTA','unidad',true,false,23000,0,0,'ACTIVO') returning id into prod;
  j3 := registrar_venta_transaccional(null,b,0,null,
    jsonb_build_array(jsonb_build_object('tipo_item','PRODUCTO','servicio_id',null,'producto_id',prod,'cantidad',1)),
    jsonb_build_array(jsonb_build_object('metodo_pago','EFECTIVO','valor_pago',23000,'cuenta_id',null)));
  v3 := (j3->>'venta_id')::uuid;
  select estado_venta,total_venta,total_pagado,saldo_pendiente into r3 from ventas where id=v3;
  select count(*) into movs from movimientos_inventario where venta_id=v3;
  if r3.estado_venta<>'PAGADA' or r3.total_venta<>23000 or movs<>0 then
    raise exception 'SMOKE_FALLO producto sin inventario: % movs=%', row_to_json(r3), movs; end if;

  raise exception 'SMOKE_OK pagada=% fiada=% sin_inventario=%', r1.estado_venta, r2.estado_venta, r3.estado_venta;
end $$;
