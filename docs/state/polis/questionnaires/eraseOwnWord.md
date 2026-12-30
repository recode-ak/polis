<!-- dmg-core docs gen — не править -->

# Стереть своё слово

Вид: UC (`useCase`) · id: `polis/questionnaires/eraseOwnWord` · открыт человеку

Человек стирает своё слово в круге — из приложения, которое круг открыло; из другого — ACCESS_DENIED. Слово не пропадает: в чтениях остаются день стирания и прежнее, а text нет. Сказать заново можно, sayOwnWord. Повтор безвреден; не говорил никогда — ROUND_NO_OWN_WORD.

Код: `platform/domain/src/questionnaires/round/uc/erase-own-word.uc.ts`, `backend/questionnaires/src/round/uc/erase-own-word.uc.ts`

## Связи

- → Отказывает ошибкой: [Круга нет](errors.md#round/ROUND_NOT_FOUND), [Своего слова нет](errors.md#round/ROUND_NO_OWN_WORD)
- → Работает с агрегатом: [Круг](round.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `isSelf` — Сам человек; отказ: «Своё слово говорит сам человек: сделай это от его имени, приложение за него не говорит.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `roundId` | string (uuid) | да | Идентификатор круга |

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание | Метка |
|---|---|---|---|---|
| `roundId` | string (uuid) | да | Идентификатор круга |  |
| `polisId` | string (uuid) | да | Идентификатор полиса, где идёт круг |  |
| `about` | string (uuid)[] | да | О ком эти слова: им приложение и пишет | чувствительное |
| `authorIds` | string (uuid)[] | да | Кто сказал; у слов без id автора — пусто. У своего слова — все, кто сказал об этом человеке | чувствительное |
