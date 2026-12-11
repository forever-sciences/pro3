import { createHmac, timingSafeEqual } from 'node:crypto';
import { InputError } from './collect';

function equal(a: string, b: string): boolean {
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  return !origin || origin === new URL(request.url).origin;
}
export function assertAdmin(request: Request): void {
  const key = process.env.ADMIN_API_KEY;
  if (!key) return;
  if (equal(request.headers.get('x-admin-key') ?? '', key)) return;
  const cookie = request.headers.get('cookie')?.split(';').map(part => part.trim()).find(part => part.startsWith('pulse_admin='))?.slice(12);
  if (cookie && sameOrigin(request)) {
    const [expires, signature] = cookie.split('.');
    const expected = createHmac('sha256', key).update(expires ?? '').digest('base64url');
    if (Number(expires) > Date.now() && equal(signature ?? '', expected)) return;
  }
  throw new InputError('需要管理员密钥，请使用 x-admin-key 访问分析接口建立同源会话', 401);
}
export function adminCookie(request: Request): string | undefined {
  const key = process.env.ADMIN_API_KEY;
  if (!key || !equal(request.headers.get('x-admin-key') ?? '', key)) return;
  const expires = String(Date.now() + 8 * 3600000);
  const signature = createHmac('sha256', key).update(expires).digest('base64url');
  return `pulse_admin=${expires}.${signature}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=28800${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`;
}
export function collectHeaders(request: Request): Headers {
  const headers = new Headers({ 'Cache-Control': 'no-store', Vary: 'Origin' });
  const origin = request.headers.get('origin');
  if (origin && !sameOrigin(request)) {
    const allowed = (process.env.ALLOWED_ORIGINS ?? '').split(',').map(value => value.trim()).filter(Boolean);
    let local = false;
    try {
      const url = new URL(origin);
      local = process.env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
    } catch { /* 非法来源不允许跨域。 */ }
    if (!local && !allowed.includes(origin)) throw new InputError('该来源未获采集许可', 403);
  }
  if (origin) headers.set('Access-Control-Allow-Origin', origin);
  headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type, x-pulse-key');
  headers.set('Access-Control-Max-Age', '600');
  return headers;
}
export function assertCollector(request: Request): void {
  const key = process.env.COLLECT_API_KEY;
  if (key && !equal(request.headers.get('x-pulse-key') ?? '', key)) throw new InputError('采集密钥不正确', 401);
}
export function errorResponse(error: unknown, headers?: Headers): Response {
  if (!(error instanceof InputError)) console.error('[Pulse] 后端异常', error);
  return Response.json({ error: error instanceof InputError ? error.message : '服务暂时不可用' }, { status: error instanceof InputError ? error.status : 500, headers });
}
