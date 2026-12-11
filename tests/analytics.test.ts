import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { aggregateAnalytics, calculateRealtime, calculateRetention, orderedFunnel, parseQuery, type AnalyticsQuery } from '../src/lib/analytics';
import { InputError, MAX_BODY_BYTES, readJson, sanitizeBatch, sanitizeEvent } from '../src/lib/collect';
import { EventStore, getStore } from '../src/lib/store';
import { GET as analyticsGET } from '../src/app/api/analytics/route';
import { GET as streamGET } from '../src/app/api/stream/route';
import { POST as collectPOST, OPTIONS as collectOPTIONS } from '../src/app/api/collect/route';
import { GET as dashboardGET, PUT as dashboardPUT } from '../src/app/api/dashboard/route';
import { GET as healthGET } from '../src/app/api/health/route';
import { getDemoEvents } from '../src/lib/demo';
import { adminCookie, assertAdmin, assertCollector, collectHeaders } from '../src/lib/http';
import type { AnalyticsEvent } from '../src/lib/types';
import { Pulse } from '../sdk';

function browserHarness(doNotTrack = '0') {
  const previous = new Map<string, PropertyDescriptor | undefined>();
  const storage = new Map<string, string>();
  const listeners = new Map<string, Set<unknown>>();
  const target = {
    addEventListener(name: string, listener: unknown) { const set = listeners.get(name) ?? new Set(); set.add(listener); listeners.set(name, set); },
    removeEventListener(name: string, listener: unknown) { listeners.get(name)?.delete(listener); },
  };
  const globals: Record<string, unknown> = {
    window: { ...target, doNotTrack }, document: { ...target, referrer: 'https://example.com/private?secret=yes', visibilityState: 'visible' },
    navigator: { doNotTrack, userAgent: 'Chrome/130', sendBeacon: () => false }, location: new URL('http://localhost/playground?private=yes'),
    localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) },
  };
  for (const [key, value] of Object.entries(globals)) { previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { value, configurable: true, writable: true }); }
  return { storage, listeners, restore() { for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); } } };
}

const now = Date.parse('2026-12-01T12:00:00Z');
function event(userId: string, name: string, timestamp: string, sessionId = userId): AnalyticsEvent {
  return { id: `${userId}_${name}_${timestamp.replace(/[^0-9]/g, '')}`, userId, sessionId, name, timestamp,
    path: '/', referrer: '', device: 'desktop', browser: 'Chrome', country: 'Unknown', properties: {} };
}
function query(start = '2026-11-30', end = '2026-12-01'): AnalyticsQuery { return { mode: 'live', start, end, event: 'all', user: '' }; }

test('SDK 保留同一匿名用户贯穿完整漏斗，并剥离路径和来源隐私参数', async () => {
  const harness = browserHarness();
  const originalFetch = globalThis.fetch;
  const received: { events: AnalyticsEvent[] }[] = [];
  globalThis.fetch = async (_url, options) => { received.push(JSON.parse(String(options?.body))); return new Response('{}', { status: 202 }); };
  let pulse: Pulse | undefined;
  try {
    pulse = new Pulse({ autoTrack: false });
    const user = pulse.userId, session = pulse.sessionId;
    pulse.page('/product?email=secret#private'); pulse.track('sign_up'); pulse.track('purchase', { plan: 'pro' });
    assert.equal(await pulse.flush(), true);
    assert.equal(received[0].events.length, 3);
    assert.deepEqual(received[0].events.map(item => item.userId), [user, user, user]);
    assert.deepEqual(received[0].events.map(item => item.sessionId), [session, session, session]);
    assert.equal(received[0].events[0].path, '/product'); assert.equal(received[0].events[0].referrer, 'example.com');
    assert.deepEqual(orderedFunnel(received[0].events).map(step => step.users), [1, 1, 1]);
    pulse.destroy();
    assert.equal([...harness.listeners.values()].reduce((sum, listeners) => sum + listeners.size, 0), 0);
  } finally { pulse?.destroy(); globalThis.fetch = originalFetch; harness.restore(); }
});

test('SDK 网络失败回队列并最多尝试 3 次，重试保持幂等 ID', async () => {
  const harness = browserHarness();
  const originalFetch = globalThis.fetch;
  const ids: string[] = [];
  globalThis.fetch = async (_url, options) => { ids.push(JSON.parse(String(options?.body)).events[0].id); throw new Error('离线测试'); };
  let pulse: Pulse | undefined;
  try {
    pulse = new Pulse({ autoTrack: false }); pulse.track('click');
    assert.equal(await pulse.flush(), false); assert.equal(await pulse.flush(), false); assert.equal(await pulse.flush(), false);
    assert.equal(await pulse.flush(), true);
    assert.equal(ids.length, 3); assert.equal(new Set(ids).size, 1);
  } finally { pulse?.destroy(); globalThis.fetch = originalFetch; harness.restore(); }
});

test('SDK 尊重 Do Not Track，不采集、不写匿名标识', async () => {
  const harness = browserHarness('1');
  const pulse = new Pulse();
  try { pulse.page(); pulse.track('sign_up'); assert.equal(pulse.isEnabled, false); assert.equal(harness.storage.size, 0); assert.equal(await pulse.flush(), true); }
  finally { pulse.destroy(); harness.restore(); }
});

test('漏斗必须为同一用户按页面、注册、购买顺序完成，重复事件不重复计数', () => {
  const events = [event('a', 'purchase', '2026-12-01T01:00:00Z'), event('a', 'page_view', '2026-12-01T02:00:00Z'), event('a', 'sign_up', '2026-12-01T03:00:00Z'),
    event('b', 'page_view', '2026-12-01T01:00:00Z'), event('b', 'page_view', '2026-12-01T01:01:00Z'), event('b', 'sign_up', '2026-12-01T02:00:00Z'), event('b', 'purchase', '2026-12-01T03:00:00Z'),
    event('c', 'sign_up', '2026-12-01T01:00:00Z'), event('c', 'page_view', '2026-12-01T02:00:00Z')];
  const funnel = orderedFunnel(events);
  assert.deepEqual(funnel.map(step => step.users), [3, 2, 1]);
  assert.equal(funnel[2].conversion, 50);
});

test('留存 cohort 用全历史首次出现，Nth 日当天回访才算留存，筛选结束日不截断回访', () => {
  const events = [event('old', 'page_view', '2026-11-01T10:00:00Z'), event('old', 'page_view', '2026-11-29T10:00:00Z'),
    event('a', 'page_view', '2026-11-29T10:00:00Z'), event('a', 'page_view', '2026-11-30T10:00:00Z'),
    event('b', 'page_view', '2026-11-29T10:00:00Z'), event('b', 'page_view', '2026-12-01T10:00:00Z')];
  const result = calculateRetention(events, query('2026-11-29', '2026-11-29'), now);
  assert.equal(result.rows[0].users, 2);
  assert.equal(result.day1, 50);
  assert.equal(result.day7, null);
  assert.equal(result.rows[0].values[0], 100);
  assert.equal(result.rows[0].values[2], null);
});

test('留存聚合按成熟 cohort 用户数加权，最新用户次日留存为 null', () => {
  const events = [event('a', 'page_view', '2026-11-30T01:00:00Z'), event('b', 'page_view', '2026-11-30T01:00:00Z'),
    event('a', 'page_view', '2026-12-01T01:00:00Z'), event('c', 'page_view', '2026-12-01T02:00:00Z')];
  const result = calculateRetention(events, query(), now);
  assert.equal(result.day1, 50);
  assert.equal(result.rows[1].values[1], null);
});

test('统计 UTC 日期、前周期、会话长度及单页面跳出，趋势补零', () => {
  const events = [event('prior', 'page_view', '2026-11-28T08:00:00Z'), event('a', 'page_view', '2026-11-30T23:59:00Z'),
    event('a', 'sign_up', '2026-12-01T00:00:00Z'), event('a', 'purchase', '2026-12-01T00:01:00Z'), event('b', 'page_view', '2026-12-01T01:00:00Z')];
  const result = aggregateAnalytics(events, query(), now);
  assert.equal(result.metrics.pv.value, 2);
  assert.equal(result.metrics.pv.previous, 1);
  assert.equal(result.metrics.pv.change, 100);
  assert.equal(result.metrics.uv.value, 2);
  assert.equal(result.metrics.avgSession.value, 60);
  assert.equal(result.metrics.bounce.value, 100);
  assert.equal(result.metrics.conversion.value, 50);
  assert.deepEqual(result.trend.map(point => point.pv), [1, 1]);
  assert.equal(aggregateAnalytics(events, { ...query(), user: 'a' }, now).metrics.pv.value, 1);
  assert.equal(aggregateAnalytics(events, { ...query(), event: 'purchase' }, now).metrics.events.value, 1);
  const empty = aggregateAnalytics([], query(), now);
  assert.equal(empty.metrics.pv.change, 0);
  assert.equal(empty.trend.length, 2);
});

test('实时指标窗口为过去 5 分钟用户、过去 1 分钟事件以及 30 分钟桶', () => {
  const events = [event('a', 'page_view', '2026-12-01T11:59:30Z'), event('a', 'sign_up', '2026-12-01T11:58:00Z'),
    event('b', 'page_view', '2026-12-01T11:55:00Z'), event('c', 'page_view', '2026-12-01T11:54:59Z'), event('future', 'page_view', '2026-12-01T13:00:00Z')];
  const result = calculateRealtime(events, now);
  assert.equal(result.activeUsers, 2);
  assert.equal(result.eventsLastMinute, 1);
  assert.equal(result.timeline.length, 30);
  assert.equal(result.timeline.reduce((sum, point) => sum + point.events, 0), 4);
});

test('采集补全字段、去除路径参数和来源个人信息，拒绝原型注入及非法时间', () => {
  const result = sanitizeEvent({ userId: 'anon', sessionId: 'session', name: 'page_view', path: '/pricing?email=secret#name', referrer: 'https://example.com/private?q=secret', properties: { plan: 'pro', count: 1 } }, now);
  assert.ok(result.id);
  assert.equal(result.timestamp, new Date(now).toISOString());
  assert.equal(result.path, '/pricing');
  assert.equal(result.referrer, 'example.com');
  assert.equal(Object.getPrototypeOf(result.properties), null);
  for (const patch of [{ name: '__proto__' }, { timestamp: '2026-12-01T12:00:01Z' }, { timestamp: '2026-11-01T12:00:00Z' },
    { properties: JSON.parse('{"__proto__":{"polluted":true}}') }, { properties: { constructor: 'bad' } }, { properties: { nested: { value: 'x' } } }, { path: 'javascript:alert(1)' }]) {
    assert.throws(() => sanitizeEvent({ userId: 'a', sessionId: 's', name: 'click', ...patch }, now), InputError);
  }
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.throws(() => sanitizeBatch({ events: Array.from({ length: 101 }, () => ({})) }, now), InputError);
});

test('请求体流大小限制独立于 Content-Length', async () => {
  const request = new Request('http://localhost/api/collect', { method: 'POST', body: 'x'.repeat(MAX_BODY_BYTES + 1) });
  await assert.rejects(() => readJson(request), (error: unknown) => error instanceof InputError && error.status === 413);
  await assert.rejects(() => readJson(new Request('http://localhost/api/collect', { method: 'POST', body: 'not-json' })), InputError);
});

test('SQLite 磁盘持久化、重复 ID 幂等、仪表盘配置持久化且不污染 live 目录', () => {
  const directory = mkdtempSync(join(tmpdir(), 'pulse-test-'));
  let store: EventStore | undefined;
  try {
    store = new EventStore(directory);
    const sample = event('a', 'page_view', '2026-12-01T01:00:00Z');
    assert.equal(store.insert([sample, sample]), 1);
    assert.equal(store.insert([sample]), 0);
    store.saveDashboard({ widgets: ['funnel', 'trend'] });
    store.close(); store = new EventStore(directory);
    assert.equal(store.all().length, 1);
    assert.deepEqual(store.dashboard(), { widgets: ['funnel', 'trend'] });
    assert.equal(store.health().events, 1);
    assert.equal(store.recent('2026-12-01T00:00:00Z').length, 1);
  } finally { store?.close(); rmSync(directory, { recursive: true, force: true }); }
});

test('演示数据固定种子且所有指标从生成事件计算', () => {
  const events = getDemoEvents(now);
  const second = getDemoEvents(now);
  assert.deepEqual(events.slice(0, 10), second.slice(0, 10));
  const result = aggregateAnalytics(events, { ...query('2026-11-02', '2026-12-01'), mode: 'demo' }, now);
  const views = events.filter(item => item.name === 'page_view' && item.timestamp >= '2026-11-02' && item.timestamp < '2026-12-02');
  assert.equal(result.metrics.pv.value, views.length);
  assert.ok(result.metrics.pv.value > 8000 && result.metrics.pv.value < 18000);
  assert.ok(result.metrics.uv.value > 2000 && result.metrics.uv.value < 5000);
  assert.equal(result.funnel[2].users, orderedFunnel(events.filter(item => item.timestamp >= '2026-11-02' && item.timestamp < '2026-12-02'))[2].users);
});

test('管理员 header 建立 HttpOnly cookie，SSE 同源 cookie 认证，不接受 query 密钥', () => {
  const previous = process.env.ADMIN_API_KEY;
  process.env.ADMIN_API_KEY = 'test-admin-secret';
  try {
    assert.throws(() => assertAdmin(new Request('http://localhost/api/stream?key=test-admin-secret')), InputError);
    const authorized = new Request('http://localhost/api/analytics', { headers: { 'x-admin-key': 'test-admin-secret' } });
    assertAdmin(authorized);
    const cookie = adminCookie(authorized)!;
    assert.ok(cookie.includes('HttpOnly'));
    assertAdmin(new Request('http://localhost/api/stream', { headers: { cookie } }));
    assert.throws(() => assertAdmin(new Request('http://localhost/api/stream', { headers: { cookie, origin: 'http://untrusted.example' } })), InputError);
  } finally { if (previous === undefined) delete process.env.ADMIN_API_KEY; else process.env.ADMIN_API_KEY = previous; }
});

test('采集跨域只允许白名单并使用独立采集密钥', () => {
  const previousOrigins = process.env.ALLOWED_ORIGINS, previousKey = process.env.COLLECT_API_KEY;
  process.env.ALLOWED_ORIGINS = 'https://trusted.example'; process.env.COLLECT_API_KEY = 'collector';
  try {
    const request = new Request('http://localhost/api/collect', { headers: { origin: 'https://trusted.example', 'x-pulse-key': 'collector' } });
    assert.equal(collectHeaders(request).get('Access-Control-Allow-Origin'), 'https://trusted.example');
    assertCollector(request);
    assert.throws(() => collectHeaders(new Request('http://localhost/api/collect', { headers: { origin: 'https://untrusted.example' } })), InputError);
    assert.throws(() => assertCollector(new Request('http://localhost/api/collect')), InputError);
  } finally {
    if (previousOrigins === undefined) delete process.env.ALLOWED_ORIGINS; else process.env.ALLOWED_ORIGINS = previousOrigins;
    if (previousKey === undefined) delete process.env.COLLECT_API_KEY; else process.env.COLLECT_API_KEY = previousKey;
  }
});

test('查询参数拒绝非法日期、范围和模式', () => {
  assert.equal(parseQuery(new URLSearchParams('days=7'), now).start, '2026-11-25');
  for (const value of ['mode=unknown', 'days=14', 'end=invalid', 'end=2026-02-30', 'start=2026-02-30&end=2026-12-01', 'start=2026-12-02&end=2026-12-01']) assert.throws(() => parseQuery(new URLSearchParams(value), now), InputError);
});

test('API 完整采集、幂等、Live 聚合、仪表盘持久化和健康检查，不启动服务器', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'pulse-api-test-'));
  const previous = { DATA_DIR: process.env.DATA_DIR, ADMIN_API_KEY: process.env.ADMIN_API_KEY, COLLECT_API_KEY: process.env.COLLECT_API_KEY };
  process.env.DATA_DIR = directory; delete process.env.ADMIN_API_KEY; delete process.env.COLLECT_API_KEY;
  try {
    const input = { events: [{ id: 'api_event_1', userId: 'api_user', sessionId: 'api_session', name: 'page_view', path: '/test?private=yes' }] };
    const request = () => new Request('http://localhost/api/collect', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) });
    const response = await collectPOST(request());
    assert.equal(response.status, 202);
    assert.deepEqual(await response.json(), { accepted: 1, inserted: 1, duplicates: 0 });
    assert.deepEqual(await (await collectPOST(request())).json(), { accepted: 1, inserted: 0, duplicates: 1 });
    assert.equal(collectOPTIONS(new Request('http://localhost/api/collect', { method: 'OPTIONS' })).status, 204);
    const analytics = await analyticsGET(new Request('http://localhost/api/analytics?mode=live&days=7')).json();
    assert.equal(analytics.mode, 'live'); assert.equal(analytics.metrics.pv.value, 1); assert.equal(analytics.recentEvents[0].path, '/test');
    assert.equal(analyticsGET(new Request('http://localhost/api/analytics?end=invalid')).status, 400);
    const config = { widgets: ['trend', 'funnel'] };
    assert.deepEqual(await (await dashboardPUT(new Request('http://localhost/api/dashboard', { method: 'PUT', body: JSON.stringify(config) }))).json(), config);
    assert.deepEqual(await dashboardGET(new Request('http://localhost/api/dashboard')).json(), config);
    assert.equal((await dashboardPUT(new Request('http://localhost/api/dashboard', { method: 'PUT', body: '{"widgets":["unknown"]}' }))).status, 400);
    assert.equal((await healthGET(new Request('http://localhost/api/health')).json()).status, 'ok');
  } finally {
    getStore().close();
    for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    rmSync(directory, { recursive: true, force: true });
  }
});

test('SSE 使用 snapshot 事件格式，支持取消和 AbortSignal 清理', async () => {
  const previous = process.env.ADMIN_API_KEY;
  delete process.env.ADMIN_API_KEY;
  try {
    const controller = new AbortController();
    const response = streamGET(new Request('http://localhost/api/stream?mode=demo', { signal: controller.signal }));
    assert.equal(response.headers.get('content-type'), 'text/event-stream; charset=utf-8');
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    assert.match(decoder.decode((await reader.read()).value), /retry: 3000/);
    const frame = decoder.decode((await reader.read()).value);
    assert.match(frame, /^event: snapshot\ndata: /);
    const payload = JSON.parse(frame.split('data: ')[1]);
    assert.equal(payload.timeline.length, 30); assert.ok(Array.isArray(payload.recentEvents));
    controller.abort();
    assert.equal((await reader.read()).done, true);
    await reader.cancel();
    assert.equal(streamGET(new Request('http://localhost/api/stream?mode=invalid')).status, 400);
  } finally { if (previous === undefined) delete process.env.ADMIN_API_KEY; else process.env.ADMIN_API_KEY = previous; }
});
