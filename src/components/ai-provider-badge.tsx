type AIProviderBadgeProps = {
  provider: string;
  model: string;
  isMock: boolean;
};

export function AIProviderBadge({ provider, model, isMock }: AIProviderBadgeProps) {
  return (
    <span className={`provider-badge ${isMock ? "mock" : "live"}`} title={`${provider} · ${model}`}>
      <b>{isMock ? "模拟 AI" : provider}</b>
      <small>{model}</small>
    </span>
  );
}
