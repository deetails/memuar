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
| 1 | Модель GigaAM | todo | |
| 2 | Движок (процесс + smoke) | todo | |
| 3 | Логика и обёртка Transcribe | todo | |
| 4 | Настройка и загрузка (main) | todo | |
| 5 | Подключение к сохранённым записям | todo | |
| 6 | Интерфейс Настроек (Beta) | todo | |
| 7 | Регрессия и тесты | todo | |
| 8 | Ручной QA: GigaAM vs Parakeet | todo | |
| 9 | Сборка .dmg и установка | todo | |

## Что сделано (кратко, по итерациям)
### Итерация 0
- `pnpm install --frozen-lockfile` — ок (1 мин).
- `pnpm -C app native` — ок: собраны whisper-server и parakeet-server, скачан silero VAD.
- `pnpm -C app typecheck` — без ошибок.
- `pnpm -C app test` — 4709 прошло, 2 упало ДО изменений (см. «Известные падения»).
- `pnpm dev` с `YOGURT_USER_DATA=/Users/fixed/Projects/yogurt-dev-profile` — окно открывается, Настройки доступны; профиль и папка models создаются отдельно от реального Yogurt. Модели notes скачались в dev-профиль.
- Шаг B6 (подпись и .dmg): **ждёт сертификат Kefir Local** — `security find-identity` даёт 0 identities. Сборка не выполнялась (по ТЗ пропустить, не считать регрессией). Юлии: создать сертификат по шагам из Итерации 0 (B6), затем повторить сборку `YOGURT_SIGN_ID='Kefir Local' YOGURT_NOTARIZE=0 sh scripts/release-mac.sh`.

## Принятые решения
- Для `pnpm dev` из VS Code/Kilo: снимать `ELECTRON_RUN_AS_NODE=1` из окружения (`unset ELECTRON_RUN_AS_NODE`), иначе Electron стартует как обычный Node и падает с «does not provide an export named 'BrowserWindow'». Это окружение агента, не баг приложения.
- Сборка .dmg отложена до появления сертификата; остальная приёмка выполнена без неё.

## Известные падения до начала работы
- `test/searchLoad.test.ts > measures first-open reads with 5000 fictional meetings and 1000 attendees` — Test timed out in 5000ms.
- `test/transcriptReplacement.test.ts > round trips the displayed clock in every app locale` — Intl round trip в тайском locale (th): `14:45 น.` не парсится обратно. Похоже на особенность ICU текущей Node — перепроверить на packaged-электроне.

## Отклонения от ТЗ / найденные проблемы
- При dev-запуске из этой сессии потребовался `unset ELECTRON_RUN_AS_NODE` (см. решения). При обычном `pnpm dev` в терминале Юлии этого не нужно.

## Следующий шаг
- Юлия: создать сертификат «Kefir Local» (B6), тогда доделать сборку .dmg, проверки B7 на собранном приложении и закрыть итерацию 0 полностью.
- Итерация 1 (Модель GigaAM) — читать раздел «Итерация 1» ТЗ + PROGRESS.md.
