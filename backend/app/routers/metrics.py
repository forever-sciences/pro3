"""设备时序数据接口：最新读数与历史曲线。"""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from .. import config
from ..database import get_db, parse_iso, to_iso
from ..models import Device, MetricReading
from ..schemas import HistoryOut, MetricLatestOut

router = APIRouter(prefix="/devices", tags=["metrics"])


def _ensure_device(db: Session, device_id: str) -> None:
    if db.get(Device, device_id) is None:
        raise HTTPException(status_code=404, detail="设备不存在")


@router.get("/{device_id}/latest", response_model=MetricLatestOut)
def latest_metric(device_id: str, db: Session = Depends(get_db)):
    """获取设备最新一条读数（无数据时各字段为 null）。"""
    _ensure_device(db, device_id)
    reading = (
        db.query(MetricReading)
        .filter(MetricReading.device_id == device_id)
        .order_by(MetricReading.timestamp.desc(), MetricReading.id.desc())
        .first()
    )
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


@router.get("/{device_id}/history", response_model=HistoryOut)
def device_history(
    device_id: str,
    metric: str = Query("temperature", description="temperature | humidity | voltage"),
    start: str | None = Query(None, description="起始时间 ISO8601"),
    end: str | None = Query(None, description="结束时间 ISO8601"),
    limit: int = Query(
        config.HISTORY_DEFAULT_LIMIT,
        ge=1,
        le=config.HISTORY_MAX_LIMIT,
        description="返回条数上限",
    ),
    db: Session = Depends(get_db),
):
    """按时间升序返回指定指标的历史点。"""
    _ensure_device(db, device_id)
    if metric not in config.METRICS:
        raise HTTPException(
            status_code=422, detail="metric 必须为 temperature / humidity / voltage 之一"
        )

    column = getattr(MetricReading, metric)
    query = db.query(MetricReading.timestamp, column).filter(
        MetricReading.device_id == device_id
    )

    start_dt = parse_iso(start)
    end_dt = parse_iso(end)
    if start_dt is not None:
        query = query.filter(MetricReading.timestamp >= start_dt)
    if end_dt is not None:
        query = query.filter(MetricReading.timestamp <= end_dt)

    # 取最近 limit 条，再按时间升序返回
    rows = (
        query.order_by(MetricReading.timestamp.desc(), MetricReading.id.desc())
        .limit(limit)
        .all()
    )
    rows = list(reversed(rows))

    points = [
        {"timestamp": to_iso(ts), "value": float(value)} for ts, value in rows
    ]
    return {"device_id": device_id, "metric": metric, "points": points}
