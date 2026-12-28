<!-- dmg-core docs gen — не править -->

# События — [Отчётность](index.md)

| Узел | Описание | Свойства | Связи |
|---|---|---|---|
| <a id="companyDay/summaryReady"></a>Итог дня готов `polis/reports/companyDay/summaryReady` | У компании собраны все итоги за промежуток, и её собственный среди них; слова — в listDaySummaries. Слышит приложение-хозяин компании, одно за всё внутри; хозяина нет — нет и вести. За день, когда ничего не сделано, и за тот, где у компании «Данных нет», её тоже нет. Повтор узнают по summaryId: за один day итогов бывает два, если сменили час. | name: reports.companyDay.summaryReady; exposed: true; payload: { app: string — Приложение, которому весть; polisId: string (uuid) — Идентификатор компании; summaryId: string (uuid) — Идентификатор итога компании; day: string (date) — За какой день итог, ГГГГ-ММ-ДД; from: integer — Время начала промежутка, включительно; to: integer — Время конца промежутка, не включая его } | ← Публикует: [Собрать итоги дня](index.md#collectDaySummaries) |
