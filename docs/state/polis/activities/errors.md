<!-- dmg-core docs gen — не править -->

# Ошибки — [Мероприятия](index.md)

Связь «Перехватывает ошибку» — у экрана или действия уведомления свой ответ на этот отказ; без неё человек видит текст ошибки. Граф не знает доступности действий: отказ без перехвата может до человека не дойти — действие скрыто или недоступно (код экрана).

| Узел | Описание | Свойства | Связи |
|---|---|---|---|
| <a id="activity/ACTIVITY_CLOSED"></a>Мероприятие кончилось `polis/activities/activity/ACTIVITY_CLOSED` | Людей, отметок и правок больше не принимают; чем кончилось — outcome, когда — at. Ничего не записано. Кончили по ошибке — заведи новое с новым id. | kind: conflict; payload: { outcome: "done" \| "failed" \| "cancelled" — Чем кончилось: завершено, не состоялось, отменено; at: integer — Время конца } | ← Отказывает ошибкой: [Править мероприятие](editActivity.md), [Позвать на мероприятие](inviteToActivity.md), [Отметить человека](markActivity.md) |
| <a id="activity/ACTIVITY_ID_TAKEN"></a>Id занят другим мероприятием `polis/activities/activity/ACTIVITY_ID_TAKEN` | Под этим activityId уже есть другое мероприятие: другого приложения, дела или вида. Ничего не записано. Выводи id из повода. | kind: conflict | ← Отказывает ошибкой: [Завести мероприятие](openActivity.md) |
| <a id="activity/ACTIVITY_NOT_FOUND"></a>Мероприятия нет `polis/activities/activity/ACTIVITY_NOT_FOUND` | Мероприятия с таким идентификатором нет. | kind: not_found; payload: { activityId: string (uuid) — Идентификатор мероприятия } | ← Отказывает ошибкой: [Закончить мероприятие](closeActivity.md), [Править мероприятие](editActivity.md), [Мероприятие целиком](getActivity.md), [Позвать на мероприятие](inviteToActivity.md), [Отметить человека](markActivity.md), [Сказать «меня не было»](sayAbsent.md) |
| <a id="activity/ACTIVITY_NOT_MARKED"></a>Тебя здесь никто не отмечал `polis/activities/activity/ACTIVITY_NOT_MARKED` | «Меня не было» говорят, когда «сделал» за тебя отметил другой. Здесь такой отметки нет или последнюю ты поставил сам. Ничего не записано. | kind: conflict | ← Отказывает ошибкой: [Сказать «меня не было»](sayAbsent.md) |
| <a id="activity/ACTIVITY_ROLE_NEEDED"></a>Нужна роль `polis/activities/activity/ACTIVITY_ROLE_NEEDED` | Человека в списке нет, а в какой он роли, не сказано: назови as. Ничего не записано. | kind: conflict; payload: { personId: string (uuid) — Идентификатор человека } | ← Отказывает ошибкой: [Отметить человека](markActivity.md) |
| <a id="activity/ACTIVITY_TOO_MANY"></a>Слишком много людей `polis/activities/activity/ACTIVITY_TOO_MANY` | В списке стало бы больше 500 человек. Ничего не записано, и никто из названных не добавлен. | kind: conflict | ← Отказывает ошибкой: [Позвать на мероприятие](inviteToActivity.md), [Отметить человека](markActivity.md) |
