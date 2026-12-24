import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ProjectArDef } from '../project.ar';
import { ProjectState } from '../project.state';

/** Адреса бывают и чужие, поэтому в журнал не идут. */
const repo = F.secret(
  v.pipe(
    v.string(),
    v.maxLength(300),
    v.description('Адрес репозитория, как его записал вызывающий'),
  ),
);

/** Только системе: чей репозиторий, спрашивают модули, а не люди. */
export const FindProjectsByReposUcDef = UseCaseDef.define({
  name: 'findProjectsByRepos',
  label: 'Чьи это репозитории',
  description:
    'Открытые проекты всех компаний, к которым подключены эти репозитории. Адрес годится в любой записи — https, ssh, git@. Адреса нет в ответе — он ничей, отключён, у закрытого проекта или его не разобрать.',
  type: 'query',
  aggregate: ProjectArDef,
  callers: ['system'],
  policy: allowAll,
  input: actionInput({
    repos: v.pipe(
      v.array(repo),
      v.maxLength(200),
      v.description('Адреса, до 200, каждый до 300 знаков'),
    ),
  }),
  output: v.array(
    v.object({
      repo,
      projectId: ProjectState.entries.uuid,
    }),
  ),
  errors: [],
});
