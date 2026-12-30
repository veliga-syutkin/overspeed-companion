# Instalar Overspeed Companion

[English](en.md) · [Français](fr.md) · [Русский](ru.md) · [Português (Brasil)](pt-BR.md) · [日本語](ja.md) · **Español** · [Esperanto](eo.md)

Overspeed Companion es una extensión de navegador para [U2Revived](https://nfsu2.xyz)
(Underground 2 Revived). Funciona en la pestaña del juego, sin nada más que instalar.

## Desde una tienda (recomendado: se actualiza sola)

| Navegador | Dónde |
|---|---|
| **Firefox** | [addons.mozilla.org](https://addons.mozilla.org/addon/overspeed-companion-u2revived/) |
| **Microsoft Edge** | [Complementos de Edge](https://microsoftedge.microsoft.com/addons/detail/overspeed-companion-for-u/ffaahfoioejgabmolpcmamlihcijjpba) |
| **Chrome, Brave** | Enviada a la Chrome Web Store, en revisión. Mientras no se publique, instálala a mano (abajo). |
| **Opera** (y Opera GX) | Enviada a Opera add-ons, pendiente de moderación. Mientras no se publique, instálala a mano (abajo). |

Brave instala sus extensiones desde la Chrome Web Store: en cuanto la extensión
se publique allí, se instalará en Brave con un clic.

## A mano, en Brave, Opera, Chrome u otro navegador Chromium

Un par de minutos, sin nada más que instalar.

1. **Descarga** el proyecto:
   [overspeed-companion-main.zip](https://github.com/veliga-syutkin/overspeed-companion/archive/refs/heads/main.zip)
   y descomprímelo en un sitio donde pueda quedarse (no en una carpeta temporal):
   el navegador carga la extensión desde esa carpeta cada vez que se abre.
2. **Abre la página de extensiones**, escribiendo su dirección en la barra de direcciones:

   | Navegador | Dirección |
   |---|---|
   | Brave | `brave://extensions` |
   | Opera, Opera GX | `opera://extensions` |
   | Chrome | `chrome://extensions` |
   | Vivaldi | `vivaldi://extensions` |

3. Activa el **Modo de desarrollador** (un interruptor arriba a la derecha de la página).
4. Haz clic en **Cargar descomprimida** (*Load unpacked*) y elige la carpeta
   **`addon`** dentro de la carpeta descomprimida
   (`overspeed-companion-main/addon`, la que contiene `manifest.json`).
5. La extensión aparece en la lista. El navegador puede avisar de
   `browser_specific_settings` y `background.scripts`: esas claves son para
   Firefox, ignóralas.
6. Opcional: fija su botón en la barra de herramientas (el icono de pieza de
   puzle → la chincheta); muestra u oculta el panel de ajustes.

### Actualizar una extensión instalada a mano

No se actualiza sola.

1. Antes de actualizar, el botón **Copia de seguridad…** del panel guarda tus
   ajustes, el ODO, los fantasmas y los radares en un solo archivo (los registros
   tienen su propio *Exportar todo*).
2. Vuelve a descargar el zip y pon los archivos nuevos **en la misma carpeta**, en
   lugar de los antiguos. El navegador vincula los datos de la extensión (ajustes y
   registros) a esa carpeta: en otra carpeta empieza de cero (*Restaurar…*
   devuelve la copia).
3. En la página de extensiones, haz clic en el botón de recargar de la extensión
   (↻) y luego recarga la pestaña del juego.

## Firefox sin la tienda

Para probar el código más reciente: abre `about:debugging` → *Este Firefox* →
*Cargar complemento temporal…* → elige `addon/manifest.json` en la carpeta
descomprimida. Se queda hasta que cierres Firefox; para el uso diario, instálala
desde [addons.mozilla.org](https://addons.mozilla.org/addon/overspeed-companion-u2revived/).

## Después

Abre [nfsu2.xyz](https://nfsu2.xyz) y pulsa Play: el tablero y el panel aparecen
sobre el juego. El navegador solo reproduce sonido después de un clic o una tecla
en la página, así que el aviso sonoro se oye en cuanto hayas tocado el juego.

Todo lo demás (ajustes, registros, análisis) está en el
[README](../../README.md) (en inglés).
