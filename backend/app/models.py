"""SQLAlchemy ORM 模型。

包含设备（Device）、时序读数（MetricReading）、告警（Alarm）三张表。
字段命名与前端契约保持一致。
"""

from datetime import datetime
from typing import Optional

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column

from .database import Base, now_utc


class Device(Base):
    """设备信息表。status 字段为实时计算值，不落库。"""

    __tablename__ = "devices"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    type: Mapped[str] = mapped_column(String(64), default="通用传感器")
    location: Mapped[str] = mapped_column(String(64), default="未分配")
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    # 阈值配置，形如 {"temperature":{"min":10,"max":80}, ...}
    thresholds: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    last_seen: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now_utc, nullable=False)


class MetricReading(Base):
    """设备时序读数表。"""

    __tablename__ = "metric_readings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    device_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("devices.id"), index=True, nullable=False
    )
    timestamp: Mapped[datetime] = mapped_column(DateTime, index=True, nullable=False)
    temperature: Mapped[float] = mapped_column(Float, nullable=False)
    humidity: Mapped[float] = mapped_column(Float, nullable=False)
    voltage: Mapped[float] = mapped_column(Float, nullable=False)


class Alarm(Base):
    """告警表。"""

    __tablename__ = "alarms"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    device_id: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    device_name: Mapped[str] = mapped_column(String(128), nullable=False)
    metric: Mapped[str] = mapped_column(String(32), nullable=False)
    value: Mapped[float] = mapped_column(Float, nullable=False)
    threshold: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    level: Mapped[str] = mapped_column(String(16), nullable=False)
    message: Mapped[str] = mapped_column(String(256), nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="active", index=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now_utc, index=True, nullable=False)
    acknowledged_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
