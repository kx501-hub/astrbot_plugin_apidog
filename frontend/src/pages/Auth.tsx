import { useState } from "react";
import { asObject, assertNames, errorText, type Row } from "../api";
import { Confirm, Empty, JsonEditor, Panel } from "../Panel";
import { usePanel, type Codec, type PageProps } from "../usePanel";

type Entry = { name: string; value: Row };
const codec: Codec<Entry[]> = {
  decode: data => Object.entries(asObject(data)).map(([name, value]) =>
    ({ name, value: asObject(value, `认证「${name}」`) })),
  encode(entries) {
    assertNames(entries.map(entry => entry.name), "认证");
    return Object.fromEntries(entries.map(entry => [entry.name.trim(), entry.value]));
  },
  choices: entries => ({ auth: entries.map(entry => entry.name) }),
};
const types = { bearer: "Bearer 令牌", api_key: "API 密钥", basic: "用户名和密码" };

export default function Auth(props: PageProps) {
  const { data: entries = [], change, ui } = usePanel(props, codec);
  const [raw, setRaw] = useState<Row>();
  const [problem, setProblem] = useState("");
  const [remove, setRemove] = useState<number>();
  const [replace, setReplace] = useState<{ index: number; type: string }>();
  function update(index: number, patch: Partial<Entry>) {
    change(entries.map((entry, i) => i === index ? { ...entry, ...patch } : entry));
    setProblem("");
  }
  function openJSON() {
    try {
      setRaw(codec.encode(entries) as Row);
      setProblem("");
    } catch (error) { setProblem(errorText(error)); }
  }
  return <Panel ui={ui} description="按名称复用认证凭据。改名或删除后，请同步修改引用它的接口。"
    actions={<>
      <button className="accent" onClick={() => change([{name: "", value: {type: "bearer"}}, ...entries])}>添加凭据</button>
      <button onClick={openJSON}>编辑 JSON（显示明文）</button>
      {problem && <p className="error" role="alert">{problem}</p>}
    </>}>
    {!entries.length && <Empty>暂无认证凭据。需要令牌、密钥或账号密码的接口可在这里配置。</Empty>}
    {entries.map(({name, value}, index) => {
      const type = String(value.type ?? "").toLowerCase();
      const custom = !Object.hasOwn(types, type);
      function set(key: string, content: string, alias?: string) {
        const next = { ...value, [key]: content };
        if (alias) delete next[alias];
        update(index, { value: next });
      }
      function input(label: string, key: string, alias?: string, secret = false, fallback = "") {
        return <label>{label}<input type={secret ? "password" : "text"}
          autoComplete={secret ? "new-password" : "off"} spellCheck={false}
          value={String(value[key] ?? (alias && value[alias]) ?? fallback)}
          onChange={e => set(key, e.target.value, alias)} /></label>;
      }
      return <section key={index}>
        <div className="section-heading">
          <h2>{name || "新凭据"}</h2>
          <button className="danger" onClick={() => setRemove(index)}>删除</button>
        </div>
        <div className="fields">
          <label>凭据名称<input value={name} placeholder="例如 weather" onChange={e => update(index, { name: e.target.value })} /></label>
          <label>认证方式<select value={custom ? "custom" : type} onChange={e => {
            const nextType = e.target.value;
            if (Object.keys(value).some(key => key !== "type")) setReplace({ index, type: nextType });
            else update(index, { value: { type: nextType } });
          }}>
            {custom && <option value="custom">自定义请求头</option>}
            {Object.entries(types).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
          </select></label>
          {type === "bearer" && input("令牌", "token", "value", true)}
          {type === "basic" && <>
            {input("用户名", "username", "user")}
            {input("密码", "password", "pass", true)}
          </>}
          {type === "api_key" && <>
            <label>发送位置<select value={value.in === "query" ? "query" : "header"} onChange={e => set("in", e.target.value)}>
              <option value="header">请求头</option><option value="query">查询参数</option>
            </select></label>
            {input(value.in === "query" ? "参数名" : "请求头名称", "header", "key", false, "X-API-Key")}
            {input("密钥", "value", "token", true)}
          </>}
          {custom && <p className="full">自定义请求头会原样保留。要修改内容，请使用「编辑 JSON」。</p>}
        </div>
      </section>;
    })}
    {replace && props.active && <Confirm title="切换认证方式？" message="切换后会清空这条凭据的原有参数。"
      confirm="切换" cancel={() => setReplace(undefined)}
      proceed={() => { update(replace.index, { value: { type: replace.type } }); setReplace(undefined); }} />}
    {remove !== undefined && props.active && <Confirm title={`删除「${entries[remove].name || "新凭据"}」？`}
      message="保存本页后，引用它的接口将无法使用这条凭据。" cancel={() => setRemove(undefined)}
      proceed={() => { change(entries.filter((_, i) => i !== remove)); setRemove(undefined); }} />}
    {raw && props.active && <JsonEditor title="编辑认证凭据（明文）" initial={raw}
      close={() => setRaw(undefined)} apply={value => {
        const next = codec.decode(value);
        codec.encode(next);
        change(next);
      }} />}
  </Panel>;
}
