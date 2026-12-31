# Установка Overspeed Companion

[English](en.md) · [Français](fr.md) · **Русский** · [Português (Brasil)](pt-BR.md) · [日本語](ja.md) · [Español](es.md) · [Esperanto](eo.md)

Overspeed Companion — расширение браузера для [U2Revived](https://nfsu2.xyz)
(Underground 2 Revived). Работает во вкладке с игрой, больше ничего ставить не нужно.

## Из магазина (рекомендуется: обновляется само)

| Браузер | Где |
|---|---|
| **Firefox** | [addons.mozilla.org](https://addons.mozilla.org/addon/overspeed-companion-u2revived/) |
| **Microsoft Edge** | [Надстройки Edge](https://microsoftedge.microsoft.com/addons/detail/overspeed-companion-for-u/ffaahfoioejgabmolpcmamlihcijjpba) |
| **Chrome, Brave** | [Chrome Web Store](https://chromewebstore.google.com/detail/overspeed-companion-for-u/ioknjblbbecifipiceobcjnigdbkaicn) |
| **Opera** (и Opera GX) | Отправлено в Opera add-ons, ждёт модерации. Пока оно не опубликовано, установи его вручную (ниже). |

Brave ставит расширения из Chrome Web Store: та же ссылка ставит его
в Brave в один клик.

## Вручную, в Brave, Opera, Chrome или другом браузере на Chromium

Пара минут, больше ничего ставить не нужно.

1. **Скачай** проект:
   [overspeed-companion-main.zip](https://github.com/veliga-syutkin/overspeed-companion/archive/refs/heads/main.zip)
   и распакуй туда, где он сможет остаться (не во временную папку): браузер
   загружает расширение из этой папки при каждом запуске.
2. **Открой страницу расширений**, набрав её адрес в адресной строке:

   | Браузер | Адрес |
   |---|---|
   | Brave | `brave://extensions` |
   | Opera, Opera GX | `opera://extensions` |
   | Chrome | `chrome://extensions` |
   | Vivaldi | `vivaldi://extensions` |

3. Включи **Режим разработчика** (переключатель в правом верхнем углу страницы).
4. Нажми **Загрузить распакованное расширение** (*Load unpacked*) и выбери папку
   **`addon`** внутри распакованной папки (`overspeed-companion-main/addon`, та,
   где лежит `manifest.json`).
5. Расширение появится в списке. Браузер может ругаться на
   `browser_specific_settings` и `background.scripts`: эти ключи для Firefox,
   не обращай внимания.
6. По желанию: закрепи его кнопку на панели (значок пазла → булавка); она
   показывает и скрывает панель настроек.

### Обновление расширения, установленного вручную

Само оно не обновляется.

1. Перед обновлением кнопка **Сохранить копию…** на панели сохраняет настройки,
   ODO, призраков и радары в один файл (у логов есть своё *Экспортировать всё*).
2. Скачай zip заново и положи новые файлы **в ту же папку** вместо старых.
   Браузер привязывает данные расширения (настройки и логи) к этой папке: в
   другой папке оно начнёт с нуля (*Восстановить…* вернёт копию).
3. На странице расширений нажми кнопку перезагрузки расширения (↻), затем
   перезагрузи вкладку с игрой.

## Firefox без магазина

Чтобы попробовать самый свежий код: открой `about:debugging` → *Этот Firefox* →
*Загрузить временное дополнение…* → выбери `addon/manifest.json` в
распакованной папке. Оно работает до закрытия Firefox; для постоянного
использования ставь его с
[addons.mozilla.org](https://addons.mozilla.org/addon/overspeed-companion-u2revived/).

## Дальше

Открой [nfsu2.xyz](https://nfsu2.xyz) и нажми Play: приборная панель и панель
настроек появятся поверх игры. Браузер воспроизводит звук только после клика или
нажатия клавиши на странице, так что сигнал зазвучит, когда ты коснёшься игры.

Всё остальное (настройки, логи, анализ) описано в
[README](../../README.md) (на английском).
