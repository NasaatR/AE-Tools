# AE Tools

[![Validate panel](https://github.com/NasaatR/AE-Tools/actions/workflows/check.yml/badge.svg)](https://github.com/NasaatR/AE-Tools/actions/workflows/check.yml)
![Version](https://img.shields.io/badge/version-2.9.5-191919)
![After Effects](https://img.shields.io/badge/After%20Effects-25.x%E2%80%9327.x%20%7C%20CEP%2012-191919)
![License: MIT](https://img.shields.io/badge/license-MIT-191919)

**[English documentation](README.md)** · [Состояние проекта](PROJECT_STATE.md) · [Дорожная карта](docs/ROADMAP.md) · [Релизы](https://github.com/NasaatR/AE-Tools/releases)

Док-панель CEP 12 (`com.nasaat.aetools.panel`) для Adobe After Effects под Windows 11 (`AEFT` 25.x–27.x). Сдвиг якорных точек с учётом масштаба/поворота/PAR, выравнивание границ, нули-родители, подрезка слоёв и ключей, заморозка последнего кадра, реверс ключей с кривыми Безье, оборачивание футажей по исходному FPS, сортировка бина и маркерная анимация текста и фейдов.

---

## Превью

- **Скриншоты панели и окон:** Команда `npm run test:ui` рендерит 9 живых UI-превью в Chromium (`panel-dark`, `panel-horizontal`, `panel-vertical`, `panel-settings`, `icon-canvas`, `icon-editor`, `text-move-options`, `transition-shifter`, `animation-manager`) в `build/*.png`, а CI сохраняет их как артефакт `panel-previews`.
- **Наборы иконок:** Доступны **Line** (Lucide по умолчанию) и опциональные **Frosted** для 47 настраиваемых слотов (24 инструмента, 9 якорных точек, 6 действий Align, 4 стрелки направления, 4 кнопки панели).

<details>
<summary>Мастер-лист 20 иконок Frosted (<code>artwork/AE-Tools-Glass.png</code>)</summary>

<img src="artwork/AE-Tools-Glass.png" alt="AE Tools Frosted 20-tool icon master" width="420" />

</details>

---

## Возможности

### Слои и таймлайн
| Инструмент | Действие | Параметры |
|---|---|---|
| **Move anchor** | Сетка 3×3 для статичных 2D-слоёв с компенсацией масштаба, поворота и PAR (сохраняет ключи и разделённый Position). | Встроенная сетка 3×3 |
| **Align layers** | Выравнивание визуальных границ по **Comp** или **Sel** (общему выделению), включая 2D-цепочки родителей. | Встроенный выбор Comp / Sel |
| **Parent to null** | Центрированный зелёный Null по объединению видимого интервала выбранных слоёв. | Один на выделение / На каждый слой |
| **Trim to keys** | Подрезка краёв слоя по первому/последнему ключу Transform, Effects, Masks и Shapes. | Все / Выбранные свойства · Оба / In / Out |
| **Trim to layer above / below** | Подгонка границ к соседнему слою сверху или снизу. | По обоим краям / Только перекрытие |
| **Set work area** | Установка Work Area по диапазону выделенных слоёв с проверкой обратного чтения из AE. | — |
| **Sequence layers** | Последовательная раскладка слоёв в порядке стека с опциональным нахлёстом. | Нахлёст (`0–3600 fr`, слайдер `0–120 fr`) |
| **Freeze last frame** | Сэмпл последнего видимого кадра через Time Remapping (без пустого хвостового кадра) с удержанием `HOLD`. | Конец композиции / Work area / Текущий Out |
| **Reverse keyframes** | Реверс времени, значений, перестановка темпорального изинга и инверсия пространственных касательных. | Выбранные свойства (или ≥2 ключей) / Все с ключами |

### Композиции и организация проекта
| Инструмент | Действие | Параметры |
|---|---|---|
| **Source precomp** | Оборачивает футажи/композиции с исходным размером и FPS, сохраняя внешний Time Remap, эффекты и обрезку; для генеративных слоёв и 3D-сцен со светом/камерой использует нативный precompose в `02 COMPS → 03 PRE COMPS`. | Метка (`По умолчанию`, `Как у слоя`, `Slot 1–16`) |
| **Trim comp to work area** | Активирует нужное окно композиции и запускает нативную обрезку AE независимо от языка интерфейса. | — |
| **Create project folders** | Идемпотентно создаёт структуру `01 RENDER`, `02 COMPS` (`03 PRE COMPS`) и `07 BIN` (`04 VIDEO`, `05 AUDIO`, `06 STILLS`). | — |
| **Sort project root** | Раскладывает композиции по глубине зависимостей, переносит корневые папки в `07 BIN` и сортирует видео, аудио и картинки. | — |

### Анимация, текст и сохранённые кнопки
- **Text move in / out / in + out:** Анимация по строкам или словам в 4 направлениях с общим контроллером `AE Tools · Text Motion`, шагом в `%` композиции (`5%` по умолчанию) или `px` и редактируемыми маркерами `In`/`Out`.
- **Auto Fader:** Процедурный фейд прозрачности и опционального сдвига (`AE Tools · Auto Fader` FFX) с сохранением исходных ключей, оси Z и сторонних выражений; мигрирует совместимые риги v1.4.
- **Reveal text by character:** Нативный текстовый аниматор прозрачности по маркерам `In` и опциональному `Out` без изменения Source Text.
- **Manage animations:** Редактор выбранных слоёв для **Text Move**, **Auto Fader** и **Character Reveal** с пофазной правкой и очисткой (`Remove animations`).
- **Transition Shifter:** Покадровый **Shift**, **Stagger** (слои или переходы; по возрастанию, убыванию, случайно, в порядке выделения) и **Align** к курсору (`Shift+клик` даёт шаг `5×`).
- **Save selected layers / effects:** Проектные шаблоны в `07 BIN → AE Tools Buttons` с автоматической 2D-адаптацией под размер новой композиции (`Adapt to composition` / `Keep original size`).

---

## Управление, палитра команд и доступность (WCAG 2.2 AA)

- **Чистый монохром `R=G=B` и контраст:** Тёмная (`#191919` / `#212121`) и Светлая (`#f1f1f1` / `#fcfcfc`) темы без `oklch()` (совместимо с Chromium 99 / CEP 12), авто-контраст `--accent-ui` в Светлой теме (`>= 4.5:1`), поддержка Windows High Contrast (`forced-colors`), кастомные списки `listbox` и HSV-палитра с форматами **HEX / RGB / HSL** и индикатором `R=G=B` / `Tinted`.
- **Палитра команд (`Ctrl + K` / `>`), повтор и быстрые опции:** `Ctrl+K` (или `>`) открывает Command Mode с закреплённым первым пунктом **Repeat · Последняя команда** (`Alt+Shift+R`), поднятием недавних инструментов вверх, бейджами активных параметров и корректной перекомпоновкой до `210 px`. **`Alt + клик`** по плитке (или **`Alt + Enter`** в поиске / Command Mode) сразу открывает **Quick Options** с кнопкой **Run**.
- **Пресеты рабочего пространства:** Переключай встроенные наборы (**All tools**, **Text & Motion**, **Timeline & Cut**, **Layers & Comp**) или сохраняй до 16 своих в **Customize layout** и через **`Alt + клик` по кнопке Star**. Поиск понимает составные запросы (`freeze frame`, `trim key`).
- **Иконки и расширенная диагностика:** Правый клик по любой кнопке настраивает иконку (Lucide, Frosted, загрузка SVG/PNG/WebP/JPEG), цвета и название. Кнопка **Details / Diagnostics** собирает очищенный отчёт без локальных путей (версия, хост, активная композиция, состояние темы/пресета, изменённые параметры, последняя команда и логи) с копированием и сохранением в `.txt`.

---

## Снимки настроек: Copy / Paste / Merge / Default Promotion

1. **Copy / Export:** В **Settings → Appearance** нажми **Copy settings** или **Export JSON** — выгружается версионированный JSON (`format: "AE Tools settings"`, `schema: 1`, `productVersion`, `appearance`, `layout`, `tools`, опционально `presets`, `icons`, `buttonColors`) без секретов, локальных путей, байтов загруженных `data:`-картинок (заменяются на `"custom image"`) и `buttonNames`.
2. **Paste, выбор режима и diff-превью:** Нажми **Import settings**, вставь JSON (или загрузи `.json`), выбери **Replace all** или **Merge into current** (сохраняет текущие избранные, скрытые/широкие кнопки, порядок, свои пресеты, локальные загруженные иконки и нетронутые настройки инструментов) и сразу проверь число изменений по категориям.
3. **Применение или закрепление по умолчанию:** Нажми **Apply settings**, либо включи **Also save as my default reset profile** (или **Save as default**), чтобы двойной клик по слайдерам и сбросы (**Reset to my default** vs **Factory defaults** / **Clear saved default**) возвращали именно твой эталон.
4. **Сброс слайдеров и LIFO `Escape`:** Двойной клик по дорожке слайдера или кнопка **Reset** (`rotate-ccw`) восстанавливает эталон (`0`/`false` сохраняются точно), а `Escape` пошагово отменяет неверный ввод без закрытия Settings.

---

## Горячие клавиши

| Сочетание | Контекст | Действие |
|---|---|---|
| `/` или `Ctrl + K` | Панель (EN и RU раскладка) | Фокус на поиск (`/`) или запуск Command Mode `>` (`Ctrl+K`) |
| `Alt + Shift + R` | Панель (EN и RU раскладка) | Повторить последнюю выполненную команду с её параметрами |
| `?` | Панель (EN и RU раскладка) | Открыть **Tool guide** с таблицей горячих клавиш |
| `Enter` / `Alt + Enter` | Поиск или Command Mode | Выполнить верхнюю/выбранную команду (`Enter`) или открыть Quick Options (`Alt+Enter`) |
| `Alt + клик` | Плитка / Star | Quick Options + Run (плитка), редактор иконки (Anchor) или меню пресетов (Star) |
| Стрелки / `Home` / `End` | Сетка / Anchor 3×3 / Вкладки / Радио | Пространственная навигация по кнопкам, вкладкам и опциям |
| `PageUp` / `PageDown` / `Home` / `End` | Слайдеры / 2D-поле цвета | Шаг `10` или переход к границам |
| `Escape` | Черновик / Поповер / Окно / Поиск | Сброс неверного ввода → закрытие поповера → закрытие окна → очистка поиска |
| `Shift + клик` | Стрелки Transition Shifter | Шаг `5×` |

---

## Установка и сборка

### Установка в Windows
- **Подписанный установщик:** Скачай `AE-Tools-<версия>-Setup.exe` со страницы [GitHub Releases](https://github.com/NasaatR/AE-Tools/releases) (актуальный опубликованный пререлиз: `v2.8`), закрой After Effects и запусти установку в `%APPDATA%\Adobe\CEP\extensions\com.nasaat.aetools.panel`.
- **Портативный CEP ZIP (`2.9.5`):** Собери через `npm run pack` (или `npm run pack -- --mirror` для синхронизации в `D:\YandexDisk\GitHub\AE-Tools`) и распакуй папку `com.nasaat.aetools.panel/` в `%APPDATA%\Adobe\CEP\extensions\` (для неподписанных CEP-сборок требуется `PlayerDebugMode = 1` в реестре CEP 12 либо локальная подпись).

### Локальная разработка и проверки (Node 22+, Chrome/Chromium)
```bash
npm ci
npm test         # Сборка build/panel, Acorn ES3 AST-проверка host.jsx, 104 автотеста (включая ZIP)
npm run test:ui  # Playwright Chromium UI-набор (210–925 px), проверка 0 ошибок консоли и скриншоты build/*.png
npm run pack     # Сборка и полная проверка архива build/AE-Tools-2.9.5-CEP.zip (+ .sha256)
```

- **Проверено локально (`2.9.5`):** Acorn ES3 AST-проверка `host.jsx` и выражений, `104` модульных/контрактных/host/ZIP тестов (`npm test`), а также Chromium Playwright (`npm run test:ui`, 0 ошибок и предупреждений консоли) для `Ctrl+K`, `Alt+Shift+R`, `Alt+Enter` в Command Mode, `?` под кириллицей, обогащённой диагностики, `Merge` vs `Replace` импорта, контраста `>= 4.5:1`, цветов HEX/RGB/HSL и перекомпоновки `210–925 px`.
- **Открытый этап на живом AE:** Установка на реальной машине с Windows 11 / AE 25–27, подписанный пакет `.zxp` / `.exe` (`ZXPSignCmd` + NSIS 3 + сертификат владельца) и визуальная сверка 4 эталонных FFX остаются открытыми в [PROJECT_STATE.md](PROJECT_STATE.md).
