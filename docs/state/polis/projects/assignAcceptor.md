<!-- dmg-core docs gen — не править -->

# Назвать, сменить или снять принимающего

Вид: UC (`useCase`) · id: `polis/projects/assignAcceptor` · открыт человеку

Называет, кто закрывает дело выполненным, а у вложенной цели — принимает и возвращает: организатора или нынешнего участника полиса, который управляет делом. Пока он назван, никто другой, и организатор, этого не может. Ушёл из полиса — принимать некому, пока не назовут другого или не снимут; вернулся — снова вправе. Сняли — закрывает любой организатор, а вложенную принимает принимающий внешней, не назван и там — руководитель внешней. Принятое прежним остаётся за ним. Причина обязательна всегда. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.

Код: `platform/domain/src/projects/project/uc/assign-acceptor.uc.ts`, `backend/projects/src/project/uc/assign-acceptor.uc.ts`

## Связи

- → Вызывает UC: [Участники полиса](../polis/getParticipants.md), [Полис](../polis/getPolis.md)
- → Проверяет правило: [Меняет приложение-хозяин](../polis/polis.md#sentByPolisOwner), [Принимающий — организатор или участник полиса](project.md#acceptorIsHere), [Делает человек, а не агент](project.md#byPerson)
- → Публикует: [Назван, сменён или снят принимающий](events.md#project/acceptorAssigned), [Сменился принимающий](events.md#project/acceptorChanged)
- → Отказывает ошибкой: [Полиса нет](../polis/errors.md#polis/POLIS_NOT_FOUND), [Полис ведёт другое приложение](../polis/errors.md#polis/POLIS_OWNER_APP_OTHER), [Принимающий не из этого полиса](errors.md#project/PROJECT_ACCEPTOR_NOT_IN_POLIS), [Это делает человек](errors.md#project/PROJECT_BY_PERSON_ONLY), [Проект закрыт](errors.md#project/PROJECT_CLOSED), [Ничего не меняется](errors.md#project/PROJECT_NOTHING_CHANGED), [Проекта нет](errors.md#project/PROJECT_NOT_FOUND)
- → Работает с агрегатом: [Проект](project.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: `canOrganize` — Организатор управляющего полиса; отказ: «Завести дело может организатор полиса, где оно будет стоять, остальное — организатор полиса, который управляет делом. У заведённого проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта; организатор полиса уровнем выше входит в него сам, enterPolis.»

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `projectId` | string (uuid) | да | Идентификатор сущности |
| `acceptorId` | string (uuid) \| null | да | Кто теперь принимает; null — сняли |
| `reason` | string | да | Причина |

Незнакомые поля — отказ.

### `output`

_Полей нет._
