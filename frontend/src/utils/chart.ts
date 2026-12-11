import type { EChartsOption, LineSeriesOption } from 'echarts';
import { metricLabel, metricUnit } from './format';
import type { MetricKey } from '../types';

/** 多序列折线的配色（工业风霓虹色） */
export const SERIES_PALETTE = [
  '#22d3ee',
  '#a78bfa',
  '#34d399',
  '#f59e0b',
  '#f472b6',
  '#60a5fa',
  '#facc15',
  '#fb7185',
  '#4ade80',
  '#38bdf8',
];

export interface LineSeries {
  name: string;
  /** [时间戳(ms), 数值] */
  data: Array<[number, number]>;
}

const AXIS_LABEL_STYLE = { color: '#64748b' };
const SPLIT_LINE_STYLE = { lineStyle: { color: 'rgba(148, 163, 184, 0.12)' } };

/** 构建时间轴折线图配置 */
export function buildTimeLineOption(
  series: LineSeries[],
  metric: MetricKey,
  options?: { showSymbol?: boolean; smooth?: boolean },
): EChartsOption {
  const seriesList: LineSeriesOption[] = series.map((item, index) => ({
    name: item.name,
    type: 'line',
    showSymbol: options?.showSymbol ?? false,
    smooth: options?.smooth ?? true,
    symbolSize: 6,
    sampling: 'lttb',
    itemStyle: { color: SERIES_PALETTE[index % SERIES_PALETTE.length] },
    lineStyle: { width: 2, color: SERIES_PALETTE[index % SERIES_PALETTE.length] },
    data: item.data,
  }));

  const option: EChartsOption = {
    backgroundColor: 'transparent',
    color: SERIES_PALETTE,
    grid: { left: 60, right: 28, top: 48, bottom: 44 },
    tooltip: {
      trigger: 'axis',
      valueFormatter: (value) =>
        value === null || value === undefined ? '--' : `${String(value)} ${metricUnit(metric)}`,
    },
    legend: {
      type: 'scroll',
      top: 8,
      textStyle: { color: '#94a3b8' },
      pageTextStyle: { color: '#94a3b8' },
    },
    xAxis: {
      type: 'time',
      axisLine: { lineStyle: { color: 'rgba(148,163,184,0.25)' } },
      axisLabel: AXIS_LABEL_STYLE,
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      name: `${metricLabel(metric)}(${metricUnit(metric)})`,
      nameTextStyle: AXIS_LABEL_STYLE,
      axisLabel: AXIS_LABEL_STYLE,
      splitLine: SPLIT_LINE_STYLE,
    },
    series: seriesList,
  };
  return option;
}

/** 构建柱状图配置（用于在线率等） */
export function buildBarOption(
  categories: string[],
  values: number[],
  seriesName: string,
  unit = '',
): EChartsOption {
  const option: EChartsOption = {
    backgroundColor: 'transparent',
    grid: { left: 56, right: 24, top: 40, bottom: 72 },
    tooltip: {
      trigger: 'axis',
      valueFormatter: (value) =>
        value === null || value === undefined ? '--' : `${String(value)}${unit}`,
    },
    xAxis: {
      type: 'category',
      data: categories,
      axisLabel: { color: '#94a3b8', interval: 0, rotate: 30 },
      axisLine: { lineStyle: { color: 'rgba(148,163,184,0.25)' } },
    },
    yAxis: {
      type: 'value',
      name: seriesName,
      nameTextStyle: AXIS_LABEL_STYLE,
      axisLabel: AXIS_LABEL_STYLE,
      splitLine: SPLIT_LINE_STYLE,
    },
    series: [
      {
        name: seriesName,
        type: 'bar',
        barMaxWidth: 32,
        data: values,
        itemStyle: {
          borderRadius: [4, 4, 0, 0],
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: '#22d3ee' },
              { offset: 1, color: 'rgba(34,211,238,0.2)' },
            ],
          },
        },
      },
    ],
  };
  return option;
}
