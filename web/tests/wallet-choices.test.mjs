import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './helpers/load-ts.mjs';
const { brandOf, installedWallets, openWalletUrl } = await loadTs('src/walletDiscovery.ts');

const provider = () => ({ request() { throw Error('Discovery must never request an account'); } });
const announce = (name, rdns, p = provider()) => ({ info: { uuid: rdns, name, rdns, icon: '' }, provider: p });

test('discovers distinct EVM wallets without prompting or duplicating announced extensions', () => {
  const phantom = provider(), stargazer = provider();
  const list = [announce('MetaMask', 'io.metamask'), announce('Rabby Wallet', 'io.rabby'), announce('Rainbow', 'me.rainbow'), announce('Phantom', 'app.phantom', phantom)];
  const installed = installedWallets(list, { ethereum: list[0].provider, phantom: { ethereum: phantom }, stargazer: { getProvider(network) { assert.equal(network, 'ethereum'); return stargazer; } } });
  assert.deepEqual(installed.map(brandOf), ['metamask', 'rabby', 'rainbow', 'phantom', 'stargazer']);
  assert.equal(installed[4].provider, stargazer);
});

test('handles Phantom with Solana only, unavailable Stargazer, and legacy multi-injection', () => {
  assert.deepEqual(installedWallets([], { phantom: { solana: provider() }, stargazer: { getProvider() { throw Error('Not ready'); } } }), []);
  const rabby = Object.assign(provider(), { isRabby: true, isMetaMask: true });
  const metamask = Object.assign(provider(), { isMetaMask: true });
  const rows = installedWallets([announce('Rainbow', 'me.rainbow')], { ethereum: { providers: [rabby, metamask] } });
  assert.deepEqual(rows.map(brandOf), ['rainbow', 'rabby', 'metamask']);
});

test('Phantom mobile opens the exact IMD PICKS checkout route', () => {
  const checkout = 'https://imdpicks.com/?lang=fr#/picks';
  const link = new URL(openWalletUrl('phantom', checkout));
  assert.equal(link.origin, 'https://phantom.com');
  assert.equal(decodeURIComponent(link.pathname.slice('/ul/browse/'.length)), checkout);
  assert.equal(link.searchParams.get('ref'), 'https://imdpicks.com');
  assert.equal(openWalletUrl('phantom', 'javascript:void(0)'), undefined);
});
