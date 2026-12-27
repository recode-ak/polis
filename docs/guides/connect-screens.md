# Экраны задач в приложении

**Назначение:** как боту приложения на `dmg-ui` показать «Мои задачи», «Я поручил» и уведомления о задачах готовыми экранами и принести карточку своего вида. Свои экраны поверх операций — [задачи и «Текущие»](./connect-tasks.md).

---

## Подключить

Нужны [установка](./connect.md#установка), «Полис» и «Проекты» в `AppDef` и `dmg-ui` не ниже `0.63.0`. Без этого входа `dmg-ui` пакету не нужна. Всё ниже — из `open-polis/tasks-ui`:

| Куда | Что |
|---|---|
| набор UI, `UiSetDef` | `TasksUiModuleDef` |
| `UiAppDef`, `stories` | `ViewMyTasksStoryDef`, `HandleTaskStoryDef`, `ViewAuthoredTasksStoryDef`, `GiveTaskStoryDef` |
| `UiAppDef`, `notifications` | `TaskOpenedNotificationDef`, `TaskSettledNotificationDef`, `TaskRefusedNotificationDef` |
| `UiAppDef`, `entries` | своя точка, например `tasks`, с адресом `MyTasksScreenDef.at({})` |
| `AppCodeLoaders` | `tasksCodes({ app: 'shop' })` — имя, которым приложение подписывается у polis |
| `AppChatViews` | `tasksChatViews` |

Модуль зовётся `polisTasks`, это имя занято. Команду и пункт меню он не берёт.

**Уведомления** ждут событий: `FeedReader` из `dmg-core/app` с издателем `{ name: 'open-polis', modules: [ProjectsModuleDef], … }`, и `UiNotifier` из `dmg-ui/server`. Беседам нужен `peers` — адрес человека по его id. Нет их — экраны работают, сообщений нет.

## Карточка вида

Приложение открывает задачи с `kind`, а карточку приносит вкладом с тем же ключом:

```ts
export const PackOrderPlugDef = PlugDef.define({
  name: 'packOrder',
  label: 'Собрать заказ',
  description: 'Заказ ждёт сборки.',
  socket: TaskKindSocketDef,
  key: 'orders.pack', // он же `kind` в openAppTask
  reads: [GetOrderUcDef],
  data: v.object({ orderId: F.uuid('заказа'), name: v.pipe(v.string(), v.description('Название')) }),
  texts: { title: 'Собери заказ «{name}»', facts: ['Склад: южный'] },
  variants: {
    pack: { label: 'Собран', description: 'Всё в коробке.', effect: 'заказ уйдёт курьеру', uc: PackOrderUcDef },
  },
});
```

Её код — `PlugCode` из `dmg-ui`: `load` читает, есть ли что решать, `commands` собирает вход операции; подключают его, как у любого вклада, `CodeLoader.plug`.

- **На входе** — `key`, `refs`, `since` и `expiresAt`, если назван. `refs` — строки, которые положило само приложение: разбери их схемой.
- **Тексты:** `title` — обязателен, `lines` — сведения, `facts` — факты, `notice` — строка для «Новая задача: …», нет её — `title`.
- **`effect`** — что будет после нажатия, стоит строкой над кнопками.
- **`load` вернул `undefined` — решать нечего:** задача не показана и уведомления нет. Так отвечай, когда дело решено или решает другой.
- **Кнопка со ссылкой, `to`,** ведёт только на первый экран истории своего модуля: иначе граф красный, UI-03.
- **Задачу закрывает операция приложения,** `closeAppTask`. Кнопка этого за неё не сделает.
- **Карточки нет** — человек видит `text` задачи без кнопок.

## Чего ждать

- **polis не отвечает** — «Задачи временно недоступны. Попробуй чуть позже.» Твои экраны и операции от этого не зависят.
- **Показаны первые 20 задач,** остальные появятся, когда человек разберёт эти: каждая карточка — твоё чтение.
- **Адрес на задачу:** `MyTasksScreenDef.at({ task: taskId })` или `at({ kind, key })`. Её уже нет — откроется первая.
- **Повтор события** отсеивает `UiNotifier`, пока жив снимок беседы: `MemoryConversationStore` забывает его с перезапуском.
