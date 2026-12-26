import { useState } from "react";
import { asObject, assertNames, errorText, formatJSON, parseJSON, type Row } from "../api";

type Pair = [string, string];
export type RequestValues = { pairs: Pair[] } | { json: string };

function simpleFields(data: Row): RequestValues {
  const pairs: Pair[] = [];
  for (const [key, value] of Object.entries(data)) {
    if (typeof value !== "string" || /[\r\n]/.test(key + value) || key.trim() !== key) {
      return { json: formatJSON(data) };
    }
    pairs.push([key, value]);
  }
  return { pairs };
}

export function requestValues(data: unknown): RequestValues {
  if (data == null) return { pairs: [] };
  if (Array.isArray(data) || typeof data !== "object") return { json: formatJSON(data) };
  return simpleFields(data as Row);
}

export function requestObject(fields: RequestValues, title: string): Row {
  if ("json" in fields) return asObject(parseJSON(fields.json.trim() || "{}", title), title);
  const rows = fields.pairs.filter(([key, value]) => key.trim() || value);
  assertNames(rows.map(([key]) => key), title);
  return Object.fromEntries(rows.map(([key, value]) => [key.trim(), value]));
}

export function RequestFields({ title, example, fields, change }: {
  title: string; example: Pair; fields: RequestValues; change: (fields: RequestValues) => void;
}) {
  const [issue, setIssue] = useState("");
  const simple = "pairs" in fields;
  function switchMode() {
    try {
      const value = requestObject(fields, title);
      const next = simple ? { json: formatJSON(value) } : simpleFields(value);
      if (!simple && "json" in next) {
        throw new Error("逐行编辑仅支持单行文本值。含数字、数组或嵌套对象时，请继续使用 JSON。");
      }
      setIssue("");
      change(next);
    } catch (error) { setIssue(errorText(error)); }
  }
  function edit(index: number, pair: Pair) {
    if (!simple) return;
    setIssue("");
    change({ pairs: fields.pairs.map((item, i) => i === index ? pair : item) });
  }
  return <div className="full">
    <div className="section-heading">
      <h2>{title}</h2>
      <button onClick={switchMode}>{simple ? "编辑 JSON" : "逐行编辑"}</button>
    </div>
    {simple ? <>
      {fields.pairs.map(([key, value], i) => <div className="param" key={i}>
        <input aria-label={title + "名称"} placeholder={example[0]} value={key} onChange={e => edit(i, [e.target.value, value])} />
        <input aria-label={title + "值"} placeholder={example[1]} value={value} onChange={e => edit(i, [key, e.target.value])} />
        <button className="danger" onClick={() => {
          setIssue("");
          change({ pairs: fields.pairs.filter((_, j) => j !== i) });
        }}>删除</button>
      </div>)}
      <button onClick={() => change({ pairs: [...fields.pairs, ["", ""]] })}>添加{title}</button>
    </> : <textarea rows={5} aria-label={title + " JSON"} className="code" spellCheck={false}
      value={fields.json} onChange={e => { setIssue(""); change({ json: e.target.value }); }} />}
    {issue && <p className="error" role="alert">{issue}</p>}
  </div>;
}
