import * as v from 'valibot';

/** Строка «подпись: значение». */
export const TaskFactVo = v.object({
  label: v.pipe(v.string(), v.description('Подпись: «Срок»')),
  text: v.pipe(v.string(), v.description('Значение: «30 дек.»')),
});
export type TaskFactVo = v.InferOutput<typeof TaskFactVo>;

export const TaskFactsVo = v.pipe(
  v.array(TaskFactVo),
  v.description('Сведения о задаче, по порядку показа'),
);
