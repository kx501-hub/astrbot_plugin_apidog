import { useState } from "react";
import { asObject, assertNames, errorText, splitList, type Row } from "../api";
import { Confirm, Empty, JsonEditor, Panel } from "../Panel";
import { usePanel, type Codec, type PageProps } from "../usePanel";

const types = [
  { key: "user_groups", title: "用户分组", member: "用户 ID" },
  { key: "group_groups", title: "群聊分组", member: "群聊 ID" },
] as const;
type GroupKey = typeof types[number]["key"];
type Group = { name: string; members: string };
type Groups = Record<GroupKey, Group[]> & { original: Row };

function decodeGroups(value: unknown): Group[] {
  return Object.entries(asObject(value ?? {}, "分组")).map(([name, ids]) => {
    if (!Array.isArray(ids) || ids.some(id => typeof id !== "string" && typeof id !== "number")) {
      throw new Error(`「${name}」的成员应为 ID 数组。`);
    }
    return { name, members: ids.join(", ") };
  });
}

const codec: Codec<Groups> = {
  decode(value) {
    const data = asObject(value);
    return { original: data, user_groups: decodeGroups(data.user_groups), group_groups: decodeGroups(data.group_groups) };
  },
  encode(data) {
    const result = { ...data.original };
    for (const {key, title} of types) {
      assertNames(data[key].map(row => row.name), title);
      result[key] = Object.fromEntries(data[key].map(row => [row.name.trim(), [...new Set(splitList(row.members))]]));
    }
    return result;
  },
  choices: data => ({
    users: data.user_groups.map(row => row.name),
    chats: data.group_groups.map(row => row.name),
  }),
};

export default function Groups(props: PageProps) {
  const { data, change, ui } = usePanel(props, codec);
  const [raw, setRaw] = useState<Row>();
  const [problem, setProblem] = useState("");
  const [remove, setRemove] = useState<{key: GroupKey; i: number}>();
  function openJSON() {
    if (!data) return;
    try {
      setRaw(codec.encode(data) as Row);
      setProblem("");
    } catch (error) { setProblem(errorText(error)); }
  }
  function update(key: GroupKey, rows: Group[]) {
    if (!data) return;
    change({ ...data, [key]: rows });
    setProblem("");
  }

  return <Panel ui={ui} description="先在这里建立分组并保存，再到接口的「认证与权限」中选择。"
    actions={<><button onClick={openJSON}>编辑 JSON</button>{problem && <p className="error" role="alert">{problem}</p>}</>}>
    {data && types.map(({key, title, member}) => <section key={key}>
      <div className="section-heading">
        <h2>{title} <small>{data[key].length} 组</small></h2>
        <button className="accent" onClick={() => update(key, [{ name: "", members: "" }, ...data[key]])}>添加{title}</button>
      </div>
      {!data[key].length && <Empty>暂无{title}。可将多个{member}放在同一组里。</Empty>}
      {data[key].map((row, i) => {
        const edit = (patch: Partial<Group>) =>
          update(key, data[key].map((item, j) => i === j ? { ...item, ...patch } : item));
        return <div className="group-row" key={i}>
          <label>组名<input value={row.name} onChange={e => edit({ name: e.target.value })} /></label>
          <label>{member}（逗号或换行分隔）
            <textarea rows={2} value={row.members} onChange={e => edit({ members: e.target.value })} />
          </label>
          <button className="danger" onClick={() => setRemove({key, i})}>删除</button>
        </div>;
      })}
    </section>)}
    {raw && props.active && <JsonEditor title="编辑权限分组" initial={raw} close={() => setRaw(undefined)}
      apply={value => {
        if (!("user_groups" in value || "group_groups" in value)) throw new Error("请填写 user_groups 或 group_groups。");
        const next = codec.decode(value);
        codec.encode(next);
        change(next);
      }} />}
    {remove && data && props.active && <Confirm title={`删除「${data[remove.key][remove.i].name || "未命名分组"}」？`}
      message="引用此组的接口不会自动改名，请同步调整接口的权限设置。"
      cancel={() => setRemove(undefined)} proceed={() => {
        update(remove.key, data[remove.key].filter((_, i) => i !== remove.i));
        setRemove(undefined);
      }} />}
  </Panel>;
}
