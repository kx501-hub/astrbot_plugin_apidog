# -*- coding: utf-8 -*-
"""Generate command code: inject into main.py."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from .log_helper import logger

_BEGIN_MARKER = "# --- BEGIN GENERATED COMMANDS ---"
_END_MARKER = "# --- END GENERATED COMMANDS ---"


def _escape(s: str) -> str:
    """Escape for use inside double-quoted Python string."""
    return s.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n").replace("\r", "\\r")


def _safe_method_name(index: int) -> str:
    """Valid Python method name for generated command handler."""
    return f"cmd_{index}"


def _build_main_class_methods(apis: list[dict[str, Any]]) -> str:
    """Build the method lines to inject into ApiDogStar (4-space indent for class body).
    Only includes APIs with enabled !== false and as_cmd === true (default off).
    """
    enabled = [
        a for a in apis
        if a.get("enabled", True) is not False and a.get("as_cmd", False) is True
    ]
    lines: list[str] = []
    for i, api in enumerate(enabled):
        cmd_name = api.get("command") or api.get("id") or ""
        if not cmd_name or not isinstance(cmd_name, str):
            continue
        api_key = api.get("id") or api.get("command") or cmd_name
        if not isinstance(api_key, str):
            continue
        cmd_esc = _escape(cmd_name)
        api_key_esc = _escape(api_key)
        method = _safe_method_name(i)
        desc = (api.get("description") or "").strip().replace("\\", "\\\\").replace('"', '\\"').replace("\n", " ").replace("\r", " ")
        lines.append(f'    @filter.command("{cmd_esc}")')
        lines.append(f"    async def {method}(self, event):")
        lines.append(f'        """{desc}"""')
        lines.append("        raw = event.message_str.strip()")
        lines.append(f'        for prefix in ("/{cmd_esc} ", "{cmd_esc} "):')
        lines.append("            if raw.startswith(prefix):")
        lines.append("                raw = raw[len(prefix):].strip()")
        lines.append("                break")
        lines.append(f'        if raw.startswith("/{cmd_esc}"):')
        lines.append(f'            raw = raw[1 + len("{cmd_esc}"):].strip()')
        lines.append("        try:")
        lines.append("            user_id = str(event.get_sender_id())")
        lines.append("        except Exception:")
        lines.append("            user_id = None")
        lines.append("        try:")
        lines.append("            gid = event.get_group_id()")
        lines.append("            group_id = str(gid) if gid is not None else None")
        lines.append("        except Exception:")
        lines.append("            group_id = None")
        lines.append("        ctx = CallContext(user_id=user_id, group_id=group_id)")
        lines.append(f'        if raw == "{cmd_esc}":')
        lines.append('            raw = ""  # 仅指令名无参时，避免框架传入的 message_str 被当作首参')
        lines.append(f'        raw_args = "{api_key_esc}" + (" " + raw if raw else "")')
        lines.append("        async for x in self._run_and_send(event, raw_args, ctx):")
        lines.append("            yield x")
        lines.append("")
    return "\n".join(lines) if lines else "    pass"


def _current_block_inner(main_path: Path) -> str | None:
    """Return the current content between BEGIN and END markers, or None if block missing."""
    if not main_path.is_file():
        return None
    text = main_path.read_text(encoding="utf-8")
    begin = "    " + _BEGIN_MARKER
    end = "    " + _END_MARKER
    pattern = re.compile(
        re.escape(begin) + r"(.*?)" + re.escape(end),
        re.DOTALL,
    )
    m = pattern.search(text)
    if not m:
        return None
    return m.group(1)


def block_content_is_pass(main_path: Path) -> bool:
    """True if the GENERATED COMMANDS block contains only 'pass' (e.g. first load after update)."""
    inner = _current_block_inner(main_path)
    return inner is not None and inner.strip() == "pass"


def inject_commands_into_main(main_path: Path, apis: list[dict[str, Any]]) -> None:
    """Replace the GENERATED COMMANDS block in main.py and clear __pycache__ for main.
    Only APIs with enabled and as_cmd true get a dedicated command (per-API, default off).
    """
    if not main_path.is_file():
        return
    text = main_path.read_text(encoding="utf-8")
    begin = "    " + _BEGIN_MARKER
    end = "    " + _END_MARKER
    pattern = re.compile(
        re.escape(begin) + r".*?" + re.escape(end),
        re.DOTALL,
    )
    if not pattern.search(text):
        return
    inner = _build_main_class_methods(apis)
    block = f"    {_BEGIN_MARKER}\n{inner}\n    {_END_MARKER}"
    new_text = pattern.sub(lambda _: block, text, count=1)
    if new_text == text:
        return
    main_path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = None, None
    try:
        import tempfile
        import os
        fd, tmp = tempfile.mkstemp(dir=main_path.parent, prefix=".main.", suffix=".py")
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(new_text)
        os.replace(tmp, main_path)
    except Exception:
        if fd is not None and tmp is not None:
            try:
                import os
                os.unlink(tmp)
            except OSError:
                pass
        raise
    cache_dir = main_path.parent / "__pycache__"
    if cache_dir.is_dir():
        for f in cache_dir.glob("main.*.pyc"):
            f.unlink(missing_ok=True)
    logger.info("独立指令已注入 main.py（配置页保存后将自动重载）")


def inject_commands_if_changed(main_path: Path, apis: list[dict[str, Any]]) -> bool:
    """Inject only when the generated block content actually changed. Returns True if injected (caller should reload)."""
    new_inner = _build_main_class_methods(apis)
    current_inner = _current_block_inner(main_path)
    if current_inner is not None and current_inner.strip() == new_inner.strip():
        return False
    inject_commands_into_main(main_path, apis)
    return True
