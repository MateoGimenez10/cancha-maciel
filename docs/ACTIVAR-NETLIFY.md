# Activar canchapelado.netlify.app

El sitio está publicado en https://canchapelado.netlify.app. El panel usa un enlace privado; /admin devuelve HTTP 404. Primero se habilita la agenda y el panel, después Mercado Pago.

## 1. Completar el archivo local

En esta computadora está preparado **.env.netlify**, en la carpeta del proyecto. Está excluido de Git y no se sube a GitHub.

Ya contiene el dominio, la URL y la clave pública del proyecto Supabase, el entorno de producción y un RATE_LIMIT_SECRET aleatorio. Completá solamente esta línea, que está vacía:

    SUPABASE_SERVICE_ROLE_KEY=

Copiá la clave de servidor del proyecto Supabase cancha-maciel desde su configuración de API Keys: service_role (privada) o una secret key. No uses la clave pública en esa línea. Pegala directamente en el archivo o en Netlify; no hace falta enviarla por chat.

El archivo local no existe en el repositorio por diseño. Para preparar otra computadora usá .env.example y los valores del README.

## 2. Importar en Netlify

1. Abrí el proyecto canchapelado en Netlify.
2. Entrá a **Project configuration → Environment variables → Add a variable → Import from a .env file**.
3. Pegá el contenido del archivo local .env.netlify.
4. Elegí **Production** como deploy context. Si aparece un selector de alcances, habilitá Builds y Functions para importar el bloque. Después podés restringir las claves privadas a Functions. Si tu plan solo ofrece todos los alcances, funciona igual: únicamente las variables VITE_ se incluyen en el navegador.
5. Importá las variables y volvé a ejecutar el deploy desde Deploys.

No configures CONTEXT manualmente. La aplicación utiliza context.deploy.context, entregado por Netlify a cada función. Los previews y las versiones de producción que ya no están publicadas siguen sin poder usar la base real.

Después del deploy, abrí https://canchapelado.netlify.app/api/health. Para esta primera etapa debe indicar environment: production, database: true, auth: true y payments: false. Son indicadores de configuración; abrir la agenda confirma que la conexión funciona realmente.

La documentación oficial describe la [importación y el nuevo deploy](https://docs.netlify.com/build/environment-variables/get-started/), los [alcances de variables](https://docs.netlify.com/build/environment-variables/overview/) y los [metadatos de cada función](https://docs.netlify.com/build/functions/api/).

## 3. Crear el primer administrador

Con la clave privada ya completada en el archivo local, ejecutá en una terminal de esta carpeta:

    node --env-file=.env.netlify scripts/create-admin.mjs

El asistente pide el correo y una contraseña de al menos 12 caracteres, que se oculta. Crea el usuario de Auth y agrega su permiso a cm_admins.

Después ejecutá npm run admin:link. Abrí ACCESO-ADMINISTRADOR.txt y guardá su enlace como favorito. Este archivo es privado y está excluido de Git. El enlace se valida en el servidor y sigue requiriendo tu correo, contraseña y permiso de administrador. Si rotás la clave privada de Supabase, ejecutá el comando nuevamente. No hacen falta nuevas variables en Netlify.

La alternativa desde el Dashboard de Supabase está en el README.

Para recuperación de contraseña, configurá en Supabase Auth la URL del sitio https://canchapelado.netlify.app y permití la redirección https://canchapelado.netlify.app/canchero/**.

## 4. Mercado Pago

Cuando la agenda y el administrador funcionen, completá MP_ACCESS_TOKEN, MP_COLLECTOR_ID y MP_WEBHOOK_SECRET en Netlify y configurá el webhook https://canchapelado.netlify.app/api/webhook. El recorrido de pruebas necesita otra base y credenciales de prueba; no uses pagos reales para probar. Los pasos detallados están en el README.
