<!-- dmg-core docs gen — не править -->

# Пользователь

Вид: Агрегат (`aggregate`) · id: `polis/user/user` · внешний модуль

Человек: имя, часовой пояс и вход через Telegram.

## Связи

- ← Работает с агрегатом: [Человек по номеру Telegram](getUserByTelegramId.md) (внешний модуль), [Люди по списку uuid](getUsersByIds.md) (внешний модуль), [Зарегистрировать по Telegram](registerByTelegram.md) (внешний модуль), [Сменить имя](renameUser.md) (внешний модуль), [Сменить часовой пояс](setTimeZone.md) (внешний модуль), [Сверить ник](syncNick.md) (внешний модуль)

## Состав

| Вид | Узлов |
|---|---|
| [Ошибка](errors.md) | 2 |

## Свойства

### `state`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `uuid` | string (uuid) | да | Идентификатор сущности |
| `createdAt` | integer | да | Время создания |
| `updatedAt` | integer | да | Время изменения |
| `version` | integer | нет | Версия сущности (оптимистичная блокировка) |
| `name` | string | да | Имя человека |
| `telegramId` | integer | да | Номер Telegram человека |
| `nick` | string | нет | Ник в Telegram |
| `timeZone` | string | нет | Часовая зона (имя IANA) |
| `nameSource` | "default" \| "given" | нет | Источник имени: default — имя по умолчанию, временное; given — задано самим человеком. Нет поля — имя из Telegram, пригодное |
