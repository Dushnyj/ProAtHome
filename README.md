<h1 align="center">
  <img src="assets/mooncat.svg" width="64" height="64" alt=""><br>
  Pro at Home
</h1>

<p align="center">
  <strong>Студия оформления интерфейса Lineage II для Scryde High Five</strong><br>
  Настройте окна, иконки и эффекты в браузере. Сохраните их в одном наборе и примените к игре.
</p>

<p align="center">
  <a href="https://dushnyj.github.io/ProAtHome/"><strong>Открыть студию →</strong></a>
  &nbsp;·&nbsp; <a href="docs/studio.md">Руководство</a>
  &nbsp;·&nbsp; <a href="docs/studio.md#восстановление">Восстановление</a>
  &nbsp;·&nbsp; <a href="https://github.com/Dushnyj/ProAtHome/issues">Сообщить об ошибке</a>
</p>

![Предпросмотр инвентаря в теме «Лунный кот» и настройка цветов в Pro at Home](docs/theme.png)

## Что можно изменить

Нажмите на значок, чтобы открыть редактор. Название ведёт к инструкции и списку файлов.

| Открыть | Что настроить |
| :---: | --- |
| <a href="https://dushnyj.github.io/ProAtHome/#cooldown"><img src="assets/mods/cooldown.png" width="36" height="36" alt="Открыть: Перезарядка умений"></a> | **[Перезарядка умений](docs/studio.md#перезарядка-умений)**<br>Форма индикатора, проценты и эффект готовности |
| <a href="https://dushnyj.github.io/ProAtHome/#targets"><img src="assets/mods/targets.png" width="36" height="36" alt="Открыть: Индикаторы цели"></a> | **[Индикаторы цели](docs/studio.md#индикаторы-цели)**<br>Значки наведения, выбранной и доступной для атаки цели |
| <a href="https://dushnyj.github.io/ProAtHome/#highlights"><img src="assets/mods/highlights.png" width="36" height="36" alt="Открыть: Подсветка умений и зарядов"></a> | **[Подсветка умений и зарядов](docs/studio.md#подсветка-умений-и-зарядов)**<br>Подсветка активных умений, автозаряды и вспышка при активации |
| <a href="https://dushnyj.github.io/ProAtHome/#bars"><img src="assets/mods/bars.png" width="36" height="36" alt="Открыть: Полоски HP / MP / CP / Опыт"></a> | **[Полоски HP / MP / CP / Опыт](docs/studio.md#полоски)**<br>Цвет каждой шкалы, включая виталити, в разных окнах игры |
| <a href="https://dushnyj.github.io/ProAtHome/#theme"><img src="assets/mods/theme.png" width="36" height="36" alt="Открыть: Темы окон"></a> | **[Темы окон](docs/studio.md#темы-окон)**<br>Радар, инвентарь, чат, кнопки и панели умений |
| <a href="https://dushnyj.github.io/ProAtHome/#systemMessages"><img src="assets/mods/system-messages.png" width="36" height="36" alt="Открыть: Системные сообщения"></a> | **[Системные сообщения](docs/studio.md#системные-сообщения)**<br>Цвет и текст в чате, расположение и длительность уведомлений на экране |
| <a href="https://dushnyj.github.io/ProAtHome/#marker"><img src="assets/mods/marker.png" width="36" height="36" alt="Открыть: Метка перемещения"></a> | **[Метка перемещения](docs/studio.md#метка-перемещения)**<br>Кольцо, стрелки и волна в точке назначения |
| <a href="https://dushnyj.github.io/ProAtHome/#skillIcons"><img src="assets/mods/skill-icons.png" width="36" height="36" alt="Открыть: Иконки умений"></a> | **[Иконки умений](docs/studio.md#иконки-умений)**<br>Свои изображения и общее оформление нескольких иконок |
| <a href="https://dushnyj.github.io/ProAtHome/#triggers"><img src="assets/mods/triggers.png" width="36" height="36" alt="Открыть: Триггеры"></a> | **[Триггеры](docs/studio.md#триггеры)**<br>Перенос выбранных баффов в отдельную строку |
| <a href="https://dushnyj.github.io/ProAtHome/#macros"><img src="assets/mods/macros.png" width="36" height="36" alt="Открыть: Иконки макросов"></a> | **[Иконки макросов](docs/studio.md#иконки-макросов)**<br>Замена значков по одному или целой серией |

## Первый набор

1. **Примерьте тему.** Откройте [Темы окон](https://dushnyj.github.io/ProAtHome/#theme), выберите **Лунный кот** и переключитесь на **Инвентарь**. Для этого примера папка игры не нужна.
2. **Выберите, что оставить.** Отметьте нужные элементы и включите модификацию. В новом наборе все модификации выключены. Настройки сохраняются в браузере.
3. **Подключите клиент.** В Chrome или Edge на компьютере нажмите **Выбрать папку игры**. Укажите папку, внутри которой находится `SysTextures`, а не саму `SysTextures`.
4. **Закройте игру и лаунчер.** Нажмите **Применить**, проверьте список файлов и подтвердите запись.

> [!IMPORTANT]
> **Применить** записывает весь выбранный набор, а не только открытую модификацию. Студия работает с файлами на вашем компьютере. Резервные копии хранятся в `_ProAtHome` рядом с `SysTextures`.

## Сохранение и возврат изменений

- **Перенести оформление.** В [Моих наборах](docs/studio.md#мои-наборы) выберите **Экспорт**. Затем импортируйте JSON в другом браузере.
- **Убрать одну модификацию.** Выключите её и нажмите **Применить**. Настройки остальных модификаций останутся в наборе.
- **Вернуть оформление после обновления клиента.** [Проверьте файлы и примените набор повторно](docs/studio.md#после-обновления-клиента).
- **Отменить запись в клиент.** Откройте [Восстановление](docs/studio.md#восстановление), чтобы вернуть файлы без удаления наборов.

## Локальный запуск

Для сборки нужны **Node.js 24+** и **npm**. Клонировать другие репозитории и устанавливать игру не нужно.

```sh
git clone https://github.com/Dushnyj/ProAtHome.git
cd ProAtHome
npm ci
npm run build
```

Команда создаёт две версии с одинаковыми редакторами:

| Версия | Как запустить |
| --- | --- |
| **Автономная** · `dist/ProAtHome.html` | Откройте файл в Chrome или Edge. Все ресурсы встроены, интернет и локальный сервер не нужны. |
| **Для сайта** · `dist/site/` | Запустите `npm run preview` и откройте [локальную версию](http://127.0.0.1:4173/ProAtHome/). На GitHub Pages публикуется весь каталог. |

На сайте сначала открывается главная страница. В свободное время браузер может заранее загрузить часть редакторов, отдавая приоритет включённым модификациям. Карта, дополнительные окна и изображения умений подгружаются по мере просмотра.

Файлы игры обрабатываются локально в обеих версиях. Для переноса наборов между ними используйте экспорт и импорт.

<details>
<summary><strong>Разработка и проверка сборки</strong></summary>

| Команда | Результат |
| --- | --- |
| `npm run preview` | Локальный просмотр веб-сборки до остановки через `Ctrl+C`. После пересборки перезапустите просмотр. |
| `npm run check` | Проверка типов и модульные тесты |
| `npm run test:studio` | Сборка и браузерные сценарии без клиента игры |
| `npm run sdk:check` | Сверка SDK с совместимыми релизами на GitHub без изменения зависимостей |

Для браузерных тестов в Windows используется Edge, в Linux — Chromium (`npx playwright install --with-deps chromium`).

[Как обновляются SDK](docs/sdk.md) · [Сборки и проверки в GitHub Actions](https://github.com/Dushnyj/ProAtHome/actions/workflows/pages.yml)

</details>

---

**В основе студии** · [DATelier](https://github.com/Dushnyj/DATelier) для таблиц DAT · [UTX Engine](https://github.com/Dushnyj/UTXEngine) для текстур
