import { getSnapshot } from '@/lib/analytics';
import { InputError } from '@/lib/collect';
import { assertAdmin, errorResponse } from '@/lib/http';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export function GET(request: Request) {
  try {
    assertAdmin(request);
    const mode = new URL(request.url).searchParams.get('mode') ?? 'demo';
    if (mode !== 'demo' && mode !== 'live') throw new InputError('mode 必须为 demo 或 live');
    let timer: ReturnType<typeof setInterval> | undefined;
    let closed = false;
    let onAbort: () => void = () => {};
    const stop = () => { closed = true; if (timer) clearInterval(timer); request.signal.removeEventListener('abort', onAbort); };
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        const send = () => {
          if (closed) return;
          try { controller.enqueue(encoder.encode(`event: snapshot\ndata: ${JSON.stringify(getSnapshot(mode))}\n\n`)); }
          catch (error) { stop(); try { controller.error(error); } catch { /* 流已断开。 */ } }
        };
        onAbort = () => { stop(); try { controller.close(); } catch { /* 流已断开。 */ } };
        if (request.signal.aborted) { onAbort(); return; }
        request.signal.addEventListener('abort', onAbort, { once: true });
        controller.enqueue(encoder.encode('retry: 3000\n\n'));
        send();
        if (!closed) timer = setInterval(send, 3000);
      },
      cancel() { stop(); },
    });
    return new Response(stream, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' } });
  } catch (error) { return errorResponse(error); }
}
