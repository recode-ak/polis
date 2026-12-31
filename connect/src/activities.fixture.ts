import { afterEach } from 'bun:test';
import { expectOk, testUuid, useTempDir } from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { consumer } from './consumer.fixture';
import { LiveService } from './live-service.fixture';

export const [ANNA, VERA, MARK, OLEG, ZOYA] = [
  testUuid(1),
  testUuid(2),
  testUuid(3),
  testUuid(4),
  testUuid(5),
] as const;
export const SCHOOL = 'open-school';
export const ACTIVITY = testUuid('activity');
export const GOAL = testUuid('goal');
export const PEER = { code: 'peer', label: 'прошёл шаг' };
export const MENTOR = { code: 'mentor', label: 'ментор' };
export const M = 'activities';

const people = [ANNA, VERA, MARK, OLEG, ZOYA].map((uuid, at) =>
  person({ uuid, name: `Человек ${at}`, telegramId: at + 1 }),
);

/** Анна просит посмотреть её цель: звать Веру и ментора Марка. */
export const review = {
  ...{ activityId: ACTIVITY, about: { kind: 'project', id: GOAL } },
  ...{ kind: 'review', title: 'Посмотри форму заказа' },
  ...{ link: 'https://github.com/a/b/pull/1', refs: { step: '7' } },
  people: [
    { personId: VERA, as: PEER },
    { personId: MARK, as: MENTOR },
  ],
};

/** Школа с полисом и целью Анны на живом сервисе. Звать вне теста. */
export function useSchool(prefix: string) {
  const dir = useTempDir(prefix);
  let service: LiveService | undefined;
  afterEach(async () => {
    await service?.down();
    service = undefined;
  });
  return async () => {
    service = new LiveService(dir().path, { people });
    const { url, setNow } = service;
    const about = { name: 'Школа', leaderId: ANNA, basis: 'Пример' };
    const own = { ...about, ownerApp: SCHOOL };
    const made = await service.act(ANNA, 'registerPolis', own);
    const { polisId } = made as { polisId: string };
    const named = (app: string) => consumer({ url, app });
    const school = named(SCHOOL);
    /** Приложение действует само. */
    const alone = async (path: string, input: object) => {
      const [module = '', uc = ''] = path.split('.');
      return expectOk(await school.alone(module, uc, input)) as never;
    };
    const goal = { projectId: GOAL, polisId, name: 'Магазин — Анна' };
    const plan = { ...goal, result: 'Работает', managerId: ANNA };
    await alone('projects.createProject', plan);
    /** Команда `polis` на сервере: её приложениям не дают. */
    const command = service.act.bind(service, ANNA);
    return { polisId, named, school, alone, command, setNow };
  };
}
