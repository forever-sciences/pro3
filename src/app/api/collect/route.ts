import { readJson, sanitizeBatch } from '@/lib/collect';
import { assertCollector, collectHeaders, errorResponse } from '@/lib/http';
import { getStore } from '@/lib/store';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export function OPTIONS(request: Request) {
  try { return new Response(null, { status: 204, headers: collectHeaders(request) }); }
  catch (error) { return errorResponse(error); }
}
export function GET(request: Request) {
  let headers: Headers | undefined;
  try { headers = collectHeaders(request); assertCollector(request); return Response.json({ status: 'ok', maxBatchSize: 100, maxBodyBytes: 262144 }, { headers }); }
  catch (error) { return errorResponse(error, headers); }
}
export async function POST(request: Request) {
  let headers: Headers | undefined;
  try {
    headers = collectHeaders(request);
    assertCollector(request);
    const events = sanitizeBatch(await readJson(request));
    const inserted = getStore().insert(events);
    return Response.json({ accepted: events.length, inserted, duplicates: events.length - inserted }, { status: 202, headers });
  } catch (error) { return errorResponse(error, headers); }
}
