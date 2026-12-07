# PROGRESS — форк Yogurt + GigaAM
Репозиторий: /Users/fixed/Projects/kefir (ветка `gigaam`), ТЗ: docs/gigaam/ТЗ.md

## Правила (кратко)
- Аудио и расшифровки Юлии не читать, не коммитить, никуда не отправлять. Тесты — на example.wav из архива модели и синтетике.
- Читать только файлы из раздела итерации, кусками. Не открывать node_modules.
- git push только в origin (форк). Upstream не трогать.
- В конце итерации: проверки из «Приёмка», коммит, обновить этот файл.

## Статус итераций
| № | Название | Статус | Коммит |
|---|---|---|---|
| 0 | Подготовка | почти готово (ждёт сертификат Kefir Local для .dmg) | см. git log |
| K | Переименование в Kefir | готово | см. git log |
| 1 | Модель GigaAM | готово | `feat(asr): GigaAM model registry and verified downloader` |
| 2 | Движок (процесс + smoke) | готово | `feat(asr): GigaAM engine in a utility process with a Node smoke test` |
| 3 | Логика и обёртка Transcribe | готово | `feat(asr): GigaAM lines, routing rules and Transcribe wrapper with fallback` |
| 4 | Настройка и загрузка (main) | готово | `feat: gigaam setting, background model download and IPC state` |
| 5 | Подключение к сохранённым записям | готово | `feat(asr): GigaAM reads saved recordings in Russian, with fallback` |
| 6 | Интерфейс Настроек (Beta) | готово | `feat(ui): Settings → Beta switch and download status for GigaAM` |
| 7 | Регрессия и тесты | готово | `chore: regression and network audit for GigaAM` |
| 8 | Ручной QA: GigaAM vs Parakeet | готово | `chore: WER script and QA results (numbers only)` |
| М | Переименование Kefir → Molva | готово (dock/меню в dev — на правки) | `chore: rename Kefir to Molva` |
| Ц | Цвета и иконка Molva | на проверке у Юлии | |
| 9 | Сборка .dmg и установка | todo | |

## Что сделано (кратко, по итерациям)
### Итерация Ц (цвета и иконка Molva)
- Палитра из ТЗ подставлена в `styles.css` (светлая и тёмная темы, обе части `:root` и `:root:not(.widget)`): фон `#F6F4EF`/`#1C1B19`, карточки `#FFFFFF`/`#262522`, текст `#2B2A28`/`#EDEAE3`, вторичный `#6B6862`/`#A8A39A`, рамки `#E4E0D8`/`#3A3834`, акцент `#1F6B47`/`#6FBF8F`, текст на акценте `#FFFFFF`/`#10241A`, мягкий фон акцента через `color-mix`, ошибка `#B3261E`/`#F28B82`. Производные оттенки (наведение, control, selected, shadow, scrim, float, chrome, written) подобраны от ближайшей роли на 8–10% темнее/светлее. `--pill-accent` (пилюля записи тёмная в обеих темах) — `#6FBF8F`.
- Прочие файлы с фиолетовым/холодным: `setup.css` (сцена онбординга, карточка звонка), `workspace.css` (поле сайдбара), `windows/notch.css` (текст статуса), `main/prompts.ts` (фон карточки-вопроса), `main/windowChrome.ts` (цвет рамки окна и фон), `Logo.tsx` (слово «Molva» в логотипе: `#2B2A28`/`#EDEAE3`).
- Иконка: `molva-icon.svg` → `app/build/icon.svg` (плитка `#1B3325` 824×824 со скруглением rx=185 на холсте 1024, белая М). `molva-mark.svg` → `app/src/shared/logo.ts` (`MARK`, `MARK_FIT`) и основа `app/build/logo.svg`; слово «Molva» — `app/build/wordmark.svg`. Пересобраны `icon.png`, `build/icons/*` (16…1024), `icon.icns` (все 10 типов Apple, проверено: каждое совпадает с соответствующим `build/icons/*.png`), `background.png`/`background@2x.png` из `dmg-background.svg` (фон `#F6F4EF`, стрелка `#1F6B47`→`#1B3325`), favicon.png/favicon-dark.png/prompt-icon-dark.png (все три — из того же `icon.svg`).
- Иконки трея: шаблонные для Mac (`tray.png`, `tray@2x.png`, `tray-titled.png`, `tray-titled@2x.png`) — чёрно-белая М из `molva-mark.svg`, одноцветная, прозрачный фон (проверено: единственный непрозрачный RGB — `(0,0,0)`); цветные (`tray-color*`, `tray-recording*`) — та же М зелёным `#1F6B47` (тёмные — белым), у записывающей — красная точка `#E02020` (в прошлой сессии у `tray-recording-dark.png` точка потерялась — перерисовано).
- Команды сборки (штатного скрипта в репозитории нет, отработано вручную): растеризация SVG — `python3 -c "import cairosvg"` (CairoSVG 2.9.1), масштабирование — Pillow 13 (`LANCZOS`), сборка `.icns` — `iconutil` (пиксели из `build/icons/*.png`).
- Тесты под новые цвета: `flatButtons`, `speakerColors`, `windowChrome`, `logo`, `promptWindow`; e2e-ожидания цветов переведены на новую палитру (`agendaLoading`, `askContext`, `firstRunPolish`, `folders`, `modelRecovery`, `sidebarIcons`, `widget`).
- Приёмка: `pnpm -C app typecheck` — чисто; `pnpm -C app test` — **4754 прошло**, упало только известное `transcriptReplacement` (тайский locale), новых падений нет; `electron-vite build` — ок; grep по фиолетовым кодам (`6F00FF|B780FF|7142E8|6200e0|5b00d1|8f38ff|b073ff|d8baff|320073`) по `app/src app/build app/resources` — пусто; `open app/build/icon.png` — белая М на тёмно-зелёной плитке.
- Осталось фиолетовое вне области ТЗ (не трогал): `ios/Yogurt/Theme.swift` (акцент `0x6F00FF`) и `docs/assets/readme-header.svg` (заголовок README со старым логотипом Yogurt).

### Итерация М (переименование Kefir → Molva)
- Та же схема, что в итерации K: все вхождения `Kefir`/`kefir` → `Molva`/`molva` (кроме «НЕ менять» из ТЗ): `electron-builder.yml` (appId `so.molva.app`, productName, artifactName, `extraMetadata.name: molva`), `paths.ts` (папка данных `~/Library/Application Support/Molva`), `release-mac.sh`, `yogurt-mcp/main.swift`, `index.ts` (setName, setAppUserModelId, title), `appMenu.ts`, `trayMenu.ts`, `gigaamProcess.ts`, `beta.ts`, `index.html`, `e2e/launch.spec.ts`, README.md, NOTICE.md, все 32 `locales/*.json`, тесты `builderConfig`/`paths`/`trayMenu`/`macUuid` (UUID v5 пересчитан: `f6c72aadd3255ebd9ecd6bd7158e0a3c`), `gigaamModel.test.ts` (tmpdir).
- Пересобран `resources/bin/yogurt-mcp` (`pnpm -C app native`) — бинарник содержал старый `so.kefir.app`, теперь `so.molva.app`.
- НЕ тронуты: `YOGURT_*`, сертификат `Kefir Local`, папка `/Users/fixed/Projects/kefir`, исторические записи PROGRESS.md, ссылки на Yogurt в NOTICE/лицензиях.
- Приёмка: `pnpm -C app typecheck` — чисто; полный `pnpm -C app test` — 4752 прошло, упало только известное `transcriptReplacement`; `node app/scripts/i18n-keys.mjs` — ок; `grep -rnI Kefir --exclude-dir={node_modules,out,dist,.git,qa} . | grep -v "Kefir Local" | grep -v PROGRESS.md | grep -v docs/gigaam` — пусто.
- Ручная проверка (dev, `YOGURT_USER_DATA=/Users/fixed/Projects/yogurt-dev-profile`): заголовок окна приложения = Molva (подтверждено системно через AX API окна, pid процесса приложения); Юлия при этом видела «Electron» в dock, меню приложений и трее — известная особенность dev-бинарника (`node_modules/electron/dist/Electron.app`, CFBundleName=Electron; `app.setName` не влияет на имя процесса в меню). В packaged .app будет Molva из productName. **В новый раунд правок:** сделать так, чтобы при dev-запуске dock/меню/трей тоже показывали Molva (например, dev-копия Electron.app с переименованным CFBundleName или другой способ). Строка заголовка окна в macOS скрыта (hiddenInset), поэтому текст Molva внутри окна не виден — это норма.
- Сертификат `Kefir Local` оставлен по ТЗ (переименовывать не нужно), `release-mac.sh` продолжает ссылаться на него.

### Итерация K (переименование в Kefir)
- `electron-builder.yml`: appId `so.kefir.app`, productName `Kefir`, artifactName `Kefir-mac/windows/linux-${arch}.${ext}`, `extraMetadata.name: kefir`.
- `paths.ts`: папка данных по умолчанию `~/Library/Application Support/Kefir`; переменные `YOGURT_*` не переименованы.
- `release-mac.sh`: проверка CFBundleIdentifier → `so.kefir.app`; `yogurt-mcp/main.swift` → `-b so.kefir.app`; `index.ts` → `setAppUserModelId('so.kefir.app')`, `app.setName('Kefir')`, заголовок окна `Kefir`.
- `macUuid.test.ts`: id `so.kefir.app`, ожидаемый UUID v5 пересчитан (`4dfec2a5daad51369681b99325e590bd`, тем же способом, что в комментарии теста).
- Видимое имя в UI: `appMenu.ts` (Quit Kefir), `trayMenu.ts` (tooltip без активной записи), `index.html` `<title>Kefir`.
- Тесты под новые имена: `paths.test.ts`, `builderConfig.test.ts` (artifactName), `trayMenu.test.ts` (tooltip).
- Добавлены `NOTICE.md` (атрибуция Yogurt © Frigade, MIT + GigaAM, MIT) и строка в начало `README.md`. `LICENSE` не тронут.
- Приёмка: typecheck чистый; тесты — падает только известное `transcriptReplacement` (searchLoad на этом прогоне прошёл — известный flaky-таймаут); `pnpm dev` с `YOGURT_USER_DATA=/Users/fixed/Projects/yogurt-dev-profile` запускается, заголовок окна «Kefir»; `grep so.yogurt.app` по app (ts/swift/yml/sh, без node_modules) — пусто.
- `.dmg` не собирался (по указанию); папка `~/Library/Application Support/Yogurt` не менялась (дата модификации 4 дек), папка `Kefir` в dev-режиме не создавалась (используется YOGURT_USER_DATA).
- models-dir.txt создавать не нужно: dev-профиль уже имеет свои модели (MODELS dir в логе dev-запуска).

### Итерация 0
- `pnpm install --frozen-lockfile` — ок (1 мин).
- `pnpm -C app native` — ок: собраны whisper-server и parakeet-server, скачан silero VAD.
- `pnpm -C app typecheck` — без ошибок.
- `pnpm -C app test` — 4709 прошло, 2 упало ДО изменений (см. «Известные падения»).
- `pnpm dev` с `YOGURT_USER_DATA=/Users/fixed/Projects/yogurt-dev-profile` — окно открывается, Настройки доступны; профиль и папка models создаются отдельно от реального Yogurt. Модели notes скачались в dev-профиль.
- Шаг B6 (подпись и .dmg): **ждёт сертификат Kefir Local** — `security find-identity` даёт 0 identities. Сборка не выполнялась (по ТЗ пропустить, не считать регрессией). Юлии: создать сертификат по шагам из Итерации 0 (B6), затем повторить сборку `YOGURT_SIGN_ID='Kefir Local' YOGURT_NOTARIZE=0 sh scripts/release-mac.sh`.

### Итерация 1 (Модель GigaAM: реестр и загрузчик)
- Создан `app/src/main/asr/gigaamModel.ts`: `GIGAAM_MODELS` (v3 и v4: id, name, languages, license MIT, repo, revision, files с sha256 и bytes — точно из ТЗ), `DEFAULT_GIGAAM_MODEL = 'gigaam-v3-rnnt-punct'`, `urlOf(model, file)` → `https://huggingface.co/<repo>/resolve/<revision>/<file>`, фабрика `gigaamModel(p)` по образцу `voiceModel` (состояния off/waiting/ready/failed/downloading{fraction}, алиас `GigaamModelState` — `beta.ts` не тронут). `paths()` → { encoder, decoder, joiner, tokens } только когда все 4 файла проверены (`isVerified`). Файлы в `join(dir, 'gigaam', modelId, name)` через `ensureFile` по очереди, общий fraction = скачанные байты / сумма bytes. Повторные попытки как в `voiceModel` (RETRY_MS). Ничего не качается, пока `on()` false.
- Создан `app/test/gigaamModel.test.ts` (6 тестов): адреса HF с ревизией (не main); off/waiting/downloading/ready + существующая модель; все 4 файла в `gigaam/<modelId>/`; неверный хэш → failed и повторная попытка; при on=false загрузки нет.
- `catalog/catalog.json` и `packages/picker` не менялись.
- Приёмка: `pnpm -C app exec vitest run test/gigaamModel.test.ts` — 6/6; `pnpm -C app typecheck` — чисто; полный `pnpm -C app test` — 4716 прошло, упало только известное `transcriptReplacement` (тайский locale), новых падений нет.
- Проверка адресов и хэшей: скачаны 4 файла v3 в `qa/gigaam-v3/` по адресам из `urlOf` (curl). Результат: **все 4 sha256 совпали с ТЗ** (encoder.int8.onnx, decoder.onnx, joiner.onnx, tokens.txt), размеры тоже. Файлы не коммитятся (qa/ вне git).

### Итерация 2 (Движок GigaAM: процесс + smoke)
- Создан `app/src/main/asr/gigaamWorker.ts` (точка входа utility-процесса, `out/main/gigaam.js`): слушает `process.parentPort`; `{type:'init', paths, threads}` → создаёт `sherpa.OfflineRecognizer` (конфиг из раздела 1: nemo_transducer, cpu, featureDim 64; `sherpa-onnx-node` через `createRequire(import.meta.url)` внутри функции) → `{type:'ready'}`; `{type:'read', id, samples}` → decode → `{type:'result', id, text, tokens, timestamps}` (копии — простые строки/числа, без внешних буферов); любая ошибка → `{type:'error', id?, message}`.
- Создан `app/src/main/asr/gigaamProcess.ts`: `createGigaamEngine({ workerPath, paths, threads?, idleMs? })` → `{ read(samples), close() }`. Процесс стартует лениво при первом `read`, `workerEnv(process.env)` и `nativeDir` импортированы из `voices/process.ts` (не скопированы); после `idleMs` (по умолчанию 120 с) без запросов закрывается и поднимается снова; запросы по одному, по `id`; падение процесса → `read` отклоняется.
- Создан `app/scripts/gigaam-smoke.mjs` — чистый Node (не Electron): `OfflineRecognizer` с тем же конфигом, `sherpa.readWave`, печатает текст, время загрузки, декодирования и отношение к длине звука.
- `app/electron.vite.config.ts`: вход `gigaam: resolve('src/main/asr/gigaamWorker.ts')` рядом с `voices:`. Версия `sherpa-onnx-node` не менялась (2.0.1).
- `qa/gigaam-v3/example.wav` докачан из той же ревизии (`test_wavs/example.wav`, 361 324 байта); модель заново не качалась.
- Приёмка: smoke — текст начинается с «Ничьих не требуя похвал, Счастлив уж я надеждой сладкой» (совпадает с ожидаемым у v3). Числа (Mac, arm64, 2 потока, sherpa-onnx-node 2.0.1): аудио 11,29 с; загрузка модели **0,43 с**; декодирование **0,30 с**; **в ~37 раз быстрее реального времени**. `pnpm -C app typecheck` — чисто; `electron-vite build` — ок, `app/out/main/gigaam.js` создан; полный `pnpm -C app test` — 4716 прошло, упало только известное `transcriptReplacement`, новых падений нет.
- Проверка процесса внутри Electron — по ТЗ в итерации 5 (здесь только build и typecheck).

### Итерация 3 (Логика и обёртка Transcribe)
- Создан `app/src/main/asr/gigaam.ts` (чистый, без electron): тип `GigaamReading {text, tokens, timestamps}`; `gigaamFor(...)` → `{use, why}` — true только при on + ready + !failed + язык (код ISO, `ru-RU` → `ru`) входит в `modelLanguages`; Multi-language/нет языка → false с причиной для лога. `gigaamLines(chunk, reading)` — `Line[]`: текст режется по `.?!…`, время строки из токенов (`startMs = c.startMs + t_first*1000`, `endMs = t_last*1000 + 100`, не больше конца куска), выравнивание токенов к тексту по буквам без пробелов (у Parakeet-токенов снимается `▁`); токены не сошлись → одна строка на весь кусок (`c.startMs … c.startMs + samples/16`); `words` не заполняются; фильтры: пусто/NOISE/`isSubtitleCredit`/`isSilenceGuess` — отбросить всегда, а на faint-куске (`clearMs < 300`) ещё и короткое (≤3 слов); времена не убывают. `withGigaam(base, o)` → `Transcribe`: partial всегда в base; настоящий кусок при `use().use` читает GigaAM, куски длиннее 25 с — через `parakeetPasses` со смещением; ошибка чтения → лог, этот кусок читает base, 2 ошибки подряд → GigaAM отключается до конца сессии и `onFailed` зовётся один раз; `signal.aborted` → исключение пробрасывается как есть (не сбой), счётчик сбоев сбрасывается после успеха.
- Создан `app/test/gigaam.test.ts` (18 тестов): `gigaamFor` все ветки; `gigaamLines` — 2 предложения → 2 строки с монотонными временами; без токенов → одна строка; «Субтитры сделал DimaTorzok»/«Продолжение следует»/шум/пусто → пусто; faint «Спасибо.» и короткое → пусто, но настоящее предложение на faint остаётся; `withGigaam` — partial в base, обычный в GigaAM, не used → base, 1 сбой → base для куска, 2 подряд → всё в base и `onFailed` ровно раз, успех сбрасывает счётчик, abort → проброс без `onFailed` и без fallback.
- Существующие файлы (`transcribe.ts`, `chunker.ts`, `hallucination.ts`, `parakeet.ts`, `said.ts`) не менялись. NOISE-правило скопировано в `gigaam.ts` (в `transcribe.ts` оно не экспортировано — менять существующие файлы было нельзя).
- Приёмка: `pnpm -C app exec vitest run test/gigaam.test.ts` — 18/18; `pnpm -C app typecheck` — чисто; полный `pnpm -C app test` — упало только известное `transcriptReplacement`, новых падений нет (в одном из прогонов flaky `searchLoad` тоже мигнул таймаутом — известный).

### Итерация 4 (Настройка и загрузка в main)
- `shared/beta.ts`: в `BETA_FEATURES` добавлена запись `gigaam` («Russian: GigaAM»; в description «Kefir» вместо «Yogurt» — приложение переименовано). `BetaKey` подхватил ключ автоматически (`as const`).
- `main/settings.ts`: поля `gigaam?: boolean` и скрытая `gigaamModel?: string` (ключ `GIGAAM_MODELS`, UI не показывает) + `gigaamOn(s)` через `betaOn` и `gigaamModelSetting(s)` (недопустимое значение → `DEFAULT_GIGAAM_MODEL`). Импорт из `./asr/gigaamModel` — цикла нет (gigaamModel.ts не импортирует settings).
- `main/index.ts` (рядом с `voicesModel`, ~строки 980–1000): `gigaamModelInstance = gigaamModel({ dir: modelsFolder(), download: modelDownloads(), on: () => gigaamOn(loadSettings(settingsFile)), modelId: () => gigaamModelSetting(...), ready: () => !isFake() && setup.state.phase === 'ready', changed: s => win?.webContents.send('gigaam:state', s) })`; `setup.onState` → `ensure()` когда phase ready; `gigaamChanged` (аналог `speakersApartChanged`, объявлен рядом с ним до `hookPreferences`, вызывается из `betaChanged` при key 'gigaam') → шлёт состояние и `ensure()`; IPC `gigaam:state` и `gigaam:retry`. В fake-режиме загрузки нет (ready() false при isFake()).
- Движок: `createGigaamEngine({ workerPath: join(__dirname, 'gigaam.js'), paths: () => gigaamModelInstance.paths(), threads: 4 })`, закрытие через `app.on('will-quit', …)` рядом с `stopTranscriptionServer` (~строка 1410). Никуда не подключён — итерация 5. Побочный эффект: 11 will-quit listeners — безвредный warning MaxListenersExceeded в логе dev.
- `preload/index.ts` + `shared/types.ts`: `gigaamModel: { state, onState, retry }` по образцу `voiceModel`, канал `gigaam:state`, тип состояния `import('./beta').VoiceModelState`.
- Тест `test/beta.test.ts`: ожидание ключей дополнено `'gigaam'` + новый тест описания (GigaAM / on this computer / about 230 MB).
- Локали: 2 новых ключа (заголовок «Russian: GigaAM» и описание) добавлены во все 32 таблицы `app/src/shared/locales/*.json`, включая en (en-таблица полная, пустых значений нет — иначе падает i18n-tables). Без этого падали 31 тест i18n-tables.
- Приёмка: `pnpm -C app typecheck` — чисто; `vitest run test/gigaamModel.test.ts test/meetingPreferences.test.ts` — 13/13; полный `pnpm -C app test` — упало только известное `transcriptReplacement` (тайский locale), новых падений нет.
- Ручная проверка (dev, `YOGURT_USER_DATA=/Users/fixed/Projects/yogurt-dev-profile`, `unset ELECTRON_RUN_AS_NODE`):
  - Без флага: `settings.json` в профиле отсутствовал; запуск — папки `models/gigaam` не появилось, лог без gigaam-строк.
  - С `"gigaam": true` в `/Users/fixed/Projects/yogurt-dev-profile/settings.json` (путь сверен по `userDataDir()` в `paths.ts` + `settingsFile = join(userDataDir(), 'settings.json')` в `index.ts:798`) и перезапуске: в логе `gigaam: downloading the model gigaam-v3-rnnt-punct (232 MB)`, затем `gigaam: the model gigaam-v3-rnnt-punct is in`.
  - Файлы: `/Users/fixed/Projects/yogurt-dev-profile/models/gigaam/gigaam-v3-rnnt-punct/` — 4 файла (encoder.int8.onnx 224 570 820, decoder.onnx 4 600 132, joiner.onnx 2 712 896, tokens.txt 13 354) + маркеры `*.ok` у каждого (по 64 байта).
  - dev закрыт после проверки; реальный `~/Library/Application Support/Yogurt` и `Kefir` не трогались.

- Для `pnpm dev` из VS Code/Kilo: снимать `ELECTRON_RUN_AS_NODE=1` из окружения (`unset ELECTRON_RUN_AS_NODE`), иначе Electron стартует как обычный Node и падает с «does not provide an export named 'BrowserWindow'». Это окружение агента, не баг приложения.



- Сборка .dmg отложена до появления сертификата; остальная приёмка выполнена без неё.

### Итерация 5 (Подключение к сохранённым записям)
- `app/src/main/asr/index.ts`: в `hookTranscription` добавлен необязательный `gigaam?: () => { read, languages, modelName } | undefined`; в `open(...)` внутри ветки `if (model)` и только при `later` (сохранённая запись; живая встреча не тронута) — после `createTranscriber` надстройка `withGigaam` с `gigaamFor({ on: true, language: options?.language ?? whisperLanguage(spokenNow()), ... })`; лог `console.info('ASR', …)` однократно: «GigaAM (<modelName>) reads this recording» либо причина `why`. Остальные обёртки (микрофон, прогресс, abort) стоят ниже и не менялись. `GigaamReading` реэкспортирован из `./asr`.
- `app/src/main/index.ts`: в `hookTranscription({...})` передан `gigaam`: `paths()` есть + `gigaamOn(...)` + не fake → `{ read: s => gigaamEngine.read(s), languages, modelName }` из `GIGAAM_MODELS[gigaamModelSetting(...)]` (недопустимый ключ → `DEFAULT_GIGAAM_MODEL`), иначе `undefined`. Импорты `GIGAAM_MODELS`, `DEFAULT_GIGAAM_MODEL` добавлены.
- Убран лишний `app.on('will-quit', () => { gigaamEngine.close() })`: закрытие движка объединено с `stopTranscriptionServer` в один обработчик — MaxListenersExceededWarning (11 will-quit) больше не появляется.
- Создан `app/test/transcriptionGigaam.test.ts` (6 тестов): выключено → whisper; включено + ru + saved → строки от поддельного `read`; Multi (нет языка) → whisper; en (v3 не знает) → whisper; `read` падает → кусок читает whisper, в логе «GigaAM read failed»; лог-строка «GigaAM … reads this recording» проверяется.
- Приёмка: `pnpm -C app exec vitest run test/transcriptionGigaam.test.ts test/gigaam.test.ts` — 24/24; `pnpm -C app typecheck` — чисто; полный `pnpm -C app test` — 4741 прошло, упало только известное `transcriptReplacement`, новых падений нет.
- Ручная проверка (выполнена Юлией): dev с `YOGURT_USER_DATA=/Users/fixed/Projects/yogurt-dev-profile`, в settings.json `"gigaam": true`, `"spoken": "ru"`; `qa/gigaam-v3/example.wav` загружен как аудиофайл. Результат: в `/Users/fixed/Projects/yogurt-dev-profile/logs/main.log` строка `ASR a saved recording: GigaAM (gigaam-v3-rnnt-punct) reads this recording` (09:52:14), в расшифровке — текст стихотворения («Ничьих не требуя похвал…»). dev закрыт после проверки; записи Юлии и реальные папки Yogurt/Kefir не трогались.

### Итерация 6 (Интерфейс Настроек (Beta))
- Создан `app/src/renderer/src/components/GigaamModelStatus.tsx`: по образцу `VoiceModelStatus.tsx`, но `window.yogurt.gigaamModel` и своя строка статуса (`gigaam-model-status`, testid `gigaam-model-status` / `gigaam-model-retry`); aria-текст «The GigaAM model is downloading ({percent}).». Фазы off/waiting/downloading (проценты)/ready/failed + retry, как у голосовой модели.
- `Settings.tsx`: в блоке Beta добавлено `{key === 'gigaam' && on && <GigaamModelStatus />}` рядом с `tellSpeakersApart` (строка ~409) + импорт.
- `app/src/main/models.ts` (минимально, `models.test.ts` не менялся): `modelFiles(catalog, installed?, parakeetOff?, gigaam?)` — необязательный `GigaamModel`; при передаче добавляет 4 строки (id `<modelId>/<file>`, name модели, purpose «Transcribes Russian recordings after the meeting.», file `gigaam/<modelId>/<name>`). `createModelStorage` получил необязательный `gigaam?: () => GigaamModel | undefined`, используется в `definitions`, в цикле `inspect` и в `remove` (definitions).
- `app/src/main/index.ts`: в `createModelStorage({ ... })` передан `gigaam: () => GIGAAM_MODELS[валидный id или DEFAULT_GIGAAM_MODEL]` (тот же выбор модели, что в `hookTranscription`), поэтому модель всегда видна под своим именем, независимо от выключателя.
- Локали: 2 ключа во все 32 `app/src/shared/locales/*.json`: «Transcribes Russian recordings after the meeting.» и «The GigaAM model is downloading ({percent}).». Русский — настоящий перевод («Расшифровывает записи на русском после встречи.», «Модель GigaAM скачивается ({percent}).»), остальные — английский (i18n-tables это принимает: требует только наличие ключа, непустое значение и сохранение плейсхолдеров). en-таблица полная.
- Создан `app/test/gigaamModelStatus.test.ts` (4 теста): все фазы как в `voiceModelStatus.test.ts` (off → пусто, waiting/downloading/ready/failed), реальные проценты без преждевременного «Ready», retry с блокировкой кнопки и ошибкой, подписка до чтения + отписка.
- Приёмка: `pnpm -C app typecheck` — чисто; `vitest run test/i18n-tables.test.ts test/i18n.test.ts test/models.test.ts test/voiceModelStatus.test.ts test/gigaamModelStatus.test.ts` — 233/233; полный `pnpm -C app test` — 4752 прошло, упало только известное `transcriptReplacement`, новых падений нет.
- Ручная проверка (выполнена Юлией, 06.12): dev с `YOGURT_USER_DATA=/Users/fixed/Projects/yogurt-dev-profile` (`gigaam: true`, модель уже скачана). Результат: Настройки → Beta — «Russian: GigaAM» включён, статус «модель готова» (Ready); Настройки → «Хранилище и резервные копии» → Models — GigaAM показан под своим именем и не попал в «недокачанные файлы» (Unfinished downloads). Проценты загрузки отдельно не проверялись, модель заново не качалась. dev закрыт после проверки; записи Юлии и реальные папки Yogurt/Kefir не трогались.

### Итерация 7 (Регрессия, типы, сборка, сетевой аудит)- `pnpm -C app typecheck` — чисто. `pnpm -C app test` — **4752 прошло**, упало только известное `transcriptReplacement` (тайский locale), 2 skipped. `node app/scripts/i18n-keys.mjs` — ок.
- `pnpm -C app exec electron-vite build` — ок, `app/out/main/gigaam.js` на месте; предупреждение про chunk >500 kB — известное, не ошибка.
- e2e (fake-режим, Playwright уже установлен — пропуска не потребовалось). Первый прогон без `unset ELECTRON_RUN_AS_NODE` даёт «Process failed to launch!» у всех тестов (окружение агента, не приложение). С `unset ELECTRON_RUN_AS_NODE`: из ~420 запущенных (86+ скриншот-тестов skipped) упало 6; разбор:
  - `launch.spec.ts:9` (титул «Yogurt») — упущение итерации K: **исправлено** на «Kefir» (заголовок теста и `toHaveTitle`), перепроверено — проходит.
  - `permissions.spec.ts:164` и `:192`, `approvedStudies.spec.ts:82`, `note.spec.ts:44`, `loadingAndFeedback.spec.ts:17` — проверены на чистом базовом Yogurt (`git worktree` на 0cd4876c): `permissions:164`, `permissions:192`, `approvedStudies:82` падают так же на базе (окружение: геометрия CSS 78.6px vs 79px и восстановление окна); `note:44` и `loadingAndFeedback:17` на нашей ветке при повторных прогонах проходят (flaky). Нашей регрессии нет, код не менялся.
- Сетевой аудит (база — коммит развилки `0cd4876c`, исходный Yogurt; базового списка из итерации 0 в PROGRESS.md не было):
  - Новые URL в `app/src` (`git diff 0cd4876c..HEAD -- app/src | grep '^+' | grep -oE 'https?://…' | sort -u`): **только `https://huggingface.co/`** (в `app/src/main/asr/gigaamModel.ts`) — допустимо по ТЗ.
  - Новые сетевые вызовы (`net.fetch`/`fetch(`/`https.request` в добавленных строках) — **нет**.
  - Адреса исходного Yogurt не перечислены здесь за их отсутствием в PROGRESS.md; они не удалялись и не менялись (diff их не трогает).
- `git diff --stat 0cd4876c..HEAD | tail -40` — только код, тесты, локали и `docs/gigaam/ТЗ.md`; аудио, `qa/`, `.DS_Store`, файлы моделей — отсутствуют.
- Временный worktree базы `/tmp/yogurt-base` после проверки удалён; реальные папки `~/Library/Application Support/Yogurt` и `Kefir`, записи и аудио Юлии не трогались.

### Итерация 8 (Ручной QA: GigaAM vs Parakeet)
- Создан `app/scripts/wer.mjs`: `node app/scripts/wer.mjs <reference.txt> <hypothesis.md>` — WER по словам (Левенштейн), нормализация (нижний регистр, ё→е, без пунктуации и разметки Markdown, метки времени и имена спикеров в начале строк вычищаются), сравнение первых N слов гипотезы (N = длина эталона). Печатает только числа (WER, слова, sub/ins/del), текст не печатает. Проверен на синтетике: идеальное совпадение с шумом (markdown/время/спикеры) → 0.00%; текст с ошибками → ожидаемые sub/ins/del.
- Запись: фрагмент 300 с из `qa/1204.wav` (159 мин, 16 кГц стерео) вырезан в `qa/sample.wav` (ffmpeg нет — копирование WAV-чанков python3). Эталон `qa/reference.txt` (556 слов, первые 2 мин) сделан Юлией: текст прогона Parakeet, поправленный руками. Файлы qa/ не читались и не коммитятся.
- Прогоны (Юлия, dev-профиль, spoken=ru; время — из main.log; для A строка `ASR transcribed…` не попадала в main.log, т.к. писалась через console.log — переведена на console.info (asr/index.ts:493), время A восстановлено по меткам лога):
  - A Parakeet: старт 12:14:55Z, голосовая диаризация завершена 12:15:59Z → ~64 с;
  - B GigaAM v3: 14:09:45Z → 14:10:00Z → ~15 с;
  - C GigaAM v4 (модель скачалась за 26 с): 14:14:21Z → 14:14:28Z (лог: «ASR transcribed 300 s») → ~7 с.

| Вариант | WER | Время прогона | Галлюцинации на тишине (да/нет, со слов Юлии) | Пунктуация/заглавные (1–5, оценка Юлии) | Термины (оценка Юлии) |
|---|---|---|---|---|---|
| A Parakeet | 19.42% (556 слов, sub 49 / ins 2 / del 57) | ~64 с | нет | 4 | 4 |
| B GigaAM v3 | 23.74% (556 слов, sub 10 / ins 61 / del 61) | ~15 с | нет | 3 | 3 |
| C GigaAM v4 | 8.63% (556 слов, sub 28 / ins 8 / del 12) | ~7 с | нет | 4 | 4 |

- Решение (по критерию ТЗ, одной строкой): **продолжаем** — у лучшего GigaAM (v4) WER 8.63% против Parakeet 19.42% (снижение на 56% относительно, порог ≥20%), «Продолжение следует»-мусора нет (галлюцинаций нет ни в одном варианте), время прогона 7 с против 64 с (быстрее, не больше чем в 2 раза).
- Юлия выбрала **GigaAM v4** моделью по умолчанию: `DEFAULT_GIGAAM_MODEL = 'gigaam-v4-rnnt-punct'` в `gigaamModel.ts`. Тесты `pnpm -C app exec vitest run test/gigaamModel.test.ts test/gigaam.test.ts` — 24/24.
- После qa записи Юлия вручную поправляла перепутанных спикеров (диаризация — вне рамок этой итерации).
- Реальные папки Yogurt/Kefir, записи и аудио Юлии не трогались; qa/ в git не попадает (`git status` чист по qa/).


- `test/searchLoad.test.ts > measures first-open reads with 5000 fictional meetings and 1000 attendees` — Test timed out in 5000ms.
- `test/transcriptReplacement.test.ts > round trips the displayed clock in every app locale` — Intl round trip в тайском locale (th): `14:45 น.` не парсится обратно. Похоже на особенность ICU текущей Node — перепроверить на packaged-электроне.

## Отклонения от ТЗ / найденные проблемы
- При dev-запуске из этой сессии потребовался `unset ELECTRON_RUN_AS_NODE` (см. решения). При обычном `pnpm dev` в терминале Юлии этого не нужно.
- Итерация K: имя приложения в меню macOS при `pnpm dev` — «Electron» (это CFBundleName dev-бинарника `node_modules/electron/dist/Electron.app`; setName меняет только заголовок окна и dock-подпись частично). В packaged-сборке будет «Kefir» из productName. Проверить на собранном .app в итерации 9.
- Итерация М: то же остаётся при dev (dock/меню/трей — «Electron», Юлия это подтвердила); вынесено в новый раунд правок (см. раздел итерации М). Заголовок окна при этом Molva (AX API).
- Итерация Ц → раунд 0 (доправка): dev-скрипт копировал `Electron.app` и правил Info.plist, но electron-vite запускал исходный бинарник `node_modules/electron/dist/Electron.app` — в Dock, меню и трее оставалось «Electron». Добавлен `devElectronEnv` (`ELECTRON_EXEC_PATH` на бинарник копии + `ELECTRON_OVERRIDE_DIST_PATH` на её папку), коммит `fix: run the Molva dev bundle through ELECTRON_EXEC_PATH`.
- Итерация Ц: `ios/Yogurt/Theme.swift` (акцент `0x6F00FF`) и `docs/assets/readme-header.svg` (заголовок README со старым логотипом Yogurt) остались с фиолетовым — они вне области ТЗ Ц («app/src, app/build, app/resources»), не трогались.
- Лишняя папка `./.dev-electron/` в корне репозитория (копия Electron.app от 06.12 21:25, 288 МБ) удалена; правильное место — `app/.dev-electron/` (в `.gitignore`), на него и ссылается `dev.mjs`.
- Переводы (`locales`) с «Yogurt» не менялись — по ТЗ отложено на возможную отдельную итерацию (например «Yogurt is recording» в trayMenu остаётся через t()).
- Имя Bonjour-сервиса `_yogurt._tcp` и внутренние помощники (`yogurt-audio`, `yogurt-mac`, `yogurt-mcp`), пакеты `@yogurt/*`, переменные `YOGURT_*` — не тронуты по ТЗ (п. 6).

## Следующий шаг
- Итерация 9: сборка .dmg и установка. Сертификат «Kefir Local» создан 06.12; репозиторий после переименования — `onlyyourdee-beep/molva`. Перед сборкой — пуш ветки `gigaam` с итерацией Ц.