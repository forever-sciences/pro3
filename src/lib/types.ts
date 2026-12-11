export type DataMode = 'demo' | 'live';
export interface AnalyticsEvent {
  id: string;
  userId: string;
  sessionId: string;
  name: string;
  timestamp: string;
  path: string;
  referrer: string;
  device: 'desktop' | 'mobile' | 'tablet';
  browser: string;
  country: string;
  properties: Record<string, unknown>;
}
export interface Metric { value: number; previous: number; change: number; }
export interface TrendPoint { date: string; pv: number; uv: number; events: number; }
export interface RankedItem { name: string; value: number; }
export interface FunnelStep { name: string; label: string; users: number; conversion: number; }
export interface RetentionRow { date: string; users: number; values: (number | null)[]; }
export interface UserSummary { userId: string; firstSeen: string; lastSeen: string; events: number; device: string; country: string; }
export interface AnalyticsResponse {
  mode: DataMode;
  generatedAt: string;
  range: { start: string; end: string };
  metrics: { pv: Metric; uv: Metric; events: Metric; conversion: Metric; avgSession: Metric; bounce: Metric };
  trend: TrendPoint[];
  sources: RankedItem[];
  devices: RankedItem[];
  browsers: RankedItem[];
  pages: RankedItem[];
  eventNames: RankedItem[];
  funnel: FunnelStep[];
  retention: { columns: number[]; rows: RetentionRow[]; day1: number | null; day7: number | null; day30: number | null };
  recentEvents: AnalyticsEvent[];
  users: UserSummary[];
  realtime: { activeUsers: number; eventsLastMinute: number; timeline: { time: string; events: number }[] };
}
export type WidgetKey = 'trend' | 'sources' | 'devices' | 'pages' | 'funnel' | 'events';
export interface DashboardConfig { widgets: WidgetKey[]; }
