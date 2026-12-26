import { asObject, splitList, type Row } from "../api";
import { Panel } from "../Panel";
import { usePanel, type Codec, type PageProps } from "../usePanel";

type ConfigForm = { original: Row; timeout: string; attempts: string; interval: string; statuses: string };
const codec: Codec<ConfigForm> = {
  decode(value) {
    const data = asObject(value);
    const retry = (data.retry ?? {}) as Row;
    return {
      original: data,
      timeout: String(data.timeout_seconds ?? 30),
      attempts: String(retry.max_attempts ?? 0),
      interval: String(retry.backoff_seconds ?? 1),
      statuses: Array.isArray(data.retry_statuses) ? data.retry_statuses.join(", ") : "",
    };
  },
  encode({ original, timeout, attempts, interval, statuses }) {
    const codes = splitList(statuses);
    if (!timeout || !attempts || (Number(attempts) > 0 && !interval)) {
      throw new Error("请填写超时时间和重试设置。");
    }
    if (codes.some(code => !/^[1-5]\d\d$/.test(code))) {
      throw new Error("请用逗号分隔 100 到 599 之间的状态码。");
    }
    return {
      ...original,
      timeout_seconds: Number(timeout),
      retry: {
        ...(typeof original.retry === "object" ? original.retry as Row : {}),
        max_attempts: Number(attempts), backoff_seconds: interval ? Number(interval) : 1,
      },
      retry_statuses: [...new Set(codes.map(Number))],
    };
  },
};

export default function Config(props: PageProps) {
  const { data, change, ui } = usePanel(props, codec);
  return <Panel ui={ui} description="设置所有接口的默认请求行为。单独配置过的接口优先使用自己的设置。">
    {data && <section>
      <h2>超时与重试</h2>
      <div className="fields">
        <label>请求超时（秒）
          <input type="number" min="0" step="any" value={data.timeout}
            onChange={e => change({ ...data, timeout: e.target.value })} />
          <small>默认等待 30 秒。</small>
        </label>
        <label>重试次数
          <input type="number" min="0" value={data.attempts}
            onChange={e => change({ ...data, attempts: e.target.value })} />
          <small>填 0 关闭重试。重试可能导致重复提交。</small>
        </label>
        {Number(data.attempts) > 0 && <>
          <label>重试间隔（秒）
            <input type="number" min="0" step="any" value={data.interval}
              onChange={e => change({ ...data, interval: e.target.value })} />
          </label>
        </>}
        <label className="full">可重试的 HTTP 状态码
          <input value={data.statuses} placeholder="429, 500, 502, 503"
            onChange={e => change({ ...data, statuses: e.target.value })} />
          <small>用逗号分隔，留空使用默认值 429、500、502、503。单个接口开启重试时也使用这组状态码。</small>
        </label>
      </div>
    </section>}
  </Panel>;
}
