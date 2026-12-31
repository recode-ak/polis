/**
 * Проба до кода фазы 2: сколько весит одно мероприятие и страница в 50 таких
 * при пределе ответа сервиса в 4 МиБ. Только агрегат, без базы и сети; около
 * минуты.
 *
 *   nice bun work/works/2026-12-31-events/probes/size.ts
 */
import { ActivityAr, type OpenActivity } from '@polis/domain/activities';
import { expectOk } from 'dmg-core/testing';

/** Подписи обычной длины или по пределу входа. */
const long = (isMax: boolean, usual: string, max = 500) =>
  isMax ? 'я'.repeat(max) : usual;
const STATES = ['taken', 'done', 'again', 'done', 'again', 'done'] as const;

function sizeOf(count: number, marks: number, isMax: boolean): number {
  const T0 = Date.now();
  const as = { code: long(isMax, 'peer'), label: long(isMax, 'прошёл шаг') };
  const ids = Array.from({ length: count }, () => crypto.randomUUID());
  const said: OpenActivity = {
    ...{ uuid: crypto.randomUUID(), app: 'open-school' },
    ...{ about: { kind: 'project', id: crypto.randomUUID() } },
    ...{ polisId: crypto.randomUUID(), kind: 'review' },
    ...{
      title: 'Посмотри форму заказа',
      link: 'https://github.com/a/b/pull/1',
    },
    text: long(isMax, 'Смотри проверку полей. '.repeat(8), 4000),
    people: ids.map((personId) => ({ personId, as })),
  };
  const by = crypto.randomUUID();
  const activity = expectOk(ActivityAr.create(said, { at: T0, by }));
  let at = T0;
  for (const personId of ids) {
    for (const [no, state] of STATES.slice(0, marks).entries()) {
      at += 1;
      const code = `${no}${long(isMax, 'fix', 499)}`;
      const answer = { code, label: long(isMax, 'Есть замечания') };
      const mark = { personId, state, ...(state === 'done' && { answer }) };
      expectOk(activity.mark(mark, { at, by: personId }));
    }
  }
  return Buffer.byteLength(JSON.stringify(activity.details()));
}

for (const [count, marks, isMax] of [
  ...([
    [30, 2, false],
    [30, 4, false],
    [500, 0, false],
  ] as const),
  ...([
    [500, 6, false],
    [500, 2, true],
  ] as const),
]) {
  const size = sizeOf(count, marks, isMax);
  const page = ((size * 50) / 1024 ** 2).toFixed(1);
  const words = isMax ? 'подписи по пределу' : 'обычные подписи';
  console.log(
    `${count} человек, отметок ${marks}, ${words}: ${Math.round(size / 1024)} КБ, на 50 — ${page} МБ`,
  );
}
