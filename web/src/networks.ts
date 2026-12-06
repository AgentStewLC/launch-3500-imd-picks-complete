export type Network = "ethereum" | "base" | "robinhood" | "solana";
export type EthOrigin = "base" | "robinhood";
export const networks = {
  ethereum: { name: "Ethereum", id: 1, rpc: "https://ethereum-rpc.publicnode.com", explorer: "https://etherscan.io" },
  base: { name: "Base", id: 8453, rpc: "https://mainnet.base.org", explorer: "https://basescan.org", asset: "nep141:base.omft.near" },
  robinhood: { name: "Robinhood Chain", id: 4663, rpc: "https://rpc.mainnet.chain.robinhood.com", explorer: "https://robinhoodchain.blockscout.com", asset: "nep141:hood.omft.near" },
  solana: { name: "Solana", id: 1151111081099710 }
} as const;
export function ethOrigin(id: number | null): EthOrigin | undefined {
  return id === networks.base.id ? "base" : id === networks.robinhood.id ? "robinhood" : undefined;
}
export const fundingKey = (customer: string, selection: string) => "imd:network-eth:1:" + customer.toLowerCase() + ":" + selection;
