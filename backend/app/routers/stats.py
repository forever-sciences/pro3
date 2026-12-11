"""统计接口：概览与服务级设备聚合。

本模块同时对外暴露 compute_overview / compute_device_stats 供其他模块
（如 SSE 快照、模拟器周期推送）复用。
"""

from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from .. import config
from ..alarm import compute_device_status
from ..database import SessionLocal, get_db, now_utc
from ..models import Alarm, Device, MetricReading
from ..schemas import DeviceStatsOut, StatsOverviewOut

router = APIRouter(prefix="/stats", tags=["stats"])

# 进程/应用启动时间，用于计算 uptime
_START_TIME = now_utc()


def _latest_reading(db: Session, device_id: str):
    return (
        db.query(MetricReading)
        .filter(MetricReading.device_id == device_id)
        .order_by(MetricReading.timestamp.desc(), MetricReading.id.desc())
        .first()
    )


def compute_overview(db: Session) -> dict:
    """计算 /api/stats/overview 的数据。

    avg_* 为所有设备「最新一条」读数的平均值（四舍五入 2 位）。
    """
    devices = db.query(Device).all()
    total = len(devices)

    online = offline = alarm_devices = 0
    temps = []
    hums = []
    volts = []
    for device in devices:
        status = compute_device_status(db, device)
        if status == "online":
            online += 1
        elif status == "offline":
            offline += 1
        else:
            alarm_devices += 1

        reading = _latest_reading(db, device.id)
        if reading is not None:
            temps.append(reading.temperature)
            hums.append(reading.humidity)
            volts.append(reading.voltage)

    active_alarms = (
        db.query(func.count(Alarm.id)).filter(Alarm.status == "active").scalar() or 0
    )
    ack_alarms = (
        db.query(func.count(Alarm.id)).filter(Alarm.status == "acknowledged").scalar() or 0
    )
    sample_count = db.query(func.count(MetricReading.id)).scalar() or 0

    def _avg(items):
        return round(sum(items) / len(items), 2) if items else None

    uptime = int((now_utc() - _START_TIME).total_seconds())

    return {
        "total_devices": total,
        "online_devices": online,
        "offline_devices": offline,
        "alarm_devices": alarm_devices,
        "active_alarms": int(active_alarms),
        "acknowledged_alarms": int(ack_alarms),
        "avg_temperature": _avg(temps),
        "avg_humidity": _avg(hums),
        "avg_voltage": _avg(volts),
        "sample_count": int(sample_count),
        "uptime_seconds": uptime,
    }


def compute_device_stats(db: Session, range_key: str) -> list:
    """计算 /api/stats/devices 的数据。"""
    seconds = config.RANGE_SECONDS[range_key]
    start = now_utc() - timedelta(seconds=seconds)
    expected = seconds / config.SAMPLE_INTERVAL_SECONDS if config.SAMPLE_INTERVAL_SECONDS else 0

    devices = db.query(Device).order_by(Device.created_at.asc()).all()
    result = []
    for device in devices:
        readings = (
            db.query(MetricReading)
            .filter(
                MetricReading.device_id == device.id,
                MetricReading.timestamp >= start,
            )
            .all()
        )
        samples = len(readings)
        temps = [r.temperature for r in readings]
        hums = [r.humidity for r in readings]
        volts = [r.voltage for r in readings]

        def _avg(items):
            return round(sum(items) / len(items), 2) if items else 0.0

        alarm_count = (
            db.query(func.count(Alarm.id))
            .filter(Alarm.device_id == device.id, Alarm.created_at >= start)
            .scalar()
            or 0
        )
        online_rate = min(1.0, (samples / expected)) if expected else 0.0

        result.append(
            {
                "device_id": device.id,
                "name": device.name,
                "location": device.location,
                "status": compute_device_status(db, device),
                "samples": samples,
                "avg_temperature": _avg(temps),
                "avg_humidity": _avg(hums),
                "avg_voltage": _avg(volts),
                "min_temperature": round(min(temps), 2) if temps else 0.0,
                "max_temperature": round(max(temps), 2) if temps else 0.0,
                "alarm_count": int(alarm_count),
                "online_rate": round(online_rate, 3),
            }
        )
    return result


@router.get("/overview", response_model=StatsOverviewOut)
def stats_overview(db: Session = Depends(get_db)):
    """平台整体概览统计。"""
    return compute_overview(db)


@router.get("/devices", response_model=list[DeviceStatsOut])
def stats_devices(
    range: str = Query("24h", description="时间范围：1h | 24h | 7d"),
    db: Session = Depends(get_db),
):
    """按时间范围统计各设备聚合指标。"""
    if range not in config.RANGE_SECONDS:
        raise HTTPException(status_code=422, detail="range 必须为 1h / 24h / 7d 之一")
    return compute_device_stats(db, range)


def build_snapshot() -> dict:
    """构造 SSE snapshot 事件数据：设备列表 + 概览统计。"""
    from ..schemas import device_to_dict

    db = SessionLocal()
    try:
        devices = db.query(Device).all()
        device_list = [device_to_dict(d, compute_device_status(db, d)) for d in devices]
        return {"devices": device_list, "stats": compute_overview(db)}
    finally:
        db.close()
