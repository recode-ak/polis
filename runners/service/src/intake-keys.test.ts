import { describe, expect, it } from 'bun:test';
import { testUuid } from 'dmg-core/testing';
import { IntakeKeys } from './intake-keys';

const [ANN, OLEG] = [testUuid('ann'), testUuid('oleg')];
const [LAPTOP, DESKTOP, OTHER] = ['l', 'd', 'o'].map((x) => x.repeat(43));

describe('IntakeKeys', () => {
  it('ключ называет человека; у одного их бывает два', () => {
    const keys = IntakeKeys.parse(
      `${LAPTOP}:${ANN},${OTHER}:${OLEG},${DESKTOP}:${ANN}`,
    );

    expect(keys.size).toBe(3);
    expect(keys.personOf(`Bearer ${LAPTOP}`)).toBe(ANN);
    expect(keys.personOf(`Bearer ${DESKTOP}`)).toBe(ANN);
    expect(keys.personOf(`Bearer ${OTHER}`)).toBe(OLEG);
  });

  it.each([
    ['заголовка нет', null],
    ['ключ без Bearer', LAPTOP],
    ['другой способ', `Basic ${LAPTOP}`],
    ['ключа нет', 'Bearer '],
    ['чужой ключ', `Bearer ${OTHER}`],
    ['свой с хвостом', `Bearer ${LAPTOP}l`],
    ['начало своего', `Bearer ${LAPTOP?.slice(1)}`],
  ])('%s — никто', (_, said) => {
    const keys = IntakeKeys.parse(`${LAPTOP}:${ANN}`);

    expect(keys.personOf(said ?? null)).toBeUndefined();
  });

  it.each([
    ['ключ короткий', `${'s'.repeat(42)}:${ANN}`],
    ['знак не из набора', `${'s'.repeat(42)}+:${ANN}`],
    ['человека нет', 's'.repeat(43)],
    ['человек не uuid', `${'s'.repeat(43)}:ann`],
    ['лишнее после человека', `${'s'.repeat(43)}:${ANN}:x`],
    ['пустая запись', ''],
  ])('%s — отказ называет запись, но не ключ', (_, bad) => {
    const parse = () => IntakeKeys.parse(`${LAPTOP}:${ANN},${bad}`);

    expect(parse).toThrow(/^INTAKE_KEYS: запись 2 — ожидается «ключ:человек»/);
    expect(parse).not.toThrow(/sss|lll/);
  });

  it('вести дела — только названным; не назван никто — никому', () => {
    const pairs = `${LAPTOP}:${ANN},${DESKTOP}:${ANN}`;
    const keys = IntakeKeys.parse(pairs, LAPTOP);
    expect(keys.leadingSize).toBe(1);
    expect(keys.leadsDeeds(`Bearer ${LAPTOP}`)).toBe(true);
    for (const said of [`Bearer ${DESKTOP}`, LAPTOP ?? '', null]) {
      expect(keys.leadsDeeds(said)).toBe(false);
    }
    for (const none of [undefined, '']) {
      const all = IntakeKeys.parse(pairs, none);
      expect(all.leadsDeeds(`Bearer ${LAPTOP}`)).toBe(false);
    }
  });

  it.each([
    ['первой', `${OTHER},${LAPTOP}`, 1],
    ['второй', `${LAPTOP},${OTHER}`, 2],
  ])(
    'вести дали незнакомому ключу, %s записью, — отказ с номером, без ключа',
    (_, deeds, no) => {
      const parse = () => IntakeKeys.parse(`${LAPTOP}:${ANN}`, deeds);
      expect(parse).toThrow(
        new RegExp(
          `^INTAKE_DEED_KEYS: запись ${no} — такого ключа нет в INTAKE_KEYS$`,
        ),
      );
    },
  );

  it('ключ назван дважды — отказ: чей он, не понять', () => {
    const parse = () => IntakeKeys.parse(`${LAPTOP}:${ANN},${LAPTOP}:${OLEG}`);

    expect(parse).toThrow(/^INTAKE_KEYS: запись 2 — такой ключ уже есть$/);
  });
});
