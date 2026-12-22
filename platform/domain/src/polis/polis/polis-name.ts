import { InvisibleChars } from '@polis/kernel';

/**
 * Имя компании для сравнения: регистр, лишние пробелы, невидимые знаки и
 * начертание букв имён не различают — человек прочёл бы их как одно.
 */
export class PolisName {
  private readonly key: string;

  constructor(text: string) {
    this.key = PolisName.keyOf(text);
  }

  isSame(text: string): boolean {
    return this.key === PolisName.keyOf(text);
  }

  private static keyOf(text: string): string {
    return InvisibleChars.strip(text)
      .normalize('NFKC')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }
}
