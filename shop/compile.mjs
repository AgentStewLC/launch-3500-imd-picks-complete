import solc from 'solc'
import {readFileSync} from 'node:fs'
export function compile(extra={}){
 if(!solc.version().startsWith('0.8.28+commit.7893614a'))throw Error(solc.version())
 const input={language:'Solidity',sources:{'CasualSkins.sol':{content:readFileSync(new URL('./CasualSkins.sol',import.meta.url),'utf8')},...extra},settings:{optimizer:{enabled:true,runs:200},evmVersion:'shanghai',metadata:{bytecodeHash:'none'},outputSelection:{'*':{'*':['abi','evm.bytecode.object','evm.deployedBytecode.object']}}}}
 const result=JSON.parse(solc.compile(JSON.stringify(input)))
 for(const e of result.errors||[])if(e.severity==='error')throw Error(e.formattedMessage)
 return result.contracts
}
