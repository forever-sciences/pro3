import { useCallback, useEffect, useMemo, useState } from 'react';
import EChart from '../components/EChart';
import MetricTabs from '../components/MetricTabs';
import { useRealtime } from '../hooks/useRealtimeStore';
import * as api from '../api/client';
import { buildTimeLineOption, type LineSeries } from '../utils/chart';
import { downloadCsv } from '../utils/csv';
import { formatDateTime, metricLabel, metricUnit } from '../utils/format';
import type { MetricKey, MetricPoint } from '../types';

type RangeKey = '1h' | '24h' | '7d' | 'custom';

const RANGE_OPTIONS: Array<{ value: RangeKey; label: string; hours: number }> = [
  { value: '1h', label: '最近 1 小时', hours: 1 },
  { value: '24h', label: '最近 24 小时', hours: 24 },
  { value: '7d', label: '最近 7 天', hours: 24 * 7 },
];

/** 表格最多展示的行数 */
const MAX_TABLE_ROWS = 200;

/** 历史数据查询 */
export default function History(): JSX.Element {
  const { devices } = useRealtime();
  const [deviceId, setDeviceId] = useState('');
  const [metric, setMetric] = useState<MetricKey>('temperature');
  const [rangeKey, setRangeKey] = useState<RangeKey>('1h');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [points, setPoints] = useState<MetricPoint[]>([]);
  const [loading, setLoading] = useState(false);

  // 设备列表就绪后默认选中第一台
  useEffect(() => {
    if (!deviceId && devices.length > 0) {
      setDeviceId(devices[0].id);
    }
  }, [devices, deviceId]);

  const query = useCallback(async (): Promise<void> => {
    if (!deviceId) return;
    let start: string | undefined;
    let end: string | undefined;
    const now = new Date();
    if (rangeKey === 'custom') {
      if (customStart) start = new Date(customStart).toISOString();
      if (customEnd) end = new Date(customEnd).toISOString();
    } else {
      const preset = RANGE_OPTIONS.find((item) => item.value === rangeKey);
      const hours = preset ? preset.hours : 1;
      start = new Date(now.getTime() - hours * 3600 * 1000).toISOString();
      end = now.toISOString();
    }
    setLoading(true);
    try {
      const result = await api.getDeviceHistory(deviceId, { metric, start, end, limit: 500 });
      setPoints(result.points);
    } catch (error) {
      console.error('[history] 查询失败', error);
      setPoints([]);
    } finally {
      setLoading(false);
    }
  }, [deviceId, metric, rangeKey, customStart, customEnd]);

  const chartOption = useMemo(() => {
    const deviceName = devices.find((device) => device.id === deviceId)?.name ?? deviceId;
    const series: LineSeries[] = [
      {
        name: `${deviceName} · ${metricLabel(metric)}`,
        data: points.map((point) => [new Date(point.timestamp).getTime(), point.value] as [number, number]),
      },
    ];
    return buildTimeLineOption(series, metric, { showSymbol: points.length <= 80 });
  }, [points, metric, devices, deviceId]);

  const tableRows = points.slice(0, MAX_TABLE_ROWS);

  const handleExport = (): void => {
    if (points.length === 0) return;
    const deviceName = devices.find((device) => device.id === deviceId)?.name ?? deviceId;
    downloadCsv(
      `history_${deviceName}_${metric}.csv`,
      ['序号', '时间', '指标', '数值', `单位`],
      points.map((point, index) => [index + 1, formatDateTime(point.timestamp), metricLabel(metric), point.value, metricUnit(metric)]),
    );
  };

  return (
    <div className="page">
      <div className="page__header">
        <h1 className="page__title">历史数据查询</h1>
      </div>

      <div className="panel">
        <div className="toolbar toolbar--wrap">
          <select className="select" value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
            <option value="">请选择设备</option>
            {devices.map((device) => (
              <option key={device.id} value={device.id}>
                {device.name}
              </option>
            ))}
          </select>
          <MetricTabs value={metric} onChange={setMetric} />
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
          <button type="button" className="btn btn--primary" onClick={() => void query()} disabled={loading || !deviceId}>
            {loading ? '查询中…' : '查询'}
          </button>
          <button type="button" className="btn btn--ghost" onClick={handleExport} disabled={points.length === 0}>
            导出 CSV
          </button>
        </div>

        <div className="panel__meta" style={{ marginTop: 8 }}>
          共 {points.length} 个数据点{points.length > MAX_TABLE_ROWS ? `（表格仅展示前 ${MAX_TABLE_ROWS} 条）` : ''}
        </div>

        {points.length === 0 ? (
          <div className="empty">{loading ? '加载中…' : '暂无数据，请选择设备与时间范围后查询'}</div>
        ) : (
          <EChart option={chartOption} height={340} notMerge />
        )}
      </div>

      {points.length > 0 ? (
        <div className="panel">
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>时间</th>
                <th>指标</th>
                <th>数值</th>
              </tr>
            </thead>
            <tbody>
              {tableRows.map((point, index) => (
                <tr key={`${point.timestamp}-${index}`}>
                  <td>{index + 1}</td>
                  <td>{formatDateTime(point.timestamp)}</td>
                  <td>{metricLabel(metric)}</td>
                  <td>
                    {point.value}
                    {metricUnit(metric)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
