import {creation} from './shop-build.mjs'
export const SHOP='0x174C3d1763AD60aA4e3aA4493Eb96C256CA61113'
export const factory='0x4e59b44847b379578588920cA78FbF26c0B4956C'
export const proxyCode='0x7f'+'ff'.repeat(31)+'e03601600081602082378035828234f58015156039578182fd5b8082525050506014600cf3'
const salt='0x55e71fe2fa12becd56dda04acb1b7ccc53f18af2c173b646a551c4e6fabdcbc3'
export const deploy={to:factory,data:salt+creation.slice(2),value:'0x0',chainId:'0x1'}
