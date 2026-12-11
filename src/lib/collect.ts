import { randomUUID } from 'node:crypto';
import type { AnalyticsEvent } from './types';

export const MAX_BODY_BYTES = 256 * 1024;
const RESERVED = new Set(['__proto__', 'prototype', 'constructor']);
export class InputError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function shortString(value: unknown, field: string, max: number, required = false): string {
  if (value === undefined && !required) return '';
  if (typeof value !== 'string' || value.length > max || (required && !value.trim()) || /[\u0000-\u001f]/.test(value)) throw new InputError(`${field} 格式不正确`);
  return value;
}
function primitive(value: unknown): boolean {
  return value === null || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)) || (typeof value === 'string' && value.length <= 500);
}
export function sanitizeEvent(input: unknown, now = Date.now()): AnalyticsEvent {
  if (!object(input)) throw new InputError('事件必须为对象');
  const userId = shortString(input.userId, 'userId', 128, true);
  const sessionId = shortString(input.sessionId, 'sessionId', 128, true);
  const name = shortString(input.name, 'name', 64, true);
  if (!/^[a-zA-Z][a-zA-Z0-9_:.\-]{0,63}$/.test(name)) throw new InputError('事件名称仅允许字母开头的字母、数字、下划线、冒号、点和短横线');
  const id = input.id === undefined ? randomUUID() : shortString(input.id, 'id', 128, true);
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new InputError('id 格式不正确');
  const timestamp = input.timestamp === undefined ? now : Date.parse(shortString(input.timestamp, 'timestamp', 40, true));
  if (!Number.isFinite(timestamp) || timestamp > now || timestamp < now - 7 * 86400000) throw new InputError('timestamp 必须处于最近 7 天且不能晚于服务器时间');
  const rawPath = shortString(input.path, 'path', 2048);
  let path = '/';
  if (rawPath) {
    try {
      const parsed = new URL(rawPath, 'http://pulse.local');
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error();
      path = parsed.pathname;
    } catch { throw new InputError('path 格式不正确'); }
  }
  const rawReferrer = shortString(input.referrer, 'referrer', 2048);
  let referrer = '';
  if (rawReferrer) {
    try {
      const parsed = new URL(rawReferrer.includes('://') ? rawReferrer : `https://${rawReferrer}`);
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error();
      referrer = parsed.hostname;
    } catch { throw new InputError('referrer 格式不正确'); }
  }
  const properties: Record<string, unknown> = Object.create(null);
  if (input.properties !== undefined) {
    if (!object(input.properties) || Object.keys(input.properties).length > 32) throw new InputError('properties 最多允许 32 个属性');
    for (const [key, value] of Object.entries(input.properties)) {
      if (RESERVED.has(key) || !/^[a-zA-Z][a-zA-Z0-9_\-]{0,63}$/.test(key)) throw new InputError('属性名称不安全或格式不正确');
      if (!primitive(value) && !(Array.isArray(value) && value.length <= 20 && value.every(primitive))) throw new InputError('属性仅允许有限长度的简单值或简单值数组');
      properties[key] = value;
    }
    if (Buffer.byteLength(JSON.stringify(properties)) > 8192) throw new InputError('properties 不能超过 8KB');
  }
  const device = input.device ?? 'desktop';
  if (device !== 'desktop' && device !== 'mobile' && device !== 'tablet') throw new InputError('device 格式不正确');
  return { id, userId, sessionId, name, timestamp: new Date(timestamp).toISOString(), path, referrer, device,
    browser: shortString(input.browser, 'browser', 64) || 'Unknown', country: shortString(input.country, 'country', 64) || 'Unknown', properties };
}
export async function readJson(request: Request): Promise<unknown> {
  if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) throw new InputError('请求超过 256KB', 413);
  const reader = request.body?.getReader();
  if (!reader) throw new InputError('请求体不能为空');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) { await reader.cancel(); throw new InputError('请求超过 256KB', 413); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new InputError('请求体不是合法 JSON'); }
}
export function sanitizeBatch(body: unknown, now = Date.now()): AnalyticsEvent[] {
  if (!object(body) || !Array.isArray(body.events) || body.events.length < 1 || body.events.length > 100) throw new InputError('events 必须包含 1 到 100 个事件');
  return body.events.map(event => sanitizeEvent(event, now));
}
