/**
 * Дни так, как их пишут в сообщении: «30 дек.», в часовом поясе читателя. Год
 * назван, только если он не нынешний.
 */
export class DayWords {
  private readonly timeZone: string;
  private readonly thisYear: string;

  constructor({ timeZone }: { readonly timeZone: string }) {
    this.timeZone = timeZone;
    this.thisYear = DayWords.year(Date.now(), timeZone);
  }

  /** День, на который пришёлся миг. */
  moment(at: number): string {
    return this.words(at, this.timeZone);
  }

  /** Срок `ГГГГ-ММ-ДД`: это день, а не миг, пояс его не сдвигает. */
  day(day: string): string {
    return this.words(Date.parse(day), 'UTC');
  }

  private words(at: number, timeZone: string): string {
    const other = DayWords.year(at, timeZone) !== this.thisYear;
    return new Intl.DateTimeFormat('ru-RU', {
      timeZone,
      day: 'numeric',
      month: 'short',
      ...(other ? { year: 'numeric' } : {}),
    }).format(at);
  }

  private static year(at: number, timeZone: string): string {
    return new Intl.DateTimeFormat('ru-RU', {
      timeZone,
      year: 'numeric',
    }).format(at);
  }
}
