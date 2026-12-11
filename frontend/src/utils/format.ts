import type { MetricKey } from '../types';

/** 指标中文名映射 */
const METRIC_LABELS: Record<MetricKey, string> = {
  temperature: '温度',
  humidity: '湿度',
  voltage: '电压',
};

/** 指标单位映射 */
const METRIC_UNITS: Record<MetricKey, string> = {
  temperature: '℃',
  humidity: '%',
  voltage: 'V',
};

/** 所有指标 */
export const METRIC_KEYS: MetricKey[] = ['temperature', 'humidity', 'voltage'];

export function metricLabel(metric: MetricKey): string {
  return METRIC_LABELS[metric];
}

export function metricUnit(metric: MetricKey): string {
  return METRIC_UNITS[metric];
}

/** 格式化日期时间（如 2026-12-02 14:05:30） */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--';
  return d.toLocaleString('zh-CN', { hour12: false });
}

/** 仅格式化时间部分（如 14:05:30） */
export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--';
  return d.toLocaleTimeString('zh-CN', { hour12: false });
}

/** 数值格式化，保留指定位数小数 */
export function formatNumber(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '--';
  return value.toFixed(digits);
}

/** 百分比格式化 */
export function formatPercent(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '--';
  return `${(value * 100).toFixed(digits)}%`;
}

/** 运行时长格式化（如 3天 2小时 15分） */
export function formatUptime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '--';
  const total = Math.floor(seconds);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (days > 0) return `${days}天 ${hours}小时`;
  if (hours > 0) return `${hours}小时 ${minutes}分`;
  return `${minutes}分 ${total % 60}秒`;
}

/** 把 Date 转成后端可接受的 ISO8601 字符串 */
export function toIso(date: Date): string {
  return date.toISOString();
}
