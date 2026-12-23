import {
  type Caller,
  type Command,
  CoreErrors,
  type Identified,
  type SerializedResult,
  type Trace,
} from 'dmg-core';
import type { Clock, CommandTransport } from 'dmg-core/app';

/** Отказ быстрее этого, мс, никого не задерживает — паузы не стоит. */
const SLOW = 1000;
/** Сколько после медленного отказа не ждут сервис, мс. */
const PAUSE = 10_000;

const { SERVICE_UNAVAILABLE } = CoreErrors;

/**
 * Пауза после сбоя: зависший сервис стоит приложению одного ожидания, а не
 * целого срока на каждый вопрос. Ставит её только медленный
 * `SERVICE_UNAVAILABLE`; любой ответ сервиса и быстрый отказ снимают. Правила —
 * те же, что у подключения людей в `open-users`.
 */
export class PausedTransport<U extends Identified>
  implements CommandTransport<U>
{
  private since: number | undefined;
  /** Счётчик ответов: отказ вопроса, заданного до последнего, устарел. */
  private answers = 0;

  constructor(
    private readonly service: CommandTransport<U>,
    private readonly clock: Clock,
  ) {}

  async send(
    module: string,
    command: Command,
    caller: Caller<U>,
    trace: Trace,
  ): Promise<SerializedResult> {
    if (this.holds()) return SERVICE_UNAVAILABLE.err({ service: module });
    const { answers } = this;
    const start = this.clock();
    const res = await this.service.send(module, command, caller, trace);
    if (res.ok || res.error.code !== SERVICE_UNAVAILABLE.code) {
      this.answers += 1;
      this.since = undefined;
    } else if (answers === this.answers) {
      const now = this.clock();
      this.since = now - start >= SLOW ? now : undefined;
    }
    return res;
  }

  /**
   * К сервису сейчас не идти. Срок вышел — ответ «идти» получает один: пока он
   * спрашивает, остальным идёт новый срок.
   */
  private holds(): boolean {
    if (this.since === undefined) return false;
    const now = this.clock();
    const passed = now - this.since;
    // Меньше нуля — часы перевели назад: паузу это не продлевает.
    if (passed >= 0 && passed < PAUSE) return true;
    this.since = now;
    return false;
  }
}
