import { test } from 'node:test';
import assert from 'node:assert/strict';
import { captureAttribution, classifyTouch, createTouch, resolveAttribution, ATTRIBUTION_STORAGE_KEY, ATTRIBUTION_TTL } from '../site/attribution.js';
const origin = 'https://www.naveramayfieldvillage.com';
const now = Date.parse('2026-10-28T20:00:00Z');
const classify = (query = '', ref = '') => classifyTouch(createTouch(origin + '/' + query, ref, now));
const memoryStorage = () => { const data = new Map(); return { getItem: k => data.get(k) || null, setItem: (k, v) => data.set(k, v) }; };

test('distinguishes tagged paid platforms from organic search, social ambiguity and referral', () => {
  const cases = [
    ['?utm_source=google&utm_medium=paid_search', '', 'Google Search Ads', 'Paid Search'],
    ['?utm_source=google&utm_medium=cpc', '', 'Google Ads', 'Paid (network unknown)'],
    ['?gclid=test', 'https://www.google.com/', 'Google Ads', 'Paid (network unknown)'],
    ['?wbraid=test', '', 'Google Ads', 'Paid (network unknown)'],
    ['?dclid=test', '', 'Google Display Ads', 'Display'],
    ['?msclkid=test', '', 'Microsoft Ads', 'Paid (network unknown)'],
    ['?utm_source=facebook&utm_medium=paid_social', '', 'Facebook Ads', 'Paid Social'],
    ['?utm_source=ig&utm_medium=paid-social', '', 'Instagram Ads', 'Paid Social'],
    ['?utm_source=pinterest&utm_medium=paid', '', 'Pinterest Ads', 'Paid Social'],
    ['?utm_source=pinterest&utm_medium=organic_social', '', 'Pinterest Organic', 'Organic Social'],
    ['', 'https://www.google.ca/search?q=home', 'Google Organic', 'Organic Search'],
    ['', 'https://www.bing.com/', 'Bing Organic', 'Organic Search'],
    ['', 'https://l.facebook.com/', 'Facebook (unclassified)', 'Social (paid/organic unknown)'],
    ['?fbclid=test', '', 'Facebook (unclassified)', 'Social (paid/organic unknown)'],
    ['', 'https://www.pinterest.com/', 'Pinterest (unclassified)', 'Social (paid/organic unknown)'],
    ['', 'https://example.com/blog', 'example.com', 'Referral'],
    ['', 'https://google.com.attacker.example/', 'google.com.attacker.example', 'Referral'],
    ['', origin + '/lpppc', 'Direct / Unknown', 'Direct / Unknown'],
    ['', '', 'Direct / Unknown', 'Direct / Unknown'],
  ];
  for (const [q, ref, source, channel] of cases) {
    const actual = classify(q, ref);
    assert.equal(actual.source, source, `${q} ${ref}`); assert.equal(actual.channel, channel);
  }
});

test('retains first and latest meaningful source through navigation and direct returns', () => {
  const storage = memoryStorage();
  const first = captureAttribution({ pageUrl: origin + '/?utm_source=facebook&utm_medium=paid_social&utm_campaign=launch&utm_content=video1', referrer: 'https://facebook.com/?private=secret', storage, now });
  const internal = captureAttribution({ pageUrl: origin + '/lpppc/', referrer: origin, storage, now: now + 1000 });
  assert.deepEqual(internal, first);
  const second = captureAttribution({ pageUrl: origin + '/?utm_source=pinterest&utm_medium=paid_social&utm_campaign=retarget', storage, now: now + 2000 });
  assert.equal(classifyTouch(second.firstTouch).source, 'Facebook Ads');
  assert.equal(classifyTouch(second.lastTouch).source, 'Pinterest Ads');
  const direct = captureAttribution({ pageUrl: origin + '/', storage, now: now + 3000 });
  assert.deepEqual(direct, second);
  assert.equal(first.firstTouch.referrer, 'https://facebook.com');
  assert.ok(!storage.getItem(ATTRIBUTION_STORAGE_KEY).includes('private'));
});

test('expires stale touches and retains a more recent campaign when first touch expires', () => {
  const storage = memoryStorage();
  captureAttribution({ pageUrl: origin + '/?utm_source=facebook&utm_medium=paid_social', storage, now });
  captureAttribution({ pageUrl: origin + '/?utm_source=pinterest&utm_medium=paid_social', storage, now: now + ATTRIBUTION_TTL - 1000 });
  const recent = captureAttribution({ pageUrl: origin + '/', storage, now: now + ATTRIBUTION_TTL + 1000 });
  assert.equal(classifyTouch(recent.firstTouch).source, 'Pinterest Ads');
  const expired = captureAttribution({ pageUrl: origin + '/', storage, now: now + 2 * ATTRIBUTION_TTL + 1000 });
  assert.equal(classifyTouch(expired.lastTouch).source, 'Direct / Unknown');
});

test('works with blocked/corrupt storage and stores no raw click IDs or URL queries', () => {
  for (const storage of [undefined, { getItem: () => { throw Error('blocked'); }, setItem: () => { throw Error('blocked'); } }, { getItem: () => '{bad', setItem: () => {} }]) {
    const result = captureAttribution({ pageUrl: origin + '/?gclid=private-click&email=private-email', storage, now });
    assert.equal(classifyTouch(result.lastTouch).source, 'Google Ads');
    assert.ok(!JSON.stringify(result).includes('private-'));
  }
});

test('server derives source, rejects external landings, strips query PII and ignores invented labels', () => {
  const input = { firstTouch: { landingPage: 'https://attacker.example/', capturedAt: new Date(now).toISOString() }, lastTouch: { ...createTouch(origin + '/', '', now), utm_source: 'facebook', utm_medium: 'paid_social', source: 'Invented', referrer: 'https://facebook.com/path?email=secret' } };
  const result = resolveAttribution(input, origin + '/', '', new Set([origin]), now);
  assert.equal(classifyTouch(result.lastTouch).source, 'Facebook Ads');
  assert.equal(result.firstTouch.landingPage, origin + '/');
  assert.equal(result.lastTouch.referrer, 'https://facebook.com');
  assert.ok(!JSON.stringify(result).includes('Invented'));
  assert.equal(resolveAttribution(input, 'https://attacker.example/', '', new Set([origin]), now), null);
});
