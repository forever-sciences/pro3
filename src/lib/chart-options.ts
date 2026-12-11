import type { EChartsOption } from 'echarts';
import type { RankedItem, TrendPoint } from './types';
export const palette = ['#7861e8', '#b4a4f4', '#51b5a1', '#f3bb63', '#8da9df', '#eaa2bb'];
const textStyle = { fontFamily: 'Inter, Segoe UI, Microsoft YaHei, sans-serif', color: '#888b9c', fontSize: 11 };
export function trendOption(data: TrendPoint[], metric: 'pv' | 'uv' | 'events' = 'pv'): EChartsOption {
  return {
    color: palette, textStyle, animationDuration: 450,
    tooltip: { trigger: 'axis', backgroundColor: '#ffffff', borderColor: '#eceaf4', textStyle: { color: '#323346', fontSize: 12 } },
    grid: { left: 12, right: 18, top: 25, bottom: 12, containLabel: true },
    xAxis: { type: 'category', boundaryGap: false, data: data.map(x => x.date.length === 5 ? x.date : x.date.slice(5).replace('-', '/')), axisLine: { lineStyle: { color: '#edecf3' } }, axisTick: { show: false }, axisLabel: { margin: 14, interval: Math.max(0, Math.floor(data.length / 7) - 1) } },
    yAxis: { type: 'value', splitNumber: 4, axisLabel: { formatter: (v: number) => v >= 1000 ? `${v / 1000}k` : `${v}` }, splitLine: { lineStyle: { color: '#f0eff5', type: 'dashed' } } },
    series: [
      { name: metric === 'pv' ? '页面浏览量' : metric === 'uv' ? '独立访客' : '事件总数', type: 'line', data: data.map(x => x[metric]), smooth: .32, symbol: 'circle', symbolSize: 5, showSymbol: false, lineStyle: { width: 2.5 }, areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: 'rgba(120,97,232,.20)' }, { offset: 1, color: 'rgba(120,97,232,.005)' }] } } },
    ],
  };
}
export function sparkOption(data: number[], positive = true): EChartsOption {
  const color = positive ? '#7861e8' : '#e2a260';
  return { animation: false, grid: { left: 0, right: 0, top: 3, bottom: 0 }, xAxis: { type: 'category', show: false }, yAxis: { type: 'value', show: false, min: 'dataMin' }, series: [{ type: 'line', data, smooth: .45, showSymbol: false, lineStyle: { width: 1.7, color }, areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: positive ? 'rgba(120,97,232,.18)' : 'rgba(226,162,96,.18)' }, { offset: 1, color: 'rgba(255,255,255,0)' }] } } }] };
}
export function donutOption(data: RankedItem[]): EChartsOption {
  return { color: palette, textStyle, tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)' }, series: [{ type: 'pie', radius: ['64%', '84%'], center: ['50%', '50%'], avoidLabelOverlap: true, label: { show: false }, labelLine: { show: false }, itemStyle: { borderWidth: 4, borderColor: '#ffffff', borderRadius: 5 }, data: data.map(x => ({ name: ({ desktop: '桌面端', mobile: '移动端', tablet: '平板' } as Record<string,string>)[x.name] || x.name, value: x.value })) }] };
}
export function barOption(data: RankedItem[]): EChartsOption {
  return { color: palette, textStyle, grid: { left: 10, right: 30, top: 15, bottom: 10, containLabel: true }, tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } }, xAxis: { type: 'value', splitLine: { lineStyle: { color: '#f0eff5', type: 'dashed' } } }, yAxis: { type: 'category', data: data.slice(0,6).map(x => x.name).reverse(), axisLine: { show: false }, axisTick: { show: false } }, series: [{ type: 'bar', barWidth: 17, data: data.slice(0,6).map(x => x.value).reverse(), itemStyle: { borderRadius: [0, 4, 4, 0], color: '#9580ed' } }] };
}
