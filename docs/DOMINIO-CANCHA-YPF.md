# Cambiar el dominio del sitio existente

La aplicación se llama **Cancha YPF**. El repositorio, proyecto Supabase, identificadores CM y rutas privadas conservan su identidad interna. La dirección actual sigue siendo https://canchapelado.netlify.app/.

No se creó otro sitio ni se renombró el actual: no hay conexión autorizada a la administración de Netlify ni sesión local de CLI disponible. La consulta pública a https://canchaypf.netlify.app/ devolvió HTTP 404; **esto no confirma que el nombre esté disponible para registrarlo**. Esa disponibilidad debe comprobarse dentro de Netlify.

## Preparar las dependencias

1. En Supabase → Authentication → URL Configuration, agregá primero la redirección `https://canchaypf.netlify.app/canchero/**`, conservando temporalmente las URL actuales. Al completar el cambio, Site URL debe ser `https://canchaypf.netlify.app`. [Documentación de redirecciones](https://supabase.com/docs/guides/auth/redirect-urls).
2. En Mercado Pago, si ya está conectado, prepará el cambio de la notificación de pagos a `https://canchaypf.netlify.app/api/webhook`. Las nuevas preferencias generan notification_url y back_urls desde APP_URL. Las preferencias ya creadas guardan las URL originales: no se modificaron sus registros y deben revisarse antes de retirar el dominio anterior. [URLs de retorno](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-preferences/configure-back-urls).
3. En Netlify, ubicá APP_URL y prepará su valor `https://canchaypf.netlify.app` para Production. Cambiá también APP_URL en tu archivo local .env.netlify. No cambies las claves de Supabase, los identificadores de proyecto ni la referencia protegida de producción por este cambio de nombre.

## Renombrar sin crear otro sitio

1. Abrí el proyecto **canchapelado** existente en Netlify.
2. En Project Overview elegí **Customize → Manage project name and cover image** y solicitá el nombre exacto **canchaypf**. Si Netlify lo rechaza por estar ocupado, conservá el nombre actual. No borres el sitio ni crees otro. [Instrucciones oficiales de Netlify](https://docs.netlify.com/manage/projects/customize-project-name-and-cover-image/).
3. Si el nombre está disponible y lo guardaste, completá los cambios preparados de APP_URL, Site URL y webhook; ejecutá un nuevo deploy con las variables actualizadas.
4. Ejecutá `npm run admin:link` desde esta carpeta. El archivo ACCESO-ADMINISTRADOR.txt tendrá el nuevo origen y la misma ruta privada. Actualizá también el enlace guardado en CUENTA-ADMINISTRADOR.txt y tus favoritos; conservá el correo y la contraseña.

## Verificar antes de anunciarlo

- La portada nueva debe mostrar Cancha YPF y permitir alternar entre Fútbol 5 y Fútbol 7, con sus precios propios.
- `/api/health` debe responder JSON y mantener el entorno production. Los pagos solo aparecen habilitados cuando sus credenciales están completas.
- `/admin` debe devolver HTTP 404. El enlace privado debe abrir el inicio de sesión y permitir cargar ambas agendas con una cuenta administradora.
- Probá recuperación de contraseña desde el enlace privado si usás correo; el mensaje debe regresar al nuevo origen.
- Comprobá un checkout y su notificación en el entorno de pruebas de Mercado Pago antes de habilitar cobros reales.
- Abrí una URL completa del dominio anterior, incluido `/reserva#…` si hay reservas existentes. **No se verificó una redirección después del cambio porque el sitio todavía no fue renombrado.** Si Netlify deja de servir el origen anterior, esos enlaces fallarán. La misma ruta y el mismo fragmento en el nuevo dominio mantienen el acceso a la misma reserva; habrá que distribuir ese enlace actualizado.

No se eligió un dominio alternativo. Hasta completar estas verificaciones, compartí el dominio actual.
