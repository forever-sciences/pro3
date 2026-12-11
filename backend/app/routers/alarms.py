"""告警查询与确认接口。"""

import logging

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from .. import config
from ..database import get_db, now_utc
from ..models import Alarm
from ..schemas import AckAllOut, AlarmOut, alarm_to_dict

logger = logging.getLogger("monitor.alarms")

router = APIRouter(prefix="/alarms", tags=["alarms"])


@router.get("", response_model=list[AlarmOut])
def list_alarms(
    status: str | None = Query(None, description="active | acknowledged"),
    device_id: str | None = Query(None, description="按设备过滤"),
    limit: int = Query(
        config.ALARM_DEFAULT_LIMIT, ge=1, le=config.ALARM_MAX_LIMIT, description="返回条数上限"
    ),
    db: Session = Depends(get_db),
):
    """查询告警列表，按 created_at 倒序。"""
    query = db.query(Alarm)
    if status:
        query = query.filter(Alarm.status == status)
    if device_id:
        query = query.filter(Alarm.device_id == device_id)

    alarms = (
        query.order_by(Alarm.created_at.desc(), Alarm.id.desc()).limit(limit).all()
    )
    return [alarm_to_dict(a) for a in alarms]


@router.post("/ack-all", response_model=AckAllOut)
def ack_all(db: Session = Depends(get_db)):
    """确认全部 active 告警。"""
    active = db.query(Alarm).filter(Alarm.status == "active").all()
    ts = now_utc()
    for alarm in active:
        alarm.status = "acknowledged"
        alarm.acknowledged_at = ts
    db.commit()
    logger.info("批量确认告警 %d 条", len(active))
    return {"acknowledged": len(active)}


@router.post("/{alarm_id}/ack", response_model=AlarmOut)
def ack_alarm(alarm_id: str, db: Session = Depends(get_db)):
    """确认单条告警。"""
    alarm = db.get(Alarm, alarm_id)
    if alarm is None:
        raise HTTPException(status_code=404, detail="告警不存在")

    if alarm.status != "acknowledged":
        alarm.status = "acknowledged"
        alarm.acknowledged_at = now_utc()
        db.commit()
        db.refresh(alarm)
        logger.info("确认告警 %s", alarm_id)
    return alarm_to_dict(alarm)
