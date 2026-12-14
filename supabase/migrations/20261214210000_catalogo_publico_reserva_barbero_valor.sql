-- catalogo_publico también entrega el valor de la reserva del barbero (para avisar la condición en la página de reservas).
do $$
declare d text; a text := '''valor_cita'', n.valor_cita)';
begin
  d := pg_get_functiondef('public.catalogo_publico(text)'::regprocedure);
  if position(a in d)=0 then raise exception 'ancla no encontrada'; end if;
  d := replace(d, a, '''valor_cita'', n.valor_cita, ''reserva_barbero_valor'', n.reserva_barbero_valor)');
  execute d;
end $$;
