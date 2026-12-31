import { PolicyDef, Rule } from 'dmg-core';

export const ActivityPolicy = PolicyDef.define({
  name: 'activity',
  label: 'Права на мероприятие',
  description:
    'Мероприятие меняет приложение, которое его завело: это сверяет каждая операция. «Меня не было» говорит только сам человек.',
  rules: {
    /** Отмечали ли его и из какого приложения — сверяет операция. */
    isSelf: Rule.of({
      name: 'isSelf',
      label: 'Сам человек',
      denyMessage:
        '«Меня не было» говорит сам человек: сделай это от его имени, приложение за него не говорит.',
      check: (_subject: { readonly uuid: string }, _ctx: unknown) => true,
    }),
  },
});
