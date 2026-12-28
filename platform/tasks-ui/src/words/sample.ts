import type { Task } from './task-words';

// Одна выдуманная задача на все примеры экранов и уведомлений.

export const SAMPLE_IDS = {
  task: '00000000-0000-4000-8000-0000000c0001',
  polis: '00000000-0000-4000-8000-0000000a0001',
  vera: '00000000-0000-4000-8000-0000000e0001',
  ivan: '00000000-0000-4000-8000-0000000e0002',
} as const;

export const SAMPLE_FACTS = [
  { label: 'От кого', text: 'Вера' },
  { label: 'Где', text: 'Бюро · цель «Ремонт»' },
  { label: 'Срок', text: '30 дек.' },
];

export const SAMPLE_TEXT: Task['text'] = 'Позвонить нотариусу';

export const SAMPLE_WORDS = 'Записал на вторник, адрес — в карточке цели.';

/** Карточка вида, как её отдаёт приложение. */
export const SAMPLE_CASE = {
  plug: 'sampleTask',
  key: 'sample.case',
  texts: { title: 'Задача приложения', lines: ['Сведения'] },
  variants: [
    {
      action: 'sampleTask.accept',
      label: 'Первый вариант',
      effect: 'что сделает первый вариант',
    },
  ],
  given: { key: '1', refs: { caseId: '1' }, since: 1_790_000_000_000 },
  take: {},
  data: {},
};
