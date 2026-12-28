import * as v from 'valibot';

/** Строка «подпись: значение». */
export const FactVo = v.object({
  label: v.pipe(v.string(), v.description('Подпись: «Срок»')),
  text: v.pipe(v.string(), v.description('Значение: «30 дек.»')),
});
export type FactVo = v.InferOutput<typeof FactVo>;

export const FactsVo = v.pipe(
  v.array(FactVo),
  v.description('Сведения о задаче, по порядку показа'),
);
