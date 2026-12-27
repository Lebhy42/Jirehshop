# Activar el catálogo y los apartados (una sola vez, 5 minutos)

La página ya trae el catálogo (`/lealtad/#catalogo`) y los apartados (en `#tienda`), pero el Apps Script
necesita un archivo nuevo para guardarlos. **No se toca `Code.gs` ni el PIN.**

1. Abre la hoja de Google Sheets de las tarjetas, con la cuenta de la tienda.
2. Menú **Extensiones > Apps Script**.
3. A la izquierda, junto a "Archivos", toca **+ > Secuencia de comandos**. Nómbralo `Catalogo`.
4. Borra lo que trae y pega todo el contenido de `Catalogo.gs`. Guarda (ícono de disquete).
5. **Implementar > Gestionar implementaciones**, toca el **lápiz**, en "Versión" elige **Nueva versión** y toca **Implementar**.
6. Google pide permiso otra vez, ahora también para **Google Drive** (ahí se guardan las fotos).
   Sale "Google no ha verificado esta app": **Configuración avanzada > Ir a… (no seguro)**. Es tu propio código.

La dirección `/exec` no cambia, así que no hay que tocar la página.

## Qué se crea solo

- Pestañas nuevas en la hoja: **Catalogo**, **Apartados** y **Abonos** (con el primer producto o apartado).
- Una carpeta en Google Drive: **Catálogo Jireh shop (fotos)**. Las fotos se ven con el enlace (así las ve la página).
  Si la dueña quita una foto o borra un producto, esa foto se va a la papelera de Drive.

## Cómo lo usa la dueña

- **Agregar productos:** abre `…/lealtad/#catalogo`, abajo toca **"Soy la dueña"** y pone el PIN de la tienda
  (o desde `#tienda`, botón **Agregar o editar productos**). Aparece **+ Agregar producto**: fotos desde la cámara
  o galería, nombre, categoría, precio, precio de oferta, tallas y descripción. Tocando una prenda se edita,
  se marca **Agotado** o se **Oculta**.
- **Apartados:** en `#tienda`, busca a la clienta y toca **+ Nuevo apartado** (prenda, precio, anticipo; sugiere el 30%
  y pone fecha límite a 3 semanas). Cada pago se registra con **Registrar abono**, y **Enviar saldo por WhatsApp**
  le manda a la clienta su total, abonado, saldo y fecha límite. La lista **Apartados pendientes** muestra cuánto
  hay por cobrar y marca en rojo los vencidos.
- La clienta ve sus apartados abiertos y su saldo en su propia tarjeta.

Para cambiar el % o los días del apartado: `APARTADO_PCT` / `APARTADO_DIAS` en `Catalogo.gs` **y** en `CONFIG` de `lealtad/index.html`.

## Lista de deseos (diciembre 2026)

Viene dentro del mismo `Catalogo.gs`. Para activarla: pega el `Catalogo.gs` nuevo encima del anterior y haz
**Implementar > Gestionar implementaciones > lápiz > Nueva versión > Implementar** (no pide permisos nuevos).

- **La clienta:** en el catálogo abre una prenda, toca **♡ Guardar en mi lista de deseos**, elige la talla que busca
  (aunque hoy no la haya) y **Guardar y avisarme**. Necesita su tarjeta; si no tiene, la página la manda a crearla.
  Ve sus prendas guardadas en su tarjeta y un corazón en el catálogo.
- **La dueña:** en `#tienda`, panel **Lista de deseos**. Arriba en verde, **Ya puedes avisarles**: prendas a las que
  ya les llegó la talla, volvieron a estar disponibles o bajaron de precio (precio de oferta menor al del día en que
  la guardaron). **Avisar por WhatsApp** abre el chat con el mensaje listo y la quita de la lista.
  Abajo, **Esperando**, con un resumen de lo que más piden (útil para resurtir tallas).
- Todo se guarda en la pestaña nueva **Deseos** (se crea sola con el primer deseo).

# Activar el Resumen de ventas y clientas (una sola vez, 3 minutos)

La página `/lealtad/#resumen` (o desde `#tienda`, botón **Ver resumen de ventas y clientas**) muestra lo más vendido,
las clientas que más compran, las que están a 1 sello del premio y las que ya no han vuelto, con un botón de WhatsApp
para mandarles una promoción. Se entra con el mismo PIN de la tienda.

1. Abre la hoja de Google Sheets con la cuenta de la tienda: **Extensiones > Apps Script**.
2. Abre el archivo **Catalogo**, borra todo y pega el `Catalogo.gs` nuevo. Guarda.
3. **Implementar > Gestionar implementaciones**, **lápiz**, Versión: **Nueva versión**, **Implementar**.

El resumen solo **lee** las pestañas Clientes, Movimientos, Ventas, Apartados y Abonos; no cambia nada.
"Lo más vendido" y lo que gastó cada clienta salen de la pestaña **Ventas** (punto de venta): para ligar una venta
a una clienta, escribe su código (JR-…) en la columna **Clienta**. Mientras no haya ventas, se ordena por sellos.

# Visitas y "me gusta" del catálogo (diciembre 2026)

Viene dentro del mismo `Catalogo.gs`. Para activarlo: pega el `Catalogo.gs` nuevo encima del anterior y haz
**Implementar > Gestionar implementaciones > lápiz > Nueva versión > Implementar** (no pide permisos nuevos).

- **La clienta:** cada foto del catálogo tiene un corazón. Un toque es "me gusta", sin registrarse. Se recuerda en su celular.
  Dentro de la prenda, el botón **🔔 Avísame cuando llegue mi talla** es la lista de deseos de siempre (ese sí pide tarjeta);
  guardar un aviso también da "me gusta".
- **Las visitas:** cada celular cuenta una vez al día el catálogo y una vez al día cada prenda que abre, así que son personas
  distintas por día. El celular donde la dueña puso su PIN alguna vez no se cuenta. No se guarda nombre ni teléfono.
- **La dueña:** en `#jefa`, panel **Tu catálogo** (visitas de hoy, de 7 días, me gusta y lo más visto / lo que más gusta).
  **Ver todo** lleva al Resumen (`#resumen/catalogo`), que respeta el periodo (7 días, 30 días, 3 meses, todo) y trae la gráfica
  de los últimos 7 días. En el catálogo en modo dueña, cada prenda muestra sus vistas y ♥ de 7 días. Las clientas no ven números.
- Todo se guarda en la pestaña nueva **Visitas** (se crea sola): una fila por día y prenda, con `vistas` y `likes`.
  La fila `catalogo` es la entrada al catálogo.
