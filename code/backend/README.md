# FrpManager 后端（M0 骨架）

Django 5 + DRF + SimpleJWT + Celery，开发端口 8012。架构 / 接口 / 库表 / 基座接入的约定见 `docs/`
（architecture / api / database / prism-integration / dev-environment），本篇只讲怎么跑起来。

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
pip install -e /Users/mrlin/ZCodeProject/BasicFramework/sdk/python   # prism-open（本地包，未装则基座功能降级）

cp .env.example .env     # 填入 NAS MySQL / Redis 凭据（密码见 NAS 文档中心，不入库）
python manage.py migrate                 # 建表（NAS 的 frpmanager_dev；.env 未填时回退本地 sqlite）
python manage.py generatesuperuser 等：python manage.py createsuperuser
python manage.py generate_master_key     # 凭证加密主密钥（0600，离线备份）
python manage.py init_data               # 内置角色 R_ADMIN(33)/R_OPS(28)/R_VIEWER(14) + 默认参数
python manage.py prism_check             # 基座连通自检（需先登记基座）
python manage.py runserver 127.0.0.1:8012

celery -A config worker -Q default,heavy,io -l info    # M0 可不起
python manage.py run_engine                            # M2 实现前的占位
```

## 结构

- `config/`：settings（base/dev/test）、celery（队列 default / heavy / io）、urls、env 加载（无第三方依赖的 .env 解析）
- `apps/common/`：统一信封（`{code, msgCode, data}`）与异常映射、分页、五字段模型基类（软删时改写唯一列）、
  trace_id / 操作审计中间件（敏感参数打码、回传放后台线程）、权限串拦截、PrismSid 会话认证（60s 缓存、基座不可达放行）、healthz/readyz
- `apps/system/`：fm_user / fm_role / fm_user_role / fm_login_log / fm_operation_log / fm_setting；
  本地登录（SVG 验证码、失败锁定、JWT 签发刷新黑名单）、userinfo、菜单裁剪、ws-ticket
- `apps/prism/`：票据换身份 → 影子用户 → 本地角色（`/api/v1/sso/login/`）、Webhook（HMAC 验签 + 幂等 +
  session.logout 单点登出）、日志回传与心跳挂载
- `apps/frp/`：M1+ 业务域，当前仅 `run_engine` 占位

## 验证

```bash
pytest          # 14 例：登录闭环 / 锁定 / 菜单裁剪 / 权限矩阵 / Webhook 验签幂等 / SSO 降级
ruff check .
```

`.env` 不入库（根 .gitignore）；测试用 `config.settings.test`（sqlite 内存库），不触 NAS。
