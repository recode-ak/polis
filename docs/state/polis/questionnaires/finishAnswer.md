<!-- dmg-core docs gen — не править -->

# Закончить ответ

Вид: UC (`useCase`) · id: `polis/questionnaires/finishAnswer` · открыт человеку

Человек нажал «Готово»: больше он в этом круге не отвечает, его задача закрыта исходом done. Можно и ничего не сказав: задача закроется, а в «ответили» он не войдёт. Последнее «Готово» закрывает круг: ответы видны всем, приложению уходит весть closed. Повтор безвреден и отвечает то же, и когда круг этим «Готово» уже закрыт. Ответил SERVICE_UNAVAILABLE — «Готово» могло записаться, а задача нет: повтори.

Код: `platform/domain/src/questionnaires/round/uc/finish-answer.uc.ts`, `backend/questionnaires/src/round/uc/finish-answer.uc.ts`

## Связи

- → Вызывает UC: [Закрыть задачу приложения](../projects/closeAppTask.md)
- → Публикует: [Круг закрыт](events.md#round/closed)
- → Отказывает ошибкой: [Об этом не спрашивали](errors.md#answer/ANSWER_NOT_ASKED), [Ответ не полон](errors.md#answer/ANSWER_NOT_WHOLE), [Круг закрыт](errors.md#round/ROUND_CLOSED)
- → Работает с агрегатом: [Круг](round.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `isPerson` — Человек; отказ: «Отвечает человек, которого спросили: сделай это от его имени, приложение за него не отвечает.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `askedId` | string (uuid) | да | Id строки спрошенного: по нему отвечают, он же ключ задачи |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `roundClosed` | boolean | да | Закрыт ли круг сейчас |
| `answered` | boolean | да | Сказал ли хоть что-то |
