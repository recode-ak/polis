import { BaseEntityFields } from 'dmg-core';
import * as v from 'valibot';
import { ListParsedWorkUcDef } from '../../artifacts/contract';

// Запись — разобранный кусок, каким его отдали «Артефакты»: поля, их смысл и
// метки берутся у соседа, а не описываются второй раз.
const { workId: _, ...parsed } = ListParsedWorkUcDef.output.item.entries;

/** Entity записи работы; номер записи — номер куска. */
export const WorkState = v.strictObject({ ...BaseEntityFields, ...parsed });

export type WorkState = v.InferOutput<typeof WorkState>;
