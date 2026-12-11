import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import EChart from '../components/EChart';
import MetricTabs from '../components/MetricTabs';
import KpiCard from '../components/KpiCard';
import { AlarmLevelBadge, DeviceStatusBadge } from '../components/Badge';
import { useRealtime } from '../hooks/useRealtimeStore';
import { useRealtimeSeries } from '../hooks/useRealtimeSeries';
import * as api from '../api/client';
import { buildTimeLineOption, type LineSeries } from '../utils/chart';
import { formatDateTime, formatNumber, formatTime, metricLabel, metricUnit } from '../utils/format';
import type { Device, LatestReading, MetricKey, MetricPoint } from '../types';

type RangeKey = '1h' | '24h' | '7d' | 'custom';

const RANGE_OPTIONS: Array<{ value: RangeKey; label: string; hours: number }> = [
  { value: '1h', label: '最近 1 小时', hours: 1 },
  { value: '24h', label: '最近 24 小时', hours: 24 },
  { value: '7d', label: '最近 7 天', hours: 24 * 7 },
];

/** 设备详情 */
export default function DeviceDetail(): JSX.Element {
  const { id = '' } = useParams<{ id: string }>();
  const { devicesById, latestReadings, alarms, acknowledgeAlarm } = useRealtime();

  const [fetchedDevice, setFetchedDevice] = useState<Device | null>(null);
  const [fetchedReading, setFetchedReading] = useState<LatestReading | null>(null);
  const [realtimeMetric, setRealtimeMetric] = useState<MetricKey>('temperature');

  const [historyMetric, setHistoryMetric] = useState<MetricKey>('temperature');
  const [rangeKey, setRangeKey] = useState<RangeKey>('1h');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [historyPoints, setHistoryPoints] = useState<MetricPoint[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const device = devicesById.get(id) ?? fetchedDevice;
  const reading = latestReadings[id] ?? fetchedReading;
  const deviceAlarms = useMemo(() => alarms.filter((alarm) => alarm.device_id === id), [alarms, id]);
  const activeAlarms = useMemo(() => deviceAlarms.filter((alarm) => alarm.status === 'active'), [deviceAlarms]);

  const realtimeSeries = useRealtimeSeries(id, 60);

  // 拉取设备详情与最新读数
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    void (async () => {
      try {
        const [deviceData, readingData] = await Promise.all([api.getDevice(id), api.getDeviceLatest(id)]);
        if (!cancelled) {
          setFetchedDevice(deviceData);
          setFetchedReading(readingData);
        }
      } catch (error) {
        console.error('[device] 加载设备详情失败', error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const runHistory = useCallback(
    async (metric: MetricKey, range: RangeKey, startInput: string, endInput: string): Promise<void> => {
      if (!id) return;
      let start: string | undefined;
      let end: string | undefined;
      const now = new Date();
      if (range === 'custom') {
        if (startInput) start = new Date(startInput).toISOString();
        if (endInput) end = new Date(endInput).toISOString();
      } else {
        const preset = RANGE_OPTIONS.find((item) => item.value === range);
        const hours = preset ? preset.hours : 1;
        start = new Date(now.getTime() - hours * 3600 * 1000).toISOString();
        end = now.toISOString();
      }
      setHistoryLoading(true);
      try {
        const result = await api.getDeviceHistory(id, { metric, start, end, limit: 500 });
        setHistoryPoints(result.points);
      } catch (error) {
        console.error('[device] 查询历史数据失败', error);
        setHistoryPoints([]);
      } finally {
        setHistoryLoading(false);
      }
    },
    [id],
  );

  // 进入页面默认查询一次（runHistory 随 id 变化而重建）
  useEffect(() => {
    void runHistory(historyMetric, rangeKey, customStart, customEnd);
  }, [runHistory]);

  const realtimeOption = useMemo(() => {
    const points = realtimeSeries[id] ?? [];
    const series: LineSeries[] = [
      {
        name: `${device?.name ?? id} · ${metricLabel(realtimeMetric)}`,
        data: points.flatMap((point) => {
          const value = point[realtimeMetric];
          return value === null ? [] : [[point.time, value] as [number, number]];
        }),
      },
    ];
    return buildTimeLineOption(series, realtimeMetric);
  }, [realtimeSeries, id, device, realtimeMetric]);

  const historyOption = useMemo(() => {
    const series: LineSeries[] = [
      {
        name: `${device?.name ?? id} · ${metricLabel(historyMetric)}`,
        data: historyPoints.map((point) => [new Date(point.timestamp).getTime(), point.value] as [number, number]),
      },
    ];
    return buildTimeLineOption(series, historyMetric, { showSymbol: historyPoints.length <= 80 });
  }, [historyPoints, historyMetric, device, id]);

  if (!device) {
    return (
      <div className="page">
        <div className="empty">
          未找到该设备 <Link to="/devices">返回设备列表</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page__header">
        <div>
          <h1 className="page__title">
            <Link to="/devices" className="page__back">
              ‹
            </Link>
            {device.name}
            <span style={{ marginLeft: 12 }}>
              <DeviceStatusBadge status={device.status} />
            </span>
          </h1>
          <span className="page__desc">
            {device.type || '未分类'} · {device.location || '未分配区域'} · 最后上报 {formatDateTime(device.last_seen)}
          </span>
        </div>
      </div>

      <section className="kpi-grid kpi-grid--4">
        <KpiCard title="温度" value={formatNumber(reading?.temperature ?? null, 1)} unit="℃" tone="alarm" />
        <KpiCard title="湿度" value={formatNumber(reading?.humidity ?? null, 1)} unit="%" tone="online" />
        <KpiCard title="电压" value={formatNumber(reading?.voltage ?? null, 1)} unit="V" tone="accent" />
        <KpiCard
          title="未确认告警"
          value={activeAlarms.length}
          tone={activeAlarms.length > 0 ? 'warning' : 'default'}
          hint={`累计告警 ${deviceAlarms.length} 条`}
        />
      </section>

      <section className="panel">
        <div className="panel__header">
          <h2 className="panel__title">实时曲线（最近 60 个采样点）</h2>
          <MetricTabs value={realtimeMetric} onChange={setRealtimeMetric} />
        </div>
        {(realtimeSeries[id] ?? []).length === 0 ? (
          <div className="empty">等待实时数据推送…</div>
        ) : (
          <EChart option={realtimeOption} height={320} />
        )}
      </section>

      <section className="panel">
        <div className="panel__header">
          <h2 className="panel__title">历史数据查询</h2>
          <span className="panel__meta">共 {historyPoints.length} 个数据点</span>
        </div>
        <div className="toolbar toolbar--wrap">
          <MetricTabs value={historyMetric} onChange={setHistoryMetric} />
          <select className="select" value={rangeKey} onChange={(e) => setRangeKey(e.target.value as RangeKey)}>
            {RANGE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
            <option value="custom">自定义时间段</option>
          </select>
          {rangeKey === 'custom' ? (
            <>
              <input
                className="input"
                type="datetime-local"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
              />
              <span className="toolbar__sep">至</span>
              <input
                className="input"
                type="datetime-local"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
              />
            </>
          ) : null}
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => void runHistory(historyMetric, rangeKey, customStart, customEnd)}
            disabled={historyLoading}
          >
            {historyLoading ? '查询中…' : '查询'}
          </button>
        </div>
        {historyPoints.length === 0 ? (
          <div className="empty">{historyLoading ? '加载中…' : '暂无历史数据'}</div>
        ) : (
          <EChart option={historyOption} height={320} notMerge />
        )}
      </section>

      <section className="panel">
        <div className="panel__header">
          <h2 className="panel__title">未确认告警</h2>
          <span className="panel__meta">{activeAlarms.length} 条</span>
        </div>
        {activeAlarms.length === 0 ? (
          <div className="empty">该设备暂无未确认告警</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>时间</th>
                <th>指标</th>
                <th>触发值</th>
                <th>阈值</th>
                <th>级别</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {activeAlarms.map((alarm) => (
                <tr key={alarm.id}>
                  <td>{formatTime(alarm.created_at)}</td>
                  <td>{metricLabel(alarm.metric)}</td>
                  <td>
                    {alarm.value}
                    {metricUnit(alarm.metric)}
                  </td>
                  <td>
                    {alarm.threshold.min} ~ {alarm.threshold.max}
                  </td>
                  <td>
                    <AlarmLevelBadge level={alarm.level} />
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn--link"
                      onClick={() => void acknowledgeAlarm(alarm.id)}
                    >
                      确认
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
