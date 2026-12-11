"""设备管理接口。"""

import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import or_
from sqlalchemy.orm import Session

from .. import config
from ..alarm import compute_device_status
from ..database import get_db, now_utc
from ..models import Alarm, Device, MetricReading
from ..schemas import DeviceCreate, DeviceOut, DeviceUpdate, device_to_dict

logger = logging.getLogger("monitor.devices")

router = APIRouter(prefix="/devices", tags=["devices"])


def _gen_device_id() -> str:
    """生成设备 id：dev- + 8 位十六进制。"""
    return "dev-" + uuid.uuid4().hex[:8]


def _get_device_or_404(db: Session, device_id: str) -> Device:
    device = db.get(Device, device_id)
    if device is None:
        raise HTTPException(status_code=404, detail="设备不存在")
    return device


@router.get("", response_model=list[DeviceOut])
def list_devices(
    status: str | None = Query(None, description="online | offline | alarm"),
    location: str | None = Query(None, description="所在区域"),
    search: str | None = Query(None, description="对 name/location/id 模糊匹配"),
    db: Session = Depends(get_db),
):
    """查询设备列表（status 为实时计算值）。"""
    query = db.query(Device)

    if location:
        query = query.filter(Device.location == location)

    if search:
        like = f"%{search}%"
        query = query.filter(
            or_(Device.name.like(like), Device.location.like(like), Device.id.like(like))
        )

    devices = query.order_by(Device.created_at.asc()).all()

    result = []
    for device in devices:
        computed = compute_device_status(db, device)
        if status and computed != status:
            continue
        result.append(device_to_dict(device, computed))
    return result


@router.post("", response_model=DeviceOut, status_code=201)
def create_device(payload: DeviceCreate, db: Session = Depends(get_db)):
    """新建设备。"""
    thresholds = payload.thresholds or config.DEFAULT_THRESHOLDS
    device = Device(
        id=_gen_device_id(),
        name=payload.name,
        type=payload.type or "通用传感器",
        location=payload.location or "未分配",
        enabled=True,
        thresholds=thresholds,
        last_seen=None,
        created_at=now_utc(),
    )
    db.add(device)
    db.commit()
    db.refresh(device)
    logger.info("新建设备 %s (%s @ %s)", device.name, device.id, device.location)
    return device_to_dict(device, compute_device_status(db, device))


@router.get("/{device_id}", response_model=DeviceOut)
def get_device(device_id: str, db: Session = Depends(get_db)):
    """查询单个设备。"""
    device = _get_device_or_404(db, device_id)
    return device_to_dict(device, compute_device_status(db, device))


@router.put("/{device_id}", response_model=DeviceOut)
def update_device(
    device_id: str, payload: DeviceUpdate, db: Session = Depends(get_db)
):
    """部分更新设备。"""
    device = _get_device_or_404(db, device_id)

    if payload.name is not None:
        device.name = payload.name
    if payload.type is not None:
        device.type = payload.type
    if payload.location is not None:
        device.location = payload.location
    if payload.enabled is not None:
        device.enabled = payload.enabled
    if payload.thresholds is not None:
        device.thresholds = payload.thresholds

    db.commit()
    db.refresh(device)
    return device_to_dict(device, compute_device_status(db, device))


@router.delete("/{device_id}", status_code=204)
def delete_device(device_id: str, db: Session = Depends(get_db)):
    """删除设备，同时删除其时序数据与告警。"""
    device = _get_device_or_404(db, device_id)

    db.query(MetricReading).filter(MetricReading.device_id == device_id).delete(
        synchronize_session=False
    )
    db.query(Alarm).filter(Alarm.device_id == device_id).delete(synchronize_session=False)
    db.delete(device)
    db.commit()
    logger.info("删除设备 %s 及其关联数据", device_id)
    return Response(status_code=204)
