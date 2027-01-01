import type {ResearchRequestData} from './feed'
export const CUES: Record<string,string>
export function expandP3(text:string):string
export function p3Parts(events:Array<{path:string,key:string,competition:string,label:string,start:string,cat:string,variant:string,research?:ResearchRequestData,card?:boolean}>,metadata:string[]):Array<{objective:string,stats:string,markets:string,reviewer:string}>
