/** 32 случайных байта и uuid человека строчными. */
const PAIR =
  /^([\w-]{43,}):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

/** Сверяется хеш: по времени сверки о ключе ничего не узнать. */
const hashOf = (key: string) => Bun.SHA256.hash(key, 'hex');

/** Кто отдаёт сессии: у каждого ключа — человек, у человека — ключ на машину. */
export class IntakeKeys {
  private constructor(private readonly people: ReadonlyMap<string, string>) {}

  /**
   * `ключ:человек` через запятую. Негодная запись — исключение с её номером,
   * без значения: ключ попал бы в лог.
   */
  static parse(raw: string): IntakeKeys {
    const people = new Map<string, string>();
    for (const [i, pair] of raw.split(',').entries()) {
      const [, key, personId] = PAIR.exec(pair) ?? [];
      const at = `INTAKE_KEYS: запись ${i + 1}`;
      if (!key || !personId) {
        throw new Error(
          `${at} — ожидается «ключ:человек»: ключ — от 43 знаков из букв, цифр, «-» и «_», человек — uuid строчными`,
        );
      }
      if (people.has(hashOf(key)))
        throw new Error(`${at} — такой ключ уже есть`);
      people.set(hashOf(key), personId);
    }
    return new IntakeKeys(people);
  }

  get size(): number {
    return this.people.size;
  }

  /** Чей ключ в заголовке `Authorization`; незнакомый или не `Bearer` — ничей. */
  personOf(authorization: string | null): string | undefined {
    const key = /^Bearer (.+)$/.exec(authorization ?? '')?.[1];
    return key && this.people.get(hashOf(key));
  }
}
