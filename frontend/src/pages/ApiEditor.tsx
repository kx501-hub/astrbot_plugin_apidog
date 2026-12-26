import { useState } from "react";
import { assertNames, errorText, formatJSON, parseJSON, splitList, type Choices, type Row } from "../api";
import { RequestFields, requestObject, requestValues } from "./RequestFields";
import { Dialog, Toggle } from "../Panel";

const sections = ["基本信息", "请求", "响应", "认证与权限", "调用限制"];
const responseTypes = { text: "文本", image: "图片", video: "视频", audio: "音频" };
const methods = ["GET", "POST", "PUT", "PATCH", "DELETE"];
const numberValue = (value: string) => value === "" ? undefined : Number(value);
const groupText = (value: unknown) => Array.isArray(value) ? value.join(", ") : "";

function GroupField({ title, names, value, update }: {
  title: string; names?: string[]; value: string; update: (text: string) => void;
}) {
  const picked = splitList(value);
  return <div className="full">
    <label>{title}
      <input value={value} onChange={e => update(e.target.value)} placeholder="留空不限制，多个组名用逗号分隔" />
    </label>
    {!!names?.length && <div className="choices">
      {names.map(name => <label key={name}>
        <input type="checkbox" checked={picked.includes(name)}
          onChange={e => update((e.target.checked ? [...picked, name] : picked.filter(n => n !== name)).join(", "))} />
        {name}
      </label>)}
    </div>}
  </div>;
}

type Props = {
  initial: Row;
  index: number;
  rows: Row[];
  choices: Choices;
  close: () => void;
  apply: (row: Row) => void;
};

export default function ApiEditor({ initial, index, rows, choices, close, apply }: Props) {
  const [section, setSection] = useState(0);
  const [row, setRow] = useState(initial);
  const [problem, setProblem] = useState("");
  const [raw, setRaw] = useState(() => ({
    headers: requestValues(initial.headers),
    params: requestValues(initial.params),
    body: initial.body == null ? "" : formatJSON(initial.body),
  }));
  const [params, setParams] = useState(() =>
    Object.entries((initial.tool_params_desc ?? {}) as Row).map(([name, desc]) => ({ name, desc: String(desc) })));
  const [users, setUsers] = useState(groupText(initial.allowed_user_groups));
  const [chats, setChats] = useState(groupText(initial.allowed_group_groups));
  const retry = (row.retry && typeof row.retry === "object" ? row.retry : {}) as Row;
  const attempts = row.retry === false || row.retry === 0 ? "0" : String(retry.max_attempts ?? "");
  const media = (row.response_type || "text") !== "text";
  const hasBody = ["POST", "PUT", "PATCH"].includes(String(row.method || "GET").toUpperCase());
  const isNew = index === rows.length;
  const update = (key: string, value: unknown) => setRow(current => ({ ...current, [key]: value }));
  const field = (key: string, placeholder = "") => ({
    value: String(row[key] ?? ""), placeholder, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => update(key, e.target.value),
  });
  function submit() {
    let target = 0;
    try {
      const id = String(row.id || row.command || "").trim();
      const command = String(row.command || "").trim();
      const url = String(row.url || "").trim();
      if (!id || /[\s=]/.test(id)) throw new Error("请填写接口 ID，不要使用空格或等号。");
      if (!url && row.enabled !== false) throw new Error("请填写请求地址。");
      const aliases = [id, command].filter(Boolean);
      if (row.enabled !== false && (aliases.includes("help") || rows.some((other, i) => i !== index && other.enabled !== false &&
        aliases.some(value => value === other.id || value === other.command)))) {
        throw new Error("接口 ID 或指令名已被占用，请使用不同的名称。");
      }
      assertNames(params.map(p => p.name), "工具参数");
      const next: Row = {
        ...row, id, command, url,
        name: String(row.name || "").trim() || id,
        tool_params_desc: Object.fromEntries(params.map(p => [p.name.trim(), p.desc])),
        allowed_user_groups: splitList(users), allowed_group_groups: splitList(chats),
      };
      target = 1;
      next.headers = requestObject(raw.headers, "请求头");
      next.params = requestObject(raw.params, "查询参数");
      const body = raw.body.trim() ? parseJSON(raw.body, "请求体") : null;
      if (body !== null && typeof body !== "object" && typeof body !== "string") {
        throw new Error("请求体应为 JSON 对象、数组或带双引号的字符串。");
      }
      next.body = body;
      target = 4;
      for (const key of ["rate_limit", "rate_limit_global"]) {
        const limit = row[key] as Row | undefined;
        if (!limit || (limit.max == null && limit.window_seconds == null)) {
          delete next[key];
        } else if (![limit.max, limit.window_seconds].every(n => Number.isInteger(n) && Number(n) >= 0)) {
          throw new Error("请同时填写限流次数和时间窗口，或同时留空。");
        }
      }
      if (row.timeout_seconds != null && Number(row.timeout_seconds) <= 0) throw new Error("超时时间必须大于 0 秒。");
      if (attempts && (!Number.isInteger(Number(attempts)) || Number(attempts) < 0)) throw new Error("重试次数必须是非负整数。");
      if (Number(retry.backoff_seconds) < 0) throw new Error("重试间隔不能为负数。");
      apply(next);
    } catch (error) {
      setSection(target);
      setProblem(errorText(error));
    }
  }

  return <Dialog title={isNew ? "添加接口" : "编辑接口 · " + String(initial.name || initial.id || initial.command)}
    close={close} footer={<>
      {problem && <div className="error" role="alert">{problem}</div>}
      <button onClick={close}>取消</button>
      <button className="primary" onClick={submit}>{isNew ? "添加到草稿" : "更新草稿"}</button>
    </>}>
    <div className="sections" role="group" aria-label="接口设置">
      {sections.map((name, i) => <button key={name} aria-pressed={section === i}
        onClick={() => setSection(i)}>{name}</button>)}
    </div>
    <div key={section} className="fields editor-fields">
      {section === 0 && <>
        <label>接口 ID<input {...field("id", "例如 weather")} /></label>
        <label>显示名称<input {...field("name", "例如 天气查询")} /></label>
        <label>指令名<input {...field("command", "留空使用接口 ID")} /></label>
        <label>请求方法<select value={String(row.method || "GET").toUpperCase()} onChange={e => update("method", e.target.value)}>
          {methods.map(name => <option key={name}>{name}</option>)}
        </select></label>
        <label className="full">请求地址<input {...field("url", "https://api.example.com/weather")} /></label>
        <div className="flags full">
          <Toggle label="启用接口" checked={row.enabled !== false} change={value => update("enabled", value)} />
          <Toggle label="独立指令" checked={row.as_cmd === true} change={value => update("as_cmd", value)} />
          <Toggle label="模型工具" checked={row.as_tool === true} change={value => update("as_tool", value)} />
        </div>
        <p className="full">调用方式为 <code>/api {String(row.id || row.command || "接口ID")}</code>
          {row.as_cmd === true && <>，也可以直接发送 <code>/{String(row.command || row.id || "指令名")}</code></>}。</p>
        <label>接口说明<textarea {...field("description", "描述用途，帮助模型选择工具")} rows={2} /></label>
        <label>使用帮助<textarea rows={2} value={String(row.help_text ?? row.help ?? "")}
          placeholder="例如 /api weather city=北京" onChange={e => update("help_text", e.target.value)} /></label>
        <details className="full" open={row.as_tool === true || params.length > 0}>
          <summary>工具参数说明（{params.length}）</summary>
          <p>用占位符里的名称填写，例如 <code>{"{{city}}"}</code> 对应 city。</p>
          {params.map((param, i) => <div className="param" key={i}>
            <input aria-label="参数名" placeholder="city" value={param.name}
              onChange={e => setParams(params.map((p, j) => i === j ? { ...p, name: e.target.value } : p))} />
            <input aria-label="参数说明" placeholder="城市名" value={param.desc}
              onChange={e => setParams(params.map((p, j) => i === j ? { ...p, desc: e.target.value } : p))} />
            <button className="danger" onClick={() => setParams(params.filter((_, j) => i !== j))}>删除</button>
          </div>)}
          <button onClick={() => setParams([...params, {name: "", desc: ""}])}>添加参数说明</button>
        </details>
      </>}
      {section === 1 && <>
        <p className="full">用 <code>{"{{city}}"}</code> 接收 city 参数，用 <code>{"{{city|北京}}"}</code> 设置默认值。</p>
        <RequestFields title="查询参数" example={["city", "{{city}}"]} fields={raw.params}
          change={params => setRaw({ ...raw, params })} />
        <RequestFields title="请求头" example={["Accept", "application/json"]} fields={raw.headers}
          change={headers => setRaw({ ...raw, headers })} />
        {(hasBody || raw.body) && <label className="full">
          请求体（JSON）{!hasBody && " · 当前请求方法不会发送"}
          <textarea className="code" rows={6} spellCheck={false}
            value={raw.body} onChange={e => setRaw({ ...raw, body: e.target.value })} />
        </label>}
      </>}
      {section === 2 && <>
        <label>返回内容<select value={String(row.response_type || "text")} onChange={e => update("response_type", e.target.value)}>
          {Object.entries(responseTypes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        {media && <label>媒体来源<select value={String(row.response_media_from || "url")}
          onChange={e => update("response_media_from", e.target.value)}>
          <option value="url">响应中的链接</option><option value="body">直接返回的文件</option>
        </select></label>}
        {(!media || row.response_media_from !== "body") &&
          <label className="full">提取路径<input {...field("response_path", media ? "例如 data.url" : "例如 data.message")} />
            <small>{media ? "留空时依次尝试 url 和 data.url。" : "留空时返回完整响应。"}</small>
          </label>}
      </>}
      {section === 3 && <>
        <label className="full">认证凭据
          <input list="credentials" value={String(row.auth ?? row.auth_ref ?? "")}
            placeholder="留空不使用认证" onChange={e => {
              const auth = e.target.value;
              setRow({ ...row, auth, auth_ref: undefined });
            }} />
          <datalist id="credentials">{choices.auth?.map(name => <option value={name} key={name} />)}</datalist>
          <small>在「认证凭据」中创建并保存后可在此选择。</small>
        </label>
        <GroupField title="允许的用户分组" names={choices.users} value={users} update={setUsers} />
        <GroupField title="允许的群聊分组" names={choices.chats} value={chats} update={setChats} />
        <p className="full">设置群聊分组后不能私聊调用。两类分组都设置时，用户和所在群聊需同时符合条件。</p>
      </>}
      {section === 4 && <>
        <p className="full">限流次数和时间窗口需成对填写。两项留空表示不限流，次数填 0 会拒绝调用。</p>
        {(["rate_limit", "rate_limit_global"] as const).map(key => {
          const limit = (row[key] ?? {}) as Row;
          return <div className="fields full" key={key}>
            <label>{key === "rate_limit" ? "单个用户" : "所有用户合计"}最多调用次数
              <input type="number" min="0" value={String(limit.max ?? "")} placeholder="不限"
                onChange={e => update(key, { ...limit, max: numberValue(e.target.value) })} />
            </label>
            <label>时间窗口（秒）
              <input type="number" min="0" value={String(limit.window_seconds ?? "")} placeholder="例如 60"
                onChange={e => update(key, { ...limit, window_seconds: numberValue(e.target.value) })} />
            </label>
          </div>;
        })}
        <label>超时时间（秒）<input type="number" min="0" step="any" placeholder="沿用全局设置"
          value={String(row.timeout_seconds ?? "")} onChange={e => update("timeout_seconds", numberValue(e.target.value))} /></label>
        <label>重试次数<input type="number" min="0" placeholder="沿用全局设置" value={attempts}
          onChange={e => {
            const n = numberValue(e.target.value);
            update("retry", n === undefined ? undefined : n === 0 ? false : { ...retry, max_attempts: n });
          }} /><small>填 0 可关闭重试。</small></label>
        {Number(attempts) > 0 && <label>重试间隔（秒）<input type="number" min="0" step="any"
          value={String(retry.backoff_seconds ?? "")} placeholder="默认 1"
          onChange={e => update("retry", { ...retry, backoff_seconds: numberValue(e.target.value) })} /></label>}
      </>}
    </div>
  </Dialog>;
}
