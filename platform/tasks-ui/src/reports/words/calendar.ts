import { DayWords } from '../../words/day-words';

const DAY = 24 * 60 * 60 * 1000;

/** За сколько дней «Сделано мной», вместе с сегодняшним. */
export const LISTED_DAYS = 30;

/** Дни `ГГГГ-ММ-ДД` от сегодняшнего: сегодня — в поясе человека, на этот миг. */
export class Calendar {
  readonly today: string;

  private readonly days: DayWords;

  constructor(place: { readonly timeZone: string }) {
    this.days = new DayWords(place);
    // Шведская запись дня и есть ГГГГ-ММ-ДД.
    this.today = new Intl.DateTimeFormat('sv-SE', {
      timeZone: place.timeZone,
    }).format(Date.now());
  }

  ago(days: number): string {
    return new Date(Date.parse(this.today) - days * DAY)
      .toISOString()
      .slice(0, 10);
  }

  /** Первый день «Сделано мной». */
  get since(): string {
    return this.ago(LISTED_DAYS - 1);
  }

  /** «сегодня, 27 дек.», «20 дек.». */
  words(day: string): string {
    const said = this.days.day(day);
    if (day === this.today) return `сегодня, ${said}`;
    return day === this.ago(1) ? `вчера, ${said}` : said;
  }

  /** То же с большой буквы: на кнопку. */
  title(day: string): string {
    const said = this.words(day);
    return `${said.charAt(0).toUpperCase()}${said.slice(1)}`;
  }
}
