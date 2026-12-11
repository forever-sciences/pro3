import type { WidgetKey } from '@/lib/types';
import { getStore, WIDGET_KEYS } from '@/lib/store';
import { InputError, readJson } from '@/lib/collect';
import { assertAdmin, errorResponse, sameOrigin } from '@/lib/http';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export function GET(request: Request) {
  try { assertAdmin(request); return Response.json(getStore().dashboard(), { headers: { 'Cache-Control': 'no-store' } }); }
  catch (error) { return errorResponse(error); }
}
export async function PUT(request: Request) {
  try {
    assertAdmin(request);
    if (!sameOrigin(request)) throw new InputError('仪表盘配置仅接受同源请求', 403);
    const body = await readJson(request) as { widgets?: unknown } | null;
    if (!body || !Array.isArray(body.widgets) || body.widgets.length > WIDGET_KEYS.length || body.widgets.some(item => !WIDGET_KEYS.includes(item as WidgetKey)) || new Set(body.widgets).size !== body.widgets.length) throw new InputError('widgets 必须为不重复的合法组件列表');
    const config = { widgets: body.widgets as WidgetKey[] };
    getStore().saveDashboard(config);
    return Response.json(config, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return errorResponse(error); }
}
