# FrpManager 前端（M0 骨架）

Vue 3 + Vite + TypeScript + Element Plus + Pinia，开发端口 3008，`/api/` 代理到后端 8012。
页面清单与交互规格见 `docs/modules.html`，视觉规格见 `prototype/`（当前 M0 仅登录链路与布局壳，页面按 M4 逐页补齐）。

```bash
cp .env.example .env            # 填 VITE_PRISM_BASE（基座前端地址；留空 = 纯本地登录）
npm install                     # 如需登录互通：npm install /Users/mrlin/ZCodeProject/BasicFramework/sdk/js
npm run dev                     # http://127.0.0.1:3008
npm run build                   # 产物 dist/
```

- 请求层 `src/utils/request.ts`：统一信封（code===0）、401 静默刷新重试一次、silent 选项。
- 登录互通 `src/sso/prism.ts`：动态 import `prism-sso`，未安装/未配置时登录页自动退化为纯本地登录。
- 路由守卫：无票据 → /login；已登录 → 拉 userinfo + menus（后端按权限裁剪的菜单树）。
