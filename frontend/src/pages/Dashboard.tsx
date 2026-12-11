import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import EChart from '../components/EChart';
import KpiCard from '../components/KpiCard';
import MetricTabs from '../components/MetricTabs';
import { DeviceStatusBadge, AlarmLevelBadge } from '../components/Badge';
import { useRealtime } from '../hooks/useRealtimeStore';
import { useRealtimeSeries } from '../hooks/useRealtimeSeries';
import { buildTimeLineOption, type LineSeries } from '../utils/chart';
import { formatNumber, formatTime, metricLabel, metricUnit } from '../utils/format';
import type { MetricKey } from '../types';

/** 监控大屏 */
export default function Dashboard(): JSX.Element {
  const navigate = useNavigate();
  const { devices, devicesById, latestReadings, alarms, overview } = useRealtime();
  const series = useRealtimeSeries(null, 60);
  const [metric, setMetric] = useState<MetricKey>('temperature');

  const chartOption = useMemo(() => {
    const list: LineSeries[] = Object.entries(series).map(([deviceId, points]) => ({
      name: devicesById.get(deviceId)?.name ?? deviceId,
      data: points.flatMap((point) => {
        const value = point[metric];
        return value === null ? [] : [[point.time, value] as [number, number]];
      }),
    }));
    return buildTimeLineOption(list, metric);
  }, [series, devicesById, metric]);

  const recentAlarms = alarms.slice(0, 8);

  return (
    <div className="page">
      <div className="page__header">
        <h1 className="page__title">监控大屏</h1>
        <span className="page__desc">实时设备状态 · 采样曲线 · 异常告警</span>
      </div>

      <section className="kpi-grid">
        <KpiCard title="设备总数" value={overview?.total_devices ?? '--'} tone="accent" />
        <KpiCard title="在线设备" value={overview?.online_devices ?? '--'} tone="online" />
        <KpiCard title="离线设备" value={overview?.offline_devices ?? '--'} tone="offline" />
        <KpiCard title="告警设备" value={overview?.alarm_devices ?? '--'} tone="alarm" />
        <KpiCard title="未确认告警" value={overview?.active_alarms ?? '--'} tone="warning" />
        <KpiCard title="数据采样量" value={overview?.sample_count ?? '--'} tone="default" />
        <KpiCard
          title="平均温度"
          value={formatNumber(overview?.avg_temperature ?? null, 1)}
          unit="℃"
          tone="default"
        />
        <KpiCard
          title="平均湿度"
          value={formatNumber(overview?.avg_humidity ?? null, 1)}
          unit="%"
          tone="default"
        />
        <KpiCard
          title="平均电压"
          value={formatNumber(overview?.avg_voltage ?? null, 1)}
          unit="V"
          tone="default"
        />
      </section>

      <section className="panel">
        <div className="panel__header">
          <h2 className="panel__title">多设备实时曲线（最近 60 个采样点）</h2>
          <MetricTabs value={metric} onChange={setMetric} />
        </div>
        {Object.keys(series).length === 0 ? (
          <div className="empty">等待实时数据推送…（连接建立后将自动绘制曲线）</div>
        ) : (
          <EChart option={chartOption} height={360} />
        )}
      </section>

      <div className="two-col">
        <section className="panel">
          <div className="panel__header">
            <h2 className="panel__title">设备状态</h2>
            <span className="panel__meta">共 {devices.length} 台</span>
          </div>
          {devices.length === 0 ? (
            <div className="empty">暂无设备</div>
          ) : (
            <div className="device-grid">
              {devices.map((device) => {
                const reading = latestReadings[device.id];
                return (
                  <button
                    key={device.id}
                    type="button"
                    className={`device-card device-card--${device.status}`}
                    onClick={() => navigate(`/devices/${device.id}`)}
                  >
                    <div className="device-card__top">
                      <span className="device-card__name">{device.name}</span>
                      <DeviceStatusBadge status={device.status} />
                    </div>
                    <div className="device-card__location">{device.location || '未分配区域'}</div>
                    <div className="device-card__metrics">
                      <span>
                        温 <b>{formatNumber(reading?.temperature ?? null, 1)}</b>
                      </span>
                      <span>
                        湿 <b>{formatNumber(reading?.humidity ?? null, 1)}</b>
                      </span>
                      <span>
                        压 <b>{formatNumber(reading?.voltage ?? null, 1)}</b>
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel__header">
            <h2 className="panel__title">最近告警</h2>
            <span className="panel__meta">最新 {recentAlarms.length} 条</span>
          </div>
          {recentAlarms.length === 0 ? (
            <div className="empty">暂无告警</div>
          ) : (
            <ul className="alarm-feed">
              {recentAlarms.map((alarm) => (
                <li key={alarm.id} className={`alarm-feed__item alarm-feed__item--${alarm.level}`}>
                  <div className="alarm-feed__row">
                    <span className="alarm-feed__device">{alarm.device_name}</span>
                    <AlarmLevelBadge level={alarm.level} />
                  </div>
                  <div className="alarm-feed__msg">
                    {metricLabel(alarm.metric)} {alarm.value}
                    {metricUnit(alarm.metric)} 越界（{alarm.threshold.min}~{alarm.threshold.max}）
                  </div>
                  <div className="alarm-feed__time">{formatTime(alarm.created_at)}</div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
