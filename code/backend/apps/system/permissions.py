"""权限串清单（docs/api.html · 权限串，共 33 项）与内置角色矩阵。"""

ALL_PERMS: list[str] = [
    # instance(9)
    "frp:instance:list", "frp:instance:view", "frp:instance:start", "frp:instance:stop",
    "frp:instance:restart", "frp:instance:reload", "frp:instance:create", "frp:instance:update", "frp:instance:delete",
    # config(6)
    "frp:config:list", "frp:config:view", "frp:config:reveal", "frp:config:edit", "frp:config:import", "frp:config:export",
    # tunnel(2)
    "frp:tunnel:list", "frp:tunnel:view",
    # node(4)
    "frp:node:list", "frp:node:view", "frp:node:probe", "frp:node:update",
    "frp:monitor:view",
    # alert(3)
    "frp:alert:list", "frp:alert:ack", "frp:alert:manage",
    # log(2)
    "frp:log:view", "frp:log:export",
    "frp:binary:manage",
    # member(2) / audit(1) / setting(2)
    "frp:member:list", "frp:member:manage",
    "frp:audit:list",
    "frp:setting:view", "frp:setting:manage",
]

ADMIN = list(ALL_PERMS)

# R_OPS：除 reveal、config:edit、member:*、setting:manage 之外的全部
OPS_EXCLUDE = {"frp:config:reveal", "frp:config:edit", "frp:setting:manage"}
OPS = [p for p in ALL_PERMS if p not in OPS_EXCLUDE and not p.startswith("frp:member:")]

# R_VIEWER：只有 list / view
VIEWER = [p for p in ALL_PERMS if p.endswith(":list") or p.endswith(":view")]

BUILTIN_ROLES = [
    ("R_ADMIN", "系统管理员", "全部权限，含成员角色、系统设置、凭证显示", ADMIN),
    ("R_OPS", "运维", "实例启停、导入配置、日志监控、处理告警", OPS),
    ("R_VIEWER", "只读", "只能查看，不能做任何写操作", VIEWER),
]

# 前端菜单树（docs/frontend.html · 路由与菜单）；perm 为空 = 登录即可见
MENU_TREE = [
    {"label": "总览", "items": [
        {"key": "dashboard", "title": "仪表盘", "path": "/dashboard", "icon": "dashboard", "perm": ""},
    ]},
    {"label": "穿透管理", "items": [
        {"key": "instances", "title": "实例", "path": "/instances", "icon": "box", "perm": "frp:instance:list"},
        {"key": "tunnels", "title": "隧道", "path": "/tunnels", "icon": "route", "perm": "frp:tunnel:list"},
        {"key": "import", "title": "导入配置", "path": "/import", "icon": "upload", "perm": "frp:config:import"},
        {"key": "configs", "title": "配置文件", "path": "/configs", "icon": "file-code", "perm": "frp:config:list"},
        {"key": "nodes", "title": "节点", "path": "/nodes", "icon": "radio", "perm": "frp:node:list"},
    ]},
    {"label": "监控告警", "items": [
        {"key": "monitoring", "title": "监控中心", "path": "/monitoring", "icon": "activity", "perm": "frp:monitor:view"},
        {"key": "alerts", "title": "告警", "path": "/alerts", "icon": "bell", "perm": "frp:alert:list"},
        {"key": "logs", "title": "日志中心", "path": "/logs", "icon": "terminal", "perm": "frp:log:view"},
    ]},
    {"label": "系统", "items": [
        {"key": "binaries", "title": "frpc 程序", "path": "/binaries", "icon": "package", "perm": "frp:binary:manage"},
        {"key": "members", "title": "成员与角色", "path": "/members", "icon": "users", "perm": "frp:member:list"},
        {"key": "audit", "title": "审计日志", "path": "/audit", "icon": "list-checks", "perm": "frp:audit:list"},
        {"key": "settings", "title": "系统设置", "path": "/settings", "icon": "settings", "perm": "frp:setting:view"},
    ]},
]
