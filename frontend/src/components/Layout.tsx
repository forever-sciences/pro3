import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import ConnectionIndicator from './ConnectionIndicator';

const NAV_ITEMS = [
  { to: '/', label: '监控大屏', icon: '◈', end: true },
  { to: '/devices', label: '设备管理', icon: '▤', end: false },
  { to: '/alarms', label: '告警中心', icon: '⚠', end: false },
  { to: '/history', label: '历史数据', icon: '⧉', end: false },
  { to: '/stats', label: '运行统计', icon: '∿', end: false },
];

/** 整体布局：左侧导航 + 顶栏（连接状态 / 时钟 / 全屏）+ 内容区 */
export default function Layout(): JSX.Element {
  const [clock, setClock] = useState<string>('');
  const [fullscreen, setFullscreen] = useState<boolean>(false);

  useEffect(() => {
    const tick = (): void => setClock(new Date().toLocaleString('zh-CN', { hour12: false }));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onChange = (): void => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = (): void => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void document.documentElement.requestFullscreen();
    }
  };

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="sidebar__brand">
          <span className="sidebar__logo">◉</span>
          <div>
            <div className="sidebar__title">智慧工厂</div>
            <div className="sidebar__subtitle">设备监控平台</div>
          </div>
        </div>
        <nav className="sidebar__nav">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}
            >
              <span className="nav-item__icon">{item.icon}</span>
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar__footer">v1.0.0 · IoT Monitor</div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="topbar__clock">{clock}</div>
          <div className="topbar__right">
            <ConnectionIndicator />
            <button type="button" className="btn btn--ghost" onClick={toggleFullscreen}>
              {fullscreen ? '退出全屏' : '全屏'}
            </button>
          </div>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
