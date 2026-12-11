import { useRealtime } from '../hooks/useRealtimeStore';
import type { ConnectionState } from '../types';

const STATE_TEXT: Record<ConnectionState, string> = {
  connected: '实时连接正常',
  connecting: '正在连接',
  reconnecting: '重连中',
  disconnected: '连接已断开',
};

/** 顶栏实时连接状态指示灯 */
export default function ConnectionIndicator(): JSX.Element {
  const { connection } = useRealtime();
  return (
    <div className={`conn conn--${connection}`} title={STATE_TEXT[connection]}>
      <span className="conn__dot" />
      <span className="conn__text">{STATE_TEXT[connection]}</span>
    </div>
  );
}
