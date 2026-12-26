import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { asObject, errorText, formatJSON, parseJSON, type Row } from "./api";
import type { usePanel } from "./usePanel";

type PanelState = ReturnType<typeof usePanel>["ui"];

export function Panel({ ui, description, actions, children }: {
  ui: PanelState; description: string; actions?: ReactNode; children?: ReactNode;
}) {
  const [discard, setDiscard] = useState(false);
  const { name, dirty, pending, issue, notice, loaded, readPage, persist } = ui;
  return <>
    <header>
      <div>
        <h1>{name}</h1>
        <p>{description}</p>
      </div>
      <div className="actions">
        <span role="status" className={dirty ? "dirty" : "saved"}>
          {pending === "read" ? "读取中…" : pending === "save" ? "保存中…" : dirty ? "尚未保存" : notice}
        </span>
        <button disabled={!!pending} onClick={() => dirty ? setDiscard(true) : readPage()}>
          {dirty ? "放弃修改" : loaded ? "重新读取" : "重试"}
        </button>
        <button className="primary" disabled={!loaded || !dirty || !!pending} onClick={persist}>
          保存本页
        </button>
      </div>
      {issue && <div className="error" role="alert">{issue}</div>}
    </header>
    {ui.missingChoices && <p className="note">关联配置读取失败，仍可手动填写。请检查认证、分组或接口配置。</p>}
    {loaded && <div inert={!!pending}>
      {actions && <div className="tools">{actions}</div>}
      {children}
    </div>}
    {discard && ui.active && <Confirm title="放弃本页的修改？" message="重新读取后，本页未保存的内容将被替换。"
      confirm="放弃并重读" cancel={() => setDiscard(false)} proceed={() => { setDiscard(false); void readPage(); }} />}
  </>;
}

export function Dialog({ title, close, children, footer, small = false }: {
  title: string; close: () => void; children: ReactNode; footer: ReactNode; small?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className={small ? "compact" : ""} aria-labelledby={id}
      onCancel={event => { event.preventDefault(); close(); }}>
      <div className="dialog-heading">
        <h2 id={id}>{title}</h2>
        <button className="icon" aria-label="关闭" onClick={close}>×</button>
      </div>
      <div className="dialog-content">{children}</div>
      <footer>{footer}</footer>
    </dialog>
  );
}

export function Confirm({ title, message, cancel, proceed, confirm = "删除" }: {
  title: string; message: string; cancel: () => void; proceed: () => void; confirm?: string;
}) {
  return <Dialog small title={title} close={cancel} footer={<>
    <button onClick={cancel}>取消</button>
    <button className="danger" onClick={proceed}>{confirm}</button>
  </>}><p>{message}</p></Dialog>;
}

export function JsonEditor({ title, initial, apply, close }: {
  title: string; initial: Row; apply: (value: Row) => void; close: () => void;
}) {
  const [raw, setRaw] = useState(() => formatJSON(initial));
  const [error, setError] = useState("");
  function submit() {
    try {
      apply(asObject(parseJSON(raw, "配置")));
      close();
    } catch (err) { setError(errorText(err)); }
  }
  return <Dialog title={title} close={close} footer={<>
    {error && <div className="error" role="alert">{error}</div>}
    <button onClick={close}>取消</button>
    <button className="primary" onClick={submit}>更新草稿</button>
  </>}>
    <label>完整配置（JSON）<textarea className="code" rows={16} value={raw} spellCheck={false}
      onChange={e => setRaw(e.target.value)} /></label>
  </Dialog>;
}

export function Toggle({ label, checked, change }: {
  label: string; checked: boolean; change: (enabled: boolean) => void;
}) {
  return <label className="toggle">
    <input type="checkbox" role="switch" checked={checked} onChange={e => change(e.target.checked)} />
    {label}
  </label>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
