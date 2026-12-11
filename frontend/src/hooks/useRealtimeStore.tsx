import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useSSE } from './useSSE';
import type { SSEMessageHandler, SSEEventName } from './useSSE';
import * as api from '../api/client';
import type {
  Alarm,
  ConnectionState,
  Device,
  DeviceStatus,
  LatestReading,
  MetricsPayload,
  OverviewStats,
  SnapshotPayload,
  StatusPayload,
} from '../types';

/** 实时告警列表最大保留条数 */
const MAX_ALARMS = 200;

interface RealtimeContextValue {
  /** 设备列表（实时更新） */
  devices: Device[];
  /** 设备 id -> 设备 */
  devicesById: Map<string, Device>;
  /** 设备 id -> 最新读数缓存 */
  latestReadings: Record<string, LatestReading>;
  /** 告警列表（倒序，实时插入） */
  alarms: Alarm[];
  /** 概览统计 */
  overview: OverviewStats | null;
  /** SSE 连接状态 */
  connection: ConnectionState;
  /** 订阅底层 SSE 命名事件（供页面做实时曲线等自定义消费） */
  subscribe: (event: SSEEventName, handler: SSEMessageHandler) => () => void;
  /** 重新拉取全量数据（设备 / 统计 / 告警） */
  refreshAll: () => Promise<void>;
  /** 仅刷新设备列表 */
  refreshDevices: () => Promise<void>;
  /** 本地应用一台设备的变更（新增 / 编辑后） */
  applyDevice: (device: Device) => void;
  /** 本地移除一台设备（删除后） */
  removeDevice: (id: string) => void;
  /** 确认单条告警 */
  acknowledgeAlarm: (id: string) => Promise<void>;
  /** 确认全部告警 */
  acknowledgeAllAlarms: () => Promise<void>;
}

const RealtimeContext = createContext<RealtimeContextValue | null>(null);

/** 判断是否为普通对象 */
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function RealtimeProvider({ children }: { children: ReactNode }): JSX.Element {
  const [devices, setDevices] = useState<Device[]>([]);
  const [latestReadings, setLatestReadings] = useState<Record<string, LatestReading>>({});
  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const [overview, setOverview] = useState<OverviewStats | null>(null);

  /** 拉取全量数据 */
  const refreshAll = useCallback(async (): Promise<void> => {
    try {
      const [deviceList, stats, alarmList] = await Promise.all([
        api.getDevices(),
        api.getOverviewStats(),
        api.getAlarms({ limit: MAX_ALARMS }),
      ]);
      setDevices(deviceList);
      setOverview(stats);
      setAlarms(alarmList);
    } catch (error) {
      console.error('[realtime] 拉取全量数据失败', error);
    }
  }, []);

  const refreshDevices = useCallback(async (): Promise<void> => {
    try {
      setDevices(await api.getDevices());
    } catch (error) {
      console.error('[realtime] 刷新设备列表失败', error);
    }
  }, []);

  /** SSE 连接 + 断线重连后重新拉取 */
  const { state: connection, subscribe } = useSSE('/api/stream', refreshAll);

  /** 本地更新某台设备的实时状态 */
  const patchDeviceLive = useCallback((deviceId: string, status: DeviceStatus, lastSeen: string): void => {
    setDevices((prev) =>
      prev.map((device) => (device.id === deviceId ? { ...device, status, last_seen: lastSeen } : device)),
    );
  }, []);

  /** 为设备补充实时读数缓存 */
  const applyReading = useCallback((payload: MetricsPayload): void => {
    const reading: LatestReading = {
      device_id: payload.device_id,
      timestamp: payload.timestamp,
      temperature: payload.temperature,
      humidity: payload.humidity,
      voltage: payload.voltage,
    };
    setLatestReadings((prev) => ({ ...prev, [payload.device_id]: reading }));
  }, []);

  /** 合并告警到列表（去重 + 倒序 + 上限） */
  const mergeAlarm = useCallback((alarm: Alarm): void => {
    setAlarms((prev) => {
      const rest = prev.filter((item) => item.id !== alarm.id);
      return [alarm, ...rest].slice(0, MAX_ALARMS);
    });
  }, []);

  /** 首次加载 */
  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  /** 订阅 SSE 命名事件 */
  useEffect(() => {
    const offs: Array<() => void> = [];

    offs.push(
      subscribe('snapshot', (data: unknown) => {
        if (!isObject(data) || !Array.isArray(data.devices) || !isObject(data.stats)) return;
        const payload = data as unknown as SnapshotPayload;
        setDevices(payload.devices);
        setOverview(payload.stats);
      }),
    );

    offs.push(
      subscribe('metrics', (data: unknown) => {
        if (!isObject(data) || typeof data.device_id !== 'string') return;
        const payload = data as unknown as MetricsPayload;
        applyReading(payload);
        patchDeviceLive(payload.device_id, payload.status, payload.timestamp);
      }),
    );

    offs.push(
      subscribe('status', (data: unknown) => {
        if (!isObject(data) || typeof data.device_id !== 'string') return;
        const payload = data as unknown as StatusPayload;
        patchDeviceLive(payload.device_id, payload.status, payload.last_seen);
      }),
    );

    offs.push(
      subscribe('alarm', (data: unknown) => {
        if (!isObject(data) || typeof data.id !== 'string') return;
        mergeAlarm(data as unknown as Alarm);
      }),
    );

    offs.push(
      subscribe('stats', (data: unknown) => {
        if (!isObject(data)) return;
        setOverview(data as unknown as OverviewStats);
      }),
    );

    return () => offs.forEach((off) => off());
  }, [subscribe, applyReading, patchDeviceLive, mergeAlarm]);

  const applyDevice = useCallback((device: Device): void => {
    setDevices((prev) => {
      const exists = prev.some((item) => item.id === device.id);
      if (exists) {
        return prev.map((item) => (item.id === device.id ? device : item));
      }
      return [...prev, device];
    });
  }, []);

  const removeDevice = useCallback((id: string): void => {
    setDevices((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const acknowledgeAlarm = useCallback(async (id: string): Promise<void> => {
    const updated = await api.acknowledgeAlarm(id);
    mergeAlarm(updated);
  }, [mergeAlarm]);

  const acknowledgeAllAlarms = useCallback(async (): Promise<void> => {
    await api.acknowledgeAllAlarms();
    const now = new Date().toISOString();
    setAlarms((prev) =>
      prev.map((alarm) =>
        alarm.status === 'active' ? { ...alarm, status: 'acknowledged', acknowledged_at: now } : alarm,
      ),
    );
    // 统计随之变化，重新拉取概览
    try {
      setOverview(await api.getOverviewStats());
    } catch (error) {
      console.error('[realtime] 刷新概览统计失败', error);
    }
  }, []);

  const devicesById = useMemo(() => {
    const map = new Map<string, Device>();
    devices.forEach((device) => map.set(device.id, device));
    return map;
  }, [devices]);

  const value = useMemo<RealtimeContextValue>(
    () => ({
      devices,
      devicesById,
      latestReadings,
      alarms,
      overview,
      connection,
      subscribe,
      refreshAll,
      refreshDevices,
      applyDevice,
      removeDevice,
      acknowledgeAlarm,
      acknowledgeAllAlarms,
    }),
    [
      devices,
      devicesById,
      latestReadings,
      alarms,
      overview,
      connection,
      subscribe,
      refreshAll,
      refreshDevices,
      applyDevice,
      removeDevice,
      acknowledgeAlarm,
      acknowledgeAllAlarms,
    ],
  );

  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

/** 读取全局实时状态 */
export function useRealtime(): RealtimeContextValue {
  const ctx = useContext(RealtimeContext);
  if (!ctx) {
    throw new Error('useRealtime 必须在 RealtimeProvider 内部使用');
  }
  return ctx;
}
