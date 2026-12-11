import type { ReactNode } from 'react';

export type KpiTone = 'default' | 'online' | 'offline' | 'alarm' | 'warning' | 'accent';

interface KpiCardProps {
  title: string;
  value: ReactNode;
  unit?: string;
  hint?: string;
  tone?: KpiTone;
}

/** 顶部 KPI 指标卡片 */
export default function KpiCard({ title, value, unit, hint, tone = 'default' }: KpiCardProps): JSX.Element {
  return (
    <div className={`kpi kpi--${tone}`}>
      <div className="kpi__title">{title}</div>
      <div className="kpi__value">
        {value}
        {unit ? <span className="kpi__unit">{unit}</span> : null}
      </div>
      {hint ? <div className="kpi__hint">{hint}</div> : null}
    </div>
  );
}
