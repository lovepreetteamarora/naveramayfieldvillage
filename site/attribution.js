// Shared by the browser and server; labels are derived from signals, never
// accepted directly from a submitted "source" label. No form/contact data stored.
export const ATTRIBUTION_STORAGE_KEY = 'team_arora_attribution_v1';
export const ATTRIBUTION_TTL = 30 * 24 * 60 * 60 * 1000;
const utmKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
const clean = (v, max = 200) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const hostMatches = (host, domain) => host === domain || host.endsWith(`.${domain}`);
const sameSite = (a, b) => a.replace(/^www\./, '') === b.replace(/^www\./, '');
const searchHost = host => {
  if (/^(?:[a-z0-9-]+\.)*google\.(?:com|ca|co\.uk|com\.au|co\.in|[a-z]{2})$/.test(host)) return 'Google';
  for (const [domain, name] of [['bing.com', 'Bing'], ['search.yahoo.com', 'Yahoo'], ['duckduckgo.com', 'DuckDuckGo'], ['ecosia.org', 'Ecosia']]) if (hostMatches(host, domain)) return name;
  return '';
};
const socialHost = host => {
  for (const [domain, name] of [['facebook.com', 'Facebook'], ['fb.com', 'Facebook'], ['instagram.com', 'Instagram'], ['pinterest.com', 'Pinterest'], ['pinterest.ca', 'Pinterest'], ['pin.it', 'Pinterest'], ['linkedin.com', 'LinkedIn'], ['t.co', 'X'], ['twitter.com', 'X'], ['x.com', 'X'], ['tiktok.com', 'TikTok'], ['youtube.com', 'YouTube']]) if (hostMatches(host, domain)) return name;
  return '';
};

function httpUrl(value) {
  try { const u = new URL(clean(value, 2000)); return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password ? u : null; } catch { return null; }
}

export function createTouch(pageUrl, referrer = '', now = Date.now()) {
  const page = httpUrl(pageUrl);
  if (!page) return null;
  const ref = httpUrl(referrer);
  const touch = { landingPage: page.origin + page.pathname, referrer: ref && !sameSite(ref.hostname, page.hostname) ? ref.origin : '', capturedAt: new Date(now).toISOString() };
  for (const key of utmKeys) touch[key] = clean(page.searchParams.get(key));
  // Keep signal presence only, not raw advertising click identifiers.
  touch.googleClick = ['gclid', 'gbraid', 'wbraid'].some(k => !!page.searchParams.get(k));
  touch.googleDisplayClick = !!page.searchParams.get('dclid');
  touch.bingClick = !!page.searchParams.get('msclkid');
  touch.facebookClick = !!page.searchParams.get('fbclid');
  touch.pinterestClick = !!page.searchParams.get('epik');
  return touch;
}

export function classifyTouch(touch) {
  const t = touch || {};
  const source = clean(t.utm_source).toLowerCase();
  const medium = clean(t.utm_medium).toLowerCase().replace(/[-\s]+/g, '_');
  const host = httpUrl(t.referrer)?.hostname || '';
  const search = ['google', 'bing', 'yahoo', 'duckduckgo', 'ecosia'].includes(source) ? ({ google: 'Google', bing: 'Bing', yahoo: 'Yahoo', duckduckgo: 'DuckDuckGo', ecosia: 'Ecosia' })[source] : '';
  const social = ({ facebook: 'Facebook', fb: 'Facebook', instagram: 'Instagram', ig: 'Instagram', pinterest: 'Pinterest', linkedin: 'LinkedIn', tiktok: 'TikTok', youtube: 'YouTube', twitter: 'X', x: 'X', meta: 'Meta' })[source] || '';
  const paid = /^(cpc|ppc|paid|paid_social|paidsocial|paid_search|paidsearch|display|cpm|paid_video|paid_shopping)$/.test(medium);
  const evidence = source || medium ? 'UTM parameters' : t.googleClick || t.googleDisplayClick || t.bingClick ? 'Ad click signal' : host ? 'Referrer' : t.facebookClick || t.pinterestClick ? 'Social click signal' : 'No source signal';
  const result = (source, channel) => ({ source, channel, evidence });
  // A Google click ID establishes Google Ads, not Search versus Display/PMax.
  if (t.googleDisplayClick && !source) return result('Google Display Ads', 'Display');
  if (t.googleClick && (!source || source === 'google') && !paid) return result('Google Ads', 'Paid (network unknown)');
  if (t.bingClick && !source) return result('Microsoft Ads', 'Paid (network unknown)');
  if (paid) {
    if (social) return result(`${social} Ads`, medium === 'paid_video' ? 'Paid Video' : 'Paid Social');
    if (medium === 'display' || medium === 'cpm') return result(`${search || source || 'Unknown'} Display Ads`, 'Display');
    if (medium === 'paid_search' || medium === 'paidsearch') return result(`${search || source || 'Unknown'} Search Ads`, 'Paid Search');
    if (medium === 'paid_shopping') return result(`${search || source || 'Unknown'} Shopping Ads`, 'Paid Shopping');
    return result(`${search || source || 'Unknown'} Ads`, 'Paid (network unknown)');
  }
  if (medium === 'email') return result(source || 'Email', 'Email');
  if (medium === 'sms') return result(source || 'SMS', 'SMS');
  if (medium === 'organic' && social) return result(`${social} Organic`, 'Organic Social');
  if (medium === 'organic' || medium === 'organic_search') return result(`${search || source || 'Unknown'} Organic`, 'Organic Search');
  if (social && ['organic_social', 'social', 'social_media'].includes(medium)) return result(`${social} Organic`, 'Organic Social');
  if (social) return result(`${social} (unclassified)`, 'Social (paid/organic unknown)');
  if (source) return result(source, medium === 'referral' ? 'Referral' : 'Unclassified');
  if (t.facebookClick) return result('Facebook (unclassified)', 'Social (paid/organic unknown)');
  if (t.pinterestClick) return result('Pinterest (unclassified)', 'Social (paid/organic unknown)');
  if (socialHost(host)) return result(`${socialHost(host)} (unclassified)`, 'Social (paid/organic unknown)');
  if (searchHost(host)) return result(`${searchHost(host)} Organic`, 'Organic Search');
  if (host) return result(host, 'Referral');
  return result('Direct / Unknown', 'Direct / Unknown');
}

function validTouch(touch, allowedOrigins, now) {
  if (!touch || typeof touch !== 'object') return null;
  const landing = httpUrl(touch.landingPage);
  const time = Date.parse(touch.capturedAt);
  if (!landing || !allowedOrigins.has(landing.origin) || !Number.isFinite(time) || time > now + 60000 || now - time > ATTRIBUTION_TTL) return null;
  const normalized = createTouch(landing.href, touch.referrer, time);
  for (const key of utmKeys) normalized[key] = clean(touch[key]);
  for (const key of ['googleClick', 'googleDisplayClick', 'bingClick', 'facebookClick', 'pinterestClick']) normalized[key] = touch[key] === true;
  return normalized;
}

export function resolveAttribution(input, pageUrl, referrer = '', allowedOrigins, now = Date.now()) {
  const page = httpUrl(pageUrl);
  if (!page || !allowedOrigins.has(page.origin)) return null;
  const fallback = createTouch(page.href, referrer, now);
  const lastTouch = validTouch(input?.lastTouch, allowedOrigins, now) || fallback;
  const firstTouch = validTouch(input?.firstTouch, allowedOrigins, now) || lastTouch;
  if (Date.parse(firstTouch.capturedAt) > Date.parse(lastTouch.capturedAt)) return { firstTouch: lastTouch, lastTouch };
  return { firstTouch, lastTouch };
}

export function captureAttribution({ pageUrl, referrer = '', storage, now = Date.now() }) {
  const current = createTouch(pageUrl, referrer, now);
  if (!current) return null;
  const origins = new Set([new URL(pageUrl).origin]);
  let stored;
  try { stored = JSON.parse(storage?.getItem(ATTRIBUTION_STORAGE_KEY) || 'null'); } catch {}
  const previousLast = validTouch(stored?.lastTouch, origins, now);
  const previousFirst = validTouch(stored?.firstTouch, origins, now) || previousLast;
  const meaningful = classifyTouch(current).channel !== 'Direct / Unknown';
  const result = previousLast ? { firstTouch: previousFirst, lastTouch: meaningful ? current : previousLast } : { firstTouch: current, lastTouch: current };
  try { storage?.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(result)); } catch {}
  return result;
}
