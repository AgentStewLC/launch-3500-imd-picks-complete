export function supportedStock(id,entry){
 return !!entry&&['Nasdaq','NYSE','NYSE American'].includes(entry.market)&&/^[A-Z]{1,5}(?:\.[AB])?$/.test(id)&&!!entry.name&&entry.name.length<100&&!/warrants?|\brights?\b|when issued|preferred|debenture|acquisition corp|\b(ETF|ETN|fund|units?|notes|trust|depositary)\b/i.test(entry.name)
}
