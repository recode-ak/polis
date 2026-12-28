import { Availability } from 'dmg-ui';

/** Кнопка есть, только когда к месту: иначе её не видно вовсе. */
export const shownIf =
  <D>(fits: (data: D) => boolean) =>
  ({ data }: { readonly data: D }) =>
    fits(data) ? Availability.yes() : Availability.hidden();
