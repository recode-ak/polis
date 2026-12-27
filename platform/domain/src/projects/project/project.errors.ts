import { ErrorDef, F } from 'dmg-core';
import * as v from 'valibot';
import {
  ClosingFields,
  ProjectFields,
  ProjectStanding,
  StageFields,
  StageState,
  WordsFields,
} from './project.state';

export const ProjectErrors = ErrorDef.define('PROJECT', {
  NOT_FOUND: {
    kind: 'not_found',
    label: 'Проекта нет',
    description: 'Проекта с таким идентификатором нет.',
    payload: v.object({ projectId: F.uuid('проекта') }),
  },
  ID_TAKEN: {
    kind: 'conflict',
    label: 'Id занят',
    description:
      'По этому id уже есть проект — своё заведение прошло раньше — или по нему живёт полис или задача: тогда нужен другой id. Чей он, скажет getHistory: в ответе — object. Нового проекта и записи не появилось.',
    payload: v.object({ projectId: F.uuid('проекта') }),
  },
  OWN_POLIS_WRONG_PLACE: {
    kind: 'conflict',
    label: 'Полис проекта стоит не здесь',
    description:
      'Свой полис проекта стоит прямо внутри того полиса, где стоит само дело. Названного там нет: он глубже, в другом месте или его нет вовсе.',
    payload: v.object({ ownPolisId: F.uuid('своего полиса проекта') }),
  },
  OWN_POLIS_WRONG_KIND: {
    kind: 'conflict',
    label: 'Это не полис-проект',
    description:
      'Свой полис проекта — вида project; подразделение и компания им не бывают.',
    payload: v.object({ ownPolisId: F.uuid('своего полиса проекта') }),
  },
  OWN_POLIS_BUSY: {
    kind: 'conflict',
    label: 'У полиса уже есть проект',
    description:
      'Один полис — один проект: названный уже ведёт другой, пусть и закрытый. Не в счёт дело, закрытое тем, что полис сменил вид, — closed.became.',
    payload: v.object({ projectId: F.uuid('проекта, чей это полис') }),
  },
  HAS_OWN_POLIS: {
    kind: 'conflict',
    label: 'У проекта свой полис',
    description:
      'Это проект: им управляет его полис, ownPolisId, и полис этот у него насовсем — второй не дать. Давали прошлым запросом — кто, когда и почему дал, скажет история. Руководителя меняет организатор того полиса, changeLeader. Другому полису проект не передают: он стоит там же, где его полис. Работа нужна в другом месте — организатор полиса проекта закрывает его, а там заводят новое дело.',
    payload: v.object({ ownPolisId: F.uuid('своего полиса проекта') }),
  },
  CLOSED: {
    kind: 'conflict',
    label: 'Проект закрыт',
    description:
      'Проект выполнен, остановлен, отменён или закрыт потому, что его полис стал другого вида, — чем кончилось, говорят state, cancelled и became: он больше не меняется, исправить можно только слова записей. Открыть снова нельзя, новое дело — новый проект.',
    payload: v.object({
      state: ProjectStanding,
      cancelled: ClosingFields.cancelled,
      became: ClosingFields.became,
    }),
  },
  STAGES_NOT_ACCEPTED: {
    kind: 'conflict',
    label: 'Выполненным не закрыть: принято не всё или не сказано, что приняли',
    description:
      'Ничего не записано. Стадий нет, total: 0, — назови в words, что приняли, и закрой снова. Есть непринятые — их сначала принимают, а лишние убирает из плана организатор управляющего полиса или руководитель проекта: слова этого не заменят. Не доделали — останавливают, stopProject; передумали или завели по ошибке — отменяют, cancelProject: и то и другое — только организатор, с причиной.',
    payload: v.object({
      accepted: F.int('Сколько стадий принято'),
      total: F.int('Сколько стадий в плане'),
    }),
  },
  INSIDE_OPEN: {
    kind: 'conflict',
    label: 'Внутри проекта ещё открыто',
    description:
      'Ничего не записано. Прямо в полисе проекта стоят открытые дела — projects — или полисы без своего дела — polises. Сначала закрывают их. Дело останавливает и отменяет организатор полиса, который им управляет: проектом — его собственный, целью — тот, где она стоит; выполненным закрывает принимающий, а не назван — тот же организатор. Полис проекта закроется с ним. Полису без дела заводит проект, createProject с ownPolisId, организатор полиса, который закрывают, а отменяет этот проект, cancelProject, организатор самого внутреннего полиса. Некому или не соглашаются — организатор закрываемого полиса входит во внутренний, enterPolis, с причиной, и закрывает сам. Затем закрой этот проект снова.',
    payload: v.object({
      projects: v.pipe(
        v.array(
          v.object({
            projectId: F.uuid('открытого дела'),
            name: ProjectFields.name,
          }),
        ),
        v.description('Открытые дела'),
      ),
      polises: v.pipe(
        v.array(
          v.object({
            polisId: F.uuid('открытого полиса'),
            name: v.pipe(v.string(), v.description('Имя полиса')),
          }),
        ),
        v.description('Открытые полисы, у которых нет открытого дела'),
      ),
    }),
  },
  NAME_TAKEN: {
    kind: 'conflict',
    label: 'Имя занято',
    description:
      'Имя стоит или стояло у другого проекта этого полиса, и у закрытого; при передаче — того, куда передают. Регистр и лишние пробелы не в счёт. Полис становится проектом — имя у дела его: сначала переименуй полис, renamePolis.',
    payload: v.object({ name: ProjectFields.name }),
  },
  MANAGER_NOT_MEMBER: {
    kind: 'conflict',
    label: 'Вести проект может только член полиса',
    description:
      'Человек, который должен вести проект, сейчас не член этого полиса; при передаче — того, куда передают.',
    payload: v.object({ managerId: ProjectFields.managerId }),
  },
  ACCEPTOR_NOT_IN_POLIS: {
    kind: 'conflict',
    label: 'Принимающий не из этого полиса',
    description:
      'Названный сейчас не организатор и не участник полиса, который управляет делом: у проекта — его свой полис, у цели — тот, где она стоит. Постороннего сначала добавить участником — addParticipant, члена — взять в организаторы, addOrganizer: голос у него уже должен быть. Потом назвать.',
    payload: v.object({ acceptorId: ProjectFields.acceptorId }),
  },
  ACCEPTOR_DECIDES: {
    kind: 'conflict',
    label: 'Принимающий говорит сам',
    description:
      'У дела назван принимающий, и решение — его: основание customer, со слов заказчика, только для дела без принимающего. Повторить с основанием own.',
  },
  STAGE_NOT_FOUND: {
    kind: 'not_found',
    label: 'Стадии нет',
    description:
      'В плане проекта нет стадии с таким номером: её не добавляли, убрали или разделили.',
    payload: v.object({ stage: StageFields.stage }),
  },
  STAGE_WRONG_STATE: {
    kind: 'conflict',
    label: 'Стадия не в том состоянии',
    description:
      'Что сейчас и что можно, говорит state. Не начата (next) — сначала начать, менять можно. Идёт (started) — сначала сдать, менять можно. Сдана (submitted) — принять или вернуть, менять — после возврата. Принята (accepted) насовсем — доделка: новая стадия.',
    payload: v.object({ stage: StageFields.stage, state: StageState }),
  },
  CUSTOMER_ABSENT: {
    kind: 'conflict',
    label: 'У проекта нет заказчика',
    description:
      'Проект для себя: со слов заказчика стадию не принять и не вернуть. Решить можно своими, или сначала назвать заказчика.',
  },
  RECORD_NOT_FOUND: {
    kind: 'not_found',
    label: 'Записи нет',
    description: 'В истории проекта нет записи с таким номером.',
    payload: v.object({ record: WordsFields.record }),
  },
  WORDS_ABSENT: {
    kind: 'conflict',
    label: 'У этой записи нет таких слов',
    description:
      'Исправлять нечего: причина есть у смены руководителя проекта и принимающего, своего полиса, данного цели, остановки, отмены, передачи цели, деления и удаления стадии, а у правки проекта, стадии и срока — если её назвали: позже не добавить; «что готово» и «где посмотреть» — у сдачи, слова — у приёмки и возврата, а у выполненного — если их назвали. Исправление исправляют в той же записи, что и в первый раз.',
    payload: v.object({
      record: WordsFields.record,
      field: WordsFields.field,
    }),
  },
  REASON_REQUIRED: {
    kind: 'conflict',
    label: 'Нужна причина',
    description:
      'Перенести или снять срок можно только с причиной, назвать снова снятый — тоже. Ничего из этой правки не записано. Назвать срок впервые можно и без неё.',
  },
  NOTHING_CHANGED: {
    kind: 'conflict',
    label: 'Ничего не меняется',
    description:
      'Названное буква в букву совпадает с нынешним, или менять нечего: записи не появилось.',
  },
});
