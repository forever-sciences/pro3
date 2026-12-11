import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import DeviceFormModal, { type DeviceFormValues } from '../components/DeviceFormModal';
import { DeviceStatusBadge } from '../components/Badge';
import { useRealtime } from '../hooks/useRealtimeStore';
import * as api from '../api/client';
import { formatDateTime } from '../utils/format';
import type { DeviceStatus } from '../types';

const STATUS_OPTIONS: Array<{ value: '' | DeviceStatus; label: string }> = [
  { value: '', label: '全部状态' },
  { value: 'online', label: '在线' },
  { value: 'offline', label: '离线' },
  { value: 'alarm', label: '告警' },
];

/** 设备管理 */
export default function Devices(): JSX.Element {
  const navigate = useNavigate();
  const { devices, alarms, refreshDevices, applyDevice, removeDevice } = useRealtime();

  const [statusFilter, setStatusFilter] = useState<'' | DeviceStatus>('');
  const [keyword, setKeyword] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<null | (typeof devices)[number]>(null);
  const [submitting, setSubmitting] = useState(false);

  /** 存在未确认告警的设备 id 集合 */
  const alarmDeviceIds = useMemo(() => {
    const set = new Set<string>();
    alarms.forEach((alarm) => {
      if (alarm.status === 'active') set.add(alarm.device_id);
    });
    return set;
  }, [alarms]);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return devices.filter((device) => {
      if (statusFilter && device.status !== statusFilter) return false;
      if (!kw) return true;
      return (
        device.name.toLowerCase().includes(kw) ||
        device.type.toLowerCase().includes(kw) ||
        device.location.toLowerCase().includes(kw)
      );
    });
  }, [devices, statusFilter, keyword]);

  const openCreate = (): void => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (device: (typeof devices)[number]): void => {
    setEditing(device);
    setFormOpen(true);
  };

  const handleSubmit = async (values: DeviceFormValues): Promise<void> => {
    setSubmitting(true);
    try {
      if (editing) {
        const updated = await api.updateDevice(editing.id, values);
        applyDevice(updated);
      } else {
        const created = await api.createDevice({
          name: values.name,
          type: values.type,
          location: values.location,
          thresholds: values.thresholds,
        });
        applyDevice(created);
      }
      setFormOpen(false);
      setEditing(null);
    } catch (error) {
      console.error('[devices] 保存设备失败', error);
      window.alert('保存失败，请检查后端服务是否可用。');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggle = async (device: (typeof devices)[number]): Promise<void> => {
    try {
      const updated = await api.updateDevice(device.id, { enabled: !device.enabled });
      applyDevice(updated);
    } catch (error) {
      console.error('[devices] 切换启用状态失败', error);
    }
  };

  const handleDelete = async (device: (typeof devices)[number]): Promise<void> => {
    if (!window.confirm(`确认删除设备「${device.name}」吗？此操作不可恢复。`)) return;
    try {
      await api.deleteDevice(device.id);
      removeDevice(device.id);
    } catch (error) {
      console.error('[devices] 删除设备失败', error);
      window.alert('删除失败，请检查后端服务是否可用。');
    }
  };

  return (
    <div className="page">
      <div className="page__header">
        <h1 className="page__title">设备管理</h1>
        <div className="toolbar">
          <select
            className="select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as '' | DeviceStatus)}
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <input
            className="input"
            placeholder="搜索名称 / 类型 / 区域"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
          <button type="button" className="btn btn--ghost" onClick={() => void refreshDevices()}>
            刷新
          </button>
          <button type="button" className="btn btn--primary" onClick={openCreate}>
            新增设备
          </button>
        </div>
      </div>

      <div className="panel">
        <table className="table">
          <thead>
            <tr>
              <th>名称</th>
              <th>类型</th>
              <th>区域</th>
              <th>状态</th>
              <th>最后上报</th>
              <th>启用</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="table__empty">
                  暂无匹配设备
                </td>
              </tr>
            ) : (
              filtered.map((device) => {
                const hasActiveAlarm = alarmDeviceIds.has(device.id);
                return (
                  <tr key={device.id} className={hasActiveAlarm ? 'table__row--alarm' : undefined}>
                    <td>
                      <span className="table__name">{device.name}</span>
                      {hasActiveAlarm ? <span className="tag tag--alarm">活跃告警</span> : null}
                    </td>
                    <td>{device.type || '--'}</td>
                    <td>{device.location || '--'}</td>
                    <td>
                      <DeviceStatusBadge status={device.status} />
                    </td>
                    <td>{formatDateTime(device.last_seen)}</td>
                    <td>
                      <label className="switch">
                        <input
                          type="checkbox"
                          checked={device.enabled}
                          onChange={() => void handleToggle(device)}
                        />
                        <span className="switch__slider" />
                      </label>
                    </td>
                    <td>
                      <div className="table__actions">
                        <button type="button" className="btn btn--link" onClick={() => navigate(`/devices/${device.id}`)}>
                          查看
                        </button>
                        <button type="button" className="btn btn--link" onClick={() => openEdit(device)}>
                          编辑
                        </button>
                        <button
                          type="button"
                          className="btn btn--link btn--danger"
                          onClick={() => void handleDelete(device)}
                        >
                          删除
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <DeviceFormModal
        open={formOpen}
        device={editing}
        submitting={submitting}
        onClose={() => setFormOpen(false)}
        onSubmit={(values) => void handleSubmit(values)}
      />
    </div>
  );
}
