<!-- dmg-core docs gen — не править -->

# Сказать своё слово

Вид: UC (`useCase`) · id: `polis/questionnaires/sayOwnWord` · открыт человеку

Человек, о ком в закрытом круге сказал кто-то другой, ставит рядом своё слово — из приложения, которое круг открыло; из другого — ACCESS_DENIED. Чужие слова не меняются. Слово одно на человека в круге: новое сменяет старое, а прежнее остаётся рядом, с днём. Повтор безвреден: changed: false. Видят все, в getRound и listPersonAnswers. Можно и когда полис закрыт.

Код: `platform/domain/src/questionnaires/round/uc/say-own-word.uc.ts`, `backend/questionnaires/src/round/uc/say-own-word.uc.ts`

## Связи

- → Отказывает ошибкой: [Слишком много слов](errors.md#answer/ANSWER_TOO_LONG), [О тебе здесь не говорили](errors.md#round/ROUND_NOTHING_ABOUT_YOU), [Круга нет](errors.md#round/ROUND_NOT_FOUND), [Круг ещё идёт](errors.md#round/ROUND_STILL_OPEN)
- → Работает с агрегатом: [Круг](round.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `isSelf` — Сам человек; отказ: «Своё слово говорит сам человек: сделай это от его имени, приложение за него не говорит.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `roundId` | string (uuid) | да | Идентификатор круга |
| `text` | string | да | Своё слово |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание | Метка |
|---|---|---|---|---|
| `roundId` | string (uuid) | да | Идентификатор круга |  |
| `polisId` | string (uuid) | да | Идентификатор полиса, где идёт круг |  |
| `about` | string (uuid)[] | да | О ком эти слова: им приложение и пишет | чувствительное |
| `authorIds` | string (uuid)[] | да | Кто сказал; у слов без id автора — пусто. У своего слова — все, кто сказал об этом человеке | чувствительное |
| `changed` | boolean | да | Изменилось ли что-то; false — так и было, сообщать не о чем |  |
