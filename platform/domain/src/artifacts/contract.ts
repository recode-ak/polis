/**
 * Контракт модуля artifacts (D-45) — вход для остального кода: паспорт модуля,
 * Def внешних операций и ошибки. Ar, ArDef и схемы entity сюда не входят.
 */

/** Кто: сборка приложения и `dependsOn` других модулей. Зачем: паспорт модуля. */
export { ArtifactsModuleDef } from './artifacts.module';
/** Кто: сборка приложения, процесс `work-record`. Зачем: прогнать разбор командой. */
export { ParseQuietSessionsJobDef } from './session/job/parse-quiet-sessions.job';
/** Кто: транспорт. Зачем: ветвление по коду отказа. */
export { SessionErrors } from './session/session.errors';
/** Кто: транспорт, процесс `work-record`. Зачем: отдать часть файла сессии. */
export { AcceptSessionPartUcDef } from './session/uc/accept-session-part.uc';
/** Кто: «Труд». Зачем: сказать, что кусок записан. */
export { ConfirmRecordedUcDef } from './session/uc/confirm-recorded.uc';
/** Кто: «Труд». Зачем: стереть слова записи, которую скрыл автор. */
export { EraseWordsUcDef } from './session/uc/erase-words.uc';
/** Кто: «Труд». Зачем: сказать, что ещё идёт и ждёт. */
export { GetLiveWorkUcDef } from './session/uc/get-live-work.uc';
/** Кто: «Труд». Зачем: забрать разобранное; поля записи — отсюда же. */
export { ListParsedWorkUcDef } from './session/uc/list-parsed-work.uc';
/** Кто: «Труд», примеры записей. Зачем: слова примера — как их пишет сервис. */
export { WorkText } from './session/work-text';
