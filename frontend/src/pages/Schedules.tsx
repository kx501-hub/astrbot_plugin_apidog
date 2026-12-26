import { useState } from "react";
import { asObject, formatJSON, parseJSON, records, type Row } from "../api";
import { Confirm, Empty, Panel, Toggle } from "../Panel";
import { usePanel, type Codec, type PageProps } from "../usePanel";

type Task = { value: Row; args: string };
const codec: Codec<Task[]> = {
  decode: data => records(data).map(value => ({ value, args: formatJSON(value.named ?? {}) })),
  encode: tasks => tasks.map(({value, args}, index) => {
    const name = `第 ${index + 1} 个任务的调用参数`;
    return { ...value, named: asObject(parseJSON(args.trim() || "{}", name), name) };
  }),
};

export default function Schedules(props: PageProps) {
  const { data: tasks = [], ui, change } = usePanel(props, codec);
  const [remove, setRemove] = useState<number | null>(null);
  function edit(i: number, key: string, value: unknown) {
    change(tasks.map((task, j) => j === i ? { ...task, value: { ...task.value, [key]: value } } : task));
  }
  function add() {
    change([{ value: { api_key: "", cron: "0 9 * * *", enabled: true, target_session: "" }, args: "{}" }, ...tasks]);
  }
  return <Panel ui={ui} description="定时调用接口，可将结果发到指定会话。保存后立即更新调度。"
    actions={<><button className="accent" onClick={add}>添加任务</button>
      <span className="count">已启用 {tasks.filter(t => t.value.enabled !== false).length} / {tasks.length}</span>
    </>}>
    <datalist id="scheduled-apis">{props.choices.apis?.map(({id, name}, i) =>
      <option key={i} value={id}>{name || id}</option>)}</datalist>
    {!tasks.length && <Empty>还没有计划任务。先保存一个启用的接口，再添加任务。</Empty>}
    {tasks.map(({value, args}, i) => (
      <section key={i}>
        <div className="section-heading">
          <h2>任务 {i + 1} {String(value.api_key || "")}</h2>
          <div className="actions">
            <Toggle label="启用" checked={value.enabled !== false} change={flag => edit(i, "enabled", flag)} />
            <button className="danger" onClick={() => setRemove(i)}>删除</button>
          </div>
        </div>
        <div className="fields">
          <label>接口 ID
            <input list="scheduled-apis" value={String(value.api_key ?? "")} placeholder="选择或填写接口 ID"
              onChange={e => edit(i, "api_key", e.target.value)} />
          </label>
          <label>执行时间（Cron）
            <input value={String(value.cron ?? "")} onChange={e => edit(i, "cron", e.target.value)} />
            <small>分、时、日、月、星期。例如 0 9 * * * 表示每天 9 点。</small>
          </label>
          <label>目标会话（可选）
            <input value={String(value.target_session ?? "")} placeholder="AstrBot 会话标识"
              onChange={e => edit(i, "target_session", e.target.value)} />
            <small>留空只调用接口，不发送结果。</small>
          </label>
          <label>调用参数（JSON）
            <textarea rows={3} className="code" value={args} placeholder={'{"city": "北京"}'}
              onChange={e => change(tasks.map((t, j) => i === j ? { ...t, args: e.target.value } : t))} />
            <small>例如 <code>{'{"city": "北京"}'}</code>，没有参数可留空。</small>
          </label>
        </div>
      </section>
    ))}
    {!!tasks.length && <p className="note">任务使用 scheduler 身份调用。若接口限制了用户分组，请将 scheduler 加入允许的分组。仅限群聊的接口无法由计划任务调用。</p>}
    {remove !== null && props.active && <Confirm title={`删除任务 ${remove + 1}？`}
      message="保存本页后将停止此任务。" cancel={() => setRemove(null)}
      proceed={() => { change(tasks.filter((_, i) => i !== remove)); setRemove(null); }} />}
  </Panel>;
}
