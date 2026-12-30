import { PolicyDef, Rule } from 'dmg-core';

export const AnswerPolicy = PolicyDef.define({
  name: 'answer',
  label: 'Права на ответ',
  description:
    'Отвечает, правит, стирает и читает свой ответ только сам спрошенный, а своё слово говорит тот, о ком сказали; делает это человек: приложение без него — нет. Строка другого человека для него всё равно что не существует. Отвечают из приложения, которое открыло круг.',
  rules: {
    /** Чья строка и из какого приложения — сверяет операция. */
    isPerson: Rule.of({
      name: 'isPerson',
      label: 'Человек',
      denyMessage:
        'Отвечает человек, которого спросили: сделай это от его имени, приложение за него не отвечает.',
      check: (_subject: { readonly uuid: string }, _ctx: unknown) => true,
    }),
    /** Сказали ли о нём и из какого приложения — сверяет операция. */
    isSelf: Rule.of({
      name: 'isSelf',
      label: 'Сам человек',
      denyMessage:
        'Своё слово говорит сам человек: сделай это от его имени, приложение за него не говорит.',
      check: (_subject: { readonly uuid: string }, _ctx: unknown) => true,
    }),
  },
});
