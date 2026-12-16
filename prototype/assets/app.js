/* ============================================================
   FrpManager 原型核心：工具函数、状态映射、路由、菜单、通用组件、交互容器
   约定：视图文件通过 P.route('/path', {title, menuKey, render(el, params, query)}) 注册页面；
         页面内用 data-go="路径" 声明跳转（事件委托），用 data-act 绑定行操作。
   ============================================================ */
window.P = window.P || {};
(function (P) {
  'use strict';
  var D = P.DATA;

  /* ---------- 基础工具 ---------- */
  var $ = P.$ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = P.$$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  P.icon = function (n, cls) { return '<svg class="ico ' + (cls || '') + '" aria-hidden="true"><use href="#i-' + n + '"/></svg>'; };
  P.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  P.fmtBytes = function (mb) { // 入参单位 MB
    if (mb == null) return '—';
    if (mb >= 1024) return (mb / 1024).toFixed(mb >= 10240 ? 0 : 1) + ' GB';
    return (mb >= 10 || mb === 0 ? Math.round(mb) : mb.toFixed(1)) + ' MB';
  };
  P.fmtNum = function (n) { return n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n); };
  // 分钟数 → 「12 天 4 小时」
  P.fmtDur = function (min) {
    if (min == null) return '—';
    var d = Math.floor(min / 1440), h = Math.floor(min % 1440 / 60), m = Math.floor(min % 60);
    if (d) return d + ' 天 ' + h + ' 小时';
    if (h) return h + ' 小时 ' + m + ' 分';
    return m + ' 分 ' + (min % 1 * 60 | 0) + ' 秒';
  };
  P.since = function (t) { // 'HH:MM' 距演示时刻的分钟数
    var a = t.split(':'), b = '10:30'.split(':');
    return Math.max(0, (Number(b[0]) * 60 + Number(b[1])) - (Number(a[0]) * 60 + Number(a[1])));
  };
  P.short = function (s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) + '…' : s; };

  /* ---------- 数据查找 ---------- */
  function find(list, id) { id = Number(id); for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  P.inst = function (id) { return find(D.instances, id); };
  P.tunnel = function (id) { return find(D.tunnels, id); };
  P.node = function (id) { return find(D.nodes, id); };
  P.config = function (id) { return find(D.configs, id); };
  P.binary = function (id) { return find(D.binaries, id); };
  P.rule = function (id) { return find(D.alertRules, id); };
  P.alert = function (id) { return find(D.alerts, id); };
  P.member = function (id) { return find(D.members, id); };
  P.role = function (id) { return find(D.roles, id); };
  P.tunnelsOf = function (iid) { return D.tunnels.filter(function (t) { return t.iid === Number(iid); }); };
  P.instsOfNode = function (nid) { return D.instances.filter(function (i) { return i.nid === Number(nid); }); };
  P.tunnelsOfNode = function (nid) { return D.tunnels.filter(function (t) { var i = P.inst(t.iid); return i && i.nid === Number(nid); }); };
  P.eventsOf = function (iid) { return D.events.filter(function (e) { return e.iid === Number(iid); }); };
  P.logsOf = function (iid) { return D.logs[iid] || []; };

  /* ---------- 状态映射 [色, 文案] ---------- */
  P.M = {
    INST: { RUNNING: ['green', '运行中'], RECONNECTING: ['orange', '重连中'], STARTING: ['blue', '启动中'], STOPPING: ['gray', '停止中'], STOPPED: ['gray', '已停止'], BACKOFF: ['amber', '等待重启'], CRASHED: ['red', '异常退出'], ERROR: ['red', '启动失败'], UNKNOWN: ['gray', '未知'] },
    LOGIN: { LOGGED_IN: ['green', '已登录'], NOT_LOGGED_IN: ['amber', '未登录'], LOGIN_FAILED: ['red', '登录失败'], '-': ['gray', '—'] },
    TUN: { ONLINE: ['green', '在线'], OFFLINE: ['red', '离线'], START_ERROR: ['red', '启动被拒'], CHECK_FAILED: ['amber', '健康检查失败'], STARTING: ['blue', '启动中'], UNKNOWN: ['gray', '未知'], DISABLED: ['gray', '已停用'] },
    NODE: { reachable: ['green', '可达'], unreachable: ['red', '不可达'], unknown: ['gray', '未知'] },
    SEV: { critical: ['red', '严重'], warn: ['amber', '警告'], info: ['blue', '提示'] },
    ALERT: { firing: ['red', '未处理'], acknowledged: ['amber', '已确认'], resolved: ['green', '已恢复'] },
    MODE: { enhanced: ['cyan', '增强模式'], native: ['violet', '原生模式'] },
    CHK: { pass: ['green', '通过'], warn: ['amber', '警告'], fail: ['red', '阻断'], info: ['blue', '提示'] },
    CFG: { active: ['green', '使用中'], draft: ['blue', '草稿'], archived: ['gray', '已归档'], invalid: ['red', '校验失败'] },
    BIN: { verified: ['green', '已校验'], unchecked: ['amber', '未对照'], broken: ['red', '损坏'] },
    CH: { success: ['green', '成功'], failed: ['red', '失败'], '-': ['gray', '未发送'] },
    USER: { active: ['green', '启用'], disabled: ['gray', '已停用'] }
  };
  // 隧道类型 → [图标, 中文名, 色]
  P.TYPES = { tcp: ['arrow-left-right', 'TCP', 'blue'], udp: ['zap', 'UDP', 'violet'], http: ['globe', 'HTTP', 'cyan'], https: ['lock', 'HTTPS', 'teal'], stcp: ['shield', 'STCP', 'amber'], sudp: ['shield', 'SUDP', 'rose'], xtcp: ['network', 'XTCP', 'orange'], tcpmux: ['layers', 'TCPMUX', 'pink'] };
  P.pill = function (map, key, extra, cls) { var m = map[key] || ['gray', key]; return '<span class="pill pill-' + m[0] + (cls ? ' ' + cls : '') + '"><span class="dot"></span>' + m[1] + (extra || '') + '</span>'; };
  P.instPill = function (i) { return P.pill(P.M.INST, i.state, i.state === 'STARTING' || i.state === 'BACKOFF' ? ' <span class="muted" style="font-weight:500">' + (i.stateNote || '') + '</span>' : ''); };
  P.tunPill = function (t) { return P.pill(P.M.TUN, t.status); };
  P.nodePill = function (n) { return P.pill(P.M.NODE, n.status); };
  P.sevPill = function (s) { return '<span class="pill pill-' + P.M.SEV[s][0] + '"><span class="dot"></span>' + P.M.SEV[s][1] + '</span>'; };
  P.typeBadge = function (type, kind) { if (kind === 'visitor') return '<span class="tb tb-visitor">' + P.icon('arrow-left-right') + 'visitor</span>'; var t = P.TYPES[type] || ['hash', String(type).toUpperCase(), 'gray']; return '<span class="tb tb-' + type + '">' + P.icon(t[0]) + t[1] + '</span>'; };
  P.modeTag = function (i) { return '<span class="tag tag-' + (i.mode === 'enhanced' ? 'cyan' : 'violet') + '">' + P.M.MODE[i.mode][1] + '</span>'; };
  // 等宽地址 + 复制按钮
  P.addr = function (text, cls) { return '<span class="addr ' + (cls || '') + '"><code>' + P.esc(text) + '</code><button class="cp" data-copy="' + P.esc(text) + '" title="复制">' + P.icon('copy') + '</button></span>'; };
  // 在线 / 总数比例条
  P.ratio = function (done, total, color) {
    var pct = total ? Math.round(done / total * 100) : 0;
    return '<div class="ratio"><span class="ratio-track"><i style="width:' + pct + '%;background:' + (color || 'var(--green)') + '"></i></span><b class="num">' + done + '<span>/' + total + '</span></b></div>';
  };
  // 指示灯
  P.lamp = function (state, label, sub) { return '<div class="lamp ' + state + '"><span class="lamp-dot"></span><div><b>' + label + '</b>' + (sub ? '<span>' + sub + '</span>' : '') + '</div></div>'; };
  // 分段切换（时间范围 / 子页签）
  P.seg = function (items, active, attr) { return '<div class="seg">' + items.map(function (it) { return '<button class="seg-item' + (it[0] === active ? ' active' : '') + '" ' + (attr || 'data-seg') + '="' + it[0] + '">' + it[1] + '</button>'; }).join('') + '</div>'; };

  /* ---------- 通用片段 ---------- */
  P.pageHead = function (title, desc, actions, opts) {
    opts = opts || {};
    return (opts.back ? '<div class="back-link" data-go="' + opts.back + '">' + P.icon('arrow-left') + '返回' + P.esc(opts.backText || '列表') + '</div>' : '') +
      '<div class="page-head"><div>' + (opts.icon ? '<div class="ph-ico">' + P.icon(opts.icon) + '</div>' : '') + '<div style="min-width:0"><h1 class="page-title">' + title + '</h1>' + (desc ? '<p class="page-desc">' + desc + '</p>' : '') + '</div></div>' +
      (actions ? '<div class="page-actions">' + actions + '</div>' : '') + '</div>';
  };
  /* 页面骨架：页头（auto 行）+ 主体网格（1fr 行）；layout 为 .pg-body 的布局类 */
  P.frame = function (head, body, layout) {
    return (head ? '<div class="pg-head">' + head + '</div>' : '') + '<div class="pg-body ' + (layout || 'lay-1') + '">' + body + '</div>';
  };
  P.colW = function (frs, i) {
    var cw = (page.clientWidth || window.innerWidth) - 48, total = frs.reduce(function (a, b) { return a + b; }, 0);
    return Math.max(220, Math.floor((cw - (frs.length - 1) * 16) * frs[i] / total));
  };
  P.card = function (title, body, opts) {
    opts = opts || {};
    var head = opts.head != null ? opts.head : (title ? '<div class="card-head' + (opts.borderedHead ? ' bordered' : '') + '"><div style="min-width:0"><h3 class="card-title">' + (opts.icon ? P.icon(opts.icon) : '') + title + '</h3>' + (opts.sub ? '<div class="card-sub">' + opts.sub + '</div>' : '') + '</div>' + (opts.link ? '<span class="card-link" data-go="' + opts.link.path + '">' + opts.link.text + P.icon('chevron-right') + '</span>' : '') + (opts.tools ? '<div style="margin-left:auto;display:flex;gap:6px;align-items:center">' + opts.tools + '</div>' : '') + '</div>' : '');
    return '<section class="card ' + (opts.foot ? 'has-foot ' : '') + (opts.cls || '') + '">' + head +
      '<div class="card-body' + (opts.flush ? ' flush' : '') + (opts.bodyCls ? ' ' + opts.bodyCls : '') + '">' + body + '</div>' +
      (opts.foot ? '<div class="card-foot">' + opts.foot + '</div>' : '') + '</section>';
  };
  P.tabsHtml = function (items, active) {
    return items.map(function (t) { return '<div class="tab' + (t[0] === active ? ' active' : '') + '" data-tab="' + t[0] + '">' + t[1] + (t[2] != null ? '<span class="cnt' + (t.cls ? ' ' + t.cls : '') + '">' + t[2] + '</span>' : '') + '</div>'; }).join('');
  };
  P.tabsCard = function (tabs, body, opts) {
    opts = opts || {};
    return '<section class="card tab-card ' + (opts.cls || '') + '">' + (opts.head || '') + '<div class="tabs">' + tabs + '</div><div class="tab-scroll' + (opts.flush ? ' flush' : '') + '">' + body + '</div></section>';
  };
  P.table = function (cols, rows, opts) {
    opts = opts || {};
    var pri = function (c) { return c.pri ? ' col-' + c.pri : ''; };
    var head = '<thead><tr>' + cols.map(function (c) { return '<th class="' + (c.cls || '') + pri(c) + '"' + (c.width ? ' style="width:' + c.width + '"' : '') + '>' + c.title + '</th>'; }).join('') + '</tr></thead>';
    if (!rows.length) return '<div class="tbl-empty">' + P.icon('inbox') + '<div>' + (opts.empty || '暂无数据') + '</div></div>';
    var body = rows.map(function (r, i) {
      return '<tr class="' + (opts.rowCls ? opts.rowCls(r) : '') + (opts.onRow ? ' clickable' : '') + '" data-row="' + (r.id != null ? r.id : i) + '">' +
        cols.map(function (c) { return '<td class="' + (c.tdCls || '') + pri(c) + '">' + (c.render ? c.render(r, i) : P.esc(r[c.key])) + '</td>'; }).join('') + '</tr>';
    }).join('');
    return '<div class="tbl-wrap"><table class="tbl">' + head + '<tbody>' + body + '</tbody></table></div>';
  };
  P.rowActions = function (items) { return '<div class="actions">' + items.map(function (it) { return '<button class="btn btn-xs ' + (it.cls || 'btn-ghost') + '" data-act="' + it.act + '"' + (it.tip ? ' title="' + P.esc(it.tip) + '"' : '') + '>' + (it.icon ? P.icon(it.icon) : '') + (it.text || '') + '</button>'; }).join('') + '</div>'; };
  P.pager = function (total, page, pages, size) {
    size = size || 10;
    var nums = [];
    for (var i = 1; i <= pages; i++) if (pages <= 7 || i === 1 || i === pages || Math.abs(i - page) <= 1) nums.push(i);
    return '<div class="pager"><span>共 ' + total + ' 条 · 每页 ' + size + ' 条</span><span class="spacer"></span>' +
      '<button class="pg' + (page === 1 ? ' dis' : '') + '" data-page="' + (page - 1) + '">' + P.icon('chevron-left') + '</button>' +
      nums.map(function (n) { return '<button class="pg' + (n === page ? ' active' : '') + '" data-page="' + n + '">' + n + '</button>'; }).join('') +
      '<button class="pg' + (page === pages ? ' dis' : '') + '" data-page="' + (page + 1) + '">' + P.icon('chevron-right') + '</button></div>';
  };
  P.empty = function (title, desc, icon, action) { return '<div class="card"><div class="empty">' + P.icon(icon || 'inbox') + '<b>' + title + '</b><div>' + (desc || '') + '</div>' + (action || '') + '</div></div>'; };
  P.notice = function (type, title, html) { return '<div class="notice ' + type + '">' + P.icon(type === 'danger' ? 'alert-circle' : type === 'warn' ? 'alert-triangle' : type === 'success' ? 'check-circle' : 'info') + '<div><b>' + title + '</b>' + (html ? '<div>' + html + '</div>' : '') + '</div></div>'; };
  /* cols：1 / 3 改变列数（默认 2 列） */
  P.kv = function (items, cols) { return '<div class="kv' + (cols === 3 ? ' cols-3' : '') + '"' + (cols === 1 ? ' style="grid-template-columns:minmax(0,1fr)"' : '') + '>' + items.map(function (it) { return '<div class="kv-item"><span>' + it[0] + '</span><b class="' + (it[2] || '') + '">' + (it[1] == null || it[1] === '' ? '-' : it[1]) + '</b></div>'; }).join('') + '</div>'; };
  P.stat = function (o) {
    return '<div class="stat' + (o.spark ? ' has-spark' : '') + '" data-go="' + (o.path || '#') + '"><div class="stat-top"><span class="stat-ico ' + (o.grad || 'g-blue') + '">' + P.icon(o.icon) + '</span><span class="stat-label">' + o.label + '</span></div>' +
      '<div class="stat-val">' + o.value + (o.unit ? '<small>' + o.unit + '</small>' : '') + '</div><div class="stat-foot">' + (o.foot || '') + '</div>' + (o.spark ? P.spark(o.spark, o.sparkColor || '#0284c7') : '') + '</div>';
  };
  /* 日志台：lines 元素为 [级别, 内容] 或 [时间, 级别, 内容] */
  P.console = function (lines, title, opts) {
    opts = opts || {};
    var body = lines.map(function (l, i) {
      // 条目约定：[时间, 级别, 消息] / [时间, 级别, 消息, 事件类型] / [级别, 消息]
      var hasTs = l.length >= 3, ts = hasTs ? l[0] : '', lv0 = hasTs ? l[1] : l[0], msg = hasTs ? l[2] : l[1], kind = hasTs ? (l[3] || '') : '';
      var lv = { I: 'INFO', W: 'WARN', E: 'ERROR', D: 'DEBUG' }[lv0] || lv0;
      return '<div class="ln' + (ts ? ' has-ts' : '') + (kind ? ' ev ev-' + kind : '') + '"><span class="no">' + (i + 1) + '</span>' + (ts ? '<span class="ts">' + ts + '</span>' : '') + '<span class="lv lv-' + lv + '">' + lv + '</span><span>' + msg + '</span></div>';
    }).join('');
    return (title ? '<div class="console-head"><span class="dots"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i></span>' + title + '</div>' : '') + '<pre class="console' + (title ? ' has-head' : '') + '">' + body + '</pre>';
  };
  /* 时间线：items [{time, title, desc, kind: ok|run|info|warn|error|violet}] */
  P.tl = function (items, cls) {
    return '<div class="tl ' + (cls || '') + '">' + items.map(function (it) { var k = it.kind === 'error' ? 'fail' : (it.kind || 'info'); return '<div class="tl-item ' + k + '"><div class="tl-time">' + it.time + '</div><div class="tl-body"><div class="tl-title">' + it.title + '</div>' + (it.desc ? '<div class="tl-desc">' + it.desc + '</div>' : '') + '</div></div>'; }).join('') + '</div>';
  };
  /* 预检清单：items [{level: pass|warn|fail|info, title, msg}] */
  P.checks = function (items) {
    var ico = { pass: 'check-circle', warn: 'alert-triangle', fail: 'x-circle', info: 'info' };
    return '<div class="checks">' + items.map(function (c) { return '<div class="check ' + c.level + '"><span class="check-ico">' + P.icon(ico[c.level]) + '</span><div><b>' + c.title + '</b>' + (c.msg ? '<span>' + c.msg + '</span>' : '') + '</div></div>'; }).join('') + '</div>';
  };
  /* 配置查看器：lines [{text, kind: add|del|ctx|mask|key, no}] */
  P.codeBlock = function (lines, opts) {
    opts = opts || {};
    var body = lines.map(function (l, i) {
      var t = typeof l === 'string' ? { text: l } : l;
      return '<div class="cl' + (t.kind ? ' cl-' + t.kind : '') + '"><span class="cl-no">' + (t.no != null ? t.no : i + 1) + '</span><span class="cl-sig">' + (t.kind === 'add' ? '+' : t.kind === 'del' ? '-' : ' ') + '</span><span class="cl-tx">' + t.text + '</span></div>';
    }).join('');
    var head = opts.title ? '<div class="codebox-head"><span class="dots"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i></span><b class="mono">' + P.esc(opts.title) + '</b>' + (opts.tags ? '<span class="chips" style="margin-left:4px">' + opts.tags + '</span>' : '') + '<span style="margin-left:auto"></span>' + (opts.tools || '') + '</div>' : '';
    return '<div class="codebox' + (opts.cls ? ' ' + opts.cls : '') + '">' + head + '<pre class="codebox-body' + (head ? ' has-head' : '') + '">' + body + '</pre></div>';
  };
  /* 可用性热力图：rows [{id, name, status, cells:[0-100|null × 30]}] */
  P.heatmap = function (rows, labels) {
    var lv = function (v) { if (v == null) return 'na'; return v >= 99 ? 'a' : v >= 95 ? 'b' : v >= 80 ? 'c' : v >= 50 ? 'd' : 'e'; };
    return '<div class="hm"><div class="hm-row hm-axis"><span class="hm-name"></span><span class="hm-cells">' + (labels || []).map(function (l) { return '<span>' + l + '</span>'; }).join('') + '</span></div>' +
      rows.map(function (r) { return '<div class="hm-row"><span class="hm-name" title="' + P.esc(r.name) + '">' + P.esc(r.name) + '</span><span class="hm-cells">' + r.cells.map(function (v) { return '<i class="hm-cell ' + lv(v) + '" title="' + P.esc(r.name) + '：' + (v == null ? '无数据' : v + '%') + '"></i>'; }).join('') + '</span></div>'; }).join('') +
      '<div class="hm-legend"><span>可用率</span><i class="hm-cell a"></i>≥99<i class="hm-cell b"></i>≥95<i class="hm-cell c"></i>≥80<i class="hm-cell d"></i>≥50<i class="hm-cell e"></i>&lt;50<i class="hm-cell na"></i>无数据</div></div>';
  };
  /* 状态时间线色带：segs [[占比, 状态色类], …] */
  P.band = function (segs, legend) {
    return '<div class="band">' + segs.map(function (s) { return '<i class="' + s[1] + '" style="flex:' + s[0] + '"></i>'; }).join('') + '</div>' + (legend === false ? '' : '<div class="band-legend"><span><i class="ok"></i>可用</span><span><i class="warn"></i>重连</span><span><i class="err"></i>不可用</span><span><i class="off"></i>未运行</span></div>');
  };

  /* ---------- 交互容器 ---------- */
  var overlay = $('#overlay'), drawer = $('#drawer'), modalWrap = $('#modalWrap'), pop = $('#pop'), toasts = $('#toasts');
  var stack = [];
  function syncOverlay() { overlay.hidden = !stack.length; if (!stack.length) stack = []; }
  function pushLayer(n) { if (stack.indexOf(n) < 0) stack.push(n); syncOverlay(); }
  function popLayer(n) { stack = stack.filter(function (x) { return x !== n; }); syncOverlay(); }

  P.toast = function (type, title, text) {
    var el = document.createElement('div');
    el.className = 'toast ' + (type || 'success');
    el.innerHTML = P.icon(type === 'error' ? 'x-circle' : type === 'warn' ? 'alert-triangle' : type === 'info' ? 'info' : 'check-circle') +
      '<div style="flex:1"><b>' + title + '</b>' + (text ? '<span>' + text + '</span>' : '') + '</div><button class="x-btn">' + P.icon('x', '') + '</button>';
    toasts.appendChild(el);
    var close = function () { el.style.opacity = '0'; el.style.transform = 'translateX(20px)'; el.style.transition = '.2s'; setTimeout(function () { el.remove(); }, 200); };
    el.querySelector('.x-btn').onclick = close;
    setTimeout(close, 4200);
  };

  P.modal = function (o) {
    modalWrap.innerHTML = '<div class="modal ' + (o.width || '') + '"><div class="modal-head"><div style="flex:1;min-width:0">' +
      '<div class="modal-title">' + (o.title || '') + '</div>' + (o.sub ? '<div class="modal-sub">' + o.sub + '</div>' : '') + '</div><button class="x-btn" data-close>' + P.icon('x') + '</button></div>' +
      '<div class="modal-body">' + o.body + '</div>' + (o.foot != null ? '<div class="modal-foot">' + o.foot + '</div>' : '') + '</div>';
    modalWrap.hidden = false;
    pushLayer('modal');
    $('[data-close]', modalWrap).onclick = P.closeModal;
    modalWrap.onmousedown = function (e) { if (e.target === modalWrap) P.closeModal(); };
    if (o.onOpen) o.onOpen(modalWrap);
  };
  P.closeModal = function () { modalWrap.hidden = true; modalWrap.innerHTML = ''; popLayer('modal'); };

  P.drawer = function (o) {
    drawer.className = 'drawer ' + (o.width || '');
    drawer.innerHTML = '<div class="drawer-head"><div style="flex:1;min-width:0"><div class="drawer-title">' + (o.title || '') + '</div>' + (o.sub ? '<div class="drawer-sub">' + o.sub + '</div>' : '') + '</div><button class="x-btn" data-close>' + P.icon('x') + '</button></div>' +
      '<div class="drawer-body">' + o.body + '</div>' + (o.foot ? '<div class="drawer-foot">' + o.foot + '</div>' : '');
    drawer.hidden = false;
    pushLayer('drawer');
    $('[data-close]', drawer).onclick = P.closeDrawer;
    if (o.onOpen) o.onOpen(drawer);
  };
  P.closeDrawer = function () { drawer.hidden = true; drawer.innerHTML = ''; popLayer('drawer'); };
  overlay.onclick = function () { P.closeModal(); P.closeDrawer(); };

  P.closePop = function () { pop.hidden = true; pop.innerHTML = ''; pop.className = 'pop'; $('#bellBtn').classList.remove('active'); $('#globalSearch').classList.remove('open'); };
  P.popover = function (anchor, html, opts) {
    opts = opts || {};
    pop.className = 'pop ' + (opts.width || '');
    pop.innerHTML = html;
    pop.hidden = false;
    var r = anchor.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight;
    var left = Math.max(8, opts.align === 'left' ? r.left : r.right - pw);
    if (left + pw > window.innerWidth - 8) left = window.innerWidth - pw - 8;
    pop.style.left = left + 'px';
    pop.style.top = Math.min(r.bottom + 6, window.innerHeight - ph - 8) + 'px';
    if (opts.onOpen) opts.onOpen(pop);
  };

  P.confirm = function (o) {
    P.modal({
      width: 'w-sm', title: o.title || '确认操作', body: '<div style="display:flex;gap:14px;align-items:flex-start;padding:4px 0">' +
        '<span class="ticon bg-' + (o.danger ? 'red' : 'blue') + '" style="width:40px;height:40px;border-radius:12px">' + P.icon(o.icon || (o.danger ? 'alert-triangle' : 'info')) + '</span>' +
        '<div style="font-size:13.5px;line-height:1.65;color:var(--t2)">' + o.text + '</div></div>' + (o.extra || ''),
      foot: '<button class="btn" data-close>取消</button><button class="btn ' + (o.danger ? 'btn-danger' : 'btn-primary') + '" data-ok>' + (o.okText || '确定') + '</button>',
      onOpen: function (w) { $('[data-close]', w).onclick = P.closeModal; $('[data-ok]', w).onclick = function () { P.closeModal(); if (o.onOk) o.onOk(); }; }
    });
  };

  /* 复制到剪贴板：失败时静默（例如文档失焦），仍然给出提示 */
  P.copyText = function (text) {
    try {
      var p = navigator.clipboard && navigator.clipboard.writeText(text);
      if (p && p.catch) p.catch(function () { /* ignore */ });
    } catch (err) { /* ignore */ }
    P.toast('success', '已复制到剪贴板', text);
  };

  /* 模拟执行：steps [{label, meta}]；opts: {title, sub, failAt, failText, doneText, onDone} */
  P.simulate = function (steps, opts) {
    opts = opts || {};
    var i = 0;
    var rows = function (state) { return '<div class="chk">' + steps.map(function (s, idx) {
      var st = idx < i ? (opts.failAt === idx ? 'fail' : 'ok') : idx === i ? (state === 'running' ? 'run' : 'ok') : 'wait';
      if (state === 'done' && opts.failAt != null && idx === opts.failAt) st = 'fail';
      var ico = st === 'ok' ? 'check-circle' : st === 'fail' ? 'x-circle' : st === 'run' ? 'refresh' : 'clock';
      return '<div class="chk-row ' + st + '">' + P.icon(ico, st === 'run' ? 'spin' : '') + '<b>' + s.label + '</b>' + (st === 'run' ? '<span class="meta">执行中…</span>' : (st !== 'wait' && s.meta) ? '<span class="meta">' + s.meta + '</span>' : st === 'fail' && s.failMeta ? '<span class="meta" style="color:var(--red-text)">' + s.failMeta + '</span>' : '') + '</div>';
    }).join('') + '</div>'; };
    P.modal({
      width: 'w-sm', title: opts.title || '正在执行', sub: opts.sub || '', autofocus: false, body: rows('running'),
      foot: '<button class="btn" data-close>关闭</button>',
      onOpen: function (w) {
        $('[data-close]', w).onclick = P.closeModal;
        var body = $('.modal-body', w);
        var timer = setInterval(function () {
          if (!body || !document.contains(body)) { clearInterval(timer); return; }   // 用户在执行途中关掉了弹窗
          i++;
          var finished = i >= steps.length, failed = opts.failAt != null && i > opts.failAt;
          if (finished || failed) {
            clearInterval(timer);
            body.innerHTML = rows('done') + (failed ? P.notice('danger', '执行失败', opts.failText || '') : P.notice('success', '执行完成', opts.doneText || ''));
            $('.modal-foot', w).innerHTML = '<button class="btn btn-primary" data-close>知道了</button>';
            $('[data-close]', w).onclick = P.closeModal;
            if (opts.onDone) opts.onDone(failed);
          } else body.innerHTML = rows('running');
        }, opts.interval || 520);
      }
    });
  };

  /* 列表页工厂：页头 + 标签页 + 工具栏 + 表格区（局部滚动）+ 分页 */
  P.listPage = function (el, cfg) {
    var st = { tab: cfg.tab || (cfg.tabs ? cfg.tabs[0].key : 'ALL'), q: cfg.q || '', page: 1, sort: '' };
    var size = cfg.pageSize || 10;
    el.innerHTML = P.frame(P.pageHead(cfg.title, cfg.desc, typeof cfg.actions === 'function' ? cfg.actions(st) : cfg.actions) + (cfg.top ? '<div>' + cfg.top(st) + '</div>' : ''),
      '<section class="card list-card"></section>', 'lay-1');
    var card = $('section.list-card', el);
    function liveRows(key) { return (cfg.rows({ tab: key, q: '' }) || []).filter(function (r) { return cfg.filter ? cfg.filter(r, { tab: key }) : true; }); }
    function tabsHtml() { return cfg.tabs ? '<div class="tabs">' + P.tabsHtml(cfg.tabs.map(function (t) { return [t.key, t.label, liveRows(t.key).length, t.cls]; }), st.tab) + '</div>' : ''; }
    function paint(keepScroll) {
      var rows = (cfg.rows(st) || []).filter(function (r) { return cfg.filter ? cfg.filter(r, st) : true; });
      var total = rows.length, pages = Math.max(1, Math.ceil(total / size));
      if (st.page > pages) st.page = pages;
      var slice = rows.slice((st.page - 1) * size, st.page * size);
      var ae = document.activeElement, qFocus = !!(ae && ae.classList && ae.classList.contains('js-q')), sc = $('.list-scroll', card), top = keepScroll && sc ? sc.scrollTop : 0;
      card.innerHTML = tabsHtml() + (cfg.toolbar ? '<div class="toolbar bordered">' + cfg.toolbar(st) + '</div>' : '') +
        '<div class="list-scroll">' + P.table(cfg.columns(st), slice, { onRow: cfg.onRow, rowCls: cfg.rowCls, empty: cfg.empty }) + '</div>' +
        (total ? P.pager(total, st.page, pages, size) : '');
      bind();
      sc = $('.list-scroll', card);
      if (sc) sc.scrollTop = top;
      var q = $('.js-q', card);
      if (q) {
        q.value = st.q;
        if (qFocus) { q.focus(); try { q.setSelectionRange(q.value.length, q.value.length); } catch (e) { /* ignore */ } }
        var t;
        q.oninput = function () { clearTimeout(t); t = setTimeout(function () { st.q = q.value.trim().toLowerCase(); st.page = 1; paint(true); }, 160); };
        q.onkeydown = function (e) { if (e.key === 'Enter') { st.q = q.value.trim().toLowerCase(); paint(true); } if (e.key === 'Escape') { q.value = ''; st.q = ''; paint(true); } };
      }
    }
    function bind() {
      $$('.tab', card).forEach(function (t) { t.onclick = function () { st.tab = t.dataset.tab; st.page = 1; paint(); if (cfg.onTab) cfg.onTab(st); }; });
      $$('.pg', card).forEach(function (b) { b.onclick = function () { st.page = Number(b.dataset.page); paint(); }; });
      $$('[data-act]', card).forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); var tr = b.closest('tr[data-row]'); var id = tr ? Number(tr.dataset.row) : Number(b.dataset.id); var r = (cfg.rows(st) || []).filter(function (x) { return cfg.filter ? cfg.filter(x, st) : true; }).find(function (x) { return x.id === id; }); if (cfg.acts && cfg.acts[b.dataset.act]) cfg.acts[b.dataset.act](r, e, b); }; });
      if (cfg.onRow) $$('tr.clickable', card).forEach(function (tr) { tr.onclick = function (e) { if (e.target.closest('button, a, .switch, .cbx, .cp, .el-box')) return; var r = (cfg.rows(st) || []).find(function (x) { return x.id === Number(tr.dataset.row); }); cfg.onRow(r, e); }; });
      $$('[data-sort]', card).forEach(function (th) { th.onclick = function () { st.sort = th.dataset.sort; paint(); }; });
      $$('.switch', card).forEach(function (s) { s.onclick = function (e) { e.stopPropagation(); s.classList.toggle('on'); if (cfg.onSwitch) cfg.onSwitch(s); else P.toast('success', '设置已保存'); }; });
      bindCopy(card);
    }
    if (cfg.bind) cfg.bind(el, st, paint);
    P.currentList = { refresh: function () { paint(true); }, state: st };
    paint();
  };

  /* ---------- 表单片段 ---------- */
  P.field = function (label, input, opts) { opts = opts || {}; return '<div class="field ' + (opts.full ? 'full' : '') + '"><label>' + label + (opts.req ? '<span class="req">*</span>' : '') + '</label>' + input + (opts.hint ? '<div class="hint">' + opts.hint + '</div>' : '') + '</div>'; };
  P.input = function (name, placeholder, opts) { opts = opts || {}; return '<input class="finput ' + (opts.cls || '') + '" name="' + name + '" placeholder="' + (placeholder || '') + '" value="' + P.esc(opts.value || '') + '"' + (opts.type ? ' type="' + opts.type + '"' : '') + (opts.disabled ? ' disabled' : '') + '>'; };
  P.select = function (name, options, selected) { return '<select class="fselect" name="' + name + '">' + options.map(function (o) { return '<option value="' + P.esc(o[0]) + '"' + (String(o[0]) === String(selected) ? ' selected' : '') + '>' + P.esc(o[1]) + '</option>'; }).join('') + '</select>'; };
  P.switch = function (on, cls) { return '<button class="switch ' + (cls || '') + (on ? ' on' : '') + '" type="button"></button>'; };
  P.searchInput = function (placeholder, w) { return '<div class="input ' + (w || 'w-sm') + '">' + P.icon('search') + '<input class="js-q" placeholder="' + placeholder + '"></div>'; };

  /* ---------- 复制按钮（事件委托） ---------- */
  function bindCopy(root) {
    $$('[data-copy]', root || document).forEach(function (b) { if (b._bound) return; b._bound = true; b.onclick = function (e) { e.stopPropagation(); P.copyText(b.dataset.copy); }; });
  }

  /* ---------- 菜单 / 路由 ---------- */
  P.MENU = [
    { label: '总览', items: [{ key: 'dashboard', title: '仪表盘', icon: 'dashboard', path: '/dashboard' }] },
    { label: '穿透管理', items: [
      { key: 'instances', title: '实例', icon: 'box', path: '/instances', badge: 4 },
      { key: 'tunnels', title: '隧道', icon: 'route', path: '/tunnels' },
      { key: 'import', title: '导入配置', icon: 'upload', path: '/import' },
      { key: 'configs', title: '配置文件', icon: 'file-code', path: '/configs' },
      { key: 'nodes', title: '节点', icon: 'radio', path: '/nodes' }] },
    { label: '监控告警', items: [
      { key: 'monitoring', title: '监控中心', icon: 'activity', path: '/monitoring' },
      { key: 'alerts', title: '告警', icon: 'bell', path: '/alerts', badge: 6 },
      { key: 'logs', title: '日志中心', icon: 'terminal', path: '/logs' }] },
    { label: '系统', items: [
      { key: 'binaries', title: 'frpc 程序', icon: 'package', path: '/binaries' },
      { key: 'members', title: '成员与角色', icon: 'users', path: '/members' },
      { key: 'audit', title: '审计日志', icon: 'list-checks', path: '/audit' },
      { key: 'settings', title: '系统设置', icon: 'settings', path: '/settings' }] }
  ];
  P.menuItem = function (key) { for (var i = 0; i < P.MENU.length; i++) for (var j = 0; j < P.MENU[i].items.length; j++) if (P.MENU[i].items[j].key === key) return P.MENU[i].items[j]; return null; };

  P.routes = {};
  P.route = function (pattern, cfg) { P.routes[pattern] = cfg; };
  function match(path) {
    var parts = path.split('/').filter(Boolean), best = null;
    for (var pat in P.routes) {
      var pp = pat.split('/').filter(Boolean);
      if (pp.length !== parts.length) continue;
      var params = {}, ok = true, dyn = 0;
      pp.forEach(function (seg, i) { if (seg.charAt(0) === ':') { params[seg.slice(1)] = decodeURIComponent(parts[i]); dyn++; } else if (seg !== parts[i]) ok = false; });
      if (ok && (!best || dyn < best.dyn)) best = { cfg: P.routes[pat], params: params, dyn: dyn };
    }
    return best;
  }
  P.go = function (path) { if (location.hash === '#' + path) P.render(); else location.hash = path; };

  var page = $('#page'), crumbs = $('#crumbs');
  P.PAGE = page;
  P.render = function () {
    var h = location.hash.replace(/^#/, '') || '/dashboard';
    var path = h.split('?')[0], q = {};
    (h.split('?')[1] || '').split('&').forEach(function (kv) { if (!kv) return; var p = kv.split('='); q[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ''); });
    P.closePop(); P.closeModal(); P.closeDrawer();
    var bare = path === '/login' || path === '/sso-callback';
    document.body.classList.toggle('login-mode', bare);
    var m = match(path), cfg = m && m.cfg;
    if (!cfg) { page.innerHTML = P.frame('', P.empty('页面不存在', '没有找到 ' + P.esc(path)), 'lay-1'); crumbs.innerHTML = ''; return; }
    var item = cfg.menuKey ? P.menuItem(cfg.menuKey) : null, group = '';
    P.MENU.forEach(function (g) { if (g.items.indexOf(item) >= 0) group = g.label; });
    $$('.mi').forEach(function (mi) { mi.classList.toggle('active', !!item && mi.dataset.key === item.key); });
    var title = typeof cfg.title === 'function' ? cfg.title(m.params) : cfg.title;
    crumbs.innerHTML = '<span>' + (group || 'FrpManager') + '</span><span class="sep">/</span><b>' + P.esc(title) + '</b>';
    document.title = title + ' · FrpManager';
    page.innerHTML = '';
    cfg.render(page, m.params, q);
    page.classList.toggle('no-head', !page.querySelector(':scope > .pg-head'));
    bindCopy(page);
  };

  /* ---------- 外壳初始化 ---------- */
  function shell() {
    var menu = $('#menu'), html = '';
    P.MENU.forEach(function (g) {
      html += '<div class="menu-label">' + g.label + '</div>' + g.items.map(function (it) {
        return '<a class="mi" data-key="' + it.key + '" href="#' + it.path + '" title="' + it.title + '">' + P.icon(it.icon) + '<span>' + it.title + '</span>' + (it.badge ? '<span class="mi-badge' + (it.key === 'alerts' ? ' red' : '') + '">' + it.badge + '</span>' : '') + '</a>';
      }).join('');
    });
    menu.innerHTML = html;
    var running = D.instances.filter(function (i) { return i.state === 'RUNNING' || i.state === 'RECONNECTING'; }).length;
    $('#sideFoot').innerHTML = '<div class="side-status"><div class="ss-head"><span class="dot dot-green pulse"></span>frp-engine 运行中</div>' +
      '<div class="ss-row"><span>在线实例</span><b>' + running + ' / ' + D.instances.length + '</b></div>' +
      '<div class="ss-row"><span>隧道在线</span><b>' + D.tunnels.filter(function (t) { return t.status === 'ONLINE'; }).length + ' / ' + D.tunnels.length + '</b></div>' +
      '<div class="ss-row"><span>基座 Prism</span><b style="color:var(--green-text)">已连接</b></div></div>';

    $('#collapseBtn').onclick = function () { $('#app').classList.toggle('mini'); };
    $('#helpBtn').onclick = function (e) { e.stopPropagation(); P.modal({ width: 'w-sm', title: '关于本原型', body:
      '<div style="display:flex;gap:14px;align-items:center;margin-bottom:14px"><div class="brand-logo" style="width:48px;height:48px;font-size:15px">FM</div><div><div style="font-weight:750;font-size:16px">FrpManager 高保真原型 V1.0</div><div class="muted" style="font-size:12.5px">frp 穿透管理平台 · 导入即运行 · 原名不改</div></div></div>' +
      P.notice('info', '说明', '本原型为纯静态演示，所有数据均为虚构（example.com 等保留域名），操作结果为模拟效果，用于确认信息架构、页面布局与视觉风格。设计说明见 <b>docs/</b> 文档中心。') +
      '<div style="margin-top:14px;font-size:12.5px;color:var(--t2);line-height:1.8">· 左侧菜单覆盖 4 个分组 14 个页面，另有 3 个二级页面与登录相关页面<br>· 下拉框、日期范围等弹层控件是真实的 Element Plus 组件（vendor/ 目录），与正式前端一致<br>· 仪表盘、实例详情、导入向导为主要评审页面<br>· 演示时间冻结在 2026-12-16 10:30，保证状态稳定</div>', foot: '<button class="btn btn-primary" data-close>知道了</button>', onOpen: function (w) { $('[data-close]', w).onclick = P.closeModal; } }); };
    $('#bellBtn').onclick = function (e) { e.stopPropagation(); var open = !pop.hidden; P.closePop(); if (open) return; this.classList.add('active'); P.popover(this, bellHtml(), { width: 'w-xl', onOpen: bellBind }); };
    $('#createBtn').onclick = function () { P.go('/import'); };
    $('#userBtn').onclick = function (e) { e.stopPropagation(); var open = !pop.hidden; P.closePop(); if (open) return;
      P.popover(this, '<div style="padding:10px 11px 8px;display:flex;gap:10px;align-items:center;border-bottom:1px solid var(--border);margin-bottom:5px"><div class="avatar">林</div><div><div style="font-weight:700;font-size:13.5px">林晓 · 运维部</div><div style="font-size:12px;color:var(--t3)">系统管理员 · 经基座登录</div></div></div>' +
        [['基座个人中心', 'shield-check', 'prism'], ['修改密码', 'key', 'pwd'], ['退出登录', 'logout', 'danger']].map(function (a) { return '<div class="pop-item ' + (a[2] === 'danger' ? 'danger' : '') + '" data-u="' + a[0] + '">' + P.icon(a[1]) + a[0] + '</div>'; }).join(''), { width: 'w', onOpen: function (p) { $$('[data-u]', p).forEach(function (el) { el.onclick = function () { P.closePop(); var u = el.dataset.u; if (u === '退出登录') { P.confirm({ title: '退出登录', text: '退出后本地会话将失效，并通知基座结束本次登录会话。', okText: '退出', onOk: function () { P.go('/login'); } }); } else if (u === '基座个人中心') P.toast('info', '跳转基座', '个人资料、密码、二步验证均在基座维护'); else P.toast('info', '修改密码', '影子用户没有本地口令，请到基座修改'); }; }); } }); };

    var search = $('#globalSearch');
    search.onclick = function (e) { e.stopPropagation(); var open = pop.hidden ? false : pop.dataset.kind === 'search'; P.closePop(); if (open) return;
      search.classList.add('open'); pop.dataset.kind = 'search';
      P.popover(search, '<div class="input" style="margin:6px;width:340px">' + P.icon('search') + '<input id="gsInput" placeholder="搜索实例、隧道、节点、配置文件…"><kbd>Esc</kbd></div><div id="gsResult" style="max-height:360px;overflow:auto;min-height:60px"></div>', { align: 'left', width: 'w-xl', onOpen: function (p) {
        var inp = $('#gsInput', p), res = $('#gsResult', p);
        function run() {
          var v = inp.value.trim().toLowerCase(), out = '';
          var push = function (title, rows) { if (!rows.length) return; out += '<div class="pop-head">' + title + '</div>' + rows.map(function (r) { return '<a class="pop-item" href="#' + r[0] + '"><span class="ticon bg-' + r[3] + '">' + P.icon(r[2]) + '</span><span style="flex:1;min-width:0"><div class="ellipsis" style="font-weight:600">' + P.esc(r[1]) + '</div><div class="ellipsis muted" style="font-size:11.5px">' + P.esc(r[4] || '') + '</div></span></a>'; }).join(''); };
          if (!v) out = '<div style="padding:22px;text-align:center;color:var(--t3);font-size:12.5px">输入关键词，例如 <b>nas</b>、<b>home.example.com</b>、<b>rdp</b></div>';
          else {
            push('实例', D.instances.filter(function (i) { return (i.name + ' ' + (i.tags || []).join(' ')).toLowerCase().indexOf(v) >= 0; }).map(function (i) { return ['/instances/' + i.id, i.name, 'box', 'blue', P.M.INST[i.state][1]]; }));
            push('隧道', D.tunnels.filter(function (t) { return (t.name + ' ' + (t.remote || '')).toLowerCase().indexOf(v) >= 0; }).slice(0, 6).map(function (t) { return ['/tunnels?t=' + t.id, t.name, (P.TYPES[t.type] || ['hash'])[0], 'cyan', t.remote || t.local]; }));
            push('节点', D.nodes.filter(function (n) { return (n.name + n.host).toLowerCase().indexOf(v) >= 0; }).map(function (n) { return ['/nodes/' + n.id, n.name, 'radio', 'violet', n.host + ':' + n.port]; }));
            push('配置文件', D.configs.filter(function (c) { return c.name.toLowerCase().indexOf(v) >= 0; }).map(function (c) { return ['/configs/' + c.id, c.name, 'file-code', 'gray', c.format.toUpperCase() + ' · v' + c.version]; }));
            if (!out) out = '<div style="padding:22px;text-align:center;color:var(--t3);font-size:12.5px">没有匹配的结果</div>';
          }
          res.innerHTML = out;
        }
        inp.oninput = run; inp.onkeydown = function (e) { if (e.key === 'Escape') P.closePop(); }; run(); setTimeout(function () { inp.focus(); }, 30);
      } });
    };
    document.addEventListener('click', function (e) { if (!e.target.closest('#pop') && !e.target.closest('#bellBtn') && !e.target.closest('#userBtn') && !e.target.closest('#globalSearch')) P.closePop(); });
    document.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); search.click(); }
      // Element 的下拉 / 日期面板开着时，Esc 先关它（Element 自己处理），不再连带关闭原型的弹层
      if (e.key === 'Escape' && !(P.elPopperOpen && P.elPopperOpen())) { if (!pop.hidden) P.closePop(); else if (!modalWrap.hidden) P.closeModal(); else if (!drawer.hidden) P.closeDrawer(); }
    });
    // 页面内所有 [data-go] 统一走事件委托
    page.addEventListener('click', function (e) {
      var g = e.target.closest('[data-go]');
      if (!g || !page.contains(g)) return;
      if (e.target.closest('[data-act],[data-x],[data-tab],[data-seg],[data-copy],.switch,.cbx,.el-box,.el-select,.el-date-editor,.el-picker-panel,.el-popper,button:not([data-go]),a[href],input,select,textarea')) return;
      P.go(g.dataset.go);
    });
    window.addEventListener('hashchange', P.render);
    var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { if (modalWrap.hidden && drawer.hidden) P.render(); }, 160); });
    P.render();
  }

  function bellHtml() {
    var open = D.alerts.filter(function (a) { return a.state !== 'resolved'; });
    return '<div class="pop-head"><span>告警通知 <span class="tag tag-red">' + open.length + ' 条未处理</span></span><a class="link" href="#/alerts" style="font-weight:600;font-size:12px">查看全部</a></div>' +
      open.slice(0, 6).map(function (a) { return '<a class="pop-item" href="#/alerts" style="align-items:flex-start"><span class="ticon bg-' + (a.severity === 'critical' ? 'red' : 'amber') + '">' + P.icon('alert-triangle') + '</span><span style="flex:1;min-width:0"><span class="ellipsis" style="display:block;font-weight:600">' + P.esc(a.title) + '</span><span style="font-size:11.5px;color:var(--t3)">' + a.since + ' · ' + P.esc(a.target) + '</span></span></a>'; }).join('') +
      '<div class="pop-sep"></div><a class="pop-item" href="#/alerts">' + P.icon('check-circle') + '全部标为已确认</a>';
  }
  function bellBind(p) { var last = $$('.pop-item', p).pop(); if (last) last.onclick = function (e) { e.preventDefault(); P.closePop(); P.toast('success', '已全部标为已确认'); }; }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', shell); else shell();
})(window.P);
