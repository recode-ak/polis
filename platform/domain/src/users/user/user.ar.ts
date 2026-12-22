import { Aggregate, AggregateDef } from 'dmg-core';
import { UserState } from './user.state';

export const UserArDef = AggregateDef.define({
  name: 'user',
  label: 'Человек',
  description:
    'Человек справочника: идентификатор и имя. О компаниях не знает; своих операций записи нет.',
  state: UserState,
  events: {},
  errors: {},
});

export class UserAr extends Aggregate<typeof UserArDef> {
  private constructor(state: UserState) {
    super(UserArDef, state);
  }

  static restore(snapshot: UserState): UserAr {
    return new UserAr(snapshot);
  }

  /** Что о человеке узнают другие модули: идентификатор и имя. */
  card(): Pick<UserState, 'uuid' | 'name'> {
    return { uuid: this.uuid, name: this.state.name };
  }
}
