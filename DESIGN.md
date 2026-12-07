---
name: Cancha YPF
description: Identidad deportiva para reservas y operación de una cancha de fútbol 5.
colors:
  primary: "#4F9D45"
  ink: "#181818"
  surface: "#FFFFFF"
  background: "#F4F5F0"
  muted: "#59614E"
  line: "#DCE1D2"
  paid: "#205F37"
  pending: "#755100"
typography:
  display:
    fontFamily: "Barlow Condensed, sans-serif"
    fontSize: "clamp(4.5rem, 7vw, 6rem)"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.025em"
  body:
    fontFamily: "DM Sans, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "DM Sans, sans-serif"
    fontSize: "14px"
    fontWeight: 600
rounded:
  control: "8px"
  container: "12px"
  dialog: "16px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  section: "48px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "12px 20px"
    height: "48px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "12px 20px"
---

# Sistema visual de Cancha YPF

## Overview

Identidad deportiva moderna: verde césped, negro suave y blanco. El verde reemplaza al voltio por pedido del usuario. La agenda y el flujo de reserva priorizan lectura rápida, controles táctiles y estados explícitos. La documentación se consolidó desde el código y las capturas de escritorio y celular.

## Colors

El verde césped identifica la marca, cabeceras, navegación y acciones principales. El negro estructura títulos y acciones; su contraste sobre el verde es 5,28:1. Las superficies blancas agrupan formularios y agenda sobre un fondo neutro.

La seña pagada usa verde oscuro, fondo verde pálido e icono de verificación; no usa el verde decorativo de marca como único indicador. El amarillo identifica espera de seña y el gris identifica bloqueos y turnos finalizados.

## Typography

Barlow Condensed aporta títulos compactos y deportivos. DM Sans se usa para formularios, contactos, importes y controles. Ambas fuentes se sirven desde archivos propios. Los importes y horarios usan cifras tabulares cuando se comparan en filas.

## Layout

Agenda en una columna de nueve filas. Navegación lateral en escritorio y navegación superior en tablet/celular. Reserva pública en dos columnas, reducidas a una a 700px. El resumen de reserva se mantiene visible en escritorio.

La cabecera pública contiene el título «Futbol 5», los horarios y una pelota 3D. En celular conserva dos columnas para el título y la pelota, con ancho acotado para evitar desbordes. Se retiraron los textos promocionales indicados por el usuario y el párrafo del pie.

La navegación pública muestra solo reservas y horarios. El panel tiene un enlace privado validado en el servidor, y su estructura aparece únicamente después de comprobar sesión y rol administrativo. /admin muestra una página 404 sin formulario. El mensaje previo a reservar indica el plazo de 15 minutos o hasta el inicio del turno si falta menos.

Ancho público máximo 1248px. Puntos de adaptación observados: 1200, 950, 700 y 370px. La versión de 320px organiza los controles de fecha en una grilla con columna central flexible y los iconos de navegación encima de su texto.

## Elevation & Depth

Las superficies se distinguen con tono y bordes finos. Solo los diálogos usan sombra amplia y fondo oscurecido. Las transiciones duran 160–180ms y se desactivan con movimiento reducido.

La pelota usa iluminación y costuras procedurales sobre una esfera WebGL de 32 paneles, sin imágenes ni dependencias nuevas. El giro es suave, la flotación dura 6 segundos y el render está limitado a 30 cuadros por segundo. Se pausa fuera de pantalla y con la pestaña oculta. Con movimiento reducido se muestra estática; si WebGL no está disponible, hay una alternativa estática.

## Shapes

Controles rectangulares con esquinas suaves; contenedores más amplios y diálogos con radio mayor. La geometría de cancha se conserva en el identificador; la imagen principal de la portada es la pelota 3D.

## Components

La selección Fútbol 5 / Fútbol 7 usa dos botones con estado aria-pressed, el verde existente y controles táctiles de 48px. Aparece sobre las fechas en la reserva pública y sobre la agenda en el panel. Cambiar de cancha limpia el horario elegido; el panel reinicia sus formularios y consultas para evitar mezclar acciones. La marca visible es Cancha YPF, conservando el símbolo geométrico de cancha existente, sin gráficos de la empresa YPF.

Botones principales de al menos 48px, secundarios pequeños de 44px. Campos con etiqueta visible, altura de 48px y foco de alto contraste. Estados con texto e iconos. Los diálogos nativos conservan foco y tienen identificadores accesibles únicos, incluso cuando se abre la confirmación desde un detalle.

La selección de horario completa el resumen. Las actualizaciones periódicas conservan el contenido visible y los formularios abiertos.

## Do's and Don'ts

- Usar texto oscuro sobre verde césped, incluido el horario seleccionado.
- Mantener etiquetas textuales de estado y precios separados en total, seña y saldo.
- Respetar navegación por teclado y movimiento reducido.
- No usar únicamente el color para transmitir disponibilidad o pago.
- No introducir datos comerciales ni fotografías que no fueron aportados.
