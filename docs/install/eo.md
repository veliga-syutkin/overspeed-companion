# Instali Overspeed Companion

[English](en.md) · [Français](fr.md) · [Русский](ru.md) · [Português (Brasil)](pt-BR.md) · [日本語](ja.md) · [Español](es.md) · **Esperanto**

Overspeed Companion estas retumila aldonaĵo por [U2Revived](https://nfsu2.xyz)
(Underground 2 Revived). Ĝi funkcias en la langeto de la ludo, nenio alia por instali.

## El vendejo (rekomendata: ĝi ĝisdatiĝas mem)

| Retumilo | Kie |
|---|---|
| **Firefox** | [addons.mozilla.org](https://addons.mozilla.org/addon/overspeed-companion-u2revived/) |
| **Microsoft Edge** | [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/overspeed-companion-for-u/ffaahfoioejgabmolpcmamlihcijjpba) |
| **Chrome, Brave** | Sendita al Chrome Web Store, kontrolata. Ĝis ĝi estos publikigita, instalu ĝin permane (sube). |
| **Opera** (kaj Opera GX) | Sendita al Opera add-ons, atendas moderigon. Ĝis ĝi estos publikigita, instalu ĝin permane (sube). |

Brave instalas siajn aldonaĵojn el la Chrome Web Store: kiam la aldonaĵo estos
publikigita tie, ĝi instaliĝos en Brave per unu klako.

## Permane, en Brave, Opera, Chrome aŭ alia retumilo Chromium

Kelkaj minutoj, nenio alia por instali.

1. **Elŝutu** la projekton:
   [overspeed-companion-main.zip](https://github.com/veliga-syutkin/overspeed-companion/archive/refs/heads/main.zip),
   kaj malpaku ĝin tien, kie ĝi povas resti (ne en provizora dosierujo): la
   retumilo ŝargas la aldonaĵon el tiu dosierujo ĉiufoje kiam ĝi startas.
2. **Malfermu la paĝon de la aldonaĵoj**, tajpante ĝian adreson en la adresa breto:

   | Retumilo | Adreso |
   |---|---|
   | Brave | `brave://extensions` |
   | Opera, Opera GX | `opera://extensions` |
   | Chrome | `chrome://extensions` |
   | Vivaldi | `vivaldi://extensions` |

3. Ŝaltu la **programistan reĝimon** (*Developer mode*, ŝaltilo supre dekstre de la paĝo).
4. Alklaku **Load unpacked** (ŝargi nepakitan) kaj elektu la dosierujon
   **`addon`** en la malpakita dosierujo (`overspeed-companion-main/addon`, tiu
   kun `manifest.json` en ĝi).
5. La aldonaĵo aperas en la listo. La retumilo eble avertas pri
   `browser_specific_settings` kaj `background.scripts`: tiuj ŝlosiloj estas por
   Firefox, ignoru ilin.
6. Laŭvole: alpinglu ĝian butonon al la ilobreto (la puzlopeca bildeto → la
   pinglo); ĝi montras aŭ kaŝas la agordan panelon.

### Ĝisdatigi permane instalitan aldonaĵon

Ĝi ne ĝisdatiĝas mem.

1. Antaŭ la ĝisdatigo, la butono **Savkopii…** de la panelo konservas viajn
   agordojn, la ODO-n, la fantomojn kaj la rapidkaptilojn en unu dosiero (la
   protokoloj havas sian propran *Eksporti ĉion*).
2. Reelŝutu la zip-dosieron kaj metu la novajn dosierojn **en la saman
   dosierujon**, anstataŭ la malnovaj. La retumilo ligas la datumojn de la
   aldonaĵo (agordojn kaj protokolojn) al tiu dosierujo: en alia dosierujo ĝi
   rekomencas de nulo (*Restarigi…* remetas la savkopion).
3. En la paĝo de la aldonaĵoj, alklaku la reŝargan butonon de la aldonaĵo (↻),
   poste reŝargu la langeton de la ludo.

## Firefox sen la vendejo

Por provi la plej freŝan kodon: malfermu `about:debugging` → *This Firefox* →
*Load Temporary Add-on…* → elektu `addon/manifest.json` en la malpakita
dosierujo. Ĝi restas ĝis Firefox fermiĝas; por ĉiutaga uzo, prenu ĝin el
[addons.mozilla.org](https://addons.mozilla.org/addon/overspeed-companion-u2revived/).

## Poste

Malfermu [nfsu2.xyz](https://nfsu2.xyz) kaj premu Play: la instrumentpanelo kaj
la agorda panelo aperas super la ludo. La retumilo ludas sonon nur post klako aŭ
klavopremo en la paĝo, do la sonorilo aŭdiĝas post kiam vi tuŝis la ludon.

Ĉio alia (agordoj, protokoloj, analizo) estas priskribita en la
[README](../../README.md) (angle).
