<!-- dmg-core docs gen — не править -->

# Компания

Вид: Агрегат (`aggregate`) · id: `polis/polis/polis`

Компания, её руководитель и история. Имя, путь к голосу и состав следуют из записей; записи только добавляются.

Код: `platform/domain/src/polis/polis/polis.ar.ts`

## Связи

- ← Работает с агрегатом: [Принять человека](acceptMember.md), [Исключить](excludeMember.md), [Компания](getPolis.md), [История компании](getPolisHistory.md), [Дать голос](grantVoice.md), [Выйти из компании](leavePolis.md), [Список компаний](listPolises.md), [Зарегистрировать компанию](registerPolis.md), [Снять голос](revokeVoice.md), [Записать путь к голосу](setVoicePath.md)

## Состав

| Вид | Узлов |
|---|---|
| Доменное правило | 2 |
| [Событие](events.md) | 6 |
| [Ошибка](errors.md) | 10 |

## Доменное правило

| Узел | Описание | Свойства | Связи |
|---|---|---|---|
| <a id="nameFree"></a>Имя свободно `polis/polis/polis/nameFree` | Имени нет ни у одной другой компании; регистр и лишние пробелы не в счёт. |  | → Отказывает ошибкой: [Имя занято](errors.md#polis/POLIS_NAME_TAKEN)<br>← Проверяет правило: [Зарегистрировать компанию](registerPolis.md) |
| <a id="personKnown"></a>Человек есть в справочнике `polis/polis/polis/personKnown` | Действие касается только тех, кого справочник людей знает. |  | → Отказывает ошибкой: [Человек не найден](errors.md#polis/POLIS_PERSON_UNKNOWN)<br>← Проверяет правило: [Принять человека](acceptMember.md), [Зарегистрировать компанию](registerPolis.md) |

## Свойства

### `state`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `uuid` | string (uuid) | да | Идентификатор сущности |
| `createdAt` | integer | да | Время создания |
| `updatedAt` | integer | да | Время изменения |
| `version` | integer | нет | Версия сущности (оптимистичная блокировка) |
| `description` | string | нет | Описание компании |
| `leaderId` | string (uuid) | да | Идентификатор руководителя |
| `records` | array | да | История компании: записи только добавляются |
