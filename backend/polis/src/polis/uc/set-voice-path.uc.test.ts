import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { as, LEADER, POLIS, PolisUcStand, T1 } from './polis-uc.fixture';
import { SetVoicePathUc } from './set-voice-path.uc';

let stand: PolisUcStand;
let uc: SetVoicePathUc;
beforeEach(() => {
  stand = new PolisUcStand();
  stand.seed();
  uc = new SetVoicePathUc(stand.deps, stand.module);
});

const set = (by = LEADER, polisId = POLIS) =>
  uc.handle({ polisId, text: 'Сдать стадию.' }, as(by), TEST_TRACE);

describe('SetVoicePathUc', () => {
  it('редакция записана: автор — вызывающий, день — часы', async () => {
    expect(expectOk(await set())).toEqual({});

    const polis = stand.repo.restoredOrThrow(POLIS);
    expect(polis.details().voicePath?.text).toBe('Сдать стадию.');
    expect(stand.ctx.published).toMatchObject([
      {
        name: 'polis.polis.voicePath',
        payload: { at: T1, by: LEADER, voicePath: 'Сдать стадию.' },
      },
    ]);
  });

  it('пустой путь, служебный знак — INPUT_VALIDATION', async () => {
    const valid = { polisId: POLIS, text: 'Сдать стадию.' };
    const rejected = [
      { ...valid, text: '   ' },
      { ...valid, text: 'Сдать\u001b[1A' },
    ];
    for (const input of rejected) {
      const res = await uc.handle(input, as(LEADER), TEST_TRACE);
      expectErr(res, 'INPUT_VALIDATION');
    }
    expect(stand.repo.saved).toEqual([]);
  });

  it('нет компании — POLIS_NOT_FOUND', async () => {
    const polisId = testUuid('missing');
    const res = await set(LEADER, polisId);

    expect(expectErr(res, 'POLIS_NOT_FOUND').payload).toEqual({ polisId });
    expect(stand.repo.saved).toEqual([]);
  });

  it('тот же текст — POLIS_VOICE_PATH_SAME, второй записи нет', async () => {
    expectOk(await set());
    expectErr(await set(), 'POLIS_VOICE_PATH_SAME');
    expect(stand.repo.saved).toHaveLength(1);
  });
});
