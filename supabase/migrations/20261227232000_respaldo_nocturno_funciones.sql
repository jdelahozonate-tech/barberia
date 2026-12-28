-- Respaldo nocturno: solo se puede leer con una clave larga (guardada como huella, nunca en texto).
-- La clave se genera aparte (no va en el repositorio): ver respaldo/LEEME.md
CREATE TABLE IF NOT EXISTS public.backup_config (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  clave_hash text NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.backup_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.backup_config FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.backup_verificar(p_clave text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
BEGIN
  IF p_clave IS NULL OR length(p_clave) < 32
     OR NOT EXISTS (SELECT 1 FROM public.backup_config WHERE clave_hash = encode(sha256(convert_to(p_clave,'UTF8')),'hex')) THEN
    PERFORM pg_sleep(1.5);
    RAISE EXCEPTION 'No autorizado';
  END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.backup_tablas(p_clave text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE r jsonb := '[]'::jsonb; t text; n bigint;
BEGIN
  PERFORM public.backup_verificar(p_clave);
  FOR t IN SELECT table_name FROM information_schema.tables
            WHERE table_schema='public' AND table_type='BASE TABLE' AND table_name <> 'backup_config' ORDER BY table_name LOOP
    EXECUTE format('select count(*) from public.%I', t) INTO n;
    r := r || jsonb_build_object('tabla', t, 'filas', n);
  END LOOP;
  RETURN r;
END; $$;

CREATE OR REPLACE FUNCTION public.backup_leer(p_clave text, p_tabla text, p_desde int DEFAULT 0, p_limite int DEFAULT 1000)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE r jsonb;
BEGIN
  PERFORM public.backup_verificar(p_clave);
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'
                 AND table_name = p_tabla AND table_name <> 'backup_config') THEN
    RAISE EXCEPTION 'Tabla no permitida';
  END IF;
  EXECUTE format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from (select * from public.%I order by 1 offset %s limit %s) t',
                 p_tabla, greatest(coalesce(p_desde,0),0), least(greatest(coalesce(p_limite,1000),1),2000)) INTO r;
  RETURN r;
END; $$;

REVOKE ALL ON FUNCTION public.backup_verificar(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.backup_tablas(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.backup_leer(text,text,int,int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.backup_tablas(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.backup_leer(text,text,int,int) TO anon, authenticated;
