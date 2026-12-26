export type Resource = "apis" | "schedules" | "groups" | "auth" | "config";
export type Row = Record<string, unknown>;

export interface Choices {
  auth?: string[];
  users?: string[];
  chats?: string[];
  apis?: { id: string; name: string }[];
  unavailable?: boolean;
}

interface Snapshot {
  document: unknown;
  revision: string;
  choices: Choices;
}

interface SaveResult {
  saved: boolean;
  revision: string;
  reload_pending?: boolean;
  warning?: string;
}

interface PageBridge {
  ready(): Promise<unknown>;
  apiGet<T>(endpoint: string, query?: Record<string, string>): Promise<T>;
  apiPost<T>(endpoint: string, body: unknown): Promise<T>;
}

declare global {
  interface Window { AstrBotPluginPage?: PageBridge }
}

async function connect() {
  const bridge = window.AstrBotPluginPage;
  if (!bridge) throw new Error("请从 AstrBot 插件页面打开 ApiDog 管理台。");
  await bridge.ready();
  return bridge;
}

export async function read(resource: Resource) {
  const bridge = await connect();
  const result = await bridge.apiGet<Snapshot>(resource, { panel: "1" });
  if (!result?.revision || !("document" in result)) {
    throw new Error("请先在插件管理中重载 ApiDog，再重新读取配置。");
  }
  return result;
}

export async function save(resource: Resource, document: unknown, revision: string) {
  const bridge = await connect();
  const result = await bridge.apiPost<SaveResult>(resource + "/save", { document, revision });
  if (!result?.saved || !result.revision) throw new Error("未收到保存结果，请重新读取配置。");
  return result;
}

export function asObject(value: unknown, field = "配置"): Row {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(field + "应为 JSON 对象。");
  }
  return value as Row;
}

export function parseJSON(text: string, field: string): unknown {
  try { return JSON.parse(text); }
  catch { throw new Error(field + "的 JSON 格式有误，请检查双引号、逗号和括号。"); }
}

export const splitList = (text: string) => text.split(/[,，\n]/).map(s => s.trim()).filter(Boolean);
export const formatJSON = (value: unknown) => JSON.stringify(value, null, 2);
export const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);

export function records(value: unknown): Row[] {
  if (!Array.isArray(value)) throw new Error("读取失败，配置应当是列表。");
  return value.map(item => asObject(item));
}

export function assertNames(names: string[], kind: string) {
  const seen = new Set<string>();
  names.forEach((name, index) => {
    if (!name.trim()) throw new Error(`请填写第 ${index + 1} 个${kind}的名称。`);
    if (seen.has(name.trim())) throw new Error(`${kind}名称「${name.trim()}」重复，请修改。`);
    seen.add(name.trim());
  });
}
