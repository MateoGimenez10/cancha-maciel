# Cancha YPF
<!-- impeccable:product-schema 1 -->

## Platform
web

## Stack
React + TypeScript + Vite, Supabase PostgreSQL/Auth, Netlify Functions, Mercado Pago Checkout Pro. Elegido explícitamente en el pedido.

## Users
El canchero administra agenda, cobros y cierres desde el celular. Los jugadores reservan sin cuenta y conservan un enlace privado.

## Product Purpose
Reservar dos canchas independientes, Fútbol 5 y Fútbol 7, sin superposición de turnos dentro de cada cancha. Un horario puede estar ocupado en ambas por equipos diferentes.

## Capabilities and Constraints
Ambas canchas: todos los días de 15 a 00 h, turnos de una hora, último inicio a las 23. Zona America/Argentina/Buenos_Aires. Fútbol 5 conserva ARS 20.000 y seña 5.000; Fútbol 7, confirmado por el usuario, ARS 25.000 y seña 5.000. Retención de 15 minutos o hasta inicio para reservas nuevas. Devolución voluntaria con al menos 60 minutos. Los precios, agendas, bloqueos, historial e incidencias se consultan por cancha. Cierre por lluvia conserva reservas y pagos y afecta solo a la cancha elegida.

El panel no se enlaza desde la vista de los jugadores. /admin devuelve HTTP 404. El canchero abre un enlace privado validado por el servidor e inicia sesión con una cuenta autorizada; la interfaz completa se muestra después de verificar su rol.

## Brand Commitments
Español de Argentina e identidad deportiva moderna. Por actualización explícita del usuario, el color principal es verde césped #4F9D45, acompañado por negro suave #181818 y blanco. Texto oscuro sobre verde. La portada dice «Futbol 5», con una pelota 3D animada y sin las frases promocionales retiradas. Panel administrativo prioritario.

## Accessibility & Inclusion
Diseño primero para celulares; teclado, etiquetas textuales de estado, contraste, movimiento reducido y objetivos táctiles amplios.

## Evidence on Hand
Pedido adjunto del usuario. Proyecto inicial vacío. Conector Supabase dedicado con ref psqmhgrmzqxmlycbbaxm; tablas y migraciones públicas vacías al comenzar. No hay dirección, teléfono comercial, fotografías ni testimonios aportados.
