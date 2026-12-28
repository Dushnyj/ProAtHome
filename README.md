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

Выберите модификацию, чтобы открыть инструкцию с примерами и списком затронутых файлов.

| Бой и умения | Интерфейс | Иконки и эффекты |
| :---: | :---: | :---: |
| <img src="assets/mods/cooldown.png" width="44" height="44" alt=""><br>[Перезарядка умений](docs/studio.md#перезарядка-умений) | <img src="assets/mods/bars.png" width="44" height="44" alt=""><br>[Полоски HP / MP / CP / Опыт](docs/studio.md#полоски) | <img src="assets/mods/skill-icons.png" width="44" height="44" alt=""><br>[Иконки умений](docs/studio.md#иконки-умений) |
| <img src="assets/mods/targets.png" width="44" height="44" alt=""><br>[Индикаторы цели](docs/studio.md#индикаторы-цели) | <img src="assets/mods/theme.png" width="44" height="44" alt=""><br>[Темы окон](docs/studio.md#темы-окон) | <img src="assets/mods/triggers.png" width="44" height="44" alt=""><br>[Триггеры](docs/studio.md#триггеры) |
| <img src="assets/mods/highlights.png" width="44" height="44" alt=""><br>[Подсветка умений и зарядов](docs/studio.md#подсветка-умений-и-зарядов) | <img src="assets/mods/marker.png" width="44" height="44" alt=""><br>[Метка перемещения](docs/studio.md#метка-перемещения) | <img src="assets/mods/macros.png" width="44" height="44" alt=""><br>[Иконки макросов](docs/studio.md#иконки-макросов) |

## Первый набор

1. **Примерьте тему.** Откройте [Темы окон](https://dushnyj.github.io/ProAtHome/#theme), выберите **Лунный кот** и переключитесь на **Инвентарь**. Для этого примера папка игры не нужна.
2. **Выберите, что оставить.** Отметьте нужные элементы и включите модификацию. В новом наборе все девять модификаций выключены. Настройки сохраняются в браузере.
3. **Подключите клиент.** В Chrome или Edge на компьютере нажмите **Выбрать папку игры**. Укажите папку, внутри которой находится `SysTextures`, а не саму `SysTextures`.
4. **Закройте игру и лаунчер.** Нажмите **Применить**, проверьте список файлов и подтвердите запись.

> [!IMPORTANT]
> **Применить** записывает весь выбранный набор, а не только открытую модификацию. Студия работает с файлами на вашем компьютере. Резервные копии хранятся в `_ProAtHome` рядом с `SysTextures`.

## Сохранение и возврат изменений

| Что нужно сделать | Куда перейти |
| --- | --- |
| Перенести оформление в другой браузер | [Мои наборы](docs/studio.md#мои-наборы) → **Экспорт**. Затем импортируйте JSON на новом устройстве |
| Убрать одну модификацию | Выключите её и нажмите **Применить**. Настройки остальных модификаций останутся в наборе |
| Вернуть оформление после обновления клиента | [Проверить файлы и применить повторно](docs/studio.md#после-обновления-клиента) |
| Отменить запись в клиент | [Восстановление](docs/studio.md#восстановление) — возврат файлов без удаления наборов |

## Локальный запуск

Для сборки нужны **Node.js 24+** и **npm**. Клонировать другие репозитории и устанавливать игру не нужно.

```sh
git clone https://github.com/Dushnyj/ProAtHome.git
cd ProAtHome
npm ci
npm run build
```

Откройте **`dist/ProAtHome.html`** в Chrome или Edge. После сборки студия работает без сервера и доступа к интернету. Для переноса наборов между этим файлом и сайтом используйте экспорт и импорт.

<details>
<summary><strong>Разработка и проверка сборки</strong></summary>

| Команда | Результат |
| --- | --- |
| `npm run check` | Проверка типов и модульные тесты |
| `npm run test:studio` | Сборка и браузерные сценарии без клиента игры |
| `npm run sdk:check` | Сверка SDK с совместимыми релизами на GitHub без изменения зависимостей |

Для браузерных тестов в Windows используется Edge, в Linux — Chromium (`npx playwright install --with-deps chromium`).

[Как обновляются SDK](docs/sdk.md) · [Сборки и проверки в GitHub Actions](https://github.com/Dushnyj/ProAtHome/actions/workflows/pages.yml)

</details>

---

**В основе студии** · [DATelier](https://github.com/Dushnyj/DATelier) для таблиц DAT · [UTX Engine](https://github.com/Dushnyj/UTXEngine) для текстур
