import { InvisibleChars } from './invisible-chars';

/**
 * Имя для сравнения: регистр, лишние пробелы, невидимые знаки и
 * начертание букв имён не различают — человек прочёл бы их как одно.
 */
export class ComparedName {
  /** Одинаковый у имён, которые не различают. */
  readonly key: string;

  constructor(text: string) {
    this.key = ComparedName.keyOf(text);
  }

  isSame(text: string): boolean {
    return this.key === ComparedName.keyOf(text);
  }

  private static keyOf(text: string): string {
    return InvisibleChars.strip(text)
      .normalize('NFKC')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }
}
