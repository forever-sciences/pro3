import { METRIC_KEYS, metricLabel, metricUnit } from '../utils/format';
import type { MetricKey } from '../types';

interface MetricTabsProps {
  value: MetricKey;
  onChange: (metric: MetricKey) => void;
  /** 可选指标集合，默认全部 */
  metrics?: MetricKey[];
}

/** 温度 / 湿度 / 电压 指标切换 */
export default function MetricTabs({ value, onChange, metrics = METRIC_KEYS }: MetricTabsProps): JSX.Element {
  return (
    <div className="metric-tabs">
      {metrics.map((metric) => (
        <button
          key={metric}
          type="button"
          className={`metric-tabs__item${metric === value ? ' is-active' : ''}`}
          onClick={() => onChange(metric)}
        >
          {metricLabel(metric)}
          <span className="metric-tabs__unit">{metricUnit(metric)}</span>
        </button>
      ))}
    </div>
  );
}
