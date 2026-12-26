import { expect } from 'bun:test';
import { EventMemory } from '@polis/be-app';
import { type CreatePolis, PolisAr, PolisModuleDef } from '@polis/domain/polis';
import { GetUsersByIdsUcDef, UserModuleDef } from '@polis/domain/user/contract';
import { CoreErrors, ok, Trace, UserCaller } from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import {
  expectOk,
  StubFacade,
  testAppContext,
  testUuid,
} from 'dmg-core/testing';
import type { PolisDeps } from '../../polis.module';
import { PolisRepoFake } from '../polis.repo.fake';

export const LEADER = testUuid('nurbolat');
export const VERA = testUuid('vera');
/** Организатор, когда он в компании. */
export const MARAT = testUuid('marat');
/** Член с голосом, не организатор. */
export const OLEG = testUuid('oleg');
/** Член без голоса, когда она в компании. */
export const DANA = testUuid('dana');
export const POLIS = testUuid('polis');
export const T0 = Date.UTC(2026, 11, 23);
export const T1 = Date.UTC(2027, 1, 1);

const NO_TEXT = 'Нужен текст: пустое не подходит';
const ONE_LINE = 'Текст в одну строку, без табуляции и служебных знаков';

/** Какое основание не подходит команде о человеке и что она на это ответит. */
export const REJECTED_DECISIONS = [
  { extra: { basis: '' }, issue: { path: 'basis', message: NO_TEXT } },
  { extra: { basis: '   ' }, issue: { path: 'basis', message: NO_TEXT } },
  { extra: { basis: 5 }, issue: { path: 'basis', message: NO_TEXT } },
  {
    extra: { basis: 'причина\n  7  чужая строка' },
    issue: { path: 'basis', message: ONE_LINE },
  },
] as const;

/** Тот же вход, где основание не названо вовсе: типы такого не пропустят. */
export function withoutBasis<I extends { readonly basis: string }>(
  input: I,
): I {
  const rest = { ...input };
  Reflect.deleteProperty(rest, 'basis');
  return rest;
}

/** Ответ команде, во входе которой основание не названо. */
export const BASIS_MISSING = {
  path: 'basis',
  message: 'Поле не заполнено',
} as const;

export const as = (uuid: string) => new UserCaller({ uuid });

/** След действия из приложения; имя не названо — безымянное. */
export const fromApp = (name?: string) =>
  Trace.fromRequest({
    requestId: crypto.randomUUID(),
    ...(name !== undefined && { channel: { name } }),
  });

/** Стенд операций модуля: сервис людей знает Нурболата и Веру. */
export class PolisUcStand {
  readonly module = PolisModuleDef;
  readonly repo = new PolisRepoFake();
  /** Прошлое компаний: его читает только исправление основания. */
  readonly events = new EventMemory();
  readonly users = new StubFacade(UserModuleDef);
  readonly ctx = testAppContext({ at: T1 });
  readonly deps: PolisDeps = {
    app: this.ctx.app,
    facades: new ModuleFacades([this.users]),
    polisRepo: this.repo,
    records: this.events,
  };

  constructor() {
    this.know({ [LEADER]: 'Нурболат', [VERA]: 'Вера' });
  }

  /** Кого знает сервис людей: uuid → имя. */
  know(names: Readonly<Record<string, string>>): void {
    this.users.answer(GetUsersByIdsUcDef, ({ userIds }) => {
      const users = userIds.flatMap((uuid, at) => {
        const name = names[uuid];
        const rest = { telegramId: 1001 + at, nick: 'nick', createdAt: 0 };
        return name === undefined ? [] : [{ uuid, name, ...rest }];
      });
      return ok({ users, unavailable: [] });
    });
  }

  /** Сервис людей молчит, а в копии никого. */
  silence(): void {
    this.users.answer(GetUsersByIdsUcDef, () =>
      CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'user' }),
    );
  }

  /** Компания Нурболата, записанная раньше. */
  seed(
    name = 'u7-dev',
    uuid = POLIS,
    at = T0,
    place?: CreatePolis['place'],
  ): PolisAr {
    const polis = expectOk(
      PolisAr.create(
        { uuid, name, leaderId: LEADER, basis: 'делаем приложения', place },
        LEADER,
        at,
      ),
    );
    this.repo.seed(polis.snapshot());
    return polis;
  }

  /** Полис внутри u7-dev или названного; ведёт его тот же Нурболат. */
  seedInside(
    name: string,
    kind: 'project' | 'department' | 'company' = 'department',
    parent = { polisId: POLIS, name: 'u7-dev' },
    at = T0,
  ): PolisAr {
    return this.seed(name, testUuid(name), at, { kind, parent });
  }

  /** Компания, куда Вера уже принята, — записанная раньше. */
  seedWithVera(voice: boolean): PolisAr {
    const polis = this.seed();
    const vera = { personId: VERA, voice, basis: 'дизайн' };
    expectOk(polis.accept(vera, LEADER, T0));
    this.repo.seed(polis.snapshot());
    return polis;
  }

  /**
   * Компания Нурболата с двумя организаторами — Верой и Маратом; Олег — член
   * с голосом. Записи 1–6.
   */
  seedOrganized(): PolisAr {
    const polis = this.seedWithVera(true);
    for (const personId of [MARAT, OLEG]) {
      const member = { personId, voice: true, basis: 'код' };
      expectOk(polis.accept(member, LEADER, T0));
    }
    for (const personId of [VERA, MARAT]) {
      const organizer = { personId, basis: 'ведёт проекты' };
      expectOk(polis.addOrganizer(organizer, LEADER, T0));
    }
    this.repo.seed(polis.snapshot());
    return polis;
  }

  /** Та же, и в ней Дана — член без голоса: запись 7. */
  seedWithDana(): PolisAr {
    const polis = this.seedOrganized();
    const dana = { personId: DANA, voice: false, basis: 'тексты' };
    expectOk(polis.accept(dana, LEADER, T0));
    this.repo.seed(polis.snapshot());
    return polis;
  }

  /** По этому id уже есть запись истории, а полиса с ним нет. */
  async recordOf(aggregateId: string): Promise<void> {
    const said = { no: 1, at: T0, by: LEADER, name: 'Сайт', result: 'Живёт' };
    const payload = { ...said, managerId: VERA };
    const name = 'projects.project.created';
    const eventId = crypto.randomUUID();
    await this.events.put([{ eventId, aggregateId, name, payload }]);
  }

  /** Отказ ничего не оставил: ни записи компании, ни события. */
  expectNothingWritten(): void {
    expect(this.repo.saved).toEqual([]);
    expect(this.ctx.published).toEqual([]);
  }
}
