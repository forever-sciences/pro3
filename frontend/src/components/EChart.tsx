import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import type { EChartsOption } from 'echarts';

interface EChartProps {
  /** ECharts 配置项 */
  option: EChartsOption;
  /** 图表高度，默认 320 */
  height?: number | string;
  /** 容器类名 */
  className?: string;
  /** 是否用 notMerge 方式重绘（切换数据源时避免残影） */
  notMerge?: boolean;
}

/**
 * ECharts 的 React 封装：
 * - 挂载时初始化（使用内置 dark 主题适配工业暗色）
 * - option 变化时更新
 * - 通过 ResizeObserver 自适应容器尺寸
 */
export default function EChart({ option, height = 320, className, notMerge = false }: EChartProps): JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const chart = echarts.init(el, 'dark', { renderer: 'canvas' });
    chartRef.current = chart;

    const observer = new ResizeObserver(() => {
      chart.resize();
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    chartRef.current?.setOption(option, { notMerge });
  }, [option, notMerge]);

  return <div ref={containerRef} className={className} style={{ width: '100%', height }} />;
}
