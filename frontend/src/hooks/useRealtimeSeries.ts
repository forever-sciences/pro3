import { useEffect, useState } from 'react';
import { useRealtime } from './useRealtimeStore';
import type { DeviceStatus, MetricsPayload } from '../types';

/** 实时曲线上的一个采样点（同时保留三类指标，便于切换） */
export interface SeriesPoint {
  time: number;
  temperature: number | null;
  humidity: number | null;
  voltage: number | null;
  status: DeviceStatus;
}

export type SeriesMap = Record<string, SeriesPoint[]>;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * 维护实时曲线缓冲：
 * - 订阅 SSE metrics 事件
 * - 每个设备最多保留最近 maxPoints 个采样点，超出移除最早的点
 * @param deviceId 传入则只缓冲该设备；null 表示缓冲所有设备（大屏多设备曲线）
 */
export function useRealtimeSeries(deviceId: string | null, maxPoints = 60): SeriesMap {
  const { subscribe } = useRealtime();
  const [series, setSeries] = useState<SeriesMap>({});

  useEffect(() => {
    const off = subscribe('metrics', (data: unknown) => {
      if (!isObject(data) || typeof data.device_id !== 'string') return;
      const payload = data as unknown as MetricsPayload;
      if (deviceId && payload.device_id !== deviceId) return;

      const point: SeriesPoint = {
        time: new Date(payload.timestamp).getTime(),
        temperature: payload.temperature,
        humidity: payload.humidity,
        voltage: payload.voltage,
        status: payload.status,
      };

      setSeries((prev) => {
        const list = prev[payload.device_id] ?? [];
        const next = [...list, point].slice(-maxPoints);
        return { ...prev, [payload.device_id]: next };
      });
    });
    return off;
  }, [subscribe, deviceId, maxPoints]);

  return series;
}
