-- Las fotos se siguen viendo por su enlace directo (buckets públicos), pero ya nadie sin cuenta puede LISTAR los archivos.
-- Quien inició sesión solo ve archivos de la carpeta de su propio negocio (necesario para subir con upsert).
DROP POLICY IF EXISTS productos_imagenes_lectura ON storage.objects;
DROP POLICY IF EXISTS barberos_fotos_lectura ON storage.objects;
DROP POLICY IF EXISTS clientes_fotos_lectura ON storage.objects;
CREATE POLICY productos_imagenes_lectura ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'productos' AND (storage.foldername(name))[1] = (public.mi_negocio())::text);
CREATE POLICY barberos_fotos_lectura ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'barberos' AND (storage.foldername(name))[1] = (public.mi_negocio())::text);
CREATE POLICY clientes_fotos_lectura ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'clientes' AND (storage.foldername(name))[1] = (public.mi_negocio())::text);
