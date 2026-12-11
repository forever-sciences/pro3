import { useEffect, useMemo, useRef, useState } from 'react';
import { AlarmLevelBadge, AlarmStatusBadge } from '../components/Badge';
import { useRealtime } from '../hooks/useRealtimeStore';
import { formatDateTime, metricLabel, metricUnit } from '../utils/format';
import type { AlarmStatus } from '../types';

const STATUS_OPTIONS: Array<{ value: '' | AlarmStatus; label: string }> = [
  { value: '', label: '全部状态' },
  { value: 'active', label: '未确认' },
  { value: 'acknowledged', label: '已确认' },
];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** 告警中心 */
export default function Alarms(): JSX.Element {
  const { alarms, devices, subscribe, acknowledgeAlarm, acknowledgeAllAlarms } = useRealtime();
  const [statusFilter, setStatusFilter] = useState<'' | AlarmStatus>('');
  const [deviceFilter, setDeviceFilter] = useState('');
  const [highlightIds, setHighlightIds] = useState<Set<string>>(new Set());
  const timersRef = useRef<Map<string, number>>(new Map());

  // 新告警通过 SSE 实时插入顶部并高亮提示
  useEffect(() => {
    const off = subscribe('alarm', (data: unknown) => {
      if (!isObject(data) || typeof data.id !== 'string') return;
      const alarmId = data.id;
      setHighlightIds((prev) => new Set(prev).add(alarmId));
      const existing = timersRef.current.get(alarmId);
      if (existing) window.clearTimeout(existing);
      const timer = window.setTimeout(() => {
        setHighlightIds((prev) => {
          const next = new Set(prev);
          next.delete(alarmId);
          return next;
        });
        timersRef.current.delete(alarmId);
      }, 4000);
      timersRef.current.set(alarmId, timer);
    });
    return off;
  }, [subscribe]);

  // 卸载时清理定时器
  useEffect(() => {
    const timers = timersRef.current;
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, []);

  const filtered = useMemo(() => {
    return alarms.filter((alarm) => {
      if (statusFilter && alarm.status !== statusFilter) return false;
      if (deviceFilter && alarm.device_id !== deviceFilter) return false;
      return true;
    });
  }, [alarms, statusFilter, deviceFilter]);

  const activeCount = alarms.filter((alarm) => alarm.status === 'active').length;

  const handleAck = async (alarmId: string): Promise<void> => {
    try {
      await acknowledgeAlarm(alarmId);
    } catch (error) {
      console.error('[alarms] 确认告警失败', error);
    }
  };

  const handleAckAll = async (): Promise<void> => {
    try {
      await acknowledgeAllAlarms();
    } catch (error) {
      console.error('[alarms] 全部确认失败', error);
      window.alert('操作失败，请检查后端服务是否可用。');
    }
  };

  return (
    <div className="page">
      <div className="page__header">
        <h1 className="page__title">告警中心</h1>
        <div className="toolbar">
          <select
            className="select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as '' | AlarmStatus)}
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <select className="select" value={deviceFilter} onChange={(e) => setDeviceFilter(e.target.value)}>
            <option value="">全部设备</option>
            {devices.map((device) => (
              <option key={device.id} value={device.id}>
                {device.name}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn--primary" onClick={() => void handleAckAll()} disabled={activeCount === 0}>
            全部确认（{activeCount}）
          </button>
        </div>
      </div>

      <div className="panel">
        <table className="table">
          <thead>
            <tr>
              <th>时间</th>
              <th>设备</th>
              <th>指标</th>
              <th>触发值</th>
              <th>阈值</th>
              <th>级别</th>
              <th>状态</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="table__empty">
                  暂无告警记录
                </td>
              </tr>
            ) : (
              filtered.map((alarm) => (
                <tr key={alarm.id} className={highlightIds.has(alarm.id) ? 'table__row--new' : undefined}>
                  <td>{formatDateTime(alarm.created_at)}</td>
                  <td>{alarm.device_name}</td>
                  <td>{metricLabel(alarm.metric)}</td>
                  <td className={`value value--${alarm.level}`}>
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
                    <AlarmStatusBadge status={alarm.status} />
                  </td>
                  <td>
                    {alarm.status === 'active' ? (
                      <button type="button" className="btn btn--link" onClick={() => void handleAck(alarm.id)}>
                        确认
                      </button>
                    ) : (
                      <span className="text-muted">{alarm.acknowledged_at ? formatDateTime(alarm.acknowledged_at) : '--'}</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
