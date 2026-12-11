"""Pydantic v2 请求/响应模型，以及 ORM 对象到字典的序列化助手。

字段名称严格对齐前端契约。
"""

from typing import List, Optional

from pydantic import BaseModel, Field

from .database import to_iso
from .models import Alarm, Device, MetricReading


# ---------------------------------------------------------------------------
# 通用
# ---------------------------------------------------------------------------
class HealthOut(BaseModel):
    status: str
    time: str


# ---------------------------------------------------------------------------
# 设备
# ---------------------------------------------------------------------------
class DeviceCreate(BaseModel):
    """创建设备请求体。"""

    name: str = Field(..., min_length=1, description="设备名称")
    type: Optional[str] = Field(None, description="设备类型，默认 通用传感器")
    location: Optional[str] = Field(None, description="所在区域，默认 未分配")
    thresholds: Optional[dict] = Field(None, description="阈值配置，缺省用全局默认")


class DeviceUpdate(BaseModel):
    """设备部分更新请求体。"""

    name: Optional[str] = None
    type: Optional[str] = None
    location: Optional[str] = None
    enabled: Optional[bool] = None
    thresholds: Optional[dict] = None


class DeviceOut(BaseModel):
    """设备响应体。status 为服务端实时计算值。"""

    id: str
    name: str
    type: str
    location: str
    status: str
    enabled: bool
    thresholds: dict
    last_seen: Optional[str] = None
    created_at: str


# ---------------------------------------------------------------------------
# 时序读数
# ---------------------------------------------------------------------------
class MetricLatestOut(BaseModel):
    device_id: str
    timestamp: Optional[str] = None
    temperature: Optional[float] = None
    humidity: Optional[float] = None
    voltage: Optional[float] = None


class HistoryPoint(BaseModel):
    timestamp: str
    value: float


class HistoryOut(BaseModel):
    device_id: str
    metric: str
    points: List[HistoryPoint]


# ---------------------------------------------------------------------------
# 告警
# ---------------------------------------------------------------------------
class AlarmOut(BaseModel):
    id: str
    device_id: str
    device_name: str
    metric: str
    value: float
    threshold: dict
    level: str
    message: str
    status: str
    created_at: str
    acknowledged_at: Optional[str] = None


class AckAllOut(BaseModel):
    acknowledged: int


# ---------------------------------------------------------------------------
# 统计
# ---------------------------------------------------------------------------
class StatsOverviewOut(BaseModel):
    total_devices: int
    online_devices: int
    offline_devices: int
    alarm_devices: int
    active_alarms: int
    acknowledged_alarms: int
    avg_temperature: Optional[float] = None
    avg_humidity: Optional[float] = None
    avg_voltage: Optional[float] = None
    sample_count: int
    uptime_seconds: int


class DeviceStatsOut(BaseModel):
    device_id: str
    name: str
    location: str
    status: str
    samples: int
    avg_temperature: float
    avg_humidity: float
    avg_voltage: float
    min_temperature: float
    max_temperature: float
    alarm_count: int
    online_rate: float


# ---------------------------------------------------------------------------
# 序列化助手（ORM -> dict）
# ---------------------------------------------------------------------------
def device_to_dict(device: Device, status: str) -> dict:
    """把设备 ORM 对象转为与契约一致的字典。"""
    return {
        "id": device.id,
        "name": device.name,
        "type": device.type,
        "location": device.location,
        "status": status,
        "enabled": device.enabled,
        "thresholds": device.thresholds or {},
        "last_seen": to_iso(device.last_seen),
        "created_at": to_iso(device.created_at),
    }


def alarm_to_dict(alarm: Alarm) -> dict:
    """把告警 ORM 对象转为字典。"""
    return {
        "id": alarm.id,
        "device_id": alarm.device_id,
        "device_name": alarm.device_name,
        "metric": alarm.metric,
        "value": alarm.value,
        "threshold": alarm.threshold or {},
        "level": alarm.level,
        "message": alarm.message,
        "status": alarm.status,
        "created_at": to_iso(alarm.created_at),
        "acknowledged_at": to_iso(alarm.acknowledged_at),
    }


def reading_to_latest_dict(device_id: str, reading: Optional[MetricReading]) -> dict:
    """把最新一条读数转为契约格式（无数据时各字段为 null）。"""
    if reading is None:
        return {
            "device_id": device_id,
            "timestamp": None,
            "temperature": None,
            "humidity": None,
            "voltage": None,
        }
    return {
        "device_id": device_id,
        "timestamp": to_iso(reading.timestamp),
        "temperature": reading.temperature,
        "humidity": reading.humidity,
        "voltage": reading.voltage,
    }


def reading_to_metrics_event(device_id: str, reading: MetricReading, status: str) -> dict:
    """SSE metrics 事件的 data。"""
    return {
        "device_id": device_id,
        "timestamp": to_iso(reading.timestamp),
        "temperature": reading.temperature,
        "humidity": reading.humidity,
        "voltage": reading.voltage,
        "status": status,
    }
