import { useEffect, useMemo, useState } from 'react';
import EChart from '../components/EChart';
import * as api from '../api/client';
import { buildBarOption } from '../utils/chart';
import { formatNumber, formatPercent } from '../utils/format';
import type { DeviceStat, StatsRange } from '../types';

const RANGE_OPTIONS: Array<{ value: StatsRange; label: string }> = [
  { value: '1h', label: '最近 1 小时' },
  { value: '24h', label: '最近 24 小时' },
  { value: '7d', label: '最近 7 天' },
];

/** 运行统计 */
export default function Stats(): JSX.Element {
  const [range, setRange] = useState<StatsRange>('24h');
  const [stats, setStats] = useState<DeviceStat[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const result = await api.getDeviceStats(range);
        if (!cancelled) setStats(result);
      } catch (error) {
        console.error('[stats] 加载统计数据失败', error);
        if (!cancelled) setStats([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [range]);

  const chartOption = useMemo(() => {
    const categories = stats.map((item) => item.name);
    const values = stats.map((item) => Number((item.online_rate * 100).toFixed(1)));
    return buildBarOption(categories, values, '在线率(%)', '%');
  }, [stats]);

  return (
    <div className="page">
      <div className="page__header">
        <h1 className="page__title">运行统计</h1>
        <div className="toolbar">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`btn ${range === opt.value ? 'btn--primary' : 'btn--ghost'}`}
              onClick={() => setRange(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="panel">
        <div className="panel__header">
          <h2 className="panel__title">设备在线率</h2>
          <span className="panel__meta">共 {stats.length} 台设备</span>
        </div>
        {stats.length === 0 ? (
          <div className="empty">{loading ? '加载中…' : '暂无统计数据'}</div>
        ) : (
          <EChart option={chartOption} height={340} notMerge />
        )}
      </div>

      <div className="panel">
        <table className="table">
          <thead>
            <tr>
              <th>设备</th>
              <th>区域</th>
              <th>采样数</th>
              <th>平均温度</th>
              <th>最低温度</th>
              <th>最高温度</th>
              <th>平均湿度</th>
              <th>平均电压</th>
              <th>告警次数</th>
              <th>在线率</th>
            </tr>
          </thead>
          <tbody>
            {stats.length === 0 ? (
              <tr>
                <td colSpan={10} className="table__empty">
                  暂无统计数据
                </td>
              </tr>
            ) : (
              stats.map((item) => (
                <tr key={item.device_id}>
                  <td className="table__name">{item.name}</td>
                  <td>{item.location || '--'}</td>
                  <td>{item.samples}</td>
                  <td>{formatNumber(item.avg_temperature, 1)}℃</td>
                  <td>{formatNumber(item.min_temperature, 1)}℃</td>
                  <td>{formatNumber(item.max_temperature, 1)}℃</td>
                  <td>{formatNumber(item.avg_humidity, 1)}%</td>
                  <td>{formatNumber(item.avg_voltage, 1)}V</td>
                  <td>{item.alarm_count}</td>
                  <td>{formatPercent(item.online_rate)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
