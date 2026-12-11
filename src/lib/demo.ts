import type { AnalyticsEvent } from './types';

const DAY = 86400000;
let cached: { day: string; events: AnalyticsEvent[] } | undefined;
function random(seed: number): () => number {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x ^= x + Math.imul(x ^ x >>> 7, 61 | x); return ((x ^ x >>> 14) >>> 0) / 4294967296; };
}
export function getDemoEvents(now = Date.now()): AnalyticsEvent[] {
  const day = new Date(now).toISOString().slice(0, 10);
  if (!cached || cached.day !== day) {
    const today = Date.parse(`${day}T00:00:00Z`);
    const rand = random(20261201);
    const events: AnalyticsEvent[] = [];
    const pages = ['/', '/features', '/pricing', '/docs', '/workspace', '/integrations'];
    const sources = ['', '', 'google.com', 'github.com', 'producthunt.com', 'bing.com', 'newsletter'];
    for (let cohort = 0; cohort < 95; cohort++) {
      const newUsers = Math.floor(42 + cohort * 0.2 + rand() * 12);
      for (let u = 0; u < newUsers; u++) {
        const userId = `demo_${cohort}_${u}`;
        const device = rand() < 0.68 ? 'desktop' : rand() < 0.8 ? 'mobile' : 'tablet';
        const browser = rand() < 0.64 ? 'Chrome' : rand() < 0.7 ? 'Safari' : 'Firefox';
        const country = ['United States', 'China', 'Germany', 'Japan', 'United Kingdom'][Math.floor(rand() * 5)];
        const referrer = sources[Math.floor(rand() * sources.length)];
        for (const offset of [0, 1, 2, 3, 7, 14, 21, 30, 45, 60, 90]) {
          const index = cohort + offset;
          if (index >= 95 || (offset && rand() > Math.max(0.06, 0.28 - offset * 0.005))) continue;
          const time = today - (94 - index) * DAY + Math.floor(rand() * 23 * 3600000);
          const sessionId = `demo_session_${cohort}_${u}_${offset}`;
          let sequence = 0;
          const add = (name: string, path: string, delay: number) => events.push({ id: `${sessionId}_${sequence++}`, userId, sessionId, name,
            timestamp: new Date(time + delay).toISOString(), path, referrer: referrer === 'newsletter' ? 'mail.example.com' : referrer,
            device, browser, country, properties: name === 'purchase' ? { plan: 'pro', value: 29 } : {} });
          const views = rand() < 0.22 ? 1 : 2 + Math.floor(rand() * 3);
          for (let p = 0; p < views; p++) add('page_view', pages[p === 0 ? Math.floor(rand() * 3) : Math.floor(rand() * pages.length)], p * (18000 + Math.floor(rand() * 40000)));
          if (views > 1 && rand() < 0.22) {
            add('sign_up', '/signup', views * 60000);
            if (rand() < 0.25) add('purchase', '/checkout', (views + 1) * 60000);
          }
          if (rand() < 0.22) add('feature_click', '/workspace', (views + 2) * 60000);
        }
      }
    }
    cached = { day, events: events.sort((a, b) => a.timestamp.localeCompare(b.timestamp)) };
  }
  const historical = cached.events.filter(event => Date.parse(event.timestamp) <= now - 30 * 60000);
  const minute = Math.floor(now / 60000) * 60000;
  const realtime: AnalyticsEvent[] = [];
  for (let offset = 0; offset < 30; offset++) {
    const bucket = minute - offset * 60000;
    const rand = random(Math.floor(bucket / 60000) ^ 20261201);
    const count = 2 + Math.floor(rand() * 5);
    for (let slot = 0; slot < count; slot++) {
      const stamp = bucket + Math.floor(rand() * 60000);
      const user = Math.floor(rand() * 60);
      if (stamp > now) continue;
      realtime.push({ id: `demo_rt_${bucket}_${slot}`, userId: `demo_94_${user}`, sessionId: `demo_rt_session_${Math.floor(stamp / 1800000)}_${user}`,
        name: slot === 3 ? 'feature_click' : 'page_view', timestamp: new Date(stamp).toISOString(), path: ['/', '/pricing', '/workspace'][slot % 3],
        referrer: slot % 2 ? 'google.com' : '', device: 'desktop', browser: 'Chrome', country: 'United States', properties: {} });
    }
  }
  return [...historical, ...realtime].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}
