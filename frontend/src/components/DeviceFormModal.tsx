import { useEffect, useState } from 'react';
import Modal from './Modal';
import type { Device, DeviceThresholds, MetricKey } from '../types';

export interface DeviceFormValues {
  name: string;
  type: string;
  location: string;
  enabled: boolean;
  thresholds: DeviceThresholds;
}

interface DeviceFormModalProps {
  open: boolean;
  /** 传入设备表示编辑，null 表示新增 */
  device: Device | null;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (values: DeviceFormValues) => void;
}

/** 新增 / 编辑设备的默认阈值 */
const DEFAULT_THRESHOLDS: DeviceThresholds = {
  temperature: { min: 0, max: 80 },
  humidity: { min: 0, max: 100 },
  voltage: { min: 0, max: 300 },
};

const METRIC_FIELDS: Array<{ key: MetricKey; label: string; unit: string }> = [
  { key: 'temperature', label: '温度', unit: '℃' },
  { key: 'humidity', label: '湿度', unit: '%' },
  { key: 'voltage', label: '电压', unit: 'V' },
];

/** 设备新增 / 编辑表单弹窗 */
export default function DeviceFormModal({
  open,
  device,
  submitting,
  onClose,
  onSubmit,
}: DeviceFormModalProps): JSX.Element {
  const [name, setName] = useState('');
  const [type, setType] = useState('');
  const [location, setLocation] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [thresholds, setThresholds] = useState<DeviceThresholds>(DEFAULT_THRESHOLDS);
  const [error, setError] = useState('');

  // 打开弹窗时回填表单
  useEffect(() => {
    if (!open) return;
    if (device) {
      setName(device.name);
      setType(device.type);
      setLocation(device.location);
      setEnabled(device.enabled);
      setThresholds(device.thresholds);
    } else {
      setName('');
      setType('');
      setLocation('');
      setEnabled(true);
      setThresholds(DEFAULT_THRESHOLDS);
    }
    setError('');
  }, [open, device]);

  const updateThreshold = (metric: MetricKey, bound: 'min' | 'max', value: number): void => {
    setThresholds((prev) => ({
      ...prev,
      [metric]: { ...prev[metric], [bound]: value },
    }));
  };

  const handleSubmit = (): void => {
    if (!name.trim()) {
      setError('设备名称不能为空');
      return;
    }
    onSubmit({
      name: name.trim(),
      type: type.trim(),
      location: location.trim(),
      enabled,
      thresholds,
    });
  };

  return (
    <Modal
      open={open}
      title={device ? '编辑设备' : '新增设备'}
      onClose={onClose}
      width={600}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="button" className="btn btn--primary" onClick={handleSubmit} disabled={submitting}>
            {submitting ? '提交中…' : '保存'}
          </button>
        </>
      }
    >
      <div className="form">
        <label className="form__field">
          <span className="form__label">
            设备名称 <i className="form__required">*</i>
          </span>
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="如：注塑机 A-01"
          />
        </label>

        <div className="form__row">
          <label className="form__field">
            <span className="form__label">设备类型</span>
            <input
              className="input"
              value={type}
              onChange={(e) => setType(e.target.value)}
              placeholder="如：传感器 / 变频器"
            />
          </label>
          <label className="form__field">
            <span className="form__label">所在区域</span>
            <input
              className="input"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="如：A 车间"
            />
          </label>
        </div>

        {device ? (
          <label className="form__switch">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            <span>启用该设备</span>
          </label>
        ) : null}

        <div className="form__section-title">告警阈值</div>
        <div className="threshold-table">
          <div className="threshold-table__head">
            <span>指标</span>
            <span>下限</span>
            <span>上限</span>
          </div>
          {METRIC_FIELDS.map((field) => (
            <div className="threshold-table__row" key={field.key}>
              <span className="threshold-table__name">
                {field.label}
                <i className="threshold-table__unit">({field.unit})</i>
              </span>
              <input
                className="input"
                type="number"
                value={thresholds[field.key].min}
                onChange={(e) => updateThreshold(field.key, 'min', Number(e.target.value))}
              />
              <input
                className="input"
                type="number"
                value={thresholds[field.key].max}
                onChange={(e) => updateThreshold(field.key, 'max', Number(e.target.value))}
              />
            </div>
          ))}
        </div>

        {error ? <div className="form__error">{error}</div> : null}
      </div>
    </Modal>
  );
}
