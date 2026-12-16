# prototype/vendor

原型用到的第三方发行文件。原型本身没有构建步骤，所以直接把官方 dist 文件放在这里，离线、`file://` 双击打开都能用。

| 文件 | 来源 | 用途 |
| --- | --- | --- |
| `vue-3.5.46.runtime.global.prod.js` | [vue](https://www.npmjs.com/package/vue) `dist/vue.runtime.global.prod.js` | Vue 3 运行时（全局变量 `Vue`） |
| `element-plus-2.14.9.index.full.min.js` | [element-plus](https://www.npmjs.com/package/element-plus) `dist/index.full.min.js` | Element Plus 完整包（全局变量 `ElementPlus`） |
| `element-plus-2.14.9.index.css` | 同上 `dist/index.css` | Element Plus 组件样式 |
| `element-plus-2.14.9.locale.zh-cn.min.js` | 同上 `dist/locale/zh-cn.min.js` | 简体中文语言包（全局变量 `ElementPlusLocaleZhCn`） |
| `LICENSE-vue.txt` / `LICENSE-element-plus.txt` | 对应包内的 `LICENSE` | 均为 MIT |

## 说明

- 文件未做任何修改，与 npm 上发布的同名包逐字节一致（已按 registry 的 sha512 完整性校验下载官方包比对）。
- 版本与兄弟项目 CSCM 的正式前端所用版本相同（`code/frontend` 的 `package.json`），保证原型里看到的 Element 组件行为与正式实现一致。
- 只用于原型里“带弹层”的控件：下拉框（`el-select`）、日期范围（`el-date-picker`）。加载与替换逻辑见 `assets/el-bridge.js`，观感覆盖见 `assets/el.css`。
- 升级时把文件名里的版本号一起改，并同步 `index.html` 里的引用。
