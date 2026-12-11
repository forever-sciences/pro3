/**
 * 全局类型定义：与后端接口契约保持一致（字段名不可随意更改）。
 */

/** 设备状态：在线 / 离线 / 告警 */
export type DeviceStatus = 'online' | 'offline' | 'alarm';

/** 指标键：温度 / 湿度 / 电压 */
export type MetricKey = 'temperature' | 'humidity' | 'voltage';

/** 告警级别 */
export type AlarmLevel = 'warning' | 'critical';

/** 告警状态：未确认 / 已确认 */
export type AlarmStatus = 'active' | 'acknowledged';

/** 阈值上下限 */
export interface MetricThreshold {
  min: number;
  max: number;
}

/** 三类指标的阈值配置 */
export interface DeviceThresholds {
  temperature: MetricThreshold;
  humidity: MetricThreshold;
  voltage: MetricThreshold;
}

/** 设备 */
export interface Device {
  id: string;
  name: string;
  type: string;
  location: string;
  status: DeviceStatus;
  enabled: boolean;
  thresholds: DeviceThresholds;
  last_seen: string | null;
  created_at: string;
}

/** 单个时序采样点 */
export interface MetricPoint {
  timestamp: string;
  value: number;
}

/** 告警 */
export interface Alarm {
  id: string;
  device_id: string;
  device_name: string;
  metric: MetricKey;
  value: number;
  threshold: MetricThreshold;
  level: AlarmLevel;
  message: string;
  status: AlarmStatus;
  created_at: string;
  acknowledged_at: string | null;
}

/** 概览统计 */
export interface OverviewStats {
  total_devices: number;
  online_devices: number;
  offline_devices: number;
  alarm_devices: number;
  active_alarms: number;
  acknowledged_alarms: number;
  avg_temperature: number | null;
  avg_humidity: number | null;
  avg_voltage: number | null;
  sample_count: number;
  uptime_seconds: number;
}

/** 单设备运行统计 */
export interface DeviceStat {
  device_id: string;
  name: string;
  location: string;
  status: string;
  samples: number;
  avg_temperature: number;
  avg_humidity: number;
  avg_voltage: number;
  min_temperature: number;
  max_temperature: number;
  alarm_count: number;
  online_rate: number;
}

/** 设备最新读数 */
export interface LatestReading {
  device_id: string;
  timestamp: string | null;
  temperature: number | null;
  humidity: number | null;
  voltage: number | null;
}

/** 历史数据响应 */
export interface HistoryResponse {
  device_id: string;
  metric: MetricKey;
  points: MetricPoint[];
}

/** 创建设备入参 */
export interface DeviceCreateInput {
  name: string;
  type?: string;
  location?: string;
  thresholds?: DeviceThresholds;
}

/** 更新设备入参（部分字段） */
export interface DeviceUpdateInput {
  name?: string;
  type?: string;
  location?: string;
  enabled?: boolean;
  thresholds?: DeviceThresholds;
}

/** 统计时间范围 */
export type StatsRange = '1h' | '24h' | '7d';

/** SSE 连接状态 */
export type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

/** ------- SSE 事件负载 ------- */

/** snapshot：连接建立时推送一次 */
export interface SnapshotPayload {
  devices: Device[];
  stats: OverviewStats;
}

/** metrics：每次采样 */
export interface MetricsPayload {
  device_id: string;
  timestamp: string;
  temperature: number | null;
  humidity: number | null;
  voltage: number | null;
  status: DeviceStatus;
}

/** status：设备状态变化 */
export interface StatusPayload {
  device_id: string;
  status: DeviceStatus;
  last_seen: string;
}
