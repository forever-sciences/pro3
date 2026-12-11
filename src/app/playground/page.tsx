'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Check, Code2, MousePointer2, ShoppingBag, UserPlus, Zap } from 'lucide-react';
import { Pulse } from '../../../sdk';

export default function PlaygroundPage() {
  const client = useRef<Pulse | null>(null);
  const [userId, setUserId] = useState('');
  const [key, setKey] = useState('');
  const [stage, setStage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [logs, setLogs] = useState<{ name: string; time: string; ok: boolean }[]>([]);
  useEffect(() => {
    const pulse = new Pulse({ autoTrack: false, apiKey: key || undefined });
    client.current = pulse; setUserId(pulse.userId); setEnabled(pulse.isEnabled);
    return () => { pulse.destroy(); client.current = null; };
  }, [key]);
  async function emit(name: string, path: string, next: number) {
    if (!client.current || busy || !enabled) return;
    setBusy(true);
    try {
      if (name === 'page_view') client.current.page(path);
      else client.current.track(name, name === 'purchase' ? { plan: 'pro', value: 29 } : {}, path);
      const ok = await client.current.flush();
      setLogs(previous => [{ name, time: new Date().toLocaleTimeString('zh-CN', { hour12: false }), ok }, ...previous].slice(0, 12));
      if (ok) setStage(next);
    } finally { setBusy(false); }
  }
  function newVisitor() {
    client.current?.identify(crypto.randomUUID());
    setUserId(client.current?.userId ?? ''); setStage(0); setLogs([]);
  }
  const buttonStyle = { border: '1px solid #dfe4eb', borderRadius: 12, background: '#fff', padding: 24, textAlign: 'left' as const, color: '#17223b', cursor: 'pointer' };
  return <main style={{ minHeight: '100vh', background: '#f6f8fb', color: '#17223b', padding: '40px 24px', fontFamily: 'inherit' }}>
    <div style={{ maxWidth: 1000, margin: '0 auto' }}>
      <Link href="/?mode=live" style={{ display: 'inline-flex', gap: 8, alignItems: 'center', color: '#65718a', textDecoration: 'none', fontSize: 14 }}><ArrowLeft size={16} />返回实时数据看板</Link>
      <div style={{ margin: '48px 0 32px', display: 'flex', alignItems: 'center', gap: 18 }}>
        <div style={{ background: '#6858ef', color: 'white', borderRadius: 16, padding: 16 }}><Zap size={28} /></div>
        <div><div style={{ color: '#6858ef', fontSize: 12, letterSpacing: 2, fontWeight: 700 }}>PULSE SDK PLAYGROUND</div><h1 style={{ fontSize: 32, margin: '8px 0' }}>让每一次互动，都有迹可循</h1><p style={{ color: '#65718a', margin: 0 }}>通过真实 SDK 产生访问、注册与购买事件，再到 Live 看板查看结果。</p></div>
      </div>
      <section style={{ background: '#fff', border: '1px solid #e3e7ef', borderRadius: 16, padding: 24, marginBottom: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}><div><div style={{ color: '#65718a', fontSize: 12, marginBottom: 8 }}>当前匿名用户 · 同一标识贯穿完整漏斗</div><code style={{ fontSize: 13 }}>{userId || '未启用追踪'}</code></div><button onClick={newVisitor} disabled={!enabled || busy} style={{ border: '1px solid #dfe4eb', background: 'white', padding: '10px 14px', borderRadius: 8, cursor: 'pointer' }}>生成新访客</button></div>
        <details style={{ marginTop: 18, color: '#65718a', fontSize: 13 }}><summary style={{ cursor: 'pointer' }}>已启用采集密钥？</summary><label style={{ display: 'block', marginTop: 12 }}>采集密钥（仅存在当前页面，不写入浏览器存储）<input aria-label="采集密钥" type="password" value={key} onChange={event => setKey(event.target.value)} placeholder="x-pulse-key" style={{ display: 'block', marginTop: 8, padding: 10, width: 'min(100%, 360px)', border: '1px solid #dfe4eb', borderRadius: 6, background: 'white', color: '#17223b' }} /></label></details>
        {!enabled && <p style={{ color: '#b45309', fontSize: 13 }}>浏览器启用了 Do Not Track，SDK 已停止采集，不会创建追踪标识。</p>}
      </section>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
        {([{ name: 'page_view', title: '访问产品页面', detail: '体验一次真实页面访问', path: '/playground/product', icon: MousePointer2 }, { name: 'sign_up', title: '完成账户注册', detail: '显式追踪注册转化事件', path: '/playground/signup', icon: UserPlus }, { name: 'purchase', title: '升级 Pro 计划', detail: '完成一笔 ¥29 的模拟购买', path: '/playground/checkout', icon: ShoppingBag }]).map((item, index) => {
          const Icon = item.icon;
          const disabled = !enabled || busy || (index > 0 && stage < index);
          return <button key={item.name} disabled={disabled} onClick={() => void emit(item.name, item.path, index + 1)} style={{ ...buttonStyle, opacity: disabled ? 0.5 : 1 }}><div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 24 }}><Icon size={24} color="#6858ef" /><span style={{ color: '#8b95a8', fontSize: 12 }}>0{index + 1}</span></div><h2 style={{ margin: '0 0 8px', fontSize: 18 }}>{item.title}</h2><p style={{ color: '#65718a', fontSize: 13, margin: '0 0 24px' }}>{item.detail}</p><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: '#6858ef' }}><code>{item.name}</code>{stage > index ? <Check size={18} /> : <ArrowRight size={18} />}</div></button>;
        })}
      </div>
      <section style={{ background: '#fff', border: '1px solid #e3e7ef', borderRadius: 16, marginTop: 24, overflow: 'hidden' }}>
        <div style={{ padding: '20px 24px', display: 'flex', alignItems: 'center', gap: 10, borderBottom: '1px solid #edf0f5' }}><Code2 size={18} /><strong style={{ fontSize: 14 }}>事件发送记录</strong><span style={{ color: '#8b95a8', fontSize: 12, marginLeft: 'auto' }}>POST /api/collect</span></div>
        {logs.length ? logs.map((log, index) => <div key={`${log.time}-${index}`} style={{ display: 'flex', gap: 20, padding: '14px 24px', borderBottom: '1px solid #f1f3f7', fontSize: 13 }}><span style={{ color: '#8b95a8', fontFamily: 'monospace' }}>{log.time}</span><code style={{ flex: 1 }}>{log.name}</code><span style={{ color: log.ok ? '#16946c' : '#c46527' }}>{log.ok ? '已接收' : '发送失败，请检查密钥或网络'}</span></div>) : <p style={{ padding: '24px', margin: 0, color: '#8b95a8', fontSize: 13 }}>点击上方按钮，开始你的第一个完整转化路径。</p>}
      </section>
      <p style={{ color: '#8b95a8', fontSize: 12, lineHeight: 1.8, marginTop: 20 }}>此页只采集你主动触发的演示事件；不自动追踪后台页面，不读取点击文本。路径会剥离查询参数和片段，来源只保留域名。模拟购买不会产生真实付款。</p>
    </div>
  </main>;
}
