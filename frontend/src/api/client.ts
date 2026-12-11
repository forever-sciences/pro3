import axios from 'axios';
import type {
  Alarm,
  Device,
  DeviceCreateInput,
  DeviceStat,
  DeviceUpdateInput,
  HistoryResponse,
  LatestReading,
  MetricKey,
  OverviewStats,
  StatsRange,
} from '../types';

/** axios 实例：所有请求都走相对路径 /api，由 Vite proxy（开发）/ nginx（生产）转发 */
export const apiClient = axios.create({
  baseURL: '/api',
  timeout: 15000,
});

/** 健康检查响应 */
export interface HealthResponse {
  status: string;
  time: string;
}

/** 设备列表查询参数 */
export interface DeviceQuery {
  status?: string;
  location?: string;
  search?: string;
}

/** 告警列表查询参数 */
export interface AlarmQuery {
  status?: string;
  device_id?: string;
  limit?: number;
}

/** 历史数据查询参数 */
export interface HistoryQuery {
  metric: MetricKey;
  start?: string;
  end?: string;
  limit?: number;
}

/** 系统健康检查 */
export async function getHealth(): Promise<HealthResponse> {
  const { data } = await apiClient.get<HealthResponse>('/health');
  return data;
}

/** 查询设备列表（支持状态 / 区域 / 关键字过滤） */
export async function getDevices(query: DeviceQuery = {}): Promise<Device[]> {
  const { data } = await apiClient.get<Device[]>('/devices', { params: query });
  return data;
}

/** 新增设备 */
export async function createDevice(input: DeviceCreateInput): Promise<Device> {
  const { data } = await apiClient.post<Device>('/devices', input);
  return data;
}

/** 获取单个设备详情 */
export async function getDevice(id: string): Promise<Device> {
  const { data } = await apiClient.get<Device>(`/devices/${id}`);
  return data;
}

/** 更新设备（部分字段） */
export async function updateDevice(id: string, input: DeviceUpdateInput): Promise<Device> {
  const { data } = await apiClient.put<Device>(`/devices/${id}`, input);
  return data;
}

/** 删除设备 */
export async function deleteDevice(id: string): Promise<void> {
  await apiClient.delete(`/devices/${id}`);
}

/** 获取设备最新读数 */
export async function getDeviceLatest(id: string): Promise<LatestReading> {
  const { data } = await apiClient.get<LatestReading>(`/devices/${id}/latest`);
  return data;
}

/** 查询设备历史数据（时间升序） */
export async function getDeviceHistory(id: string, query: HistoryQuery): Promise<HistoryResponse> {
  const { data } = await apiClient.get<HistoryResponse>(`/devices/${id}/history`, { params: query });
  return data;
}

/** 查询告警列表（created_at 倒序） */
export async function getAlarms(query: AlarmQuery = {}): Promise<Alarm[]> {
  const { data } = await apiClient.get<Alarm[]>('/alarms', { params: query });
  return data;
}

/** 确认单条告警 */
export async function acknowledgeAlarm(id: string): Promise<Alarm> {
  const { data } = await apiClient.post<Alarm>(`/alarms/${id}/ack`);
  return data;
}

/** 确认全部告警 */
export async function acknowledgeAllAlarms(): Promise<{ acknowledged: number }> {
  const { data } = await apiClient.post<{ acknowledged: number }>('/alarms/ack-all');
  return data;
}

/** 概览统计 */
export async function getOverviewStats(): Promise<OverviewStats> {
  const { data } = await apiClient.get<OverviewStats>('/stats/overview');
  return data;
}

/** 设备维度统计 */
export async function getDeviceStats(range: StatsRange): Promise<DeviceStat[]> {
  const { data } = await apiClient.get<DeviceStat[]>('/stats/devices', { params: { range } });
  return data;
}
