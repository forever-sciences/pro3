import type { AlarmLevel, AlarmStatus, DeviceStatus } from '../types';

const DEVICE_STATUS_TEXT: Record<DeviceStatus, string> = {
  online: '在线',
  offline: '离线',
  alarm: '告警',
};

const ALARM_LEVEL_TEXT: Record<AlarmLevel, string> = {
  warning: '警告',
  critical: '严重',
};

const ALARM_STATUS_TEXT: Record<AlarmStatus, string> = {
  active: '未确认',
  acknowledged: '已确认',
};

export function DeviceStatusBadge({ status }: { status: DeviceStatus }): JSX.Element {
  return (
    <span className={`badge badge--${status}`}>
      <span className="badge__dot" />
      {DEVICE_STATUS_TEXT[status]}
    </span>
  );
}

export function AlarmLevelBadge({ level }: { level: AlarmLevel }): JSX.Element {
  return <span className={`badge badge--level-${level}`}>{ALARM_LEVEL_TEXT[level]}</span>;
}

export function AlarmStatusBadge({ status }: { status: AlarmStatus }): JSX.Element {
  return <span className={`badge badge--alarm-${status}`}>{ALARM_STATUS_TEXT[status]}</span>;
}

export { DEVICE_STATUS_TEXT, ALARM_LEVEL_TEXT, ALARM_STATUS_TEXT };
