"""FastAPI 应用入口。

职责：配置日志、CORS、生命周期（初始化数据库 + 启动/停止模拟器）、注册路由。
"""

import logging
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import config
from .database import SessionLocal, init_db, to_iso, now_utc
from .routers import alarms, devices, metrics, stats, stream
from .simulator import seed_demo_devices, start_simulator, stop_simulator

# 日志配置（中文输出关键事件）
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("monitor.main")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """应用生命周期：启动时初始化并拉起模拟器，关闭时停止模拟器。"""
    logger.info("服务启动中，正在初始化数据库与模拟器 ...")
    init_db()

    db = SessionLocal()
    try:
        seed_demo_devices(db)
    finally:
        db.close()

    start_simulator()
    logger.info("服务启动完成，监听 0.0.0.0:8000")
    try:
        yield
    finally:
        await stop_simulator()
        logger.info("服务已关闭")


app = FastAPI(
    title="实时物联网设备监控平台",
    description="智慧工厂场景：设备模拟、时序监控、阈值告警与 SSE 实时推送",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS：开发阶段允许所有来源
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)


@app.get("/api/health", tags=["health"])
def health():
    """健康检查。"""
    return {"status": "ok", "time": to_iso(now_utc())}


# 注册业务路由，统一前缀 /api
for router in (devices.router, metrics.router, alarms.router, stats.router, stream.router):
    app.include_router(router, prefix="/api")


if __name__ == "__main__":
    # 便于 `python -m app.main` 直接启动
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=False)
