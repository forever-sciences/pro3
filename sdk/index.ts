export interface PulseOptions {
  endpoint?: string;
  apiKey?: string;
  autoTrack?: boolean;
  flushInterval?: number;
  batchSize?: number;
  maxQueue?: number;
}
export type EventProperties = Record<string, string | number | boolean | null | (string | number | boolean | null)[]>;
interface EventPayload {
  id: string; userId: string; sessionId: string; name: string; timestamp: string; path: string; referrer: string;
  device: 'desktop' | 'mobile' | 'tablet'; browser: string; properties: EventProperties;
}
interface QueuedEvent { event: EventPayload; attempts: number; }
const SESSION_LIFETIME = 30 * 60000;
const NAME = /^[a-zA-Z][a-zA-Z0-9_:.\-]{0,63}$/;
const RESERVED = new Set(['__proto__', 'prototype', 'constructor']);
function identifier(): string { return crypto.randomUUID(); }
function safeRead(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } }
function safeWrite(key: string, value: string): void { try { localStorage.setItem(key, value); } catch { /* 隐私模式使用内存会话。 */ } }
function propertiesOf(properties: EventProperties): EventProperties {
  const result: EventProperties = Object.create(null);
  const primitive = (value: unknown): boolean => value === null || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)) || (typeof value === 'string' && value.length <= 500);
  const entries = Object.entries(properties);
  if (entries.length > 32) throw new Error('Pulse: 属性不能超过 32 个');
  for (const [key, value] of entries) {
    if (RESERVED.has(key) || !/^[a-zA-Z][a-zA-Z0-9_\-]{0,63}$/.test(key) || (!primitive(value) && !(Array.isArray(value) && value.length <= 20 && value.every(primitive)))) throw new Error('Pulse: 属性格式不正确');
    result[key] = value;
  }
  if (new TextEncoder().encode(JSON.stringify(result)).length > 8192) throw new Error('Pulse: 属性不能超过 8KB');
  return result;
}
export class Pulse {
  private options: Required<Omit<PulseOptions, 'apiKey'>> & { apiKey?: string };
  private queue: QueuedEvent[] = [];
  private identity = '';
  private session = '';
  private lastActivity = 0;
  private timer?: ReturnType<typeof setInterval>;
  private inFlight: Promise<boolean> | null = null;
  private disabled = true;
  private destroyed = false;
  private onClick = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target.closest('[data-pulse-track]') : null;
    const name = target?.getAttribute('data-pulse-track');
    if (name && NAME.test(name)) this.track(name);
  };
  private onNavigation = () => this.page();
  private onVisibility = () => { if (document.visibilityState === 'hidden') void this.flush(true); };
  private onPageHide = () => { void this.flush(true); };
  constructor(options: PulseOptions = {}) {
    this.options = { endpoint: options.endpoint ?? '/api/collect', apiKey: options.apiKey, autoTrack: options.autoTrack ?? true,
      flushInterval: Math.max(1000, options.flushInterval ?? 5000), batchSize: Math.min(100, Math.max(1, options.batchSize ?? 20)), maxQueue: Math.min(1000, Math.max(100, options.maxQueue ?? 500)) };
    if (typeof window === 'undefined') return;
    this.disabled = navigator.doNotTrack === '1' || (window as Window & { doNotTrack?: string }).doNotTrack === '1';
    if (this.disabled) return;
    const savedIdentity = safeRead('pulse_user');
    this.identity = savedIdentity && savedIdentity.length <= 128 && !/[\u0000-\u001f]/.test(savedIdentity) ? savedIdentity : identifier();
    safeWrite('pulse_user', this.identity);
    this.touchSession();
    this.timer = setInterval(() => { void this.flush(); }, this.options.flushInterval);
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('pagehide', this.onPageHide);
    if (this.options.autoTrack) {
      document.addEventListener('click', this.onClick);
      window.addEventListener('popstate', this.onNavigation);
      this.page();
    }
  }
  get userId(): string { return this.identity; }
  get sessionId(): string { return this.session; }
  get isEnabled(): boolean { return !this.disabled && !this.destroyed; }
  identify(userId: string): void {
    if (!this.isEnabled) return;
    if (!userId.trim() || userId.length > 128 || /[\u0000-\u001f]/.test(userId)) throw new Error('Pulse: userId 格式不正确，请使用非个人信息的内部标识');
    this.identity = userId;
    safeWrite('pulse_user', userId);
  }
  private touchSession(): void {
    const now = Date.now();
    if (!this.session) {
      try {
        const saved = JSON.parse(safeRead('pulse_session') ?? 'null') as { id?: unknown; touched?: unknown } | null;
        if (saved && typeof saved.id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(saved.id) && typeof saved.touched === 'number' && saved.touched <= now && now - saved.touched < SESSION_LIFETIME) {
          this.session = saved.id; this.lastActivity = saved.touched;
        }
      } catch { /* 损坏的本地缓存创建新会话。 */ }
    }
    if (!this.session || now - this.lastActivity >= SESSION_LIFETIME) this.session = identifier();
    this.lastActivity = now;
    safeWrite('pulse_session', JSON.stringify({ id: this.session, touched: now }));
  }
  page(path = typeof location !== 'undefined' ? location.pathname : '/', properties: EventProperties = {}): void {
    this.track('page_view', properties, path);
  }
  track(name: string, properties: EventProperties = {}, path = typeof location !== 'undefined' ? location.pathname : '/'): void {
    if (!this.isEnabled) return;
    if (!NAME.test(name)) throw new Error('Pulse: 事件名称格式不正确');
    const cleanProperties = propertiesOf(properties);
    this.touchSession();
    let referrer = '';
    try { if (document.referrer) referrer = new URL(document.referrer).hostname; } catch { /* 不采集非法来源。 */ }
    const agent = navigator.userAgent;
    const device = /iPad|Tablet/i.test(agent) ? 'tablet' : /Mobi|Android|iPhone/i.test(agent) ? 'mobile' : 'desktop';
    const browser = /Edg\//.test(agent) ? 'Edge' : /Firefox\//.test(agent) ? 'Firefox' : /Chrome\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : 'Unknown';
    const event: EventPayload = { id: identifier(), userId: this.identity, sessionId: this.session, name, timestamp: new Date().toISOString(),
      path: new URL(path, location.origin).pathname, referrer, device, browser, properties: cleanProperties };
    this.queue.push({ event, attempts: 0 });
    if (this.queue.length > this.options.maxQueue) this.queue.splice(0, this.queue.length - this.options.maxQueue);
    if (this.queue.length >= this.options.batchSize) void this.flush();
  }
  flush(unloading = false): Promise<boolean> {
    if (this.disabled || !this.queue.length) return this.inFlight ?? Promise.resolve(true);
    if (this.inFlight) return this.inFlight;
    const batch: QueuedEvent[] = [];
    while (this.queue.length && batch.length < this.options.batchSize) {
      const candidate = this.queue[0];
      const bytes = new TextEncoder().encode(JSON.stringify({ events: [...batch, candidate].map(item => item.event) })).length;
      if (batch.length && bytes > 60000) break;
      batch.push(this.queue.shift()!);
    }
    const body = JSON.stringify({ events: batch.map(item => item.event) });
    if (unloading && !this.options.apiKey && typeof navigator.sendBeacon === 'function') {
      try { if (navigator.sendBeacon(this.options.endpoint, new Blob([body], { type: 'application/json' }))) return Promise.resolve(true); }
      catch { /* Beacon 不可用时使用 keepalive。 */ }
    }
    this.inFlight = (async () => {
      let retry = false;
      try {
        const response = await fetch(this.options.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(this.options.apiKey ? { 'x-pulse-key': this.options.apiKey } : {}) },
          body, keepalive: unloading, credentials: 'omit' });
        retry = response.status === 429 || response.status >= 500;
        return response.ok;
      } catch { retry = true; return false; }
      finally {
        if (retry && !this.destroyed) {
          const retries = batch.map(item => ({ event: item.event, attempts: item.attempts + 1 })).filter(item => item.attempts < 3);
          this.queue = [...retries, ...this.queue].slice(-this.options.maxQueue);
        }
        this.inFlight = null;
      }
    })();
    return this.inFlight;
  }
  destroy(): void {
    if (this.destroyed) return;
    if (this.timer) clearInterval(this.timer);
    if (typeof window !== 'undefined') {
      document.removeEventListener('click', this.onClick);
      document.removeEventListener('visibilitychange', this.onVisibility);
      window.removeEventListener('popstate', this.onNavigation);
      window.removeEventListener('pagehide', this.onPageHide);
    }
    void this.flush(true);
    this.destroyed = true;
  }
}
export function createClient(options: PulseOptions = {}): Pulse { return new Pulse(options); }
