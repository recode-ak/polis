<!-- dmg-core docs gen — не править -->

# События — [Полис](index.md)

| Узел | Описание | Свойства | Связи |
|---|---|---|---|
| <a id="polis/memberAccepted"></a>Человек принят `polis/polis/polis/memberAccepted` | В компании новый член. Принят сразу с голосом — отдельного события о голосе нет. | name: polis.polis.memberAccepted; payload: { polisId: string (uuid) — Идентификатор компании; personId: string (uuid) — Идентификатор человека; voice: boolean — Сразу с голосом } | ← Публикует: [Принять человека](acceptMember.md) |
| <a id="polis/memberExcluded"></a>Человек исключён `polis/polis/polis/memberExcluded` | Руководитель исключил члена. Был голос — его тоже больше нет, отдельного события нет. | name: polis.polis.memberExcluded; payload: { polisId: string (uuid) — Идентификатор компании; personId: string (uuid) — Идентификатор человека } | ← Публикует: [Исключить](excludeMember.md) |
| <a id="polis/memberLeft"></a>Человек вышел `polis/polis/polis/memberLeft` | Член вышел сам. Был голос — его тоже больше нет, отдельного события нет. | name: polis.polis.memberLeft; payload: { polisId: string (uuid) — Идентификатор компании; personId: string (uuid) — Идентификатор человека } | ← Публикует: [Выйти из компании](leavePolis.md) |
| <a id="polis/registered"></a>Компания зарегистрирована `polis/polis/polis/registered` | Появилась компания; кто зарегистрировал — её руководитель и первый член с голосом. | name: polis.polis.registered; payload: { polisId: string (uuid) — Идентификатор компании; leaderId: string (uuid) — Идентификатор руководителя } | ← Публикует: [Зарегистрировать компанию](registerPolis.md) |
| <a id="polis/voiceGranted"></a>Голос дан `polis/polis/polis/voiceGranted` | У члена компании появился голос. | name: polis.polis.voiceGranted; payload: { polisId: string (uuid) — Идентификатор компании; personId: string (uuid) — Идентификатор человека } | ← Публикует: [Дать голос](grantVoice.md) |
| <a id="polis/voiceRevoked"></a>Голос снят `polis/polis/polis/voiceRevoked` | Член компании остался без голоса, но остался членом. | name: polis.polis.voiceRevoked; payload: { polisId: string (uuid) — Идентификатор компании; personId: string (uuid) — Идентификатор человека } | ← Публикует: [Снять голос](revokeVoice.md) |
