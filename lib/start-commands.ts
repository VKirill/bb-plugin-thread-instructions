import {z} from 'zod';

export const commandList=z.array(z.object({name:z.string(),description:z.string().nullish()}));
const announced=z.object({kind:z.literal('bb/provider-commands'),payload:z.object({commands:commandList})});
/** A launch announcement is provider metadata, not model input or a tool declaration. */
export function firstCommands(rows:readonly {type:string;data:unknown}[]){
  for(const row of rows){
    if(row.type!=='thread/extensionState/updated')break;
    const result=announced.safeParse(row.data);if(result.success)return result.data.payload.commands;
  }
  return null;
}
