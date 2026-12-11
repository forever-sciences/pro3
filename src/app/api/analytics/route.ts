import { getAnalytics, parseQuery } from '@/lib/analytics';
import { adminCookie, assertAdmin, errorResponse } from '@/lib/http';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export function GET(request: Request) {
  try {
    assertAdmin(request);
    const result = getAnalytics(parseQuery(new URL(request.url).searchParams));
    const headers = new Headers({ 'Cache-Control': 'no-store' });
    const cookie = adminCookie(request);
    if (cookie) headers.set('Set-Cookie', cookie);
    return Response.json(result, { headers });
  } catch (error) { return errorResponse(error); }
}
