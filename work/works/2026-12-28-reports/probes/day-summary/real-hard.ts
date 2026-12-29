import { Trace, UserCaller } from 'dmg-core';
import { testUuid } from 'dmg-core/testing';
import { person } from 'open-users/connect';
import type { App } from '../../../../../runners/assembly/src/index';
import { hard } from './hard';
import type { Told } from './real-model';

// Трудный день из hard.ts, заведённый операциями сервиса: полисы, дела и
// сессии с агентом. Слова записей — из hard.ts, разбор их не меняет.

const MINUTE = 60_000;
const ANN = testUuid('ann');
const IDS: Readonly<Record<string, string>> = {
  'p-ann': ANN,
  'p-boris': testUuid('boris'),
};
export const HARD_DAY = '2027-01-11';
export const HARD_PEOPLE = Object.values(IDS).map((uuid, i) =>
  person({ uuid, name: hard.names[i] ?? '', telegramId: i + 1 }),
);

/** Чего в hard.ts нет, а сервису нужно: что дело обещало. */
const RESULTS: Readonly<Record<string, string>> = {
  shop: 'Покупатели заказывают хлеб сами',
  order: 'Покупатель оформляет и оплачивает заказ сам',
  staff: 'Пекари видят заказы и смены',
  mail: 'Покупатели узнают новости письмом',
};
/** Внутри «Заказа»: в hard.ts вложенных целей нет, а проверить их надо. */
const PAY = {
  name: 'Оплата картой',
  result: 'Заказ можно оплатить картой',
  topics: ['Оплата', 'Приём денег'],
};

/** Сессию узнаём по слову человека: «Запись h3». */
export function tellHard(talk: string): Told | undefined {
  const id = talk.match(/Запись (h\d+)/)?.[1];
  const record = hard.records.find((one) => one.id === id);
  if (!record) return undefined;
  const { topic = '', text: phrase, blocker } = record;
  return { topic, phrase, blocker };
}

/**
 * Заводит день и отдаёт, как места зовутся в hard.ts: по ним ищут ловушки.
 * Часы ставит `setNow`: запись стоит в свой час.
 */
export async function seedHard(
  app: App,
  setNow: (at: number) => void,
): Promise<ReadonlyMap<string, string>> {
  const act = async <T>(path: string, input: object, uuid = ANN) => {
    const [module = '', uc = ''] = path.split('.');
    const trace = Trace.fromRequest({ requestId: crypto.randomUUID() });
    const by = new UserCaller({ uuid });
    const res = await app.dispatchByName(module, { uc, input }, by, trace);
    if (!res.ok) throw new Error(`${path}: ${res.error.code}`);
    return res.value as T;
  };
  const basis = 'Решили';
  const lead = { leaderId: ANN, basis };
  const first = Math.min(...hard.records.map(({ at }) => at));
  setNow(first - 24 * 60 * MINUTE);

  const { polisId: company } = await act<{ polisId: string }>(
    'polis.registerPolis',
    { name: hard.company, ...lead },
  );
  for (const personId of Object.values(IDS)) {
    if (personId === ANN) continue;
    const member = { polisId: company, personId, voice: false, basis };
    await act('polis.acceptMember', member);
  }
  // Место в hard.ts → его полис и его дело: сессия называет дело.
  const polises = new Map([['co', company]]);
  const deals = new Map<string, string>();
  for (const { id, kind, name, parentId = '' } of hard.places) {
    const result = RESULTS[id];
    const polisId = polises.get(parentId);
    if (!result || !polisId) continue;
    let manager: object = { managerId: ANN };
    if (kind === 'project') {
      const own = await act<{ polisId: string }>('polis.foundPolis', {
        ...{ parentId: polisId, kind, name, ...lead },
      });
      polises.set(id, own.polisId);
      manager = { ownPolisId: own.polisId };
    }
    const plan = { polisId, name, result, ...manager };
    const made = await act<{ projectId: string }>(
      ...(['projects.createProject', plan] as const),
    );
    deals.set(id, made.projectId);
  }
  const { name, result, topics } = PAY;
  const { projectId: pay } = await act<{ projectId: string }>(
    'projects.addGoal',
    { goalId: deals.get('order'), name, result },
  );

  const open = await act<{ projectId: string; address: string }[]>(
    'projects.listOpenProjects',
    {},
  );
  for (const { id, placeId, topic = '', personId = '', at } of hard.records) {
    const deal = topics.includes(topic) ? pay : deals.get(placeId);
    const project = open.find(({ projectId }) => projectId === deal)?.address;
    if (!project) throw new Error(`Дела для ${id} нет`);
    const cwd = '/w/bakery';
    const line = (minute: number, fields: object) =>
      `${JSON.stringify({
        ...{ uuid: `${id}-${minute}`, cwd },
        timestamp: new Date(at + minute * MINUTE).toISOString(),
        ...fields,
      })}\n`;
    const edit = { file_path: `${cwd}/a.ts` };
    const content = [{ type: 'tool_use', name: 'Edit', input: edit }];
    const asked = { content: `Запись ${id}` };
    const text = [
      line(-10, { type: 'user', origin: { kind: 'human' }, message: asked }),
      line(0, { type: 'assistant', message: { content } }),
    ].join('');
    const part = {
      ...{ agent: 'claude-code', session: id, file: `${id}.jsonl`, from: 0 },
      ...{ text, projects: [{ dir: cwd, project }] },
    };
    // Подают дважды: затихшей сессия становится со второго раза.
    for (const later of [1, 20]) {
      setNow(at + later * MINUTE);
      await act('artifacts.acceptSessionPart', part, IDS[personId]);
    }
  }
  // День ещё идёт: разбор и запись работы пройдут, итога собирать рано.
  setNow(Math.max(...hard.records.map(({ at }) => at)) + 60 * MINUTE);
  const done = await app.runJobs();
  const wrong = Object.values(done).some((res) => !res.ok || res.value.failed);
  const recorded = done.recordWork?.ok ? done.recordWork.value.processed : 0;
  if (wrong || recorded !== hard.records.length)
    throw new Error(`Записано ${recorded} из ${hard.records.length}`);

  return new Map([
    ...[...polises].map(([id, polisId]) => [polisId, id] as const),
    ...[...deals].map(([id, projectId]) => [projectId, id] as const),
    [pay, 'pay'],
  ]);
}
