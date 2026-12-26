"""Configuration APIs hosted by AstrBot's authenticated Dashboard."""

from __future__ import annotations

import asyncio
import hashlib
import json
import os
import tempfile
from pathlib import Path

from astrbot.api.web import error_response, json_response, request

from ..core import loader
from ..core.command_gen import inject_commands_if_changed
from ..core.tool_gen import inject_llm_tools_if_changed
from ..core.log_helper import logger
from ..runtime import scheduler as scheduler_mod
from .validation import validate_document

PLUGIN_NAME = "astrbot_plugin_apidog"
_RESOURCES = ("config", "apis", "schedules", "groups", "auth")
_LEGACY_CONFIG_KEYS = ("api_port", "api_pwd_hash")
_MAIN_PY_PATH = Path(__file__).resolve().parent.parent / "main.py"


def _revision(document: dict) -> str:
    return hashlib.sha256(json.dumps(document, sort_keys=True).encode()).hexdigest()


class PageAPI:
    def __init__(self, context, data_dir: Path) -> None:
        self.data_dir = data_dir.resolve()
        self.reload_trigger = None
        self._reload_task = None
        for resource in _RESOURCES:
            context.register_web_api(
                f"/{PLUGIN_NAME}/{resource}", self._reader(resource), ["GET"],
                f"Read ApiDog {resource}",
            )
            context.register_web_api(
                f"/{PLUGIN_NAME}/{resource}/save", self._writer(resource), ["POST"],
                f"Save ApiDog {resource}",
            )

    def _path(self, resource: str) -> Path:
        if resource not in _RESOURCES:
            raise ValueError("未知配置类型")
        path = (self.data_dir / f"{resource}.json").resolve()
        if path.parent != self.data_dir:
            raise ValueError("配置文件路径无效")
        return path

    def _read(self, resource: str):
        path = self._path(resource)
        if not path.is_file():
            return {}
        return json.loads(path.read_text(encoding="utf-8"))

    def _write(self, resource: str, body: dict) -> None:
        path = self._path(resource)
        path.parent.mkdir(parents=True, exist_ok=True)
        fd, temporary = tempfile.mkstemp(dir=path.parent, prefix=".", suffix=".json")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as stream:
                json.dump(body, stream, ensure_ascii=False, indent=2)
            os.replace(temporary, path)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)

    def _choices(self, resource: str) -> dict:
        """只提供下拉选项，编辑接口时无需将认证密钥发给浏览器。"""
        if resource == "apis":
            auth = self._read("auth")
            groups = self._read("groups")
            return {
                "auth": list(auth),
                "users": list(groups.get("user_groups", {})),
                "chats": list(groups.get("group_groups", {})),
            }
        if resource == "schedules":
            return {"apis": [
                {"id": item.get("id") or item.get("command"), "name": item.get("name", "")}
                for item in self._read("apis").get("apis", [])
                if isinstance(item, dict) and item.get("enabled", True) is not False
                and (item.get("id") or item.get("command"))
            ]}
        return {}

    def _reader(self, resource: str):
        async def read():
            try:
                raw = self._read(resource)
                if not isinstance(raw, dict):
                    raise ValueError("配置文件必须是 JSON 对象")
                if resource in ("apis", "schedules"):
                    result = raw.get(resource, [])
                    if not isinstance(result, list) or not all(isinstance(x, dict) for x in result):
                        raise ValueError("配置列表格式无效")
                elif resource == "config":
                    result = {k: v for k, v in raw.items() if k not in _LEGACY_CONFIG_KEYS}
                else:
                    result = raw
                if getattr(request, "query", {}).get("panel") == "1":
                    try:
                        choices = self._choices(resource)
                    except (OSError, ValueError, AttributeError, TypeError):
                        logger.warning("ApiDog 无法读取关联配置 %s", resource)
                        choices = {"unavailable": True}
                    return json_response({
                        "document": result, "revision": _revision(raw), "choices": choices,
                    })
                return json_response(result)
            except (OSError, ValueError):
                logger.exception("Failed to read ApiDog %s", resource)
                return error_response("无法读取配置文件，请检查后台日志", status_code=500)
        return read

    def _writer(self, resource: str):
        async def save():
            try:
                body = await request.json(default=None)
                if not isinstance(body, dict):
                    raise ValueError("请求必须是 JSON 对象")
                panel = isinstance(body.get("revision"), str) and "document" in body
                if panel:
                    if _revision(self._read(resource)) != body["revision"]:
                        return error_response(
                            "其他页面已更新这份配置。请先保留你的修改，再重新读取。", status_code=409
                        )
                    value = body["document"]
                    body = {resource: value} if resource in ("apis", "schedules") else value
                    if not isinstance(body, dict):
                        raise ValueError("请提交有效的配置对象。")
                body = validate_document(resource, body)
                if panel and resource == "schedules":
                    scheduler_mod.validate_schedules(body["schedules"])
            except (ValueError, TypeError, OverflowError) as exc:
                return error_response(str(exc), status_code=400)
            except OSError:
                return error_response("无法读取当前配置，未保存修改。", status_code=500)

            try:
                if resource == "config":
                    # Preserve legacy values for rollback without exposing the old login hash.
                    old = self._read(resource)
                    if not isinstance(old, dict):
                        raise ValueError("配置文件必须是 JSON 对象")
                    body = {k: v for k, v in body.items() if k not in _LEGACY_CONFIG_KEYS}
                    body.update({k: old[k] for k in _LEGACY_CONFIG_KEYS if k in old})
                self._write(resource, body)
            except (OSError, ValueError):
                logger.exception("Failed to save ApiDog %s", resource)
                return error_response("无法保存配置文件，请检查后台日志", status_code=500)

            invalidate = getattr(loader, f"invalidate_{resource}", None)
            if invalidate:
                invalidate(self.data_dir)
            reload_pending = False
            try:
                if resource == "apis":
                    command_changed = inject_commands_if_changed(_MAIN_PY_PATH, body["apis"])
                    tool_changed = inject_llm_tools_if_changed(_MAIN_PY_PATH, body["apis"])
                    if command_changed or tool_changed:
                        self.schedule_reload()
                        reload_pending = True
                elif resource == "schedules":
                    scheduler_mod.reload_schedules(self.data_dir)
            except Exception:
                logger.exception("ApiDog configuration saved but activation failed")
                if panel:
                    return json_response({
                        "saved": True, "revision": _revision(body),
                        "warning": "已保存，但未能立即生效。请重载插件并查看日志。",
                    })
                return error_response("配置已保存，但立即生效失败，请在插件管理中重载并检查日志", status_code=500)
            if panel:
                return json_response({
                    "saved": True, "revision": _revision(body), "reload_pending": reload_pending,
                })
            return json_response({"saved": True})
        return save

    def schedule_reload(self) -> None:
        if not self.reload_trigger:
            raise RuntimeError("插件自动重载不可用，请手动重载")
        if self._reload_task and not self._reload_task.done():
            return
        manager, name = self.reload_trigger

        async def reload_later():
            await asyncio.sleep(3)
            # Reload invokes terminate(); avoid cancelling the task from there.
            self._reload_task = None
            try:
                await manager.reload(name)
            except Exception:
                logger.exception("ApiDog automatic reload failed; reload the plugin manually")

        self._reload_task = asyncio.create_task(reload_later())

    async def close(self) -> None:
        if self._reload_task:
            self._reload_task.cancel()
            try:
                await self._reload_task
            except asyncio.CancelledError:
                pass
            self._reload_task = None
