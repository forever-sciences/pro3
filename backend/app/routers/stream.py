"""SSE 实时推送接口。

`GET /api/stream` 建立长连接：
  - 连接建立时立即推送一次 snapshot；
  - 之后等待广播事件（metrics / status / alarm / stats）；
  - 每 15 秒无事件时发送心跳注释，防止代理断连。
"""

import asyncio
import logging

from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse

from .. import config
from ..broadcaster import broadcaster, sse_format
from .stats import build_snapshot

logger = logging.getLogger("monitor.stream")

router = APIRouter(prefix="/stream", tags=["stream"])


@router.get("")
async def stream(request: Request):
    """SSE 长连接端点。"""
    queue = broadcaster.subscribe()

    async def event_generator():
        try:
            # 建立连接后立即推送快照
            yield sse_format("snapshot", build_snapshot())

            while True:
                if await request.is_disconnected():
                    break
                try:
                    event, data = await asyncio.wait_for(
                        queue.get(), timeout=config.KEEPALIVE_INTERVAL_SECONDS
                    )
                except asyncio.TimeoutError:
                    # 心跳注释，保持连接存活
                    yield ": keep-alive\n\n"
                    continue
                yield sse_format(event, data)
        except asyncio.CancelledError:
            # 客户端断开时会触发取消，正常退出即可
            logger.debug("SSE 连接被取消（客户端断开）")
            raise
        finally:
            broadcaster.unsubscribe(queue)

    headers = {
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no",
    }
    return StreamingResponse(
        event_generator(), media_type="text/event-stream", headers=headers
    )
