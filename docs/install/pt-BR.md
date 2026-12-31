# Instalar o Overspeed Companion

[English](en.md) · [Français](fr.md) · [Русский](ru.md) · **Português (Brasil)** · [日本語](ja.md) · [Español](es.md) · [Esperanto](eo.md)

O Overspeed Companion é uma extensão de navegador para o [U2Revived](https://nfsu2.xyz)
(Underground 2 Revived). Ela roda na aba do jogo, sem mais nada para instalar.

## Pela loja (recomendado: atualiza sozinha)

| Navegador | Onde |
|---|---|
| **Firefox** | [addons.mozilla.org](https://addons.mozilla.org/addon/overspeed-companion-u2revived/) |
| **Microsoft Edge** | [Complementos do Edge](https://microsoftedge.microsoft.com/addons/detail/overspeed-companion-for-u/ffaahfoioejgabmolpcmamlihcijjpba) |
| **Chrome, Brave** | [Chrome Web Store](https://chromewebstore.google.com/detail/overspeed-companion-for-u/ioknjblbbecifipiceobcjnigdbkaicn) |
| **Opera** (e Opera GX) | Enviada ao Opera add-ons, aguardando moderação. Até ser publicada, instale à mão (abaixo). |

O Brave instala as extensões pela Chrome Web Store: o mesmo link a instala
no Brave com um clique.

## À mão, no Brave, Opera, Chrome ou outro navegador Chromium

Alguns minutos, sem mais nada para instalar.

1. **Baixe** o projeto:
   [overspeed-companion-main.zip](https://github.com/veliga-syutkin/overspeed-companion/archive/refs/heads/main.zip)
   e descompacte num lugar onde ele possa ficar (não numa pasta temporária): o
   navegador carrega a extensão dessa pasta toda vez que abre.
2. **Abra a página de extensões**, digitando o endereço na barra de endereços:

   | Navegador | Endereço |
   |---|---|
   | Brave | `brave://extensions` |
   | Opera, Opera GX | `opera://extensions` |
   | Chrome | `chrome://extensions` |
   | Vivaldi | `vivaldi://extensions` |

3. Ative o **Modo do desenvolvedor** (um botão no canto superior direito da página).
4. Clique em **Carregar sem compactação** (*Load unpacked*) e escolha a pasta
   **`addon`** dentro da pasta descompactada (`overspeed-companion-main/addon`, a
   que tem o `manifest.json`).
5. A extensão aparece na lista. O navegador pode avisar sobre
   `browser_specific_settings` e `background.scripts`: essas chaves são para o
   Firefox, pode ignorar.
6. Opcional: fixe o botão dela na barra de ferramentas (o ícone de peça de
   quebra-cabeça → o alfinete); ele mostra ou esconde o painel de configurações.

### Atualizar uma extensão instalada à mão

Ela não se atualiza sozinha.

1. Antes de atualizar, o botão **Fazer backup…** do painel salva suas
   configurações, o ODO, os fantasmas e os radares num só arquivo (os logs têm o
   seu próprio *Exportar tudo*).
2. Baixe o zip de novo e coloque os arquivos novos **na mesma pasta**, no lugar
   dos antigos. O navegador liga os dados da extensão (configurações e logs) a
   essa pasta: numa pasta diferente, ela começa do zero (*Restaurar…* devolve o
   backup).
3. Na página de extensões, clique no botão de recarregar da extensão (↻) e
   depois recarregue a aba do jogo.

## Firefox sem a loja

Para testar o código mais recente: abra `about:debugging` → *Este Firefox* →
*Carregar extensão temporária…* → escolha `addon/manifest.json` na pasta
descompactada. Ela fica até o Firefox ser fechado; para o dia a dia, instale
pelo [addons.mozilla.org](https://addons.mozilla.org/addon/overspeed-companion-u2revived/).

## Depois

Abra o [nfsu2.xyz](https://nfsu2.xyz) e aperte Play: o painel de instrumentos e
o de configurações aparecem sobre o jogo. O navegador só toca som depois de um
clique ou de uma tecla na página, então o aviso sonoro só se ouve depois que você
mexer no jogo.

Todo o resto (configurações, logs, análise) está no
[README](../../README.md) (em inglês).
