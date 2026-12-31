import {deploy,factory,proxyCode,SHOP} from '../web/public/play/web/js/deterministic.mjs'
import {creation} from '../web/public/play/web/js/shop-build.mjs'
import {unlocked} from '../web/public/play/web/js/wardrobe.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import ganache from 'ganache'
import {compile} from './compile.mjs'
import {IMD,DEV,SINK,PRICE,inventory,verifyCode} from '../web/public/play/web/js/skin-wallet.mjs'
import {encodeFunctionData} from 'viem'
const mock=`pragma solidity 0.8.28;
contract TestToken {
 mapping(address=>uint) public balanceOf;
 mapping(address=>mapping(address=>uint)) public allowance;
 bool public fail;
 function seed(bool f) external { balanceOf[msg.sender]=40 ether; fail=f; }
 function approve(address s,uint v) external returns(bool){ allowance[msg.sender][s]=v;return true; }
 function transferFrom(address a,address b,uint v) external returns(bool){
  if(fail && b!=address(0xdead))return false;
  allowance[a][msg.sender]-=v;balanceOf[a]-=v;balanceOf[b]+=v;return true;
 }
}`
test('ephemeral EVM only: atomic 50/50, rollback, wallet checks, ownership and duplicate protection',async t=>{
 const g=ganache.provider({chain:{chainId:1,hardfork:'shanghai'},logging:{quiet:true}})
 t.after(()=>g.disconnect())
 const rpc=(method,...params)=>g.request({method,params})
 const [buyer,other]=await rpc('eth_accounts')
 const contracts=compile({'TestToken.sol':{content:mock}})
 const token=contracts['TestToken.sol'].TestToken,shop=contracts['CasualSkins.sol'].CasualSkins
 const receipt=hash=>rpc('eth_getTransactionReceipt',hash)
 const tx=async data=>receipt(await rpc('eth_sendTransaction',{gas:'0x1e8480',from:buyer,...data}))
 assert.equal(creation,'0x'+shop.evm.bytecode.object)
 await rpc('evm_setAccountCode',factory,proxyCode)
 assert.equal((await rpc('eth_call',{from:buyer,...deploy},'latest')).toLowerCase(),SHOP.toLowerCase())
 assert.equal((await tx(deploy)).status,'0x1')
 const address=SHOP
 verifyCode(await rpc('eth_getCode',address,'latest'))
 assert.equal((await tx(deploy)).status,'0x0')
 await rpc('evm_setAccountCode',IMD,'0x'+token.evm.deployedBytecode.object)
 const encode=(fn,...args)=>encodeFunctionData({abi:token.abi,functionName:fn,args})
 const balance=async a=>BigInt(await rpc('eth_call',{to:IMD,data:encode('balanceOf',a)},'latest'))
 assert.equal(PRICE,2000000000000000000n)
 const shopUI=inventory(g,address)
 assert.throws(()=>inventory(g))
 assert.throws(()=>verifyCode('0x1234'))
 await assert.rejects(shopUI.load(other))
 await assert.rejects(inventory(g,IMD).load(buyer))
 await tx({to:IMD,data:encode('seed',true)})
 await assert.rejects(shopUI.send(buyer,1,'buy'))
 assert.equal((await receipt(await shopUI.send(buyer,1,'approve'))).status,'0x1')
 const buy=(await shopUI.prepare(buyer,1)).tx
 assert.equal((await tx(buy)).status,'0x0')
 assert.equal(await balance(SINK),0n)
 assert.equal(await shopUI.load(buyer),0n)
 await tx({to:IMD,data:encode('seed',false)})
 for(const id of [0,21]){
  await assert.rejects(shopUI.prepare(buyer,id))
  assert.equal((await tx({to:address,data:encodeFunctionData({abi:shop.abi,functionName:'buy',args:[id]})})).status,'0x0')
 }
 for(let id=1;id<=20;id++){
  if(id>1)await shopUI.send(buyer,id,'approve')
  const hash=await shopUI.send(buyer,id,'buy')
  assert.equal((await receipt(hash)).status,'0x1')
  assert.equal(await balance(SINK),BigInt(id)*PRICE/2n)
  assert.equal(BigInt(await rpc("eth_call",{to:address,data:encodeFunctionData({abi:shop.abi,functionName:"totalBurned"})},"latest")),BigInt(id)*10n**18n)
  assert.equal(await balance(DEV),BigInt(id)*PRICE/2n)
  assert.equal(await shopUI.load(buyer),(1n<<BigInt(id+1))-2n)
  await assert.rejects(shopUI.prepare(buyer,id))
 }
 assert.equal((await tx(buy)).status,'0x0')
 await rpc('evm_increaseTime',315360000)
 await rpc('evm_mine')
 assert.equal(unlocked(await inventory(g,address).load(buyer)),20)
 assert.equal(unlocked(1n|(1n<<21n)),0)
 assert.equal(BigInt(await rpc('eth_call',{to:address,data:encodeFunctionData({abi:shop.abi,functionName:'owned',args:[other]})},'latest')),0n)
 assert.equal(await balance(buyer),0n)
 assert.equal(await balance(address),0n)
})
