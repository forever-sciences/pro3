"""阈值检测、告警生成与设备状态计算。"""

import logging
import uuid
from datetime import datetime
from typing import List, Optional

from sqlalchemy.orm import Session

from . import config
from .database import now_utc
from .models import Alarm, Device, MetricReading

logger = logging.getLogger("monitor.alarm")


def _gen_alarm_id() -> str:
    """生成告警 id：alm- + 8 位十六进制。"""
    return "alm-" + uuid.uuid4().hex[:8]


def compute_device_status(db: Session, device: Device, now: Optional[datetime] = None) -> str:
    """计算设备实时状态：offline / alarm / online。

    规则（离线优先）：
      - last_seen 缺失或超过 OFFLINE_TIMEOUT_SECONDS 未更新 -> offline
      - 存在 active 告警 -> alarm
      - 其余 -> online
    """
    now = now or now_utc()
    if device.last_seen is None or (now - device.last_seen).total_seconds() > config.OFFLINE_TIMEOUT_SECONDS:
        return "offline"
    has_active = (
        db.query(Alarm.id)
        .filter(Alarm.device_id == device.id, Alarm.status == "active")
        .first()
        is not None
    )
    if has_active:
        return "alarm"
    return "online"


def _build_message(device: Device, metric: str, value: float, bound_type: str, bound: float) -> str:
    """构造中文告警描述。"""
    label = config.METRIC_LABELS.get(metric, metric)
    unit = config.METRIC_UNITS.get(metric, "")
    if bound_type == "max":
        return f"设备 {device.name} {label} {value:.1f}{unit} 超过上限 {bound:.1f}{unit}"
    return f"设备 {device.name} {label} {value:.1f}{unit} 低于下限 {bound:.1f}{unit}"


def evaluate_readings(db: Session, device: Device, reading: MetricReading) -> List[Alarm]:
    """检查一条读数是否越界，按需创建告警。

    去重规则：同一设备同一指标若已存在 active 告警，则不重复创建。
    level 判定：超出阈值幅度 < 10% 为 warning，>= 10% 为 critical。
    返回本次新建的告警列表（未 commit）。
    """
    thresholds = device.thresholds or {}
    values = {
        "temperature": reading.temperature,
        "humidity": reading.humidity,
        "voltage": reading.voltage,
    }
    created: List[Alarm] = []

    for metric in config.METRICS:
        threshold = thresholds.get(metric)
        if not threshold:
            continue
        value = values[metric]
        min_v = threshold.get("min")
        max_v = threshold.get("max")

        bound_type: Optional[str] = None
        bound: Optional[float] = None
        if max_v is not None and value > max_v:
            bound_type, bound = "max", float(max_v)
        elif min_v is not None and value < min_v:
            bound_type, bound = "min", float(min_v)

        if bound_type is None or bound is None:
            continue

        # 去重：已有 active 告警则跳过
        existing = (
            db.query(Alarm.id)
            .filter(
                Alarm.device_id == device.id,
                Alarm.metric == metric,
                Alarm.status == "active",
            )
            .first()
        )
        if existing is not None:
            continue

        # 判定级别
        base = abs(bound) if bound else 0.0
        ratio = (abs(value - bound) / base) if base else 1.0
        level = "critical" if ratio >= config.CRITICAL_RATIO else "warning"

        alarm = Alarm(
            id=_gen_alarm_id(),
            device_id=device.id,
            device_name=device.name,
            metric=metric,
            value=round(float(value), 2),
            threshold={"min": min_v, "max": max_v},
            level=level,
            message=_build_message(device, metric, value, bound_type, bound),
            status="active",
            created_at=now_utc(),
        )
        db.add(alarm)
        created.append(alarm)
        logger.info("产生告警 [%s] %s", level, alarm.message)

    return created
