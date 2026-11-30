import {z} from 'zod';

export const toolList = z.array(z.object({ name:z.string(), definition:z.string() }));
export const recordedSchema = z.object({sections:z.record(z.string(),z.string()),tools:toolList.nullable()});
export type Recorded = z.infer<typeof recordedSchema>;
