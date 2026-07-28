"use client";

import { CheckCircle2, KeyRound, PlugZap, Save, ServerCog, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";

import { taskKinds, type TaskKind } from "@/src/ai/types";
import type { PublicAIModelRoute, PublicAIProvider } from "@/src/modules/ai-settings/service";

type Settings = {
  providers: PublicAIProvider[];
  routes: Record<TaskKind, PublicAIModelRoute>;
  taskKinds: TaskKind[];
};

type ProviderForm = Pick<PublicAIProvider, "displayName" | "type" | "baseUrl" | "defaultModel" | "enabled"> & {
  apiKey: string;
};

type ConnectionState = { kind: "idle" | "testing" | "success" | "failed"; text: string };

const taskLabels: Record<TaskKind, string> = {
  novel_generation: "小说生成",
  story_analysis: "故事理解",
  story_decisions: "剧情决策",
  story_architecture: "故事架构",
  planning: "剧集规划",
  script_generation: "剧本生成",
  shot_split: "分镜拆解",
  prompt_generation: "提示词生成",
  prompt_optimize: "提示词优化",
};

function providerForm(provider: PublicAIProvider): ProviderForm {
  return {
    displayName: provider.displayName,
    type: provider.type,
    baseUrl: provider.baseUrl,
    defaultModel: provider.defaultModel,
    enabled: provider.enabled,
    apiKey: "",
  };
}

async function responseBody(response: Response) {
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.message ?? "操作失败，请稍后重试");
  return body;
}

export function AISettingsConsole({ initialSettings }: { initialSettings: Settings }) {
  const [providers, setProviders] = useState(initialSettings.providers);
  const [routes, setRoutes] = useState(initialSettings.routes);
  const [selectedKey, setSelectedKey] = useState(initialSettings.providers[0]?.key ?? "mock");
  const selectedProvider = providers.find((provider) => provider.key === selectedKey) ?? providers[0];
  const [form, setForm] = useState<ProviderForm>(() => providerForm(selectedProvider));
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [connection, setConnection] = useState<Record<string, ConnectionState>>({});
  const configuredRealProviders = useMemo(
    () => providers.filter((provider) => provider.type !== "mock" && provider.enabled && provider.hasApiKey).length,
    [providers],
  );

  function selectProvider(key: string) {
    const provider = providers.find((item) => item.key === key);
    if (!provider) return;
    setSelectedKey(key);
    setForm(providerForm(provider));
    setNotice("");
  }

  async function saveProvider(clearApiKey = false) {
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch(`/api/settings/ai-providers/${selectedKey}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: form.displayName,
          type: form.type,
          baseUrl: form.baseUrl,
          defaultModel: form.defaultModel,
          enabled: form.enabled,
          ...(form.apiKey ? { apiKey: form.apiKey } : {}),
          clearApiKey,
        }),
      });
      const updated = await responseBody(response) as PublicAIProvider;
      setProviders((current) => current.map((provider) => provider.key === updated.key ? updated : provider));
      setForm(providerForm(updated));
      setNotice(clearApiKey ? "API Key 已清除" : "供应商设置已保存");
      setConnection((current) => ({ ...current, [selectedKey]: { kind: "idle", text: "未测试" } }));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "保存失败");
    } finally {
      setBusy(false);
    }
  }

  async function testConnection() {
    setConnection((current) => ({ ...current, [selectedKey]: { kind: "testing", text: "正在测试连接…" } }));
    try {
      const response = await fetch(`/api/settings/ai-providers/${selectedKey}/test`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      const result = await responseBody(response) as { ok: boolean; model: string; durationMs: number; message: string };
      setConnection((current) => ({
        ...current,
        [selectedKey]: {
          kind: result.ok ? "success" : "failed",
          text: result.ok ? `连接成功 · ${result.model} · ${result.durationMs}ms` : result.message,
        },
      }));
    } catch (error) {
      setConnection((current) => ({
        ...current,
        [selectedKey]: { kind: "failed", text: error instanceof Error ? error.message : "连接失败" },
      }));
    }
  }

  function changeRouteProvider(task: TaskKind, providerKey: string) {
    const provider = providers.find((item) => item.key === providerKey);
    setRoutes((current) => ({
      ...current,
      [task]: { providerKey, model: provider?.defaultModel ?? current[task].model, source: "database" },
    }));
  }

  async function saveRoute(task: TaskKind) {
    setNotice("");
    try {
      const response = await fetch(`/api/settings/ai-routes/${task}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ providerKey: routes[task].providerKey, model: routes[task].model }),
      });
      const route = await responseBody(response) as PublicAIModelRoute;
      setRoutes((current) => ({ ...current, [task]: route }));
      setNotice(`${taskLabels[task]}路由已保存`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "路由保存失败");
    }
  }

  if (!selectedProvider) return <div className="card empty">没有可用的模型供应商配置。</div>;
  const connectionState = connection[selectedKey] ?? { kind: "idle", text: selectedProvider.hasApiKey || selectedProvider.type === "mock" ? "未测试" : "未配置密钥" };

  return (
    <div className="ai-settings-page">
      <div className="page-head">
        <div>
          <div className="section-kicker">M3.0 · WORKSPACE AI RUNTIME</div>
          <h1 className="page-title">模型设置</h1>
          <p className="page-copy">在一个地方管理大模型供应商，并为每类 Agent 工作选择实际调用模型。</p>
        </div>
        <div className="ai-settings-security"><ShieldCheck size={18} /><span><strong>密钥服务端加密</strong><small>页面、日志与任务追踪不显示明文</small></span></div>
      </div>

      <section className="ai-runtime-summary">
        <div><ServerCog size={20} /><span><b>{providers.filter((provider) => provider.enabled).length}</b><small>已启用供应商</small></span></div>
        <div><PlugZap size={20} /><span><b>{configuredRealProviders}</b><small>真实模型已就绪</small></span></div>
        <div><CheckCircle2 size={20} /><span><b>{Object.values(routes).filter((route) => route.source === "database").length}</b><small>自定义 Agent 路由</small></span></div>
      </section>

      {notice && <div className="ai-settings-notice" role="status">{notice}</div>}

      <section className="card ai-provider-settings">
        <div className="ai-settings-section-head"><div><span className="section-kicker">第一步</span><h2>配置模型供应商</h2><p>选择一个供应商，填写 Base URL、默认模型和 API Key。</p></div></div>
        <div className="ai-provider-tabs">
          {providers.map((provider) => (
            <button aria-label={provider.displayName} className={selectedKey === provider.key ? "active" : ""} key={provider.key} onClick={() => selectProvider(provider.key)} type="button">
              <span>{provider.type === "mock" ? "MOCK" : provider.type === "anthropic" ? "CLAUDE" : "OPENAI"}</span>
              <strong>{provider.displayName}</strong>
              <small>{provider.enabled ? provider.hasApiKey || provider.type === "mock" ? "可使用" : "缺少密钥" : "已停用"}</small>
            </button>
          ))}
        </div>

        <div className="ai-provider-form">
          <div className="field"><label htmlFor="provider-name">显示名称</label><input className="input" id="provider-name" value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} /></div>
          <div className="field"><label htmlFor="provider-type">供应商类型</label><select className="select" id="provider-type" value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value as ProviderForm["type"] })}><option value="mock">Mock</option><option value="anthropic">Anthropic</option><option value="openai">OpenAI 兼容</option></select></div>
          <div className="field full"><label htmlFor="provider-url">Base URL</label><input className="input" id="provider-url" value={form.baseUrl} onChange={(event) => setForm({ ...form, baseUrl: event.target.value })} /></div>
          <div className="field"><label htmlFor="provider-model">默认模型</label><input className="input" id="provider-model" value={form.defaultModel} onChange={(event) => setForm({ ...form, defaultModel: event.target.value })} /></div>
          <div className="field"><label htmlFor="provider-key">API Key</label><input autoComplete="new-password" className="input" id="provider-key" placeholder={selectedProvider.apiKeyMasked ? "输入新 Key 将覆盖现有密钥" : "输入 API Key"} type="password" value={form.apiKey} onChange={(event) => setForm({ ...form, apiKey: event.target.value })} /><small className="help">{selectedProvider.apiKeyMasked ? `已保存 ${selectedProvider.apiKeyMasked} · 来源：${selectedProvider.credentialSource === "database" ? "数据库" : "环境变量"}` : selectedProvider.type === "mock" ? "Mock 无需 API Key" : "尚未配置密钥"}</small></div>
          <label className="ai-provider-toggle"><input checked={form.enabled} onChange={(event) => setForm({ ...form, enabled: event.target.checked })} type="checkbox" /><span>启用此供应商</span></label>
        </div>

        <div className="ai-provider-actions">
          <button className="button" disabled={busy} onClick={() => void saveProvider()} type="button"><Save size={15} />{busy ? "正在保存…" : "保存供应商"}</button>
          <button className="button secondary" disabled={connectionState.kind === "testing" || !selectedProvider.enabled} onClick={() => void testConnection()} type="button"><PlugZap size={15} />测试连接</button>
          {selectedProvider.hasApiKey && selectedProvider.type !== "mock" && <button className="button ghost" disabled={busy} onClick={() => void saveProvider(true)} type="button"><KeyRound size={15} />清除密钥</button>}
          <span className={`ai-connection-state ${connectionState.kind}`}>{connectionState.text}</span>
        </div>
      </section>

      <section className="card ai-route-settings">
        <div className="ai-settings-section-head"><div><span className="section-kicker">第二步</span><h2>指定 Agent 调用模型</h2><p>每类任务可以独立选择供应商和模型；未修改的任务继续使用文件回退配置。</p></div></div>
        <div className="ai-route-table">
          <div className="ai-route-head"><span>Agent 任务</span><span>供应商</span><span>模型</span><span>来源</span><span /></div>
          {taskKinds.map((task) => {
            const route = routes[task];
            return <div className="ai-route-row" key={task}>
              <label htmlFor={`${task}-provider`}><strong>{taskLabels[task]}</strong><small>{task}</small></label>
              <select aria-label={`${taskLabels[task]}供应商`} className="select" id={`${task}-provider`} value={route.providerKey} onChange={(event) => changeRouteProvider(task, event.target.value)}>{providers.filter((provider) => provider.enabled).map((provider) => <option key={provider.key} value={provider.key}>{provider.displayName}</option>)}</select>
              <input aria-label={`${taskLabels[task]}模型`} className="input" value={route.model} onChange={(event) => setRoutes((current) => ({ ...current, [task]: { ...current[task], model: event.target.value } }))} />
              <span className={`ai-route-source ${route.source}`}>{route.source === "database" ? "工作空间" : "文件回退"}</span>
              <button aria-label={`保存${taskLabels[task]}路由`} className="button secondary small" onClick={() => void saveRoute(task)} type="button">保存</button>
            </div>;
          })}
        </div>
      </section>
    </div>
  );
}
