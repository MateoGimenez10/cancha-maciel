# Resultados de pruebas

Verificación realizada el 3 de diciembre de 2026. No se ejecutaron pagos reales ni se crearon reservas o usuarios reales.

## Automatizadas

**121 pruebas aprobadas, 0 fallidas**, en siete archivos:

- tests/database.test.ts: 39 pruebas con las ocho migraciones reales ejecutadas en PostgreSQL en memoria (PGlite). Incluyen el plazo de 15 minutos en reservas públicas/manuales y la conservación de vencimientos anteriores.
- tests/domain.test.ts: 24 pruebas de horarios, zona horaria, medianoche, vencimientos, contador, cancelación y normalización de teléfonos.
- tests/payments.test.ts: 24 pruebas de importes, moneda, receptor, asociación, ambiente, firma del webhook, replay, vencimiento del checkout y perímetro HTTP.
- tests/provider-adapter.test.ts: 4 pruebas del adaptador de devoluciones con HTTP interceptado: error/reintento con la misma clave, procesamiento, verificación GET y rechazo de datos inconsistentes.

Incluyen exclusividad pública/pública y manual/pública, restricción SQL directa, idempotencia de reservas y cobros, pago rechazado/reintento, vencimiento, ventana recortada, procesamiento acotado, aprobación tardía con turno libre/ocupado/bloqueado, notificaciones duplicadas y fuera de orden, límites de 61/60/59 minutos, confirmación renovada, seña y saldo manuales, otros cobros, lluvia y reapertura conservando bloqueos individuales, precios originales, cambio de precio con formulario abierto, falta de rol y privacidad del enlace.

La suite usa PostgreSQL en memoria con una conexión encolada. Las solicitudes simultáneas y la restricción única se prueban allí; **no sustituyen una prueba de carrera con conexiones de red independientes**. El comando opcional npm run test:db la implementa para un PostgreSQL local vacío. No se ejecutó porque no hay un PostgreSQL local configurado en este entorno.

- tests/deployment-context.test.ts: 9 pruebas de metadatos reales de Netlify, aislamiento de invocaciones, versiones no publicadas, previews, origen y encabezados falsificados.
- tests/scheduled-context.test.ts: 1 prueba de propagación del contexto a la conciliación programada.
- tests/admin-access.test.ts: 20 pruebas de enlace privado, HTTP 404, métodos, caché, previews, rotación de clave, sesión, rol y selección exacta de rutas.

## Navegador

**16 verificaciones aprobadas**, sin errores de JavaScript. Edge sin ventana, con solicitudes externas bloqueadas y fixtures interceptados solamente dentro de scripts/browser-qa.mjs. Estos fixtures no forman parte del modo de funcionamiento de la aplicación.

- Reserva pública y agenda administrativa en 1440, 390 y 320px, sin desplazamiento horizontal.
- Turnos iniciados y bloqueados deshabilitados.
- Selección de horario completa el resumen.
- Cancelación con cambio de condición exige otra confirmación.
- Diálogos simultáneos con identificadores accesibles diferentes y foco protegido.
- Confirmación de lluvia con fecha afectada.
- Inicio de sesión en celular.
- Verde césped, título «Futbol 5» y eliminación de las frases solicitadas de la portada y del pie.
- Pelota 3D real con WebGL: rotación visible, pausa fuera de pantalla y alternativa estática con movimiento reducido.
- Contraste de al menos 4,5:1 en las etiquetas del turno seleccionado sobre el verde.
- Página pública sin enlaces administrativos y con mensaje de pago de 15 minutos.
- Cuenta autenticada sin rol: no se monta la estructura del panel. /admin muestra una página no encontrada sin formulario de acceso.

Se detectó y corrigió un desbordamiento de los controles de fecha/navegación a 320px. La revisión y documentación visual se realizaron directamente en esta sesión.

Capturas y reportes están en test-results (ignorado por Git). La simulación de reloj comprueba la condición inclusiva de la X; las pruebas de dominio y servidor verifican el rechazo de formularios antiguos. No se adelantó la hora del sistema ni se modificó la base real.

## Compilación y servidor local

- npm run build: TypeScript y Vite aprobados.
- Netlify functions:build: API, entrada privada owner-entry y tarea de conciliación empaquetadas.
- npm run dev -- --offline --no-open: Vite y Netlify Functions iniciaron correctamente.
- /api/health: HTTP 200; informa que falta configuración y no expone secretos.
- /api/admin/agenda sin sesión: HTTP 401.
- /api/availability sin secretos: HTTP 503 con mensaje seguro de configuración pendiente.

## Supabase vinculado

- Ocho migraciones aplicadas y guardadas con las mismas versiones que Supabase.
- Textos SQL normalizados comparados por MD5 y cuerpos de las cuatro funciones comparados con el esquema remoto.
- Once tablas con RLS; ningún permiso de ejecución para PUBLIC, anon o authenticated en las funciones de la aplicación.
- Asesores de seguridad, rendimiento y salud: sin incidencias de nivel warning o critical en las consultas realizadas.
- Base final: cero reservas y cero usuarios; no se dejaron datos ficticios en el proyecto real.

La evidencia está en supabase/schema-verification.json. npm run check:schema reconstruye las migraciones en memoria y las compara con esa evidencia; **no consulta el servidor en vivo**.

## Pendiente de credenciales o infraestructura externa

1. Completar claves de servidor de Supabase, clave pública para Auth y RATE_LIMIT_SECRET.
2. Crear el primer administrador y comprobar inicio de sesión y recuperación con Supabase Auth real.
3. Configurar Mercado Pago y ejecutar un recorrido completo con cuentas y medios de prueba: checkout, aprobación, rechazo/reintento, webhook, procesamiento y reembolso. La suite verifica contratos y lógica, no certifica credenciales ni recepción pública del webhook.
4. Confirmar la ejecución del cron en un deploy Netlify publicado.
5. Ejecutar la prueba opcional de carrera con conexiones PostgreSQL independientes.
6. El usuario ya conectó Netlify y publicó https://canchapelado.netlify.app. Falta cargar las variables y comprobar la conexión real de la agenda. No se usó otro repositorio.

El despliegue real debe completarse después de estas configuraciones. Las vistas previas y el desarrollo local tienen protección para no usar la referencia Supabase de producción.


## Verificación del primer deploy público

La portada y /admin respondieron HTTP 200; /api/health y la ruta directa de Functions devolvieron JSON HTTP 200. El endpoint administrativo sin sesión devolvió HTTP 401. El diagnóstico indicó database: false, auth: false y payments: false: la publicación funciona y las conexiones todavía no están configuradas.

Se corrigió una dependencia incorrecta de la variable de build CONTEXT: la API y la tarea programada reciben ahora los metadatos nativos context.deploy, aislados por invocación mediante AsyncLocalStorage. Las 99 pruebas y la compilación pasaron después de la corrección. Las funciones se empaquetaron para Netlify. No se ejecutaron pagos ni se cambiaron reservas reales.

## Acceso privado y plazo de pago

Después de esa primera publicación se retiraron los enlaces administrativos de la portada y del pie. Netlify tiene reglas HTTP 404 para /admin y sus subrutas. La entrada privada valida un HMAC en servidor antes de servir la aplicación y establece no-store, noindex y no-referrer. El panel completo requiere sesión y rol verificados por la API; el enlace por sí solo no otorga permisos. Las pruebas de navegador usan una ruta ficticia y prueban esta restricción de interfaz; la validación del HMAC y los estados HTTP se prueban con la función nativa aislada.

La octava migración cambia únicamente la regla de vencimiento para nuevas reservas a 15 minutos o al comienzo del turno. No modifica vencimientos ya guardados. Las 121 pruebas, las 16 verificaciones de navegador, la compilación y el empaquetado de las tres funciones pasaron con estos cambios.
