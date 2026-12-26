import { useState } from "react";
import { records, type Row } from "../api";
import { Confirm, Empty, Panel, Toggle } from "../Panel";
import { usePanel, type PageProps, type Codec } from "../usePanel";
import ApiEditor from "./ApiEditor";

const codec: Codec<Row[]> = {
  decode: records,
  encode: rows => rows,
  choices: rows => ({
    apis: rows.filter(row => row.enabled !== false && (row.id || row.command))
      .map(row => ({ id: String(row.id || row.command), name: String(row.name || "") })),
  }),
};
const flags = [
  ["enabled", "启用"], ["as_cmd", "独立指令"], ["as_tool", "模型工具"],
] as const;
const blank = {
  enabled: true, as_cmd: false, as_tool: false, method: "GET", response_type: "text",
  headers: {}, params: {}, body: null, response_media_from: "url",
};
const title = (row: Row) => String(row.name || row.id || row.command || "未命名接口");

export default function Apis(props: PageProps) {
  const { data: list = [], change, ui } = usePanel(props, codec);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [edit, setEdit] = useState<number | null>(null);
  const [remove, setRemove] = useState<number | null>(null);
  const query = search.toLowerCase().trim();
  const rows = list.map((row, i) => ({ row, i })).filter(({row}) =>
    [row.name, row.id, row.command, row.method, row.description, row.url]
      .some(value => String(value ?? "").toLowerCase().includes(query))
    && (filter === "all" || (filter === "enabled" && row.enabled !== false)
      || (filter === "disabled" && row.enabled === false) || row[filter] === true && filter.startsWith("as_")));

  function update(index: number, row: Row) {
    const next = [...list];
    next[index] = row;
    change(next);
  }

  return <Panel ui={ui} description="管理 /api 指令可调用的接口，也可为单个接口注册独立指令或模型工具。"
    actions={<>
      <input type="search" aria-label="搜索接口" placeholder="搜索名称、ID、指令或地址"
        value={search} onChange={e => setSearch(e.target.value)} />
      <select value={filter} aria-label="筛选接口" onChange={e => setFilter(e.target.value)}>
        <option value="all">全部接口</option><option value="enabled">已启用</option>
        <option value="disabled">已停用</option><option value="as_cmd">已选独立指令</option>
        <option value="as_tool">已选模型工具</option>
      </select>
      <span className="count">{rows.length} / {list.length}</span>
      <button className="accent" onClick={() => setEdit(list.length)}>添加接口</button>
    </>}>
    {!list.length ? <Empty>还没有接口。添加一个接口后，就可以用 /api 加接口 ID 调用。</Empty>
      : !rows.length ? <Empty>没有匹配的接口。<button onClick={() => { setSearch(""); setFilter("all"); }}>清除筛选</button></Empty>
      : <div className="collection">
        {rows.map(({row, i}) => <article className="api-row" key={i}>
          <div className="api-identity">
            <span className="method">{String(row.method || "GET")}</span>
            <div>
              <h2><button className="text-link" onClick={() => setEdit(i)}>{title(row)}</button></h2>
              <small>{String(row.id || row.command || "")}
                {row.command && row.command !== row.id ? " · " + String(row.command) : ""}</small>
            </div>
          </div>
          <div className="flags" role="group" aria-label={title(row)}>
            {flags.map(([field, label]) => <Toggle key={field} label={label}
              checked={field === "enabled" ? row.enabled !== false : row[field] === true}
              change={value => update(i, { ...row, [field]: value })} />)}
          </div>
          <div className="actions">
            <button onClick={() => setEdit(i)}>编辑</button>
            <button className="danger" onClick={() => setRemove(i)}>删除</button>
          </div>
        </article>)}
      </div>}
    {!!list.length && <p className="note">独立指令和模型工具只对已启用的接口生效。只为可信接口开启这些选项，保存后插件会按需重载。</p>}
    {edit !== null && props.active && <ApiEditor initial={list[edit] ?? blank} index={edit}
      rows={list} choices={props.choices} close={() => setEdit(null)}
      apply={row => {
        update(edit, row);
        if (edit === list.length) { setSearch(""); setFilter("all"); }
        setEdit(null);
      }} />}
    {remove !== null && props.active && <Confirm title={`删除「${title(list[remove])}」？`}
      message="保存本页后，相关指令和模型工具也会移除。请同步调整引用此接口的计划任务。"
      cancel={() => setRemove(null)} proceed={() => { change(list.filter((_, i) => i !== remove)); setRemove(null); }} />}
  </Panel>;
}
