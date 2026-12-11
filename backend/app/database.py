"""数据库连接、会话与通用工具。

使用 SQLite + SQLAlchemy 2.0 同步 Session。
数据库文件位于 backend/data/monitor.db（容器内为 /app/data/monitor.db）。
"""

import logging
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from . import config

logger = logging.getLogger("monitor.database")

# 确保数据目录存在
config.DATA_DIR.mkdir(parents=True, exist_ok=True)

# SQLite 需要关闭同线程检查，才能在 asyncio 后台任务中复用连接
engine = create_engine(
    config.DATABASE_URL,
    connect_args={"check_same_thread": False},
    future=True,
)

SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)


class Base(DeclarativeBase):
    """所有 ORM 模型的基类。"""


def get_db():
    """FastAPI 依赖：提供一次请求的数据库会话。"""
    db: Session = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """创建所有数据表（若不存在）。"""
    # 导入模型以触发元数据注册
    from . import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    logger.info("数据库初始化完成: %s", config.DATABASE_URL)


# ---------------------------------------------------------------------------
# 时间工具
# ---------------------------------------------------------------------------
def now_utc() -> datetime:
    """返回当前 UTC 时间（naive，便于 SQLite 存储）。"""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def to_iso(dt: Optional[datetime]) -> Optional[str]:
    """将 naive UTC datetime 转为 ISO8601 字符串（以 Z 结尾）。"""
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def parse_iso(value: Optional[str]) -> Optional[datetime]:
    """解析 ISO8601 字符串为 naive UTC datetime（用于查询参数）。"""
    if not value:
        return None
    text = value.strip().replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(text)
    except ValueError:
        return None
    if dt.tzinfo is not None:
        dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt
