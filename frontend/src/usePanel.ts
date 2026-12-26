import { useCallback, useEffect, useRef, useState } from "react";
import { errorText, read, save, type Choices, type Resource } from "./api";

export interface PageProps {
  id: Resource;
  name: string;
  active: boolean;
  choices: Choices;
  updateChoices: (value: Choices) => void;
  mark: (id: Resource, value: boolean) => void;
}

export interface Codec<T> {
  decode: (value: unknown) => T;
  encode: (value: T) => unknown;
  choices?: (value: T) => Choices;
}

export function usePanel<T>(props: PageProps, codec: Codec<T>) {
  const { id, name, mark, updateChoices } = props;
  const [data, setData] = useState<T>();
  const [revision, setRevision] = useState("");
  const [pending, setPending] = useState<"read" | "save" | null>("read");
  const [dirty, setDirty] = useState(false);
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState("");
  const [missingChoices, setMissingChoices] = useState(false);
  const inFlight = useRef(false);
  const readPage = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending("read");
    setIssue("");
    setNotice("");
    try {
      const result = await read(id);
      const value = codec.decode(result.document);
      setData(value);
      setRevision(result.revision);
      setMissingChoices(!!result.choices?.unavailable);
      updateChoices({ ...result.choices, ...codec.choices?.(value) });
      setDirty(false);
      mark(id, false);
    } catch (error) {
      setIssue(errorText(error));
    } finally {
      setPending(null);
      inFlight.current = false;
    }
  }, [codec, id, mark, updateChoices]);

  useEffect(() => { void readPage(); }, [readPage]);

  function change(next: T) {
    if (inFlight.current) return;
    setData(next);
    setDirty(true);
    setNotice("");
    setIssue("");
    mark(id, true);
  }

  async function persist() {
    if (inFlight.current || !revision || !dirty || data === undefined) return;
    inFlight.current = true;
    setPending("save");
    setNotice("");
    setIssue("");
    try {
      const document = codec.encode(data);
      const normalized = codec.decode(document);
      const result = await save(id, document, revision);
      setRevision(result.revision);
      setData(normalized);
      setDirty(false);
      mark(id, false);
      if (codec.choices) updateChoices(codec.choices(normalized));
      if (result.warning) setIssue(result.warning);
      else setNotice(result.reload_pending ? "已保存，插件将在约 3 秒后重载。" : "已保存");
    } catch (error) {
      setIssue(errorText(error));
    } finally {
      setPending(null);
      inFlight.current = false;
    }
  }

  return {
    data, change, ui: { name, pending, dirty, issue, notice, missingChoices, readPage, persist,
      loaded: !!revision, active: props.active },
  };
}
