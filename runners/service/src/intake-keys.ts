/** 32 случайных байта и uuid человека строчными. */
const PAIR =
  /^([\w-]{43,}):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

/** Сверяется хеш: по времени сверки о ключе ничего не узнать. */
const hashOf = (key: string) => Bun.SHA256.hash(key, 'hex');

/** Ключа в заголовке нет — пусто: такого хеша не бывает. */
const hashIn = (authorization: string | null): string => {
  const key = /^Bearer (.+)$/.exec(authorization ?? '')?.[1];
  return key ? hashOf(key) : '';
};

/**
 * Чей ключ — у каждого человек, у человека ключ на машину — и какому из них ещё
 * и вести дела.
 */
export class IntakeKeys {
  private constructor(
    private readonly people: ReadonlyMap<string, string>,
    private readonly leading: ReadonlySet<string>,
  ) {}

  /**
   * `ключ:человек` через запятую. Негодная запись — исключение с её номером,
   * без значения: ключ попал бы в лог. `deeds` — ключи через запятую, из тех же.
   */
  static parse(raw: string, deeds = ''): IntakeKeys {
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
    const leading = deeds ? deeds.split(',').map(hashOf) : [];
    const unknown = leading.findIndex((hash) => !people.has(hash));
    if (unknown >= 0) {
      throw new Error(
        `INTAKE_DEED_KEYS: запись ${unknown + 1} — такого ключа нет в INTAKE_KEYS`,
      );
    }
    return new IntakeKeys(people, new Set(leading));
  }

  get size(): number {
    return this.people.size;
  }

  /** Скольким ключам дано вести дела. */
  get leadingSize(): number {
    return this.leading.size;
  }

  /** Чей ключ в заголовке `Authorization`; незнакомый или не `Bearer` — ничей. */
  personOf(authorization: string | null): string | undefined {
    return this.people.get(hashIn(authorization));
  }

  /** Дано ли этому ключу вести дела: смотреть их можно любому. */
  leadsDeeds(authorization: string | null): boolean {
    return this.leading.has(hashIn(authorization));
  }
}
