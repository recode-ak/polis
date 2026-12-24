import {
  type ArtifactsModuleDef,
  ParseQuietSessionsJobDef,
  pastTopics,
  SessionErrors,
  TOPICS_MS,
  WorkText,
} from '@polis/domain/artifacts';
import { GetProjectUcDef } from '@polis/domain/projects/contract';
import { ok, type Trace } from 'dmg-core';
import {
  JobFromDef,
  type JobReport,
  type JobRun,
  type UnitOfWork,
} from 'dmg-core/app';
import type { ArtifactsDeps } from '../../artifacts.module';
import { WORK_INSTRUCTIONS } from '../work-instructions';

/** Кусок, о котором спрашивают модель. */
type Waiting = { readonly sessionId: string; readonly chunkId: string };

/**
 * Два обхода: сначала накопленное режется на куски, затем о каждом ждущем
 * спрашивают модель. Номер куска поэтому записан раньше, чем позвали модель.
 */
export class ParseQuietSessionsJob extends JobFromDef<
  typeof ParseQuietSessionsJobDef,
  ArtifactsDeps
> {
  constructor(deps: ArtifactsDeps, module: typeof ArtifactsModuleDef) {
    super(ParseQuietSessionsJobDef, deps, module);
  }

  protected async run(job: JobRun): Promise<JobReport> {
    const { sessionRepo } = this.resolve;
    const at = this.now();
    const ripe = await sessionRepo.findToParse(at);
    const cut = await job.forEach(ripe, async (session, uow) => {
      const res = session.cutChunks(() => crypto.randomUUID(), this.now());
      uow.register(session, sessionRepo);
      return res;
    });
    // Заново из хранилища: нарезка, которая не записалась, модели не нужна.
    const waiting = (await sessionRepo.findToParse(at)).flatMap((session) =>
      session
        .waiting(at)
        .map((chunkId) => ({ sessionId: session.uuid, chunkId })),
    );
    const parsed = await job.forEach(waiting, (chunk, uow) =>
      this.parse(chunk, uow, job.trace),
    );
    return {
      processed: cut.processed + parsed.processed,
      failed: cut.failed + parsed.failed,
    };
  }

  /**
   * Модель отвечает до минуты, поэтому сессия читается дважды: слова — до
   * вызова, а пишется та, какой она стала после. Модель не разобрала — шаг
   * всё равно успешен: иначе не записалась бы отметка о повторе.
   */
  private async parse(
    { sessionId, chunkId }: Waiting,
    uow: UnitOfWork,
    trace: Trace,
  ) {
    const { sessionRepo, model, app } = this.resolve;
    const answer = await this.ask({ sessionId, chunkId }, trace);
    if (!answer.ok) return answer;
    const text = answer.value;

    const session = await sessionRepo.findById(sessionId);
    if (!session) return missing(chunkId);
    const res = text.ok
      ? session.parsed(chunkId, text.value, model.name, this.now())
      : session.postponed(chunkId, this.now());
    if (!res.ok) return res;
    uow.register(session, sessionRepo);
    if (!text.ok) {
      app.logger.warn(
        this.def.name,
        `Кусок ${chunkId} не разобран, спросим позже: ${text.error}`,
      );
    }
    return ok();
  }

  /** Ответ модели или причина, почему его нет; снаружи — отказ соседа. */
  private async ask({ sessionId, chunkId }: Waiting, trace: Trace) {
    const { sessionRepo, model } = this.resolve;
    const session = await sessionRepo.findById(sessionId);
    const talk = session?.talkOf(chunkId);
    if (!talk) return missing(chunkId);
    const { projectId } = talk;
    const asked = { projectId };
    const project = await this.call(GetProjectUcDef, asked, this.caller, trace);
    if (!project.ok) return project;
    const { name, result } = project.value;
    const since = this.now() - TOPICS_MS;
    const told = await sessionRepo.findTold(projectId, since);
    const topics = pastTopics(told, projectId, since);
    const text = talk.text({ name, result, topics });
    const said = await model.askJson(WORK_INSTRUCTIONS, text);
    return ok(said.ok ? WorkText.from(said.value) : said);
  }
}

const missing = (workId: string) =>
  SessionErrors.CHUNK_NOT_FOUND.err({ workId });
