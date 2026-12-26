<!-- dmg-core docs gen — не править -->

# Список приложений

Вид: UC (`useCase`) · id: `polis/apps/listApps` · открыт человеку

Какие приложения знает polis: имя и как звать людям, порядок всегда один. Именем из списка называют приложение-хозяина полиса.

Код: `platform/domain/src/apps/app/uc/list-apps.uc.ts`, `backend/apps/src/app/uc/list-apps.uc.ts`

## Связи

- → Работает с агрегатом: [Приложение](app.md)

## Свойства

- `type`: query
- `callers`: guest, user, system
- `policy`: без ограничений

### `input`

_Полей нет._

Незнакомые поля — отказ.

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `apps` | object[] (поля — в Def, отпечаток a8e9) | да | Приложения; новые выходят с версией polis |
