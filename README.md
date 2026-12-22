# FrpManager · frp 穿透管理平台

导入多个 frp 配置文件、以真实的 `frpc` 子进程运行它们，并对每个 frp 服务做分层监控与告警。后端 Django 5 + DRF + Celery，前端 Vue 3 + Vite + Element Plus；账号、登录互通与日志回传统一接入 Prism 基座（`BasicFramework` 的 `prism-open` / `prism-sso` 开放包）。

仓库处于 **M0–M1 开发阶段**：文档中心（14 篇）与高保真原型已定稿；`code/` 下后端（Django，M0 认证闭环 + M1 配置引擎）与前端（Vue 3，登录链路 / 导入向导 / 配置库已接真实 API）持续开发中，进度见《实施计划与待确认》。

## 为什么不做“另一个 podux”

参考项目 [podux](https://github.com/luckjiawei/podux) 把 frp 以库的形式嵌在进程里，启动时会改写隧道名：

```go
proxyData["name"] = proxyMap.Name + "-" + proxyMap.Id   // 隧道名被加上随机后缀
```

购买来的 frp 服务在服务端按隧道名识别身份，名字一改就识别失败。FrpManager 的第一条设计决策就是 **隧道身份不变量**：

- 导入的配置原件逐字节保存、只读，`user` / `auth` / `serverAddr` / `name` 等服务端可见字段一个字符都不改；
- 实际交给 `frpc` 的派生配置 = 原件 + 白名单叠加项（只允许 `webServer.*`、`log.*`、`loginFailExit` 这类本地行为）；
- 三道校验兜底：静态投影比对 → `frpc verify` → 运行时从管理接口读回实际加载的配置再比对，任何一道发现被改写的字段就拒绝启动（`FRP.INVARIANT_BROKEN`）。

详见文档《项目概览与设计决策》与《frp 引擎设计》。

## 目录

```
FrpManager/
├── docs/           # 设计文档中心（14 篇，doc-center 规范，零构建静态页）
├── prototype/      # 高保真原型（纯静态，hash 路由，无构建步骤；表单控件是真实的 Element Plus）
│   └── vendor/     # Element Plus 2.14.9 + Vue 3.5.46 发行文件（离线可用，MIT）
├── code/backend/   # 后端（Django 5 + DRF + Celery；端口 8012；M0 认证闭环 + M1 配置引擎 + M2 进程引擎 run_engine）
├── code/frontend/  # 前端（Vue 3 + Vite；端口 3008；视觉规格 = prototype/，导入向导 / 配置库 / 实例 / 程序库已接真实 API）
└── .gitignore
```

## 本地预览

在项目根目录启动一个静态服务器：

```bash
python3 -m http.server 8933 --bind 127.0.0.1
```

- 设计文档中心：<http://127.0.0.1:8933/docs/>（建议按左侧顺序阅读）
- 高保真原型：<http://127.0.0.1:8933/prototype/>（点“使用基座账号登录”即可进入；数据为虚构，时间固定在 2026-12-16 10:30）

原型覆盖的页面（地址栏 `#` 之后的部分）：

| 分组 | 页面与路由 |
| --- | --- |
| 总览 | 仪表盘 `#/dashboard` |
| 穿透管理 | 实例 `#/instances`、`#/instances/:id` · 隧道 `#/tunnels` · 导入配置 `#/import`（4 步向导）· 配置文件 `#/configs`、`#/configs/:id` · 节点 `#/nodes`、`#/nodes/:id` |
| 监控告警 | 监控中心 `#/monitoring` · 告警 `#/alerts`（事件 / 规则 / 通知渠道 / 静默）· 日志中心 `#/logs` |
| 系统 | frpc 程序 `#/binaries` · 成员与角色 `#/members` · 审计日志 `#/audit` · 系统设置 `#/settings` |
| 登录相关 | 登录页 `#/login`（基座账号 / 本地账号）· 登录互通回调 `#/sso-callback` · `#/403` · `#/404` |

原型里的表单控件是真实的 Element Plus 组件（下拉、日期、输入、开关、复选框、分段控制器），观感覆盖与正式前端是同一套规则，详见《前端设计》的「Element Plus 主题覆盖」：

- `prototype/assets/el-bridge.js`：页面仍然用原生标签写表单，插入文档后自动替换成组件；原生标签留作隐藏的数据源，页面代码读写 `value`、监听 `change` 的方式不变。
- `prototype/assets/el.css`：主题覆盖层（品牌色阶、13px / 9px / 34px、下拉与日期面板样式）。
- `prototype/vendor/`：组件库发行文件，直接双击 `index.html` 也能打开；文件缺失时原型自动回退为原生控件。

## 设计文档一览

| # | 文档 | 内容 |
| --- | --- | --- |
| 1 | [项目概览与设计决策](docs/overview.html) | 定位、podux 问题根因、目标与非目标、核心决策 D1–D10、对比、术语表 |
| 2 | [总体架构](docs/architecture.html) | 控制面 / 执行面 / 观测面、进程与线程模型、六层可观测性、目录与端口、部署拓扑 |
| 3 | [功能模块与页面设计](docs/modules.html) | 信息架构、每个页面的功能与交互规格（原型的规格书） |
| 4 | [核心流程与状态机](docs/workflows.html) | 导入、启动、停止、热更新、退避重启、告警链路；实例与隧道状态机 |
| 5 | [frp 引擎设计](docs/frp-engine.html) | 已核实的 frpc 事实、原件 / 叠加 / 派生配置模型、不变量校验、日志管线、程序管理 |
| 6 | [基座接入](docs/prism-integration.html) | 登录互通（SSO）、影子用户与本地角色、日志回传、Webhook、基座不可用时的影响 |
| 7 | [数据库设计](docs/database.html) | `fm_*` 全部表、ER 关系、保留策略、Redis 键 |
| 8 | [API 接口](docs/api.html) | 约定、权限串、全部端点、WebSocket 消息、错误码 |
| 9 | [监控与告警](docs/monitoring.html) | 六层探测、指标、内置告警规则、通知渠道与静默、聚合 |
| 10 | [安全设计](docs/security.html) | 凭证加密、权限、审计、frpc 沙箱、管理接口边界 |
| 11 | [前端设计](docs/frontend.html) | 技术栈、目录、路由与菜单、状态管理、Element Plus 主题覆盖、组件与实时推送 |
| 12 | [开发环境（NAS）](docs/dev-environment.html) | 共享开发资源、环境变量、本地启动步骤、联调 |
| 13 | [部署方案](docs/deployment.html) | 构建产物、单机 / 分离部署、升级与回滚、备份 |
| 14 | [实施计划与待确认](docs/plan.html) | 里程碑 M0–M5、验收标准、待确认问题 |

## 开发约定（摘要）

- **凭据不入库。** `.env`、主密钥、配置原件均被 `.gitignore` 排除；NAS 共享资源的账号密码见 NAS 文档中心《项目资源隔离规划》，文档里只写取值约定。
- **资源认领。** NAS 上的 MySQL 库 `frpmanager_dev`、账号 `frpmanager`、Redis DB 10（键前缀 `frpmgr:`）为建议取值，尚未在隔离规划页登记，动手开发前先认领。
- **表前缀** `fm_`，**应用标识** `frpmanager`，**管理接口端口池** 7401–7499。
- 文档与原型遵循 `BasicFramework/skills/doc-center` 的规范：文档改动后保持“一篇一个 h1、结构图用组件、在 `docs-list.js` 登记”；原型为 ES5、无构建步骤也不依赖 CDN（组件库发行文件随仓库放在 `prototype/vendor/`）、页面不出现整页滚动。

## 相关项目

- [fatedier/frp](https://github.com/fatedier/frp)：本系统管理的对象，设计基于其 v0.72.x 的命令行与管理接口。
- [luckjiawei/podux](https://github.com/luckjiawei/podux)：参考项目，仅用于调研，未复制代码。
