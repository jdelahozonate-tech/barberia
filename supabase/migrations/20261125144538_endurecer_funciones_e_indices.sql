-- Registro en el repositorio de una migración que ya estaba aplicada en la base (idempotente).
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.prosecdef
      and p.proname not in ('catalogo_publico','catalogo_productos_publico','negocio_productos_publico',
        'crear_pedido_producto_publico','horas_libres_publicas','ocupacion_publica','reservar_cita_publica',
        'responder_cita_publica','reprogramar_cita_publica','cita_publica','mi_negocio','mi_rol','es_admin_plataforma')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated, service_role', f.sig);
  end loop;
end $$;

do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in ('devolver_inventario_anulada','salida_inventario_venta',
      'validar_caja_abierta_gasto','validar_caja_abierta_movimiento','validar_caja_pago_compra_inventario',
      'rls_auto_enable','crear_negocio')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

alter function public.recalcular_total_venta() set search_path = public;
alter function public.recalcular_pagos_venta() set search_path = public;
alter function public.hoy_co() set search_path = public;

do $$
declare r record;
begin
  for r in
    select c.conrelid::regclass as tabla, c.conname, c.conrelid,
           (select string_agg(quote_ident(a.attname), ',' order by k.ord)
              from unnest(c.conkey) with ordinality k(attnum,ord)
              join pg_attribute a on a.attrelid=c.conrelid and a.attnum=k.attnum) as cols
    from pg_constraint c join pg_namespace n on n.oid=c.connamespace
    where c.contype='f' and n.nspname='public'
      and not exists (select 1 from pg_index x where x.indrelid=c.conrelid
                      and (x.indkey::int2[])[0:array_length(c.conkey,1)-1] = c.conkey)
  loop
    execute format('create index if not exists %I on %s (%s)', 'idx_fk_'||substr(md5(r.conname||r.conrelid::text),1,12), r.tabla, r.cols);
  end loop;
end $$;
