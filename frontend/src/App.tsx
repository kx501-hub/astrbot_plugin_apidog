import { useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import type { Choices, Resource } from "./api";
import Apis from "./pages/Apis";
import Auth from "./pages/Auth";
import Config from "./pages/Config";
import Groups from "./pages/Groups";
import Schedules from "./pages/Schedules";
import "./App.css";

const tabs = [
  { id: "apis", name: "接口管理", Page: Apis },
  { id: "schedules", name: "计划任务", Page: Schedules },
  { id: "auth", name: "认证凭据", Page: Auth },
  { id: "groups", name: "权限分组", Page: Groups },
  { id: "config", name: "全局设置", Page: Config },
] as const;

export default function App() {
  const { pathname } = useLocation();
  const active = tabs.find(tab => "/" + tab.id === pathname)?.id ?? "apis";
  const [visited, setVisited] = useState<Resource[]>([active]);
  const [drafts, setDrafts] = useState<Partial<Record<Resource, boolean>>>({});
  const [choices, setChoices] = useState<Choices>({});
  useEffect(() => {
    setVisited(prev => prev.includes(active) ? prev : [...prev, active]);
    window.scrollTo(0, 0);
  }, [active]);

  const mark = useCallback((id: Resource, dirty: boolean) => {
    setDrafts(prev => prev[id] === dirty ? prev : { ...prev, [id]: dirty });
  }, []);
  const updateChoices = useCallback((next: Choices) => {
    setChoices(prev => ({ ...prev, ...next }));
  }, []);

  return (
    <main>
      <nav aria-label="ApiDog 管理">
        <strong className="brand">ApiDog</strong>
        {tabs.map(({id, name}) =>
          <Link key={id} to={"/" + id} aria-current={active === id ? "page" : undefined}>
            {name}{drafts[id] && <span className="draft-dot" aria-label="有未保存的修改">●</span>}
          </Link>
        )}
      </nav>
      {tabs.map(({id, name, Page}) => (visited.includes(id) || id === active) && (
        <div key={id} hidden={id !== active}>
          <Page id={id} name={name} active={id === active} mark={mark}
            choices={choices} updateChoices={updateChoices} />
        </div>
      ))}
    </main>
  );
}
