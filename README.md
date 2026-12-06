# Erika & Ian — Nuestro pequeño universo ♡

Primera versión de la web de recuerdos.

## Archivos
- `index.html`: estructura de la web.
- `styles.css`: diseño adaptable a móvil y ordenador.
- `app.js`: inicio de sesión, contador, galería, diario y panel de administración.
- `supabase.js`: conexión (faltan los datos públicos del proyecto).
- `supabase.sql`: tablas y reglas de seguridad para Supabase.
- `folders-migration.sql`: mejora para crear carpetas, fechas, ubicaciones y asociar fotos/vídeos.

## Antes de usarla
1. Crea un proyecto en Supabase.
2. En **SQL Editor**, ejecuta el contenido de `supabase.sql`.
3. Después ejecuta también `folders-migration.sql` para activar las carpetas. Si ya tenías la web configurada, ejecuta únicamente este segundo archivo.
4. En **Project Settings → API**, copia el Project URL y la clave **anon/public**.
5. Pega esos dos valores en `supabase.js`. Nunca pegues aquí una clave `service_role`.
6. Publica la web con GitHub Pages.
7. Regístrate desde la web con tu correo.
8. En Supabase → Table Editor → SQL Editor, activa tu cuenta como administrador con la consulta comentada al final de `supabase.sql`, sustituyendo el correo por el tuyo.
9. Erika puede crear su cuenta; después activa su perfil como usuario normal con la consulta indicada en el mismo archivo.

Las cuentas nuevas quedan pendientes de aprobación. Solo el administrador puede añadir recuerdos.

## Privacidad
Las fotos se guardan en un bucket privado y se muestran mediante enlaces temporales. Las tablas tienen Row Level Security (RLS). No añadas contraseñas ni claves secretas al repositorio.

## Estado
Esta es una primera versión. La conexión con Supabase y la publicación todavía requieren configuración manual. El mapa interactivo y las herramientas de edición/eliminación se añadirán en una siguiente mejora.
