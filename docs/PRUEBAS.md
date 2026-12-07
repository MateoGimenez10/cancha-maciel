# Resultados de pruebas

Verificación de la ampliación realizada el 7 de diciembre de 2026. No se ejecutaron pagos reales ni se crearon reservas o usuarios reales para esta ampliación. La cuenta administradora existente se conserva.

## Automatizadas

**135 pruebas aprobadas, 0 fallidas**, en ocho archivos:

- tests/database.test.ts: 50 pruebas con las nueve migraciones reales ejecutadas en PostgreSQL en memoria (PGlite). Incluyen el plazo de 15 minutos, la conservación de vencimientos anteriores y once casos de aislamiento entre canchas: exclusividad, lluvia, bloqueos, cobros, historial, incidencias, precios, idempotencia, pagos tardíos y cancelaciones.
- tests/domain.test.ts: 24 pruebas de horarios, zona horaria, medianoche, vencimientos, contador, cancelación y normalización de teléfonos.
- tests/payments.test.ts: 26 pruebas de importes, moneda, receptor, asociación, ambiente, firma del webhook, replay, vencimiento del checkout y perímetro HTTP. Los nuevos pagos describen Cancha YPF y la cancha elegida; se rechaza un court_id incorrecto sin impedir pagos históricos que no lo incluían.
- tests/migration-preservation.test.ts: una migración desde el esquema anterior con reservas activas/canceladas, precios modificados, pagos, checkout, devolución, auditoría y bloqueos. Se comparan todos los registros y se consulta el mismo enlace privado después de migrar.
- tests/provider-adapter.test.ts: 4 pruebas del adaptador de devoluciones con HTTP interceptado: error/reintento con la misma clave, procesamiento, verificación GET y rechazo de datos inconsistentes.

Incluyen exclusividad pública/pública y manual/pública, restricción SQL directa, idempotencia de reservas y cobros, pago rechazado/reintento, vencimiento, ventana recortada, procesamiento acotado, aprobación tardía con turno libre/ocupado/bloqueado, notificaciones duplicadas y fuera de orden, límites de 61/60/59 minutos, confirmación renovada, seña y saldo manuales, otros cobros, lluvia y reapertura conservando bloqueos individuales, precios originales, cambio de precio con formulario abierto, falta de rol y privacidad del enlace.

La suite usa PostgreSQL en memoria con una conexión encolada. Las solicitudes simultáneas y la restricción única se prueban allí; **no sustituyen una prueba de carrera con conexiones de red independientes**. El comando opcional npm run test:db la implementa para un PostgreSQL local vacío. No se ejecutó porque no hay un PostgreSQL local configurado en este entorno.

- tests/deployment-context.test.ts: 9 pruebas de metadatos reales de Netlify, aislamiento de invocaciones, versiones no publicadas, previews, origen y encabezados falsificados.
- tests/scheduled-context.test.ts: 1 prueba de propagación del contexto a la conciliación programada.
- tests/admin-access.test.ts: 20 pruebas de enlace privado, HTTP 404, métodos, caché, previews, rotación de clave, sesión, rol y selección exacta de rutas.

## Navegador

**21 verificaciones aprobadas**, sin errores de JavaScript. Edge sin ventana, con solicitudes externas bloqueadas y fixtures interceptados solamente dentro de scripts/browser-qa.mjs. Estos fixtures no forman parte del modo de funcionamiento de la aplicación.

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
- Fútbol 7 en celular: selector, precios propios, disponibilidad independiente y selección limpia al volver a Fútbol 5.
- Reserva pública, consulta privada, cancelación y reserva manual identifican Fútbol 7 y envían sus importes correctos al servidor.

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

- Nueve migraciones aplicadas y guardadas con las mismas versiones que Supabase.
- Textos SQL normalizados comparados por MD5 y cuerpos de las cuatro funciones comparados con el esquema remoto.
- Doce tablas con RLS; ningún permiso de ejecución para PUBLIC, anon o authenticated en las funciones de la aplicación. La nueva tabla de canchas tampoco tiene acceso directo público.
- Asesores: sin incidencias de esquema o rendimiento. Auth informa protección contra contraseñas filtradas desactivada; esta ampliación no cambia la configuración de autenticación. [Información de Supabase](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).
- Base al migrar: cero reservas, cobros, devoluciones y bloqueos; una cuenta administradora existente, conservada. No se dejaron datos ficticios en el proyecto real.

La evidencia supabase/two-courts-verification.json compara conteos y huellas completas antes/después. La configuración anterior de Fútbol 5 conserva importes y fecha de actualización; solo cambia el nombre comercial y se agrega court_id. Fútbol 7 usa los valores confirmados de ARS 25.000 / 5.000.

La evidencia está en supabase/schema-verification.json. npm run check:schema reconstruye las migraciones en memoria y las compara con esa evidencia; **no consulta el servidor en vivo**.

## Pendiente de infraestructura externa

1. Completar Mercado Pago y ejecutar el recorrido con cuentas y medios de prueba: checkout, aprobación, rechazo/reintento, webhook, procesamiento y reembolso. La suite verifica contratos y lógica; no certifica credenciales ni recepción pública del webhook. La verificación de pagos del sitio sigue deshabilitada mientras no esté configurado.
2. Confirmar la ejecución programada de reconcile en el panel del deploy Netlify publicado. Se mantuvo su configuración y su recorrido por identificadores de reserva de ambas canchas.
3. La recuperación por correo necesita SMTP y redirecciones de Auth configurados; el inicio de sesión de la cuenta existente ya fue comprobado.
4. La prueba opcional de carrera con conexiones PostgreSQL independientes no se ejecutó: no hay un PostgreSQL local vacío configurado. Las pruebas de exclusividad sobre PGlite y la restricción SQL sí pasaron.
5. El cambio a canchaypf.netlify.app requiere acceso del usuario a Netlify. La guía DOMINIO-CANCHA-YPF.md detalla las dependencias; no se creó otro sitio ni se presupuso una redirección del dominio anterior.

## Verificación del primer deploy público

La portada y /admin respondieron HTTP 200; /api/health y la ruta directa de Functions devolvieron JSON HTTP 200. El endpoint administrativo sin sesión devolvió HTTP 401. El diagnóstico indicó database: false, auth: false y payments: false: la publicación funciona y las conexiones todavía no están configuradas.

Se corrigió una dependencia incorrecta de la variable de build CONTEXT: la API y la tarea programada reciben ahora los metadatos nativos context.deploy, aislados por invocación mediante AsyncLocalStorage. Las 99 pruebas y la compilación pasaron después de la corrección. Las funciones se empaquetaron para Netlify. No se ejecutaron pagos ni se cambiaron reservas reales.

## Acceso privado y plazo de pago

Después de esa primera publicación se retiraron los enlaces administrativos de la portada y del pie. Netlify tiene reglas HTTP 404 para /admin y sus subrutas. La entrada privada valida un HMAC en servidor antes de servir la aplicación y establece no-store, noindex y no-referrer. El panel completo requiere sesión y rol verificados por la API; el enlace por sí solo no otorga permisos. Las pruebas de navegador usan una ruta ficticia y prueban esta restricción de interfaz; la validación del HMAC y los estados HTTP se prueban con la función nativa aislada.

La octava migración cambia únicamente la regla de vencimiento para nuevas reservas a 15 minutos o al comienzo del turno. No modifica vencimientos ya guardados. Las 121 pruebas, las 16 verificaciones de navegador, la compilación y el empaquetado de las tres funciones pasaron con estos cambios.
