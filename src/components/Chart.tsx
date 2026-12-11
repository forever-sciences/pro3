'use client';
import { useEffect, useRef } from 'react';
import type { EChartsOption, ECharts } from 'echarts';

export default function Chart({ option, height = 280 }: { option: EChartsOption; height?: number }) {
  const root = useRef<HTMLDivElement>(null);
  const chart = useRef<ECharts | null>(null);
  const latest = useRef(option);
  latest.current = option;
  useEffect(() => {
    let disposed = false;
    let observer: ResizeObserver | undefined;
    void import('echarts').then(ec => {
      if (disposed || !root.current) return;
      chart.current = ec.init(root.current, undefined, { renderer: 'canvas' });
      chart.current.setOption(latest.current);
      observer = new ResizeObserver(() => chart.current?.resize());
      observer.observe(root.current);
    });
    return () => { disposed = true; observer?.disconnect(); chart.current?.dispose(); chart.current = null; };
  }, []);
  useEffect(() => { chart.current?.setOption(option, true); }, [option]);
  return <div ref={root} role="img" aria-label="数据分析图表" style={{ height, width: '100%' }} />;
}
