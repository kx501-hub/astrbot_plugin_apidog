"""保存前检查管理页提交的数据，避免无效配置替换可用配置。"""

from __future__ import annotations

from math import isfinite


def _text(value) -> bool:
    return isinstance(value, str) and bool(value.strip())


def _positive(value) -> bool:
    return type(value) in (float, int) and isfinite(value) and value > 0


def _validate_client_options(data: dict, label: str) -> None:
    timeout = data.get("timeout_seconds")
    if timeout is not None and not _positive(timeout):
        raise ValueError(f"{label}的超时时间必须大于 0 秒。")
    retry = data.get("retry")
    if retry is None or retry is False or retry == 0:
        return
    if not isinstance(retry, dict):
        raise ValueError(f"{label}的重试设置无效。")
    attempts = retry.get("max_attempts", 0)
    interval = retry.get("backoff_seconds", 1)
    if type(attempts) is not int or attempts < 0:
        raise ValueError(f"{label}的重试次数必须是非负整数。")
    if interval != 0 and not _positive(interval):
        raise ValueError(f"{label}的重试间隔不能为负数。")


def _validate_apis(items: list[dict]) -> None:
    aliases = set()
    for index, item in enumerate(items, 1):
        label = f"第 {index} 个接口"
        name = item.get("id") or item.get("command")
        if not _text(name) or any(c.isspace() or c in "=\0" for c in name):
            raise ValueError(f"{label}需要不含空格或等号的接口 ID。")
        label += f"（{name}）"
        command = item.get("command") or name
        if not _text(command) or "\0" in command:
            raise ValueError(f"{label}的指令名无效。")
        if not isinstance(item.get("description") or "", str) or "\0" in (item.get("description") or ""):
            raise ValueError(f"{label}的接口说明应为文本。")
        if item.get("enabled", True) is not False:
            for key in {name, command}:
                if key in aliases or key == "help":
                    raise ValueError(f"{label}的 ID 或指令名「{key}」已被占用。")
                aliases.add(key)
            if not _text(item.get("url")):
                raise ValueError(f"{label}缺少请求地址。")
        if str(item.get("method") or "GET").upper() not in {"GET", "POST", "PUT", "PATCH", "DELETE"}:
            raise ValueError(f"{label}的请求方法不受支持。")
        for field, title in (("headers", "请求头"), ("params", "查询参数"), ("tool_params_desc", "参数说明")):
            if item.get(field) is not None and not isinstance(item[field], dict):
                raise ValueError(f"{label}的{title}应为 JSON 对象。")
        if item.get("body") is not None and not isinstance(item["body"], (str, list, dict)):
            raise ValueError(f"{label}的请求体应为对象、数组或字符串。")
        for field in ("allowed_user_groups", "allowed_group_groups"):
            groups = item.get(field)
            if groups is not None and (not isinstance(groups, list) or not all(_text(g) for g in groups)):
                raise ValueError(f"{label}的权限组应为组名列表。")
        for field in ("rate_limit", "rate_limit_global"):
            limit = item.get(field)
            if limit and (not isinstance(limit, dict) or any(
                type(limit.get(k)) is not int or limit[k] < 0 for k in ("max", "window_seconds")
            )):
                raise ValueError(f"{label}的限流次数和时间窗口需一起填写，或同时留空。")
        _validate_client_options(item, label)


def _validate_schedules(items: list[dict]) -> None:
    for index, item in enumerate(items, 1):
        if item.get("enabled", True) is False:
            continue
        label = f"第 {index} 个计划任务"
        if not _text(item.get("api_key")) or any(c.isspace() or c == "=" for c in item["api_key"]):
            raise ValueError(f"{label}尚未选择接口。")
        if not _text(item.get("cron")) or len(item["cron"].split()) != 5:
            raise ValueError(f"{label}需要五段 Cron 表达式，例如 0 9 * * *。")
        if not isinstance(item.get("named", {}), dict) or not all(_text(k) for k in item.get("named", {})):
            raise ValueError(f"{label}的调用参数应为 JSON 对象。")


def validate_document(resource: str, data: dict) -> dict:
    if resource in ("apis", "schedules"):
        items = data.get(resource)
        if not isinstance(items, list) or not all(isinstance(i, dict) for i in items):
            raise ValueError("请提交有效的配置列表。")
        if resource == "apis":
            _validate_apis(items)
        else:
            _validate_schedules(items)
        return {resource: items}
    if resource == "config":
        _validate_client_options(data, "全局设置")
        codes = data.get("retry_statuses", [])
        if not isinstance(codes, list) or any(
            not str(code).isdigit() or not 100 <= int(code) <= 599 for code in codes
        ):
            raise ValueError("重试状态码必须是 100 到 599 之间的整数。")
    elif resource == "groups":
        for key in ("user_groups", "group_groups"):
            groups = data.get(key, {})
            if not isinstance(groups, dict) or any(
                not _text(name) or not isinstance(ids, list) or not all(_text(i) for i in ids)
                for name, ids in groups.items()
            ):
                raise ValueError("每个权限组都需要组名和成员 ID 列表。")
    elif resource == "auth":
        if any(not _text(name) or not isinstance(value, dict) for name, value in data.items()):
            raise ValueError("每条认证都需要名称和对应的配置对象。")
    return data
