---
name: Cancha Maciel
description: Identidad deportiva para reservas y operación de una cancha de fútbol 5.
colors:
  primary: "#CEFF00"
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
    fontSize: "clamp(3.7rem, 6.4vw, 5.8rem)"
    fontWeight: 700
    lineHeight: 0.93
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

# Sistema visual de Cancha Maciel

## Overview

Identidad deportiva moderna, definida por el pedido: verde voltio, negro suave y blanco. La agenda y el flujo de reserva priorizan lectura rápida, controles táctiles y estados explícitos. La documentación se consolidó directamente desde el código y las capturas de escritorio y celular.

## Colors

El verde voltio identifica la marca, cabeceras, navegación y acciones principales. El negro estructura títulos y acciones. Las superficies blancas agrupan formularios y agenda sobre un fondo neutro.

La seña pagada usa verde oscuro, fondo verde pálido e icono de verificación; no usa el verde decorativo de marca como único indicador. El amarillo identifica espera de seña y el gris identifica bloqueos y turnos finalizados.

## Typography

Barlow Condensed aporta títulos compactos y deportivos. DM Sans se usa para formularios, contactos, importes y controles. Ambas fuentes se sirven desde archivos propios. Los importes y horarios usan cifras tabulares cuando se comparan en filas.

## Layout

Agenda en una columna de nueve filas. Navegación lateral en escritorio y navegación superior en tablet/celular. Reserva pública en dos columnas, reducidas a una a 700px. El resumen de reserva se mantiene visible en escritorio.

Ancho público máximo 1248px. Puntos de adaptación observados: 1200, 950, 700 y 370px. La versión de 320px organiza los controles de fecha en una grilla con columna central flexible y los iconos de navegación encima de su texto.

## Elevation & Depth

Las superficies se distinguen con tono y bordes finos. Solo los diálogos usan sombra amplia y fondo oscurecido. Las transiciones duran 160–180ms y se desactivan con movimiento reducido.

## Shapes

Controles rectangulares con esquinas suaves; contenedores más amplios y diálogos con radio mayor. La geometría de cancha aparece en el identificador y las superficies de marca.

## Components

Botones principales de al menos 48px, secundarios pequeños de 44px. Campos con etiqueta visible, altura de 48px y foco de alto contraste. Estados con texto e iconos. Los diálogos nativos conservan foco y tienen identificadores accesibles únicos, incluso cuando se abre la confirmación desde un detalle.

La selección de horario completa el resumen. Las actualizaciones periódicas conservan el contenido visible y los formularios abiertos.

## Do's and Don'ts

- Usar texto oscuro sobre verde voltio.
- Mantener etiquetas textuales de estado y precios separados en total, seña y saldo.
- Respetar navegación por teclado y movimiento reducido.
- No usar únicamente el color para transmitir disponibilidad o pago.
- No introducir datos comerciales ni fotografías que no fueron aportados.
