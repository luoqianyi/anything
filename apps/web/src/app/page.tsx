'use client';

import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Copy, Check, Circle, Zap, Bot } from 'lucide-react';

const MODELS = [
  {
    id: 'gpt-4',
    provider: 'OpenAI',
    providerColor: '#10a37f',
    description: 'GPT-4 — 强大的通用推理模型',
  },
  {
    id: 'o3',
    provider: 'OpenAI',
    providerColor: '#10a37f',
    description: 'o3 — OpenAI 最强推理模型，适合复杂任务',
  },
  {
    id: 'gpt-oss',
    provider: 'OpenAI',
    providerColor: '#10a37f',
    description: 'GPT-OSS 120B — 开源大参数模型',
  },
  {
    id: 'claude-haiku',
    provider: 'Anthropic',
    providerColor: '#d97706',
    description: 'Claude Haiku — 极速响应，成本最低',
  },
  {
    id: 'claude-sonnet-4',
    provider: 'Anthropic',
    providerColor: '#d97706',
    description: 'Claude Sonnet 4 — 速度与质量的最佳平衡',
  },
  {
    id: 'claude-sonnet-4-5',
    provider: 'Anthropic',
    providerColor: '#d97706',
    description: 'Claude Sonnet 4.5 — Sonnet 系列升级版',
  },
  {
    id: 'claude-opus-4-1',
    provider: 'Anthropic',
    providerColor: '#d97706',
    description: 'Claude Opus 4.1 — 旗舰级智能与推理',
  },
  {
    id: 'claude-opus-4-6',
    provider: 'Anthropic',
    providerColor: '#d97706',
    description: 'Claude Opus 4.6 — 更强的上下文理解',
  },
  {
    id: 'claude-opus-4-7',
    provider: 'Anthropic',
    providerColor: '#d97706',
    description: 'Claude Opus 4.7 — 深度推理与编程',
  },
  {
    id: 'claude-opus-4-8',
    provider: 'Anthropic',
    providerColor: '#d97706',
    description: 'Claude Opus 4.8 — 当前最强 Opus 版本',
  },
  {
    id: 'claude-fable-5',
    provider: 'Anthropic',
    providerColor: '#d97706',
    description: 'Claude Fable 5 — Anthropic 最新旗舰模型',
  },
];

function CopyButton({ text, label }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
    }
  };

  return (
    <button
      onClick={handleCopy}
      className="flex items-center gap-1 px-2 py-1 rounded text-xs transition-colors"
      style={{
        background: copied ? '#16a34a22' : '#ffffff11',
        color: copied ? '#4ade80' : '#9ca3af',
        border: `1px solid ${copied ? '#16a34a44' : '#374151'}`,
      }}
    >
      {copied ? <Check size={12} /> : <Copy size={12} />}
      {label ?? (copied ? '已复制' : '复制')}
    </button>
  );
}

function StatusBadge({ online }: { online: boolean | null }) {
  if (online === null) {
    return (
      <span
        className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full"
        style={{ background: '#374151', color: '#9ca3af' }}
      >
        <Circle size={8} />
        检测中…
      </span>
    );
  }
  return (
    <span
      className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full"
      style={{
        background: online ? '#16a34a22' : '#dc262622',
        color: online ? '#4ade80' : '#f87171',
        border: `1px solid ${online ? '#16a34a44' : '#dc262644'}`,
      }}
    >
      <span
        style={{
          width: 7,
          height: 7,
          borderRadius: '50%',
          background: online ? '#4ade80' : '#f87171',
          display: 'inline-block',
          boxShadow: online ? '0 0 6px #4ade80' : '0 0 6px #f87171',
        }}
      />
      {online ? '服务在线' : '服务离线'}
    </span>
  );
}

export default function Portal() {
  const [baseUrl, setBaseUrl] = useState('');

  const {
    data: healthData,
    isError,
    isPending,
  } = useQuery({
    queryKey: ['healthz'],
    queryFn: async () => {
      const res = await fetch('/api/healthz');
      if (!res.ok) throw new Error('offline');
      return res.json();
    },
    retry: false,
    refetchInterval: 30000,
  });

  const online: boolean | null = isPending ? null : isError ? false : !!healthData;

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setBaseUrl(window.location.origin + '/v1');
    }
  }, []);

  return (
    <div className="min-h-screen font-sans" style={{ background: '#0d0d0d', color: '#e5e7eb' }}>
      {/* Header */}
      <header
        className="border-b px-6 py-4 flex items-center justify-between"
        style={{ borderColor: '#1f2937' }}
      >
        <div className="flex items-center gap-3">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center"
            style={{ background: '#7c3aed' }}
          >
            <Zap size={16} color="#fff" />
          </div>
          <div>
            <h1 className="text-sm font-semibold text-white">AI Proxy Portal</h1>
            <p className="text-xs" style={{ color: '#6b7280' }}>
              OpenAI 兼容反代 API
            </p>
          </div>
        </div>
        <StatusBadge online={online} />
      </header>

      <main className="max-w-4xl mx-auto px-6 py-10 space-y-10">
        {/* Base URL */}
        <section>
          <h2
            className="text-xs font-semibold uppercase tracking-widest mb-3"
            style={{ color: '#6b7280' }}
          >
            Base URL
          </h2>
          <div
            className="flex items-center justify-between rounded-xl px-4 py-3 gap-4"
            style={{ background: '#111827', border: '1px solid #1f2937' }}
          >
            <code className="text-sm text-white break-all" style={{ color: '#a78bfa' }}>
              {baseUrl || 'https://your-domain.com/api/v1'}
            </code>
            {baseUrl && <CopyButton text={baseUrl} />}
          </div>
          <p className="text-xs mt-2" style={{ color: '#4b5563' }}>
            将此 Base URL 填入 CherryStudio、Claude Code 等客户端即可使用。
          </p>
        </section>

        {/* Endpoints */}
        <section>
          <h2
            className="text-xs font-semibold uppercase tracking-widest mb-3"
            style={{ color: '#6b7280' }}
          >
            API 端点
          </h2>
          <div className="space-y-3">
            {[
              {
                method: 'GET',
                path: '/v1/models',
                auth: false,
                desc: '获取可用模型列表（无需鉴权）',
              },
              {
                method: 'POST',
                path: '/v1/chat/completions',
                auth: true,
                desc: 'OpenAI 格式对话补全，支持流式输出',
              },
              {
                method: 'POST',
                path: '/v1/messages',
                auth: true,
                desc: 'Anthropic 原生 Messages API，供 Claude Code / Anthropic SDK 使用',
              },
            ].map((ep) => (
              <div
                key={ep.path}
                className="flex flex-col sm:flex-row items-start sm:items-center justify-between rounded-xl px-4 py-3 gap-2"
                style={{ background: '#111827', border: '1px solid #1f2937' }}
              >
                <div className="flex items-center gap-3 flex-wrap">
                  <span
                    className="text-xs font-bold px-2 py-0.5 rounded"
                    style={{
                      background: ep.method === 'GET' ? '#166534' : '#1e3a8a',
                      color: ep.method === 'GET' ? '#4ade80' : '#93c5fd',
                    }}
                  >
                    {ep.method}
                  </span>
                  <code className="text-sm" style={{ color: '#e2e8f0' }}>
                    {ep.path}
                  </code>
                  {ep.auth && (
                    <span
                      className="text-xs px-1.5 py-0.5 rounded"
                      style={{
                        background: '#78350f22',
                        color: '#fbbf24',
                        border: '1px solid #78350f44',
                      }}
                    >
                      需要 Bearer Token
                    </span>
                  )}
                </div>
                <p className="text-xs" style={{ color: '#6b7280' }}>
                  {ep.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* API Key */}
        <section>
          <h2
            className="text-xs font-semibold uppercase tracking-widest mb-3"
            style={{ color: '#6b7280' }}
          >
            API Key 说明
          </h2>
          <div
            className="rounded-xl px-4 py-4 space-y-2"
            style={{ background: '#111827', border: '1px solid #1f2937' }}
          >
            <p className="text-sm" style={{ color: '#9ca3af' }}>
              所有需要鉴权的请求，请在 HTTP Header 中携带：
            </p>
            <div
              className="flex items-center justify-between rounded-lg px-3 py-2 mt-2"
              style={{ background: '#0d0d0d' }}
            >
              <code className="text-sm" style={{ color: '#4ade80' }}>
                Authorization: Bearer {'<PROXY_API_KEY>'}
              </code>
              <CopyButton text="Authorization: Bearer <PROXY_API_KEY>" />
            </div>
            <p className="text-xs" style={{ color: '#4b5563' }}>
              PROXY_API_KEY 为你在 Anything 后台 Secrets 中设置的任意字符串。
            </p>
          </div>
        </section>

        {/* CherryStudio Guide */}
        <section>
          <h2
            className="text-xs font-semibold uppercase tracking-widest mb-3"
            style={{ color: '#6b7280' }}
          >
            CherryStudio 接入指引
          </h2>
          <div
            className="rounded-xl p-5 space-y-4"
            style={{ background: '#111827', border: '1px solid #1f2937' }}
          >
            {[
              {
                step: 1,
                title: '添加供应商',
                desc: '打开 CherryStudio → 设置 → 模型服务 → 点击「+ 添加服务商」',
              },
              {
                step: 2,
                title: '填写 Base URL',
                desc: `服务器地址填写：${baseUrl || 'https://your-domain.com/api/v1'}`,
              },
              { step: 3, title: '填写 API Key', desc: 'API Key 填写你的 PROXY_API_KEY 值' },
              {
                step: 4,
                title: '添加模型',
                desc: '手动输入模型 ID（见下方模型列表），或点击「获取模型列表」自动拉取',
              },
            ].map((s) => (
              <div key={s.step} className="flex gap-4 items-start">
                <div
                  className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 mt-0.5"
                  style={{
                    background: '#7c3aed22',
                    color: '#a78bfa',
                    border: '1px solid #7c3aed44',
                  }}
                >
                  {s.step}
                </div>
                <div>
                  <p className="text-sm font-medium text-white">{s.title}</p>
                  <p className="text-xs mt-0.5" style={{ color: '#6b7280' }}>
                    {s.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Models */}
        <section>
          <h2
            className="text-xs font-semibold uppercase tracking-widest mb-3"
            style={{ color: '#6b7280' }}
          >
            可用模型 <span style={{ color: '#4b5563' }}>({MODELS.length})</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {MODELS.map((m) => (
              <div
                key={m.id}
                className="rounded-xl p-4 flex flex-col gap-2"
                style={{ background: '#111827', border: '1px solid #1f2937' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bot size={14} style={{ color: m.providerColor }} />
                    <span
                      className="text-xs font-medium px-1.5 py-0.5 rounded"
                      style={{
                        background: `${m.providerColor}22`,
                        color: m.providerColor,
                        border: `1px solid ${m.providerColor}44`,
                      }}
                    >
                      {m.provider}
                    </span>
                  </div>
                  <CopyButton text={m.id} label="复制 ID" />
                </div>
                <code className="text-xs font-medium text-white">{m.id}</code>
                <p className="text-xs" style={{ color: '#6b7280' }}>
                  {m.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Footer note */}
        <section
          className="rounded-xl px-4 py-3 text-xs"
          style={{ background: '#111827', border: '1px solid #1f2937', color: '#4b5563' }}
        >
          💡 本代理通过 Anything 平台积分调用上游模型，无需配置独立 API
          Key。流式输出（SSE）与非流式均已支持。基础对话消息格式完全兼容 OpenAI SDK。
        </section>
      </main>
    </div>
  );
}
