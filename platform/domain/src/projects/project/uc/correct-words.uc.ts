import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectEvents } from '../project.events';
import { ProjectPolicy } from '../project.policy';
import { ProjectRules } from '../project.rules';
import { ProjectState, WordsFields, WordsInputFields } from '../project.state';

/** День исправления — часы. */
export const CorrectWordsUcDef = UseCaseDef.define({
  name: 'correctWords',
  label: 'Исправить свои слова',
  description:
    'Меняет слова в своей записи: причину, сдачу, приёмку, замечание или что приняли, закрывая проект; чужие не исправить, даже организатору, свои — и после выхода из полиса, и в закрытом проекте. Запись называют её номером в истории проекта (поле `no`). Исправление — новая запись истории; прежние слова остаются видны рядом с новыми. Причину, которую не назвали сразу, не добавить. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать. День последнего хода прежний.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canCorrect,
  rules: [ProjectRules.rules.byPerson],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    record: WordsFields.record,
    field: WordsFields.field,
    text: WordsInputFields.text,
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    ProjectErrors.BY_PERSON_ONLY,
    ProjectErrors.RECORD_NOT_FOUND,
    ProjectErrors.WORDS_ABSENT,
    ProjectErrors.NOTHING_CHANGED,
  ],
  emits: [ProjectEvents.wordsCorrected],
});
