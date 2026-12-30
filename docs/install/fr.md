# Installer Overspeed Companion

[English](en.md) · **Français** · [Русский](ru.md) · [Português (Brasil)](pt-BR.md) · [日本語](ja.md) · [Español](es.md) · [Esperanto](eo.md)

Overspeed Companion est une extension de navigateur pour [U2Revived](https://nfsu2.xyz)
(Underground 2 Revived). Elle tourne dans l'onglet du jeu, rien d'autre à installer.

## Depuis un store (recommandé : elle se met à jour toute seule)

| Navigateur | Où |
|---|---|
| **Firefox** | [addons.mozilla.org](https://addons.mozilla.org/addon/overspeed-companion-u2revived/) |
| **Microsoft Edge** | [Modules complémentaires Edge](https://microsoftedge.microsoft.com/addons/detail/overspeed-companion-for-u/ffaahfoioejgabmolpcmamlihcijjpba) |
| **Chrome, Brave** | Envoyée au Chrome Web Store, en cours d'examen. En attendant sa publication, installe-la à la main (ci-dessous). |
| **Opera** (et Opera GX) | Envoyée sur Opera add-ons, en attente de modération. En attendant sa publication, installe-la à la main (ci-dessous). |

Brave installe ses extensions depuis le Chrome Web Store : une fois l'extension
publiée là-bas, elle s'installe dans Brave en un clic.

## À la main, dans Brave, Opera, Chrome ou un autre navigateur Chromium

Quelques minutes, rien d'autre à installer.

1. **Télécharge** le projet :
   [overspeed-companion-main.zip](https://github.com/veliga-syutkin/overspeed-companion/archive/refs/heads/main.zip),
   et décompresse-le à un endroit où il peut rester (pas dans un dossier
   temporaire) : le navigateur charge l'extension depuis ce dossier à chaque
   démarrage.
2. **Ouvre la page des extensions**, en tapant son adresse dans la barre d'adresse :

   | Navigateur | Adresse |
   |---|---|
   | Brave | `brave://extensions` |
   | Opera, Opera GX | `opera://extensions` |
   | Chrome | `chrome://extensions` |
   | Vivaldi | `vivaldi://extensions` |

3. Active le **Mode développeur** (un interrupteur en haut à droite de la page).
4. Clique sur **Charger l'extension non empaquetée** (*Load unpacked*) et choisis
   le dossier **`addon`** dans le dossier décompressé
   (`overspeed-companion-main/addon`, celui qui contient `manifest.json`).
5. L'extension apparaît dans la liste. Le navigateur peut signaler
   `browser_specific_settings` et `background.scripts` : ces clés sont pour
   Firefox, ignore-les.
6. Facultatif : épingle son bouton à la barre d'outils (l'icône en forme de pièce
   de puzzle → l'épingle) ; il affiche ou masque le panneau de réglages.

### Mettre à jour une extension installée à la main

Elle ne se met pas à jour toute seule.

1. Avant la mise à jour, le bouton **Sauvegarder…** du panneau enregistre tes
   réglages, l'ODO, les fantômes et les radars dans un seul fichier (les logs ont
   leur propre *Tout exporter*).
2. Retélécharge le zip et mets les nouveaux fichiers **dans le même dossier**, à
   la place des anciens. Le navigateur lie les données de l'extension (réglages et
   logs) à ce dossier : dans un autre dossier, elle repart de zéro (*Restaurer…*
   remet la sauvegarde).
3. Sur la page des extensions, clique sur le bouton de rechargement de
   l'extension (↻), puis recharge l'onglet du jeu.

## Firefox sans le store

Pour essayer le code le plus récent : ouvre `about:debugging` → *Ce Firefox* →
*Charger un module complémentaire temporaire…* → choisis `addon/manifest.json`
dans le dossier décompressé. Elle reste jusqu'à la fermeture de Firefox ; pour
un usage quotidien, prends-la sur
[addons.mozilla.org](https://addons.mozilla.org/addon/overspeed-companion-u2revived/).

## Ensuite

Ouvre [nfsu2.xyz](https://nfsu2.xyz) et appuie sur Play : le tableau de bord et
le panneau apparaissent par-dessus le jeu. Le navigateur ne joue un son qu'après
un clic ou une touche dans la page : le carillon s'entend une fois que tu as
touché au jeu.

Tout le reste (réglages, logs, analyse) est décrit dans le
[README](../../README.md) (en anglais).
