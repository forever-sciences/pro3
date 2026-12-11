import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = {
  title: 'Pulse · 产品数据分析平台',
  description: '从每一次访问，到每一个增长机会。产品行为采集、实时分析、留存与漏斗分析。',
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}
