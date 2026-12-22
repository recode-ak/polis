<!-- dmg-core docs gen — не править -->

# События — [Полис](index.md)

| Узел | Описание | Свойства | Связи |
|---|---|---|---|
| <a id="polis/registered"></a>Компания зарегистрирована `polis/polis/polis/registered` | Появилась компания; кто зарегистрировал — её руководитель и первый член с голосом. | name: polis.polis.registered; payload: { polisId: string (uuid) — Идентификатор компании; leaderId: string (uuid) — Идентификатор руководителя } | ← Публикует: [Зарегистрировать компанию](registerPolis.md) |
