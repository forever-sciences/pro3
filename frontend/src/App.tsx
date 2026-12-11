import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import { RealtimeProvider } from './hooks/useRealtimeStore';
import Dashboard from './pages/Dashboard';
import Devices from './pages/Devices';
import DeviceDetail from './pages/DeviceDetail';
import Alarms from './pages/Alarms';
import History from './pages/History';
import Stats from './pages/Stats';

/** 应用根组件：全局实时状态 Provider + 路由表 */
export default function App(): JSX.Element {
  return (
    <RealtimeProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="devices" element={<Devices />} />
          <Route path="devices/:id" element={<DeviceDetail />} />
          <Route path="alarms" element={<Alarms />} />
          <Route path="history" element={<History />} />
          <Route path="stats" element={<Stats />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </RealtimeProvider>
  );
}
