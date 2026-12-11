"""全局常量配置。

集中管理采样间隔、离线判定超时、默认阈值、数据保留时长等参数，
便于统一调整模拟器与告警逻辑的行为。
"""

import os
from pathlib import Path

# ---------------------------------------------------------------------------
# 路径与数据库
# ---------------------------------------------------------------------------
# backend/ 根目录（config.py 位于 backend/app/config.py）
BASE_DIR = Path(__file__).resolve().parent.parent
# sqlite 数据目录：本地为 backend/data，容器内为 /app/data
DATA_DIR = Path(os.getenv("DATA_DIR", BASE_DIR / "data"))
DB_PATH = DATA_DIR / "monitor.db"
# 允许通过环境变量覆盖数据库地址（例如指向挂载卷）
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{DB_PATH.as_posix()}")

# ---------------------------------------------------------------------------
# 模拟器参数
# ---------------------------------------------------------------------------
# 每个采样周期的间隔（秒）
SAMPLE_INTERVAL_SECONDS = 2.0
# 异常注入概率（每个设备每个周期）
ANOMALY_PROBABILITY = 0.02
# 异常持续周期数范围（5~10 个周期）
ANOMALY_MIN_CYCLES = 5
ANOMALY_MAX_CYCLES = 10
# 设备进入离线的概率（每个设备每个周期）
OFFLINE_PROBABILITY = 0.005
# 离线持续时长范围（秒）
OFFLINE_MIN_SECONDS = 10
OFFLINE_MAX_SECONDS = 30

# 各指标的基线（随机游走围绕该值波动）
BASELINE = {"temperature": 25.0, "humidity": 55.0, "voltage": 220.0}
# 各指标的随机游走步长
WALK_STEP = {"temperature": 1.0, "humidity": 1.5, "voltage": 1.2}
# 物理合理区间
PHYSICAL_RANGE = {
    "temperature": (-20.0, 120.0),
    "humidity": (0.0, 100.0),
    "voltage": (0.0, 300.0),
}

# ---------------------------------------------------------------------------
# 设备状态与告警
# ---------------------------------------------------------------------------
# last_seen 超过该秒数视为离线
OFFLINE_TIMEOUT_SECONDS = 15
# 超出阈值幅度达到该比例判定为 critical，否则 warning
CRITICAL_RATIO = 0.10

# 全局默认阈值（新建设备未指定时使用）
DEFAULT_THRESHOLDS = {
    "temperature": {"min": 10.0, "max": 80.0},
    "humidity": {"min": 20.0, "max": 90.0},
    "voltage": {"min": 200.0, "max": 240.0},
}

# ---------------------------------------------------------------------------
# SSE 推送与数据保留
# ---------------------------------------------------------------------------
# stats 事件推送间隔（秒）
STATS_PUSH_INTERVAL_SECONDS = 5.0
# 心跳注释间隔（秒）
KEEPALIVE_INTERVAL_SECONDS = 15.0
# 时序数据保留时长（小时）
DATA_RETENTION_HOURS = 24
# 清理任务间隔（秒）
CLEANUP_INTERVAL_SECONDS = 60.0

# ---------------------------------------------------------------------------
# 查询接口默认/上限
# ---------------------------------------------------------------------------
HISTORY_DEFAULT_LIMIT = 500
HISTORY_MAX_LIMIT = 5000
ALARM_DEFAULT_LIMIT = 100
ALARM_MAX_LIMIT = 1000

# 指标中文名与单位（用于生成告警描述）
METRIC_LABELS = {"temperature": "温度", "humidity": "湿度", "voltage": "电压"}
METRIC_UNITS = {"temperature": "°C", "humidity": "%", "voltage": "V"}
# 合法指标列表
METRICS = ("temperature", "humidity", "voltage")

# stats/devices 支持的时间范围
RANGE_SECONDS = {"1h": 3600, "24h": 86400, "7d": 604800}
