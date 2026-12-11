"""SSE 事件广播中心。

维护所有 SSE 订阅者（每个连接一个 asyncio.Queue），
任何模块都可以通过 `broadcaster.publish(event, data)` 广播事件。
"""

import asyncio
import json
import logging
from typing import Dict, List, Set, Tuple

logger = logging.getLogger("monitor.broadcaster")

# 单个订阅者队列上限（防止消费慢导致内存膨胀）
_QUEUE_MAXSIZE = 2000


def sse_format(event: str, data) -> str:
    """把事件名与数据格式化为 SSE 报文。

    data 使用单行 JSON（ensure_ascii=False），避免出现裸换行破坏 SSE 协议。
    """
    payload = json.dumps(data, ensure_ascii=False, default=str)
    return f"event: {event}\ndata: {payload}\n\n"


class Broadcaster:
    """SSE 广播中心。"""

    def __init__(self) -> None:
        self._subscribers: Set[asyncio.Queue] = set()

    def subscribe(self) -> asyncio.Queue:
        """注册一个新的订阅者，返回其事件队列。"""
        queue: asyncio.Queue = asyncio.Queue(maxsize=_QUEUE_MAXSIZE)
        self._subscribers.add(queue)
        logger.info("SSE 订阅者接入，当前连接数: %d", len(self._subscribers))
        return queue

    def unsubscribe(self, queue: asyncio.Queue) -> None:
        """注销订阅者。"""
        self._subscribers.discard(queue)
        logger.info("SSE 订阅者断开，当前连接数: %d", len(self._subscribers))

    @property
    def subscriber_count(self) -> int:
        return len(self._subscribers)

    def publish(self, event: str, data) -> None:
        """向所有订阅者广播一个事件（非阻塞，队列满时丢弃该条）。"""
        if not self._subscribers:
            return
        item: Tuple[str, object] = (event, data)
        for queue in list(self._subscribers):
            try:
                queue.put_nowait(item)
            except asyncio.QueueFull:
                # 消费端过慢，丢弃该条事件以保证实时性
                logger.warning("SSE 订阅者队列已满，丢弃事件: %s", event)


# 全局单例
broadcaster = Broadcaster()
