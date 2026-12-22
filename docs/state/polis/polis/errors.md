<!-- dmg-core docs gen — не править -->

# Ошибки — [Полис](index.md)

Связь «Перехватывает ошибку» — у экрана или действия уведомления свой ответ на этот отказ; без неё человек видит текст ошибки. Граф не знает доступности действий: отказ без перехвата может до человека не дойти — действие скрыто или недоступно (код экрана).

| Узел | Описание | Свойства | Связи |
|---|---|---|---|
| <a id="polis/POLIS_ALREADY_MEMBER"></a>Уже член компании `polis/polis/polis/POLIS_ALREADY_MEMBER` | Человек уже член компании: принять его ещё раз нельзя. | kind: conflict | ← Отказывает ошибкой: [Принять человека](acceptMember.md) |
| <a id="polis/POLIS_LEADER_CANNOT_LEAVE"></a>Руководитель не может выйти `polis/polis/polis/POLIS_LEADER_CANNOT_LEAVE` | Компания без руководителя не остаётся, а сменить его пока нельзя. | kind: conflict | ← Отказывает ошибкой: [Выйти из компании](leavePolis.md) |
| <a id="polis/POLIS_LEADER_PROTECTED"></a>Руководителя нельзя исключить или лишить голоса `polis/polis/polis/POLIS_LEADER_PROTECTED` | Руководитель — всегда член с голосом, а сменить его пока нельзя. | kind: conflict | ← Отказывает ошибкой: [Исключить](excludeMember.md), [Снять голос](revokeVoice.md) |
| <a id="polis/POLIS_NAME_TAKEN"></a>Имя занято `polis/polis/polis/POLIS_NAME_TAKEN` | Имя уже у другой компании; регистр и лишние пробелы не в счёт. | kind: conflict; payload: { name: string — Имя компании } | ← Отказывает ошибкой: [Имя свободно](polis.md#nameFree), [Зарегистрировать компанию](registerPolis.md) |
| <a id="polis/POLIS_NOT_FOUND"></a>Компании нет `polis/polis/polis/POLIS_NOT_FOUND` | Компании с таким идентификатором или именем нет. | kind: not_found; payload: { polisId: string (uuid) — Идентификатор компании; name: string — Имя компании } | ← Отказывает ошибкой: [Принять человека](acceptMember.md), [Исключить](excludeMember.md), [Компания](getPolis.md), [История компании](getPolisHistory.md), [Дать голос](grantVoice.md), [Выйти из компании](leavePolis.md), [Снять голос](revokeVoice.md), [Записать путь к голосу](setVoicePath.md) |
| <a id="polis/POLIS_NOT_MEMBER"></a>Не член компании `polis/polis/polis/POLIS_NOT_MEMBER` | Человек сейчас не член компании: действие его не касается. | kind: conflict | ← Отказывает ошибкой: [Исключить](excludeMember.md), [Дать голос](grantVoice.md), [Снять голос](revokeVoice.md) |
| <a id="polis/POLIS_PERSON_UNKNOWN"></a>Человек не найден `polis/polis/polis/POLIS_PERSON_UNKNOWN` | Справочник людей не знает такого человека. | kind: not_found; payload: { personIds: string (uuid)[] — Кого справочник не знает } | ← Отказывает ошибкой: [Принять человека](acceptMember.md), [Человек есть в справочнике](polis.md#personKnown), [Зарегистрировать компанию](registerPolis.md) |
| <a id="polis/POLIS_VOICE_ABSENT"></a>Голоса и так нет `polis/polis/polis/POLIS_VOICE_ABSENT` | У этого члена компании голоса нет: снимать нечего. | kind: conflict | ← Отказывает ошибкой: [Снять голос](revokeVoice.md) |
| <a id="polis/POLIS_VOICE_ALREADY"></a>Голос уже есть `polis/polis/polis/POLIS_VOICE_ALREADY` | У этого члена компании голос уже есть. | kind: conflict | ← Отказывает ошибкой: [Дать голос](grantVoice.md) |
| <a id="polis/POLIS_VOICE_PATH_SAME"></a>Путь к голосу уже такой `polis/polis/polis/POLIS_VOICE_PATH_SAME` | Новый текст буква в букву совпадает с действующим. | kind: conflict | ← Отказывает ошибкой: [Записать путь к голосу](setVoicePath.md) |
