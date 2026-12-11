import type { AnalyticsEvent, AnalyticsResponse, DataMode, FunnelStep, Metric, RankedItem, RetentionRow } from './types';
import { InputError } from './collect';
import { getDemoEvents } from './demo';
import { getStore } from './store';

const DAY = 86400000;
export interface AnalyticsQuery { mode: DataMode; start: string; end: string; event: string; user: string; }
const dateKey = (time: number | string) => new Date(time).toISOString().slice(0, 10);
export function parseQuery(params: URLSearchParams, now = Date.now()): AnalyticsQuery {
  const mode = params.get('mode') ?? 'demo';
  if (mode !== 'demo' && mode !== 'live') throw new InputError('mode 必须为 demo 或 live');
  const days = Number(params.get('days') ?? 30);
  if (![7, 30, 90].includes(days)) throw new InputError('days 必须为 7、30 或 90');
  const end = params.get('end') ?? dateKey(now);
  const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && dateKey(Date.parse(value)) === value;
  if (!validDate(end)) throw new InputError('日期必须为有效 YYYY-MM-DD');
  const start = params.get('start') ?? dateKey(Date.parse(`${end}T00:00:00Z`) - (days - 1) * DAY);
  if (!validDate(start)) throw new InputError('日期必须为有效 YYYY-MM-DD');
  if (start > end || (Date.parse(end) - Date.parse(start)) / DAY > 365) throw new InputError('日期范围必须按顺序且不超过 366 天');
  const event = params.get('event') ?? 'all';
  if (event !== 'all' && !/^[a-zA-Z][a-zA-Z0-9_:.\-]{0,63}$/.test(event)) throw new InputError('event 格式不正确');
  const user = params.get('user') ?? '';
  if (user.length > 128) throw new InputError('user 不能超过 128 字符');
  return { mode, start, end, event, user };
}
export function orderedFunnel(events: AnalyticsEvent[]): FunnelStep[] {
  const stages = ['page_view', 'sign_up', 'purchase'];
  const positions = new Map<string, number>();
  const counts = [0, 0, 0];
  const sorted = [...events].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  for (const event of sorted) {
    const position = positions.get(event.userId) ?? 0;
    if (position < 3 && event.name === stages[position]) { counts[position]++; positions.set(event.userId, position + 1); }
  }
  return stages.map((name, index) => ({ name, label: ['访问页面', '完成注册', '完成购买'][index], users: counts[index], conversion: index === 0 ? (counts[0] ? 100 : 0) : counts[index - 1] ? counts[index] / counts[index - 1] * 100 : 0 }));
}
export function calculateRetention(allEvents: AnalyticsEvent[], query: AnalyticsQuery, now = Date.now()): AnalyticsResponse['retention'] {
  const columns = [0, 1, 3, 7, 14, 30];
  const first = new Map<string, string>();
  const active = new Map<string, Set<string>>();
  for (const event of allEvents) {
    if (Date.parse(event.timestamp) > now || (query.user && !event.userId.includes(query.user))) continue;
    const day = dateKey(event.timestamp);
    if (!first.has(event.userId) || day < first.get(event.userId)!) first.set(event.userId, day);
    if (query.event === 'all' || event.name === query.event) {
      if (!active.has(day)) active.set(day, new Set());
      active.get(day)!.add(event.userId);
    }
  }
  const cohorts = new Map<string, string[]>();
  for (const [user, day] of first) if (day >= query.start && day <= query.end) {
    if (!cohorts.has(day)) cohorts.set(day, []);
    cohorts.get(day)!.push(user);
  }
  const today = dateKey(now);
  const value = (day: string, users: string[], offset: number): number | null => {
    const target = dateKey(Date.parse(day) + offset * DAY);
    if (target > today) return null;
    return users.filter(user => active.get(target)?.has(user)).length / users.length * 100;
  };
  const allRows: RetentionRow[] = [...cohorts].sort(([a], [b]) => a.localeCompare(b)).map(([date, users]) => ({ date, users: users.length, values: columns.map(offset => value(date, users, offset)) }));
  const average = (offset: number): number | null => {
    let retained = 0, total = 0;
    for (const [day, users] of cohorts) {
      const percent = value(day, users, offset);
      if (percent !== null) { total += users.length; retained += percent / 100 * users.length; }
    }
    return total ? retained / total * 100 : null;
  };
  return { columns, rows: allRows.slice(-10), day1: average(1), day7: average(7), day30: average(30) };
}
export function calculateRealtime(events: AnalyticsEvent[], now = Date.now()): AnalyticsResponse['realtime'] {
  const eligible = events.filter(event => Date.parse(event.timestamp) <= now);
  const activeUsers = new Set(eligible.filter(event => Date.parse(event.timestamp) >= now - 5 * 60000).map(event => event.userId)).size;
  const eventsLastMinute = eligible.filter(event => Date.parse(event.timestamp) > now - 60000).length;
  const buckets = new Map<number, number>();
  for (const event of eligible) {
    const stamp = Date.parse(event.timestamp);
    if (stamp >= Math.floor(now / 60000) * 60000 - 29 * 60000) {
      const minute = Math.floor(stamp / 60000) * 60000;
      buckets.set(minute, (buckets.get(minute) ?? 0) + 1);
    }
  }
  return { activeUsers, eventsLastMinute, timeline: Array.from({ length: 30 }, (_, i) => {
    const stamp = Math.floor(now / 60000) * 60000 - (29 - i) * 60000;
    return { time: new Date(stamp).toISOString(), events: buckets.get(stamp) ?? 0 };
  }) };
}
function summarize(events: AnalyticsEvent[]) {
  const views = events.filter(event => event.name === 'page_view');
  const sessions = new Map<string, { min: number; max: number; views: number }>();
  for (const event of events) {
    const key = `${event.userId}\u0000${event.sessionId}`;
    const time = Date.parse(event.timestamp);
    const session = sessions.get(key) ?? { min: time, max: time, views: 0 };
    session.min = Math.min(session.min, time); session.max = Math.max(session.max, time); session.views += Number(event.name === 'page_view');
    sessions.set(key, session);
  }
  const viewSessions = [...sessions.values()].filter(session => session.views > 0);
  const funnel = orderedFunnel(events);
  return { pv: views.length, uv: new Set(events.map(event => event.userId)).size, events: events.length,
    conversion: funnel[0].users ? funnel[2].users / funnel[0].users * 100 : 0,
    avgSession: sessions.size ? [...sessions.values()].reduce((sum, session) => sum + (session.max - session.min) / 1000, 0) / sessions.size : 0,
    bounce: viewSessions.length ? viewSessions.filter(session => session.views === 1).length / viewSessions.length * 100 : 0 };
}
function rank(events: AnalyticsEvent[], key: (event: AnalyticsEvent) => string, uniqueUsers = false): RankedItem[] {
  const buckets = new Map<string, Set<string> | number>();
  for (const event of events) {
    const name = key(event);
    if (uniqueUsers) {
      const users = (buckets.get(name) as Set<string> | undefined) ?? new Set<string>(); users.add(event.userId); buckets.set(name, users);
    } else buckets.set(name, (buckets.get(name) as number | undefined ?? 0) + 1);
  }
  return [...buckets].map(([name, value]) => ({ name, value: typeof value === 'number' ? value : value.size })).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name)).slice(0, 15);
}
export function aggregateAnalytics(allEvents: AnalyticsEvent[], query: AnalyticsQuery, now = Date.now()): AnalyticsResponse {
  const start = Date.parse(`${query.start}T00:00:00Z`);
  const end = Date.parse(`${query.end}T00:00:00Z`) + DAY;
  const duration = end - start;
  const filtered = allEvents.filter(event => Date.parse(event.timestamp) <= now && (query.event === 'all' || event.name === query.event) && (!query.user || event.userId.includes(query.user)));
  const current = filtered.filter(event => Date.parse(event.timestamp) >= start && Date.parse(event.timestamp) < end);
  const previous = filtered.filter(event => Date.parse(event.timestamp) >= start - duration && Date.parse(event.timestamp) < start);
  const currentStats = summarize(current), previousStats = summarize(previous);
  const metric = (key: keyof typeof currentStats): Metric => ({ value: currentStats[key], previous: previousStats[key], change: previousStats[key] ? (currentStats[key] - previousStats[key]) / previousStats[key] * 100 : currentStats[key] ? 100 : 0 });
  const byDay = new Map<string, AnalyticsEvent[]>();
  for (const event of current) { const day = dateKey(event.timestamp); const bucket = byDay.get(day) ?? []; bucket.push(event); byDay.set(day, bucket); }
  const summaries = new Map<string, AnalyticsResponse['users'][number]>();
  const globalFirst = new Map<string, string>();
  for (const event of allEvents) if (!globalFirst.has(event.userId) || event.timestamp < globalFirst.get(event.userId)!) globalFirst.set(event.userId, event.timestamp);
  for (const event of [...current].sort((a, b) => a.timestamp.localeCompare(b.timestamp))) {
    const user = summaries.get(event.userId) ?? { userId: event.userId, firstSeen: globalFirst.get(event.userId)!, lastSeen: event.timestamp, events: 0, device: event.device, country: event.country };
    user.events++; user.lastSeen = event.timestamp; user.device = event.device; user.country = event.country; summaries.set(event.userId, user);
  }
  const views = current.filter(event => event.name === 'page_view');
  return { mode: query.mode, generatedAt: new Date(now).toISOString(), range: { start: query.start, end: query.end },
    metrics: { pv: metric('pv'), uv: metric('uv'), events: metric('events'), conversion: metric('conversion'), avgSession: metric('avgSession'), bounce: metric('bounce') },
    trend: Array.from({ length: duration / DAY }, (_, index) => {
      const date = dateKey(start + index * DAY), bucket = byDay.get(date) ?? [];
      return { date, pv: bucket.filter(event => event.name === 'page_view').length, uv: new Set(bucket.map(event => event.userId)).size, events: bucket.length };
    }), sources: rank(views, event => event.referrer || 'Direct'), devices: rank(current, event => event.device, true),
    browsers: rank(views, event => event.browser), pages: rank(views, event => event.path), eventNames: rank(current, event => event.name),
    funnel: orderedFunnel(current), retention: calculateRetention(allEvents, query, now),
    recentEvents: [...current].sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 100),
    users: [...summaries.values()].sort((a, b) => b.lastSeen.localeCompare(a.lastSeen)).slice(0, 100), realtime: calculateRealtime(filtered, now) };
}
let demoCache: { key: string; result: AnalyticsResponse } | undefined;
export function getAnalytics(query: AnalyticsQuery): AnalyticsResponse {
  const now = Date.now();
  if (query.mode === 'live') return aggregateAnalytics(getStore().all(), query, now);
  const key = `${JSON.stringify(query)}:${Math.floor(now / 30000)}`;
  if (demoCache?.key === key) return demoCache.result;
  const result = aggregateAnalytics(getDemoEvents(now), query, now);
  demoCache = { key, result };
  return result;
}
export function getSnapshot(mode: DataMode) {
  const now = Date.now();
  const events = mode === 'demo' ? getDemoEvents(now) : getStore().recent(new Date(now - 30 * 60000).toISOString());
  return { ...calculateRealtime(events, now), recentEvents: [...events].filter(event => Date.parse(event.timestamp) <= now).sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 20) };
}
