<!-- dmg-core docs gen — не править -->

# Ошибки — [Полис](index.md)

Связь «Перехватывает ошибку» — у экрана или действия уведомления свой ответ на этот отказ; без неё человек видит текст ошибки. Граф не знает доступности действий: отказ без перехвата может до человека не дойти — действие скрыто или недоступно (код экрана).

| Узел | Описание | Свойства | Связи |
|---|---|---|---|
| <a id="polis/POLIS_NAME_TAKEN"></a>Имя занято `polis/polis/polis/POLIS_NAME_TAKEN` | Имя уже у другой компании; регистр и лишние пробелы не в счёт. | kind: conflict; payload: { name: string — Имя компании } | ← Отказывает ошибкой: [Имя свободно](polis.md#nameFree), [Зарегистрировать компанию](registerPolis.md) |
| <a id="polis/POLIS_NOT_FOUND"></a>Компании нет `polis/polis/polis/POLIS_NOT_FOUND` | Компании с таким идентификатором или именем нет. | kind: not_found; payload: { polisId: string (uuid) — Идентификатор компании; name: string — Имя компании } | ← Отказывает ошибкой: [Компания](getPolis.md), [История компании](getPolisHistory.md), [Записать путь к голосу](setVoicePath.md) |
| <a id="polis/POLIS_PERSON_UNKNOWN"></a>Человек не найден `polis/polis/polis/POLIS_PERSON_UNKNOWN` | Справочник людей не знает такого человека. | kind: not_found; payload: { personIds: string (uuid)[] — Кого справочник не знает } | ← Отказывает ошибкой: [Человек есть в справочнике](polis.md#personKnown), [Зарегистрировать компанию](registerPolis.md) |
| <a id="polis/POLIS_VOICE_PATH_SAME"></a>Путь к голосу уже такой `polis/polis/polis/POLIS_VOICE_PATH_SAME` | Новый текст буква в букву совпадает с действующим. | kind: conflict | ← Отказывает ошибкой: [Записать путь к голосу](setVoicePath.md) |
