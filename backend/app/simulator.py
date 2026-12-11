"""模拟设备数据生成器（核心，无需真实硬件）。

启动一个 asyncio 后台任务，每隔 SAMPLE_INTERVAL_SECONDS 秒：
  - 为每台启用设备用随机游走生成 temperature/humidity/voltage；
  - 以一定概率注入异常（持续若干周期）与离线状态；
  - 写入时序数据、更新 last_seen、检测告警；
  - 通过广播中心推送 metrics / status / alarm / stats 事件；
  - 周期性清理过期数据。
"""

import asyncio
import logging
import random
from datetime import datetime, timedelta
from typing import Dict, Optional

from sqlalchemy.orm import Session

from . import config
from .alarm import compute_device_status, evaluate_readings
from .broadcaster import broadcaster
from .database import SessionLocal, now_utc
from .models import Device, MetricReading
from .schemas import alarm_to_dict, reading_to_metrics_event
from .routers.stats import compute_overview

logger = logging.getLogger("monitor.simulator")

# ---------------------------------------------------------------------------
# 模块级运行时状态
# ---------------------------------------------------------------------------
_task: Optional[asyncio.Task] = None
# 每台设备的随机游走状态 / 离线 / 异常注入状态
_sim_state: Dict[str, dict] = {}
# 每台设备上一次计算出的状态，用于检测状态变化
_status_cache: Dict[str, str] = {}
# 上次推送 stats / 清理数据的时刻
_last_stats_push: Optional[datetime] = None
_last_cleanup: Optional[datetime] = None

# 首次启动时写入的演示设备
DEMO_DEVICES = [
    {"name": "车间A-温湿度传感器01", "type": "温湿度传感器", "location": "车间A"},
    {"name": "车间A-电压采集器01", "type": "电压采集器", "location": "车间A"},
    {"name": "车间B-温湿度传感器01", "type": "温湿度传感器", "location": "车间B"},
    {"name": "车间B-综合监测终端01", "type": "综合监测终端", "location": "车间B"},
    {"name": "车间C-温湿度传感器01", "type": "温湿度传感器", "location": "车间C"},
    {"name": "车间C-电压采集器01", "type": "电压采集器", "location": "车间C"},
    {"name": "仓库-综合监测终端01", "type": "综合监测终端", "location": "仓库"},
    {"name": "配电房-电压采集器01", "type": "电压采集器", "location": "配电房"},
]


def seed_demo_devices(db: Session) -> None:
    """若数据库中没有设备，则写入一批演示设备。"""
    if db.query(Device).count() > 0:
        return
    import uuid

    for item in DEMO_DEVICES:
        device = Device(
            id="dev-" + uuid.uuid4().hex[:8],
            name=item["name"],
            type=item["type"],
            location=item["location"],
            enabled=True,
            thresholds=config.DEFAULT_THRESHOLDS,
            last_seen=None,
            created_at=now_utc(),
        )
        db.add(device)
    db.commit()
    logger.info("已写入 %d 台演示设备", len(DEMO_DEVICES))


# ---------------------------------------------------------------------------
# 数值生成
# ---------------------------------------------------------------------------
def _init_state() -> dict:
    return {
        "temperature": config.BASELINE["temperature"],
        "humidity": config.BASELINE["humidity"],
        "voltage": config.BASELINE["voltage"],
        "offline_until": None,  # datetime 或 None
        # 异常注入：{"metric":.., "cycles":.., "direction":"max"/"min"}
        "anomaly": None,
    }


def _walk(current: float, metric: str) -> float:
    """围绕基线的随机游走 + 轻微均值回归，并限制在物理合理区间。"""
    base = config.BASELINE[metric]
    step = config.WALK_STEP[metric]
    low, high = config.PHYSICAL_RANGE[metric]
    value = current + random.uniform(-step, step) + 0.05 * (base - current)
    return max(low, min(high, value))


def _inject_anomaly(device: Device, state: dict) -> None:
    """以一定概率为设备注入一段异常，使某指标明显越过阈值。"""
    if state["anomaly"] is not None:
        return
    if random.random() >= config.ANOMALY_PROBABILITY:
        return
    metric = random.choice(list(config.METRICS))
    direction = random.choice(("max", "min"))
    state["anomaly"] = {
        "metric": metric,
        "direction": direction,
        "cycles": random.randint(config.ANOMALY_MIN_CYCLES, config.ANOMALY_MAX_CYCLES),
    }
    logger.info("设备 %s 注入异常: %s %s", device.name, metric, direction)


def _apply_anomaly(device: Device, state: dict) -> None:
    """应用当前异常：把对应指标强制推出阈值区间（幅度 >= 10%）。"""
    anomaly = state["anomaly"]
    if anomaly is None:
        return
    metric = anomaly["metric"]
    low, high = config.PHYSICAL_RANGE[metric]
    threshold = (device.thresholds or {}).get(metric) or config.DEFAULT_THRESHOLDS[metric]
    min_v = threshold.get("min")
    max_v = threshold.get("max")

    if anomaly["direction"] == "max":
        bound = max_v if max_v is not None else config.DEFAULT_THRESHOLDS[metric]["max"]
        # 超出上限 15%~30%，确保达到 critical
        value = bound * (1.0 + random.uniform(0.15, 0.30))
    else:
        bound = min_v if min_v is not None else config.DEFAULT_THRESHOLDS[metric]["min"]
        value = bound * (1.0 - random.uniform(0.15, 0.30))

    state[metric] = max(low, min(high, value))

    anomaly["cycles"] -= 1
    if anomaly["cycles"] <= 0:
        logger.info("设备 %s 异常结束", device.name)
        state["anomaly"] = None


def _maybe_go_offline(state: dict) -> None:
    """以一定概率进入离线状态。"""
    if state["offline_until"] is not None:
        return
    if random.random() < config.OFFLINE_PROBABILITY:
        duration = random.uniform(config.OFFLINE_MIN_SECONDS, config.OFFLINE_MAX_SECONDS)
        state["offline_until"] = now_utc() + timedelta(seconds=duration)


def _is_offline(state: dict, now: datetime) -> bool:
    offline_until = state["offline_until"]
    if offline_until is None:
        return False
    if now >= offline_until:
        # 离线结束，恢复
        state["offline_until"] = None
        return False
    return True


def _generate_reading(device: Device, state: dict, now: datetime) -> MetricReading:
    """生成一条读数（会更新 state 中的随机游走值）。"""
    _inject_anomaly(device, state)
    # 随机游走
    state["temperature"] = _walk(state["temperature"], "temperature")
    state["humidity"] = _walk(state["humidity"], "humidity")
    state["voltage"] = _walk(state["voltage"], "voltage")
    # 覆盖异常值
    _apply_anomaly(device, state)

    return MetricReading(
        device_id=device.id,
        timestamp=now,
        temperature=round(state["temperature"], 2),
        humidity=round(state["humidity"], 2),
        voltage=round(state["voltage"], 2),
    )


# ---------------------------------------------------------------------------
# 单次采样周期
# ---------------------------------------------------------------------------
def _tick() -> None:
    global _last_stats_push, _last_cleanup
    now = now_utc()
    db: Session = SessionLocal()
    try:
        devices = db.query(Device).all()
        for device in devices:
            prev_status = _status_cache.get(device.id)
            state = _sim_state.setdefault(device.id, _init_state())

            if device.enabled and not _is_offline(state, now):
                reading = _generate_reading(device, state, now)
                db.add(reading)
                device.last_seen = now
                # 检测越界并生成告警
                created = evaluate_readings(db, device, reading)
                db.flush()
                status = compute_device_status(db, device, now)
                # 推送读数事件
                broadcaster.publish(
                    "metrics", reading_to_metrics_event(device.id, reading, status)
                )
                # 推送新告警事件
                for alm in created:
                    broadcaster.publish("alarm", alarm_to_dict(alm))
                # 概率进入离线（影响后续周期）
                _maybe_go_offline(state)
            else:
                # 设备禁用或处于离线期：不产生新数据
                status = compute_device_status(db, device, now)

            # 状态变化时推送 status 事件
            if status != prev_status:
                _status_cache[device.id] = status
                broadcaster.publish(
                    "status",
                    {
                        "device_id": device.id,
                        "status": status,
                        "last_seen": device.last_seen.isoformat() + "Z"
                        if device.last_seen
                        else None,
                    },
                )

        db.commit()

        # 周期性推送整体统计
        if _last_stats_push is None or (now - _last_stats_push).total_seconds() >= config.STATS_PUSH_INTERVAL_SECONDS:
            _last_stats_push = now
            broadcaster.publish("stats", compute_overview(db))

        # 周期性清理过期数据
        if _last_cleanup is None or (now - _last_cleanup).total_seconds() >= config.CLEANUP_INTERVAL_SECONDS:
            _last_cleanup = now
            _cleanup(db)
    except Exception:  # noqa: BLE001
        logger.exception("模拟器采样周期执行失败")
        db.rollback()
    finally:
        db.close()


def _cleanup(db: Session) -> None:
    """删除保留时长之外的时序数据。"""
    cutoff = now_utc() - timedelta(hours=config.DATA_RETENTION_HOURS)
    deleted = (
        db.query(MetricReading)
        .filter(MetricReading.timestamp < cutoff)
        .delete(synchronize_session=False)
    )
    db.commit()
    if deleted:
        logger.info("清理过期时序数据 %d 条", deleted)


# ---------------------------------------------------------------------------
# 后台任务生命周期
# ---------------------------------------------------------------------------
async def _run() -> None:
    logger.info("模拟器已启动，采样间隔 %.1f 秒", config.SAMPLE_INTERVAL_SECONDS)
    while True:
        try:
            _tick()
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001
            logger.exception("模拟器循环异常")
        await asyncio.sleep(config.SAMPLE_INTERVAL_SECONDS)


def start_simulator() -> None:
    """启动后台模拟任务（幂等）。"""
    global _task
    if _task is not None and not _task.done():
        return
    _task = asyncio.create_task(_run())
    logger.info("模拟设备数据生成器启动")


async def stop_simulator() -> None:
    """停止后台模拟任务。"""
    global _task
    if _task is None:
        return
    _task.cancel()
    try:
        await _task
    except asyncio.CancelledError:
        pass
    _task = None
    logger.info("模拟设备数据生成器已停止")
