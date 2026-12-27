/** Дни так, как их пишут в сообщении: «30 дек.», в часовом поясе читателя. */
export class DayWords {
  private readonly local: Intl.DateTimeFormat;

  constructor({ timeZone }: { readonly timeZone: string }) {
    this.local = DayWords.format(timeZone);
  }

  /** День, на который пришёлся миг. */
  moment(at: number): string {
    return this.local.format(at);
  }

  /** Срок `ГГГГ-ММ-ДД`: это день, а не миг, пояс его не сдвигает. */
  day(day: string): string {
    return DayWords.format('UTC').format(Date.parse(day));
  }

  private static format(timeZone: string): Intl.DateTimeFormat {
    return new Intl.DateTimeFormat('ru-RU', {
      timeZone,
      day: 'numeric',
      month: 'short',
    });
  }
}
