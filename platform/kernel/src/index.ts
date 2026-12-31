/** Вход kernel приложения (D-53, D-106): типы и поля, общие для модулей и приложения. */
export { actionInput } from './action-input';
export { AGENT, APPS, AppName, isLedFrom, POLIS_APP } from './app-name';
export type { AppUser } from './app-user';
export { bytesOf } from './bytes-of';
export { ComparedName } from './compared-name';
export {
  dayOf,
  type Happened,
  HappenedField,
  HappenedVo,
  ImportedInput,
  LateInput,
  LateOrImportedInput,
} from './happened';
export { InvisibleChars } from './invisible-chars';
export { idsOf, namedUpTo } from './named-up-to';
export {
  type Author,
  authorFields,
  nextRecord,
  type PersonAuthor,
  personOf,
  type RecordAuthor,
} from './next-record';
export { onPage, PageFields, pageOf, pageRange, pageVo } from './page';
export { PeopleAnswer } from './people-answer';
export { PeopleNames } from './people-names';
export { PersonVo } from './person';
export { PersonalField } from './personal';
export { RecordFields } from './record-fields';
export {
  type ObjectRecord,
  RecordWords,
  reworded,
  type Words,
  wordsVo,
} from './record-words';
export { CutVo, TextCleaning } from './text-cleaning';
export { TextFields } from './text-fields';
export { TextLimits } from './text-limits';
export { daysIn, TimeZoneField } from './zone-day';
