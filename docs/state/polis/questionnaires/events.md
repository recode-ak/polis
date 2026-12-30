<!-- dmg-core docs gen — не править -->

# События — [Анкеты](index.md)

| Узел | Описание | Свойства | Связи |
|---|---|---|---|
| <a id="round/closed"></a>Круг закрыт `polis/questionnaires/round/closed` | Круг кончился, ответы открыты: они в getRound. Слышит приложение, которое его открыло. Весть о круге одна; доставка — не меньше одного раза, повтор узнают по roundId. Задачи круга закрываются следом и могут отстать от вести. | name: questionnaires.round.closed; exposed: true; payload: { app: string — Приложение, которое открыло круг; roundId: string (uuid) — Идентификатор круга; polisId: string (uuid) — Идентификатор полиса, где идёт круг } | ← Публикует: [Закончить круги](index.md#closeDueRounds), [Закрыть круг](closeRound.md), [Закончить ответ](finishAnswer.md) |
