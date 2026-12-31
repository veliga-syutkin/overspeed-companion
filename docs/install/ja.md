# Overspeed Companion のインストール

[English](en.md) · [Français](fr.md) · [Русский](ru.md) · [Português (Brasil)](pt-BR.md) · **日本語** · [Español](es.md) · [Esperanto](eo.md)

Overspeed Companion は [U2Revived](https://nfsu2.xyz)（Underground 2 Revived）用の
ブラウザ拡張機能です。ゲームのタブの中で動き、ほかに入れるものはありません。

## ストアから（おすすめ：自動で更新されます）

| ブラウザ | 入手先 |
|---|---|
| **Firefox** | [addons.mozilla.org](https://addons.mozilla.org/addon/overspeed-companion-u2revived/) |
| **Microsoft Edge** | [Edge アドオン](https://microsoftedge.microsoft.com/addons/detail/overspeed-companion-for-u/ffaahfoioejgabmolpcmamlihcijjpba) |
| **Chrome、Brave** | [Chrome ウェブストア](https://chromewebstore.google.com/detail/overspeed-companion-for-u/ioknjblbbecifipiceobcjnigdbkaicn) |
| **Opera**（Opera GX も） | Opera add-ons に提出済み、審査待ちです。公開されるまでは手動でインストールしてください（下記）。 |

Brave は Chrome ウェブストアから拡張機能を入れます。同じリンクから Brave でも
ワンクリックで入ります。

## 手動で：Brave、Opera、Chrome などの Chromium 系ブラウザ

数分で終わり、ほかに入れるものはありません。

1. プロジェクトを**ダウンロード**：
   [overspeed-companion-main.zip](https://github.com/veliga-syutkin/overspeed-companion/archive/refs/heads/main.zip)
   を、置いたままにできる場所に展開します（一時フォルダは不可）。ブラウザは起動のたびに
   このフォルダから拡張機能を読み込みます。
2. アドレスバーにアドレスを入力して、**拡張機能のページを開きます**：

   | ブラウザ | アドレス |
   |---|---|
   | Brave | `brave://extensions` |
   | Opera、Opera GX | `opera://extensions` |
   | Chrome | `chrome://extensions` |
   | Vivaldi | `vivaldi://extensions` |

3. **デベロッパー モード**をオンにします（ページ右上のスイッチ）。
4. **パッケージ化されていない拡張機能を読み込む**（*Load unpacked*）をクリックし、
   展開したフォルダの中の **`addon`** フォルダ（`overspeed-companion-main/addon`、
   `manifest.json` が入っているもの）を選びます。
5. 一覧に拡張機能が表示されます。`browser_specific_settings` と
   `background.scripts` について警告が出ることがありますが、Firefox 用の項目なので
   無視してかまいません。
6. お好みで：ボタンをツールバーに固定します（パズルのアイコン → ピン）。設定パネルの
   表示・非表示に使います。

### 手動でインストールした拡張機能の更新

自動では更新されません。

1. 更新の前に、パネルの**バックアップ…**ボタンで設定、ODO、ゴースト、スピードトラップを
   1つのファイルに保存できます（ログは*すべてエクスポート*で別に保存）。
2. zip をもう一度ダウンロードし、新しいファイルを**同じフォルダ**に古いファイルと
   置き換えて入れます。ブラウザは拡張機能のデータ（設定とログ）をそのフォルダに
   結びつけています。別のフォルダだと最初からになります（*復元…*でバックアップを
   戻せます）。
3. 拡張機能のページで、拡張機能の再読み込みボタン（↻）を押し、ゲームのタブも
   再読み込みします。

## ストアを使わない Firefox

最新のコードを試すには：`about:debugging` → *この Firefox* → *一時的なアドオンを
読み込む…* → 展開したフォルダの `addon/manifest.json` を選びます。Firefox を閉じるまで
有効です。普段使いには
[addons.mozilla.org](https://addons.mozilla.org/addon/overspeed-companion-u2revived/)
から入れてください。

## そのあと

[nfsu2.xyz](https://nfsu2.xyz) を開いて Play を押すと、メーターとパネルがゲームの上に
表示されます。ブラウザはページ内でクリックかキー操作があるまで音を鳴らさないので、
チャイムはゲームに触れてから聞こえます。

そのほか（設定、ログ、分析）は [README](../../README.md)（英語）にあります。
