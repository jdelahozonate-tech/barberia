# Respaldo nocturno a Google Sheets

Cada noche el script crea la hoja **"Respaldo barbería AAAA-MM-DD"** (una pestaña por tabla, todas las barberías)
en la carpeta **Respaldos Barbería** de tu Google Drive, copia las fotos nuevas a **Respaldos Barbería / Fotos**
y borra los respaldos de más de 14 noches. Si falla, te llega un correo.

## Instalar (una sola vez, ~5 minutos, con la cuenta de Google donde quieres los respaldos)
1. Entra a https://script.google.com → **Nuevo proyecto**. Ponle de nombre "Respaldo barberías".
2. Borra lo que trae y pega todo el contenido de `respaldo-barberia.gs`. Guarda.
3. Rueda de **Configuración del proyecto** → **Propiedades del script** → **Agregar propiedad**:
   nombre `CLAVE`, valor = la clave secreta que te entregó Claude. Guarda.
4. Arriba, elige la función **`respaldoNocturno`** y toca **Ejecutar** (autoriza los permisos de Drive, Hojas,
   conexión externa y correo). Al terminar mira tu Drive: debe aparecer la hoja del día.
5. Elige la función **`configurarDisparador`** y toca **Ejecutar**. Queda programado todas las noches (11:30 p. m. y 12:30 a. m.).

## Seguridad
- La clave solo permite *leer* el respaldo; no puede cambiar nada. En la base solo se guarda su huella.
- No la pegues en el código, ni la compartas. Si se filtra, se cambia generando una nueva clave en la base
  (se pide a Claude "rota la clave del respaldo") y se actualiza la propiedad `CLAVE`.
- Los respaldos tienen datos de clientes: no compartas la carpeta.

## Restaurar
Si hay que recuperar datos, cada pestaña tiene las filas tal cual estaban (columnas = columnas de la tabla).
Pídele a Claude la restauración indicando la fecha del respaldo.

## Versión por barbería (con informe gerencial)
Cada corrida crea, por cada barbería, una hoja propia dentro de `Respaldos Barbería / <Barbería> /` con las pestañas:
Dashboard, Informe gerencial, Recomendaciones, Clientes (informe), _resumen y una pestaña por tabla (el respaldo, sin alterar).
Las fotos van a `<Barbería> / Fotos`. En `_Plataforma` queda una hoja con los datos generales (negocios y administradores).
Para actualizar: pega el nuevo `respaldo-barberia.gs` completo en el script, guarda y ejecuta `respaldoNocturno` una vez.
