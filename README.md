# Cancha YPF

Aplicación de reservas de Fútbol 5 y Fútbol 7, con agendas y precios independientes. React + TypeScript + Vite, Supabase PostgreSQL/Auth, Netlify Functions y Mercado Pago Checkout Pro. Interfaz en español de Argentina, con agenda administrativa y reservas públicas.

## Estado de la entrega

Actualización del 7 de diciembre de 2026: Cancha YPF tiene un selector de Fútbol 5/Fútbol 7 en la página pública y en el panel. La migración asigna todo lo anterior a Fútbol 5, sin cambiar sus importes ni enlaces. Fútbol 7 quedó configurada con el mismo horario y duración, precio ARS 25.000 y seña 5.000, por confirmación del usuario. Las reservas públicas siguen requiriendo Mercado Pago habilitado; no se activaron pagos ficticios.

Para el dominio solicitado canchaypf.netlify.app, seguí [docs/DOMINIO-CANCHA-YPF.md](docs/DOMINIO-CANCHA-YPF.md). No se renombró ni se creó otro sitio. El dominio actual y las credenciales existentes permanecen configurados.

- Implementadas ambas áreas, operaciones de servidor, cobros manuales, cancelaciones, devoluciones, cierres por lluvia y conciliación programada.
- Nueve migraciones aplicadas mediante el MCP autorizado al proyecto con referencia **psqmhgrmzqxmlycbbaxm**. SQL guardado en supabase/migrations.
- Se verificaron textos de migraciones, cuerpos de funciones, RLS en las doce tablas y ausencia de permisos públicos sobre las funciones privadas. La evidencia está en supabase/schema-verification.json.
- No se crearon reservas, usuarios ni pagos reales para probar.
- **La base y la cuenta administradora están conectadas. Para habilitar las reservas públicas falta completar y probar Mercado Pago.** No hay modo de demostración en la aplicación.
- Repositorio indicado por el usuario: https://github.com/MateoGimenez10/cancha-maciel. No se usó el repositorio de otro proyecto.

El archivo index.php inicial estaba vacío y se conservó. La aplicación se inicia desde index.html y src/main.tsx; no necesita PHP.

## Ejecutar en tu computadora

Necesitás Node.js 22 LTS (22.12 o posterior) y npm.

1. Abrí esta carpeta en VS Code.
2. Ejecutá npm install.
3. Copiá .env.example a .env.
4. Para desarrollo, completá las credenciales de un proyecto **Supabase de pruebas**, distinto del de producción. Aplicá las migraciones allí, en orden, con Supabase CLI o SQL Editor. El proyecto de producción vinculado ya está migrado: no vuelvas a ejecutar las migraciones iniciales allí.
5. Ejecutá npm run dev.
6. Abrí http://localhost:8888. Para generar el acceso del canchero con el entorno local: npm run admin:link -- --env .env. APP_URL debe ser http://localhost:8888 en ese archivo.

Comandos:

    npm run dev                  # Vite + API Netlify
    npm run dev -- --offline --no-open
    npm run dev:web              # Solo interfaz: no habilita la API
    npm test                     # PostgreSQL en memoria y HTTP interceptado
    npm run build                # TypeScript + compilación de producción
    npm run check:schema         # Archivos y funciones frente a evidencia remota guardada
    node scripts/create-admin.mjs
    npm run admin:link           # Guarda el acceso privado en ACCESO-ADMINISTRADOR.txt
    node scripts/browser-qa.mjs  # QA con fixtures; requiere Vite en 5173 y Edge en Windows
    npm run test:db              # Opcional: carrera con conexiones PostgreSQL independientes, solo localhost

Sin credenciales podés comprobar el diseño y los mensajes de configuración. La aplicación no ofrece disponibilidad ficticia ni simula cobros.

## Variables

| Variable | Dónde se usa | Qué completar |
| --- | --- | --- |
| VITE_SUPABASE_URL | Navegador | URL del proyecto del entorno |
| VITE_SUPABASE_PUBLISHABLE_KEY | Navegador | Clave pública publishable, nunca service_role |
| SUPABASE_URL | Functions | Misma URL que usa la interfaz |
| SUPABASE_SERVICE_ROLE_KEY | Solo servidor | Clave privilegiada service_role/secret del proyecto |
| APP_URL | Functions | URL absoluta, sin barra final; HTTPS en producción |
| APP_ENV | Functions | testing o production |
| PRODUCTION_SUPABASE_REF | Functions | Referencia del proyecto de producción |
| MP_ACCESS_TOKEN | Solo servidor | Access Token del vendedor del entorno elegido |
| MP_WEBHOOK_SECRET | Solo servidor | Secreto de firma de Webhooks de la misma aplicación |
| MP_COLLECTOR_ID | Solo servidor | ID de la cuenta que debe recibir la seña |
| RATE_LIMIT_SECRET | Solo servidor | Secreto aleatorio de 32 caracteres o más |
| TEST_DATABASE_URL | Solo pruebas locales | PostgreSQL vacío en localhost; no se usa en la aplicación |

Los valores de .env.example son ficticios. Obtené las claves de Supabase en la configuración de API del proyecto. El MCP de desarrollo **no entrega automáticamente credenciales a la aplicación publicada**. No hay que crear tablas manualmente en el proyecto ya migrado.

Para generar RATE_LIMIT_SECRET:

    node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"

.env y sus variantes están excluidos de Git. Nunca pongas secretos en variables VITE_*, código, capturas, issues ni mensajes de error. Netlify debe guardar los secretos con alcance de Functions.

### Separar desarrollo, previews y producción

- La referencia vinculada psqmhgrmzqxmlycbbaxm está protegida como producción.
- Local y Deploy Previews deben usar una base separada y pagos de prueba.
- APP_ENV=production solo se permite cuando los metadatos nativos context.deploy.context indican production y la versión está publicada.
- No establezcas CONTEXT=production localmente para eludir esta protección.
- Configurá las variables de producción únicamente en ese contexto de Netlify. Para previews usá variables diferentes; APP_URL usa el origen real de la invocación para los previews; en producción se usa el valor configurado o URL.
- Las devoluciones también respetan el proyecto y el ambiente de cada pago.
- Las funciones programadas de Netlify corren automáticamente en el deploy publicado, no en previews.

## Primer administrador

La base vinculada no tenía usuarios. No se inventó una cuenta ni una contraseña.

Opción recomendada, una vez configurado el servidor:

1. Completá SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en tu .env local para la tarea explícita de alta. Este asistente administrativo es independiente del servidor de desarrollo.
2. Ejecutá node scripts/create-admin.mjs en una terminal interactiva.
3. Ingresá el correo del canchero y una contraseña de al menos 12 caracteres. La contraseña se oculta y no se guarda en archivos ni argumentos.
4. El asistente crea el usuario mediante Supabase Auth y agrega su UUID a cm_admins.
5. Ejecutá npm run admin:link y abrí el enlace de ACCESO-ADMINISTRADOR.txt con ese correo y contraseña. El comando usa .env.netlify si existe; para elegir otro archivo: npm run admin:link -- --env .env.

Alternativa desde Supabase Dashboard:

1. En Authentication → Users, creá el usuario con correo confirmado y contraseña segura.
2. Copiá su UUID.
3. En SQL Editor ejecutá, reemplazando el UUID ficticio:

    insert into public.cm_admins(user_id)
    values ('00000000-0000-0000-0000-000000000000')
    on conflict do nothing;

Ese SQL solo otorga permiso a un usuario que ya exista en Auth. No hay un formulario público de registro ni una política que convierta automáticamente a un usuario en administrador.

El panel no tiene enlaces en la página pública. /admin y sus subrutas devuelven HTTP 404. El acceso privado se verifica en una función de servidor y requiere además sesión válida y pertenecer a cm_admins; una cuenta sin ese rol no llega a ver la estructura del panel. ACCESO-ADMINISTRADOR.txt está excluido de Git. Guardá su enlace como favorito y regeneralo si rotás la clave privada de Supabase. No requiere nuevas variables en Netlify.

Para recuperación de contraseña, configurá en Supabase Auth la URL del sitio y permití https://TU-SITIO.netlify.app/canchero/** y la misma ruta en el entorno de pruebas. El correo vuelve al enlace privado desde el que se solicitó. Configurá SMTP si vas a usar recuperación por correo.

## Activar Mercado Pago

1. En la cuenta del canchero, creá o seleccioná una aplicación Checkout Pro que use **Preferences API**.
2. Configurá MP_ACCESS_TOKEN, MP_COLLECTOR_ID y MP_WEBHOOK_SECRET como secretos de Functions.
3. En Webhooks, habilitá notificaciones de **payment** y registrá:

       https://TU-SITIO.netlify.app/api/webhook

4. APP_URL debe coincidir con el dominio del sitio.
5. Para pruebas, usá vendedores, compradores y medios de pago de prueba de Mercado Pago, con una base Supabase separada. No uses pagos reales.
6. Antes de activar producción, completá el recorrido con credenciales de prueba: aprobado, rechazado/reintento, procesamiento y devolución. Este paso externo sigue pendiente porque no se proporcionaron credenciales.
7. Para producción, completá las credenciales del vendedor real, el secreto del webhook de producción y APP_ENV=production en el deploy principal.

La preferencia cobra la seña guardada en la reserva. Excluye pagos offline; expires y expiration_date_to conservan el vencimiento original. Reutilizar el checkout no reinicia la retención.

El webhook valida HMAC SHA-256, timestamp y request ID. Luego consulta el pago por ID y verifica moneda ARS, importe, referencia, metadatos, cuenta receptora y live_mode. Los parámetros de la URL de regreso no aprueban pagos. La aprobación se registra una vez por ID de pago; intentos adicionales se conservan y se señalan como incidencias.

Las devoluciones utilizan una clave de idempotencia persistente y solo se marcan completas después de recuperar el reembolso por GET y verificar pago, importe y estado. No se promete acreditación inmediata.

Referencias oficiales consultadas: [Webhooks](https://www.mercadopago.com.ar/developers/es/docs/your-integrations/notifications/webhooks), [vigencia de preferencias](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-preferences/additional-settings/term-of-preference), [crear devolución](https://www.mercadopago.com.ar/developers/es/reference/online-payments/checkout-pro-preferences/create-refund/post), [consultar devolución](https://www.mercadopago.com.ar/developers/es/reference/online-payments/checkout-api-payments/get-refund/get).

## Reglas de negocio

- Una cancha, todos los días, inicios de 15:00 a 23:00. El turno de las 23 termina a las 00 del día siguiente.
- Zona America/Argentina/Buenos_Aires. La disponibilidad incluye server_now.
- Precio inicial ARS 20.000, seña 5.000 y saldo 15.000 después de recibir la seña.
- Los precios se guardan en cada reserva. Si cambian mientras alguien tiene abierto el formulario, se exige revisar y confirmar los nuevos importes.
- Retención: menor entre creación + 15 minutos e inicio. Reservas manuales también vencen, salvo excepción explícita sin vencimiento. Las reservas anteriores conservan su vencimiento guardado.
- El servidor rechaza nuevas reservas para turnos iniciados, bloqueados u ocupados.
- La X aparece automáticamente al llegar la hora, con reloj sincronizado con el servidor. Se vuelve a consultar al regresar a la pestaña.
- Un índice único parcial impide dos reservas activas del mismo turno. Las escrituras comparten un advisory lock transaccional.
- Los pagos y la reserva tienen estados separados. Recibir la seña no marca el total como cobrado.
- Cancelación voluntaria con **60 minutos o más**: devolución de la seña recibida. Con menos: sin devolución. El servidor vuelve a calcular al confirmar; si cambia la condición, exige otra confirmación.
- Otros cobros quedan identificados para gestión, sin aplicarles una política inventada.
- Cerrar por lluvia conserva reservas, cobros e historial. No cancela ni devuelve automáticamente. Reabrir conserva bloqueos individuales.
- Cada jugador consulta y cancela solo mediante su enlace secreto. El secreto está en el fragmento URL y se guarda únicamente como hash en PostgreSQL.
- El historial administrativo registra UUID del actor y hora del servidor. La agenda se actualiza mediante consultas autenticadas cada 15 segundos.

## Vencimientos y conciliación

netlify/functions/reconcile.ts corre **cada minuto** en Netlify publicado. La consulta de disponibilidad y la creación de reservas también ejecutan conciliación y vencimientos del servidor.

Se buscan y verifican pagos antes de liberar:
- Pago no aprobado y búsqueda completada: vence al cumplir el plazo.
- Procesamiento: retención acotada hasta el menor entre vencimiento + 2 horas e inicio del turno.
- Proveedor no verificable: margen acotado hasta el menor entre vencimiento + 15 minutos e inicio; después se libera y se registra incidencia.
- Aprobaciones tardías vuelven a comprobar turno libre, horario futuro y bloqueos. Si no se puede asignar, el cobro se conserva y se muestra que requiere gestión.
- Las reservas vencidas/canceladas sin cobro online se vuelven a consultar durante 24 horas para recuperar aprobaciones tardías incluso si falta el webhook. Después de ese plazo, una notificación válida sigue siendo procesable; conciliaciones históricas requieren gestión.
- Máximo tres reservas y dos devoluciones por invocación, con timeouts de proveedor y concurrencia acotada. Incidencias visibles en el panel.

Documentación de [Scheduled Functions](https://docs.netlify.com/build/functions/scheduled-functions/).

## Publicar desde GitHub a Netlify

1. Usá el repositorio https://github.com/MateoGimenez10/cancha-maciel.
2. Revisá la última versión en main. Para futuras actualizaciones, subí los archivos y package-lock.json; no subas .env, .netlify, node_modules ni test-results.
3. En Netlify elegí Add new project → Import an existing project → GitHub y seleccioná ese repositorio.
4. Netlify lee netlify.toml: npm run build, salida dist, funciones netlify/functions y rutas de SPA.
5. Completá las variables con alcance/contexto correcto. Producción usa la base ya migrada; las previews usan otra.
6. Creá el primer administrador.
7. Registrá el webhook de Mercado Pago y las URL permitidas en Supabase Auth.
8. Publicá y verificá /, /reserva y /api/health. /admin debe devolver HTTP 404; el acceso privado generado debe abrir el inicio de sesión. /api/health informa configuración, nunca claves.
9. En Functions comprobá que reconcile tenga la etiqueta Scheduled y próxima ejecución.
10. Ejecutá las pruebas de integración externas con cuentas de prueba antes de habilitar cobros reales.

El usuario publicó el sitio en https://canchapelado.netlify.app. La página y las funciones responden. La base y el acceso administrativo están conectados; Mercado Pago sigue pendiente. Seguí [la guía para activar Netlify](docs/ACTIVAR-NETLIFY.md); en esta computadora está preparado el archivo privado .env.netlify para importar, con la clave de servidor pendiente de completar.

## Pruebas y estructura

Leé [docs/PRUEBAS.md](docs/PRUEBAS.md) para resultados, alcances y verificaciones externas pendientes.

- src/admin.tsx: acceso, agenda, historial, incidencias, precios y gestión.
- src/public-booking.tsx: elección de fecha/turno y datos del jugador.
- src/reservation.tsx: seguimiento privado, checkout y cancelación.
- netlify/functions/api.ts: rutas HTTP, validación y permisos.
- netlify/lib/mercadopago.ts: checkout, verificación, conciliación y devoluciones.
- supabase/migrations: esquema y lógica transaccional.
- scripts/check-schema.mjs: compara archivos y funciones con evidencia remota guardada; no es una consulta remota en vivo.
