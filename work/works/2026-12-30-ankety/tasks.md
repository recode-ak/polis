# Задачи: «Анкеты»

**Назначение:** шаги [плана](./plan.md) с отметками. В скобках — [истории](./spec.md#истории); «служебная» — без истории. Состав и приёмка фаз — в плане.

## План

- [x] Заключительный круг плана отдельной комнатой; итог — в «Вердикты» (служебная)
- [x] Расхождения внесены в spec — координатор (служебная)
- [x] Договор прочла школа, возражения сняты; u7-dev извещён (служебная)
- [x] Школа и сервер назвали день переноса или порядок для открытых окон (US-9)

## Фаза 1. Круг насквозь

- **Файлы:** `platform/domain/src/questionnaires/**`; `backend/questionnaires/**`; `platform/domain/src/polis.app.ts`; `runners/assembly/src/app.ts`; `runners/service/src/polis-server.ts`; `connect/src/{questionnaires,index,open-polis,polis-events,companies-transport,live-service.fixture}.ts`; корневой `package.json`; `scripts/{backup,deploy}.sh`.
- **Листы:** новый `platform/domain/docs/questionnaires.md`; `docs/guides/{deploy,restore,deploy-events}.md`; `docs/decisions.md`, D-PL-44; `docs/invariants/{README,records}.md`; `docs/glossary.md`; `docs/engines/{questionnaires,evaluation}.md`.

- [x] Бриф (служебная)
- [x] Красные тесты: круг, ответ, операции, порядок записей, повтор после сбоя (US-3, US-7)
- [x] Домен: круг, лист, ответ, путь без веток, весть (US-3)
- [x] База с исходящими, создаётся при запуске; `FeedSender` о ней знает; весть одна и не в `events.json` (US-3)
- [x] Слов нет в журнале операций и во всём каталоге данных, кроме базы (служебная)
- [x] `openRound` с задачами и повтором; замер на 30 спрошенных (US-3, US-7)
- [x] `saveAnswer`, `finishAnswer`, `getMyAnswer`, `getRound` (US-2, US-3, US-7)
- [x] Вход `open-polis/questionnaires`, по сети и в памяти (US-3, US-7)
- [x] Клиент `v0.26.0` с новым сервисом (служебная)
- [x] Шину отключили и вернули: круги целы, весть ушла (служебная)
- [x] Снимок, проверка при выкатке, восстановление на временном каталоге (служебная)
- [x] Сдача: `docs:gen`, `check`, раздел «Сдача» брифа
- [x] Ревью другой комнатой
- [x] spec, план и листы приведены к сдаче
- [ ] Коммит назван школе, она подключила вход у себя (служебная)

## Фаза 2. Путь по листу

- **Файлы:** `platform/domain/src/questionnaires/{round,answer}/**`, `backend/questionnaires/src/answer/**`, `connect/src/questionnaires.test.ts`.
- **Листы:** `platform/domain/docs/questionnaires.md`.

- [x] Бриф (служебная)
- [x] Красные тесты: три формы, лист ушедшего, анкета курса школы (US-1, US-2, US-7)
- [x] `showIf`, `min` и `max`, уточнение, пропуск, `required` (US-2, US-7)
- [x] `pick`, `canAdd`, `markPeople` (US-2, US-5)
- [x] Ход ответа и `left` (US-7)
- [x] Тест сборки «слова только в базе» видит снятую пометку `F.sensitive` у `picked` (`answer-course.ts`) и у `personId` в `ANSWER_NOT_WHOLE` (`answer.errors.ts`): заработают с `markPeople` и `required` (служебная)
- [x] Сдача: `docs:gen`, `check`, раздел «Сдача» брифа
- [x] Ревью другой комнатой
- [x] spec, план и листы приведены к сдаче

## Фаза 3. Конец круга

- **Файлы:** `platform/domain/src/questionnaires/round/**`, `backend/questionnaires/src/round/**`, `runners/assembly/src/app.ts`, `runners/service/src/main.ts`.
- **Листы:** `docs/decisions.md`, D-PL-45; `platform/domain/docs/questionnaires.md`; `docs/guides/deploy.md`.

- [x] Бриф (служебная)
- [x] Красные тесты: срок и последний ответ в один миг, задание без модели, обрыв прогона (US-1, US-3) — писались вместе с кодом, красными их показали мутации
- [x] Срок при чтении и в командах; `closeDueRounds` под замком с паузой, доделка отставших задач, свой планировщик; прогон в памяти (US-1)
- [x] Записано, а задача отстала — `openRound` и `finishAnswer` отвечают успехом (US-3, US-7)
- [x] Тест порядка отказов `markPeople`: чужая строка из чужого приложения — `ACCESS_DENIED` (служебная)
- [x] `closeRound` с причиной (US-1, US-3, US-7)
- [x] `listRoundProgress` (US-3)
- [x] «Со слов» (US-4)
- [x] Сдача: `docs:gen`, `check`, раздел «Сдача» брифа
- [x] Ревью другой комнатой — принято после двух правок, `1ad8bac5`
- [x] spec, план и листы приведены к сдаче

## Фаза 4. Чтения списком

- **Файлы:** `platform/domain/src/questionnaires/**/uc/list-*.uc.ts`, `backend/questionnaires/**`, `connect/src/questionnaires.test.ts`.
- **Листы:** `platform/domain/docs/questionnaires.md`; соглашение о страницах — в `docs/guides/connect-answers.md`.

- [x] Бриф (служебная)
- [x] Красные тесты: каждая строка «Экранов школы», обход страниц, предельный размер (US-1, US-8); экраны и предельный размер написаны после кода, красными — на поломке
- [x] `listPersonAnswers` (US-1, US-8)
- [x] `listRounds` (US-7, US-8)
- [x] Сдача: `docs:gen`, `check`, раздел «Сдача» брифа
- [x] Ревью другой комнатой — принято после правок
- [x] spec, план и листы приведены к сдаче

## Фаза 5. Правка и своё слово

- **Файлы:** `platform/domain/src/questionnaires/**`, `backend/questionnaires/**`.
- **Листы:** `platform/domain/docs/questionnaires.md`.

- [x] Бриф (служебная)
- [x] Красные тесты: исправленное и стёртое видны с днём и только после конца круга, закрытый полис, повтор (US-6)
- [x] `reviseAnswer`, `eraseAnswer`; `revisedAt`, `erasedAt` в `getRound` (US-6)
- [x] `sayOwnWord`, `eraseOwnWord` (US-6)
- [x] Сдача: `docs:gen`, `check`, раздел «Сдача» брифа
- [x] Ревью другой комнатой — принято после правок
- [x] spec, план и листы приведены к сдаче

## Фаза 6. Перенос и репетиция

- **Файлы:** `backend/questionnaires/src/from-school.ts` с тестом; `runners/assembly/src/app.from-school.test.ts`, `app.goal-round.test.ts`.
- **Листы:** [лист переноса](./move.md); новый `docs/guides/connect-questionnaires.md`, строка в `docs/guides/connect.md` и `docs/index.md`.

- [x] Бриф (служебная)
- [x] Красные тесты: перенос, повтор, расхождение, отмена, отмена после первого ответа (US-9)
- [x] Скрипт переноса, сверки и отмены (US-9)
- [x] SC-4 на сборке: цель u7-dev, люди вне списка, «со слов» (US-2, US-4, US-5)
- [x] Гайд для приложений (служебная)
- [x] Лист переноса, команды проверены на временном каталоге (US-9)
- [x] Репетиция на копии данных с файлом школы, числа сошлись (US-9)
- [x] Сдача: `docs:gen`, `check`, раздел «Сдача» брифа
- [x] Полный аудит и ревью другой комнатой
- [x] spec, план и листы приведены к сдаче

## Закрытие работы

- [x] Знание оседает: [documentalist](../../../node_modules/dmg-core/docs/product/people/documentalist.md) (служебная)
- [x] Журнал выпусков, «Готовится»: что получили приложения, что увидят люди на старом, что потеряет откат (служебная)
- [ ] Итог, `summary.md`; туда же — удалить скрипт после закрытия релиза (служебная)
- [ ] Фасилитация (служебная)
