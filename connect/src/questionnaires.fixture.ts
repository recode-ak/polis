import { afterEach } from 'bun:test';
import type { MemoryFeed } from 'dmg-core/app';
import { testUuid, useTempDir } from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { consumer } from './consumer.fixture';
import { closeDueRounds } from './index';
import { LiveService } from './live-service.fixture';

export const [ANNA, VERA] = [testUuid(1), testUuid(2)];
export const SCHOOL = 'open-school' as const;
const POLIS = testUuid('polis');
export const ROUND = testUuid('round');
export const [BY_ANNA, BY_VERA] = [testUuid('by-anna'), testUuid('by-vera')];
const NAMES = [
  { personId: ANNA, name: 'Анна' },
  { personId: VERA, name: 'Вера' },
];

/** Школа с полисом: по сети — живой сервис, и в памяти. Звать вне теста. */
export function useQuestionnaires(prefix: string) {
  const dir = useTempDir(prefix);
  let service: LiveService | undefined;
  afterEach(async () => {
    await service?.down();
    service = undefined;
  });

  const live = async (feed?: MemoryFeed) => {
    const people = NAMES.map(({ personId: uuid, name }, at) =>
      person({ uuid, name, telegramId: at + 1 }),
    );
    service = new LiveService(dir().path, { people }, feed);
    const made = await service.act(ANNA, 'registerPolis', {
      ...{ name: 'Школа', leaderId: ANNA, basis: 'Пример', ownerApp: SCHOOL },
    });
    const { polisId } = made as { polisId: string };
    return { polisId, url: service.url };
  };
  const onService = async () => {
    const { polisId, url } = await live();
    const { setNow, closeDueRounds } = service as LiveService;
    return {
      ...{ polisId, school: consumer({ url, app: SCHOOL }), setNow },
      settle: closeDueRounds.bind(service),
    };
  };
  const inMemory = async () => {
    const [leader, vera] = NAMES as [(typeof NAMES)[0], (typeof NAMES)[0]];
    const about = { polisId: POLIS, name: 'Школа', ownerApp: SCHOOL };
    const members = [{ ...vera, voice: false }];
    const companies = [{ ...about, leader, members }];
    const source = { companies, app: SCHOOL };
    const school = consumer(source);
    return {
      ...{ polisId: POLIS, school, setNow: school.setNow },
      settle: () => closeDueRounds(source),
    };
  };
  return {
    live,
    sources: [
      ['живой сервис', onService],
      ['в памяти', inMemory],
    ] as const,
  };
}

export const words = { code: 'case', text: 'Как неделя?', kind: 'words' };
export const steps = {
  ...{ code: 'steps', text: 'Держит слово?', kind: 'choice' },
  options: [
    { code: 'always', label: 'Всегда' },
    { code: 'never', label: 'Никогда' },
  ],
};
/** Вера отвечает об Анне и о неделе, Анна — о себе. */
export const roundIn = (polisId: string) => ({
  ...{ roundId: ROUND, polisId, refs: { group: 'g1' } },
  occasion: { kind: 'week', key: 'w1', label: 'Первая неделя' },
  sheets: [
    {
      code: 'mentor',
      parts: [
        { code: 'people', about: 'people', questions: [steps] },
        { code: 'week', about: 'occasion', questions: [words] },
      ],
    },
    {
      code: 'student',
      parts: [{ code: 'me', about: 'self', questions: [words] }],
    },
  ],
  asked: [
    {
      ...{ askedId: BY_VERA, personId: VERA, sheet: 'mentor' },
      people: {
        people: [{ personId: ANNA, as: { code: 'student', label: 'студент' } }],
      },
      task: { kind: 'round.mentor', text: 'О студентах', refs: {} },
    },
    {
      ...{ askedId: BY_ANNA, personId: ANNA, sheet: 'student' },
      task: { kind: 'round.student', text: 'О себе', refs: {} },
    },
  ],
});
export const aboutAnna = {
  ...{ part: 'people', personId: ANNA, question: 'steps' },
  said: { options: ['always'] },
};
export const aboutWeek = {
  part: 'week',
  question: 'case',
  said: { words: 'Ровно' },
};

export type School = ReturnType<typeof consumer>;
export const M = 'questionnaires';
