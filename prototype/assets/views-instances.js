/* ============================================================
   视图：实例（列表 + 详情 6 个页签）
   一个实例 = 一个 frpc 进程 = 一份配置文件
   ============================================================ */
window.P = window.P || {};
(function (P) {
  'use strict';
  var D = P.DATA, icon = P.icon, $ = P.$, $$ = P.$$;

  function running(i) { return i.state === 'RUNNING' || i.state === 'RECONNECTING'; }
  function troubled(i) { return /CRASHED|ERROR|BACKOFF|RECONNECTING/.test(i.state) || P.tunnelsOf(i.id).some(function (t) { return t.status === 'START_ERROR'; }); }
  function stateBg(i) { return i.state === 'RUNNING' ? 'bg-green' : i.state === 'RECONNECTING' || i.state === 'STARTING' ? 'bg-amber' : i.state === 'STOPPED' ? 'bg-gray' : 'bg-red'; }
  function instCell(i) { return '<div class="ncell"><span class="ncell-ico ' + stateBg(i) + '">' + icon('box') + '</span><div style="min-width:0"><b>' + P.esc(i.name) + '</b><span class="sub muted ellipsis" style="max-width:190px">' + P.esc(P.config(i.cfgId).name) + '</span></div></div>'; }
  function onlineOf(i) { return P.tunnelsOf(i.id).filter(function (t) { return t.status === 'ONLINE'; }).length; }

  var HINTS = {
    AUTH_TOKEN_MISMATCH: '配置里的 token 与服务端不一致。多半是服务商重置了密钥 —— 到服务商面板重新导出配置，在「配置文件」里导入新版本后重启实例。',
    NODE_UNREACHABLE: '连不上 frps 地址。先看「节点」页的探测结果：节点本身不可达时等待恢复即可；只有这个实例连不上则检查出网限制。',
    TUNNEL_REJECTED: '隧道名未被服务端接受。本系统不会改隧道名 —— 配置里的名字就是原文，请到服务商面板核对登记的名称后重新导入。'
  };

  function tunnelTable(ts, full) {
    var cols = [
      { title: '隧道', render: function (t) { return '<div class="ncell"><span class="tb tb-' + (t.kind === 'visitor' ? 'visitor' : t.type) + ' tb-sq">' + P.icon((P.TYPES[t.type] || ['hash'])[0]) + '</span><div style="min-width:0"><b class="mono">' + P.esc(t.name) + '</b>' + (full ? '<span class="sub muted ellipsis" style="max-width:180px">' + P.esc(t.full) + '</span>' : '') + '</div></div>'; } },
      { title: '本地地址', render: function (t) { return t.kind === 'visitor' ? '<span class="muted">visitor</span>' : P.addr(t.local); } },
      { title: '公网地址', render: function (t) { return /^https?:|:\d+$/.test(t.remote) ? P.addr(t.remote.replace(/^https?:\/\//, '')) : '<span class="muted" style="font-size:12px">' + P.esc(t.remote) + '</span>'; } },
      { title: '状态', render: function (t) { return '<span title="' + P.esc(t.err || '') + '">' + P.tunPill(t) + '</span>'; } }
    ];
    if (full) cols.splice(2, 0, { title: '类型', render: function (t) { return P.typeBadge(t.type, t.kind); } });
    if (full) cols.splice(5, 0,
      { title: '延迟', tdCls: 'num', render: function (t) { return t.latency == null ? '<span class="muted">—</span>' : t.latency < 0 ? '<span style="color:var(--red-text)">超时</span>' : t.latency + ' <span class="muted">ms</span>'; } },
      { title: '本地服务', render: function (t) { return t.lopen == null ? '<span class="muted">—</span>' : t.lopen ? '<span style="color:var(--green-text);font-weight:600">可连</span>' : '<span style="color:var(--amber-text);font-weight:600">未监听</span>'; } },
      { title: '公网入口', render: function (t) { return t.popen == null ? '<span class="muted">—</span>' : t.popen ? '<span style="color:var(--green-text);font-weight:600">可达</span>' : '<span style="color:var(--red-text);font-weight:600">不可达</span>'; } });
    return P.table(cols, ts, { empty: '这个实例的配置里没有隧道' });
  }

  /* ---------- 列表 ---------- */
  P.route('/instances', {
    title: '实例', menuKey: 'instances',
    render: function (el) {
      P.listPage(el, {
        title: '实例', desc: '一个实例就是一个 frpc 进程，对应一份配置文件。隧道名称来自配置文件，逐字符未改。',
        actions: '<button class="btn" data-x="refresh">' + icon('refresh') + '刷新</button><button class="btn btn-primary" data-go="/import">' + icon('upload') + '导入配置</button>',
        tabs: [{ key: 'ALL', label: '全部' }, { key: 'TROUBLE', label: '需要处理', cls: 'danger' }, { key: 'RUN', label: '运行中' }, { key: 'STOP', label: '未运行' }],
        tab: 'ALL',
        top: function () { return '<div class="strip"><div>' + icon('activity') + 'frp-engine <b>运行中</b></div><div>期望保持运行 <b>8</b></div><div>隧道在线 <b>' + D.tunnels.filter(function (t) { return t.status === 'ONLINE'; }).length + ' / ' + D.tunnels.length + '</b></div><div>默认程序 <b>v0.72.1</b></div></div>'; },
        toolbar: function (st) {
          return P.searchInput('搜索实例名、标签…', 'w-md') +
            '<select class="fselect js-state" style="width:130px;height:34px"><option value="">全部状态</option>' + Object.keys(P.M.INST).map(function (k) { return '<option value="' + k + '"' + (st.state === k ? ' selected' : '') + '>' + P.M.INST[k][1] + '</option>'; }).join('') + '</select>' +
            '<select class="fselect js-node" style="width:150px;height:34px"><option value="">全部节点</option>' + D.nodes.map(function (n) { return '<option value="' + n.id + '"' + (st.node === String(n.id) ? ' selected' : '') + '>' + P.esc(n.name) + '</option>'; }).join('') + '</select>' +
            '<select class="fselect js-mode" style="width:130px;height:34px"><option value="">全部模式</option><option value="enhanced"' + (st.mode === 'enhanced' ? ' selected' : '') + '>增强模式</option><option value="native"' + (st.mode === 'native' ? ' selected' : '') + '>原生模式</option></select>';
        },
        rows: function () { return D.instances.slice(); },
        filter: function (i, st) {
          if (st.tab === 'TROUBLE' && !troubled(i)) return false;
          if (st.tab === 'RUN' && !running(i)) return false;
          if (st.tab === 'STOP' && running(i)) return false;
          if (st.state && i.state !== st.state) return false;
          if (st.node && String(i.nid) !== st.node) return false;
          if (st.mode && i.mode !== st.mode) return false;
          if (st.q) { var hay = (i.name + ' ' + (i.tags || []).join(' ') + ' ' + P.config(i.cfgId).name).toLowerCase(); if (hay.indexOf(st.q) < 0) return false; }
          return true;
        },
        columns: function () { return [
          { title: '实例', render: instCell },
          { title: '状态', render: P.instPill },
          { title: '登录', render: function (i) { return i.login ? P.pill(P.M.LOGIN, i.login) : '<span class="muted">—</span>'; }, pri: 'md' },
          { title: '隧道', render: function (i) { return P.ratio(onlineOf(i), P.tunnelsOf(i.id).length); } },
          { title: '节点', render: function (i) { var n = P.node(i.nid); return '<div style="min-width:0"><b style="font-weight:600">' + P.esc(n.name) + '</b><div class="sub muted ellipsis" style="max-width:150px">' + P.esc(n.host) + '</div></div>'; }, pri: 'md' },
          { title: 'frpc · 模式', render: function (i) { return P.modeTag(i) + '<div class="sub muted" style="margin-top:4px">frpc v' + P.esc(P.binary(i.binId).version) + '</div>'; }, pri: 'md' },
          { title: 'CPU / 内存', render: function (i) { return running(i) ? '<span class="num">' + i.cpu.toFixed(1) + '% · ' + i.mem.toFixed(1) + ' MB</span>' : '<span class="muted">—</span>'; }, pri: 'xl' },
          { title: '运行时长', render: function (i) { return i.upMin ? '<span class="num">' + P.fmtDur(i.upMin) + '</span>' : '<span class="muted">—</span>'; }, pri: 'xl' },
          { title: '重启', tdCls: 'num', render: function (i) { return i.restarts ? '<b style="color:' + (i.restarts >= 3 ? 'var(--red-text)' : 'var(--amber-text)') + '">' + i.restarts + '</b>' : '<span class="muted">0</span>'; }, width: '64px', pri: 'lg' },
          { title: '操作', render: function (i) { return P.rowActions([{ act: 'toggle', cls: running(i) ? 'btn-ghost' : 'btn-soft', icon: running(i) ? 'pause' : 'play', text: running(i) ? '停止' : '启动' }, { act: 'restart', icon: 'rotate-cw', text: '重启', tip: running(i) ? '' : '实例未运行' }, { act: 'logs', icon: 'terminal', text: '日志' }, { act: 'more', icon: 'more', text: '' }]); }, width: '236px' }
        ]; },
        onRow: function (i) { P.go('/instances/' + i.id); },
        empty: '没有符合条件的实例。点击右上角「导入配置」添加第一份配置文件。',
        bind: function (root, st, paint) {
          root.addEventListener('change', function (e) {   // 事件委托：工具栏每次重绘都会重建筛选项
            if (!e.target.matches || !e.target.matches('.js-state,.js-node,.js-mode')) return;
            st.state = $('.js-state', root).value; st.node = $('.js-node', root).value; st.mode = $('.js-mode', root).value; st.page = 1; paint(true);
          });
          var r = $('[data-x="refresh"]', root); if (r) r.onclick = function () { paint(true); P.toast('success', '已刷新', '状态来自 frp-engine 的最新快照'); };
        },
        acts: {
          toggle: function (i) {
            if (running(i)) P.confirm({ title: '停止实例 ' + i.name, danger: true, okText: '停止', icon: 'pause',
              text: '停止后该实例的 ' + P.tunnelsOf(i.id).length + ' 条隧道将全部离线，并且不再自动拉起，直到你再次启动。',
              onOk: function () { P.simulate([{ label: '置期望状态 enabled = false' }, { label: 'SIGTERM → frpc', meta: 'PID ' + i.pid }, { label: '关闭管理接口', meta: i.adminPort ? '127.0.0.1:' + i.adminPort : '原生模式，无' }, { label: '写入「已停止」事件' }], { title: '正在停止 ' + i.name, doneText: '实例已停止，隧道状态已更新' }); } });
            else P.simulate([{ label: '启动前检查', meta: '程序 / 配置哈希' }, { label: '生成派生配置并通过不变量校验', meta: P.tunnelsOf(i.id).length + ' 个隧道名一致' }, { label: 'frpc verify', meta: 'ok' }, { label: '拉起 frpc', meta: 'PID 49' + (300 + i.id) }, { label: '等待登录成功', meta: '38 ms' }], { title: '正在启动 ' + i.name, doneText: '实例已登录，隧道陆续上线' });
          },
          restart: function (i) {
            if (!running(i)) { P.toast('info', '实例未运行', '请直接点击「启动」'); return; }
            P.confirm({ title: '重启实例 ' + i.name, okText: '重启', icon: 'rotate-cw', text: '重启期间隧道会短暂中断（通常 2–5 秒）。只改了代理配置时，用「热重载」可以不断开登录。',
              onOk: function () { P.simulate([{ label: 'SIGTERM → 等待退出', meta: '0.4 秒' }, { label: '启动前检查', meta: '通过' }, { label: '不变量校验', meta: '通过' }, { label: '拉起 frpc 并登录', meta: '成功' }], { title: '正在重启 ' + i.name, doneText: '实例已重新登录' }); } });
          },
          logs: function (i) { P.go('/instances/' + i.id + '?tab=logs'); },
          more: function (i, e, b) {
            var canReload = i.mode === 'enhanced' && running(i);
            P.popover(b, '<div class="pop-head">实例操作</div>' +
              ['<div class="pop-item' + (canReload ? '' : ' dis') + '" data-m="reload">' + icon('refresh') + '热重载配置</div>',
               '<div class="pop-item" data-m="config">' + icon('file-code') + '查看配置</div>',
               '<div class="pop-item' + (i.mode === 'enhanced' ? '' : ' dis') + '" data-m="overlay">' + icon('sliders') + '编辑叠加项</div>',
               '<div class="pop-item" data-m="keep">' + icon('power') + (i.enabled ? '关闭「保持运行」' : '开启「保持运行」') + '</div>',
               '<div class="pop-sep"></div><div class="pop-item danger' + (running(i) ? ' dis' : '') + '" data-m="del">' + icon('trash') + '删除实例</div>'].join(''), { align: 'right', width: 'w-sm', onOpen: function (p) {
                $$('[data-m]', p).forEach(function (it) { it.onclick = function () { P.closePop(); var m = it.dataset.m; if (it.classList.contains('dis')) { P.toast('warn', '当前状态不可用', running(i) ? '请先停止实例' : '仅运行中的增强模式实例支持热重载'); return; }
                  if (m === 'reload') P.simulate([{ label: '重写派生配置并通过不变量校验' }, { label: 'PUT /api/config' }, { label: 'GET /api/reload', meta: '保持登录会话' }], { title: '热重载 ' + i.name, doneText: '隧道已按新配置重载，登录未中断' });
                  else if (m === 'config') P.go('/instances/' + i.id + '?tab=config');
                  else if (m === 'overlay') overlayDrawer(i);
                  else if (m === 'keep') P.toast('success', i.enabled ? '已关闭「保持运行」' : '已开启「保持运行」', 'engine 将在下一轮对齐时执行');
                  else P.confirm({ title: '删除实例 ' + i.name, danger: true, okText: '删除', icon: 'trash', text: '只删除实例，配置文件与历史版本会保留，可以随时用它重新创建实例。', onOk: function () { P.toast('success', '实例已删除', '逻辑删除，可在审计日志中追溯'); } }); }; });
              } });
          }
        }
      });
    }
  });

  /* ---------- 叠加项抽屉（仅增强模式） ---------- */
  function overlayDrawer(i) {
    P.drawer({ title: '编辑叠加项', sub: i.name + ' · 只影响 frpc 本地行为，不会改变任何隧道身份', width: 'w-lg',
      body: P.notice('info', '白名单约束', '可改的只有 <b>webServer.*</b>、<b>log.*</b> 与 <b>loginFailExit</b>。user、auth、serverAddr、transport、proxies 等字段被锁定，任何路径都改不了。') +
        '<div class="form-grid" style="margin-top:14px">' +
        P.field('管理接口地址', P.input('addr', '', { value: '127.0.0.1', disabled: true }), { hint: '只绑定本机，不可修改' }) +
        P.field('管理接口端口', P.input('port', '', { value: String(i.adminPort), type: 'number' }), { hint: '端口池 7401–7499，保存后重启生效' }) +
        P.field('管理接口口令', '<div class="input" style="width:100%">' + icon('lock') + '<input value="随机生成 · 已加密存储" disabled></div>', { hint: '每次重启随机轮换，无需记忆' }) +
        P.field('日志级别', P.select('level', [['', '沿用原件'], ['trace', 'trace'], ['debug', 'debug'], ['info', 'info'], ['warn', 'warn'], ['error', 'error']], '')) +
        P.field('loginFailExit', P.select('lfe', [['', '沿用原件'], ['false', 'false（推荐：登录失败时持续重试）'], ['true', 'true（首次登录失败即退出）']], ''), { hint: '节点抖动时设为 false，让 frpc 自己重连' }) +
        '</div>',
      foot: '<button class="btn" data-x="cancel">取消</button><button class="btn btn-primary" data-x="save">保存并重新校验</button>',
      onOpen: function (w) {
        $('[data-x="cancel"]', w).onclick = P.closeDrawer;
        $('[data-x="save"]', w).onclick = function () { P.closeDrawer(); P.simulate([{ label: '合并叠加项', meta: '仅白名单键' }, { label: '不变量校验', meta: P.tunnelsOf(i.id).length + ' 个隧道名一致' }, { label: 'frpc verify', meta: 'ok' }], { title: '保存叠加项', doneText: '已保存；' + (running(i) ? '重启实例后生效' : '下次启动时生效') }); };
      } });
  }

  /* ---------- 详情 ---------- */
  function tomlLines(i, derived) {
    var n = P.node(i.nid), ts = P.tunnelsOf(i.id), c = P.config(i.cfgId), user = ts.length ? ts[0].full.split('.')[0] : 'user';
    var L = [{ text: '# ' + P.esc(c.name) + ' · 原件逐字节保存', kind: 'c' }, { text: 'serverAddr = "' + P.esc(n.host) + '"' }, { text: 'serverPort = ' + n.port }, { text: 'user = "' + P.esc(user) + '"', kind: 'k' },
      { text: 'auth.method = "token"' }, { text: 'auth.token = <span class="mask">••••••a9f3</span>', kind: 'k' }];
    if (n.tls) L.push({ text: 'transport.tls.enable = true' });
    L.push({ text: 'loginFailExit = true' });
    if (derived) L.push({ text: '', kind: 'add' }, { text: '[webServer]', kind: 'add' }, { text: 'addr = "127.0.0.1"', kind: 'add' }, { text: 'port = ' + i.adminPort, kind: 'add' }, { text: 'user = "fm"', kind: 'add' }, { text: 'password = <span class="mask">••••••7c21</span>', kind: 'add' },
      { text: '', kind: 'add' }, { text: '[log]', kind: 'add' }, { text: 'to = "console"', kind: 'add' }, { text: 'disablePrintColor = true', kind: 'add' });
    ts.forEach(function (t) {
      if (t.kind !== 'proxy') return;
      var p = t.local.split(':');
      L.push({ text: '', kind: 'ctx' }, { text: '[[proxies]]', kind: 'hd' }, { text: 'name = "' + P.esc(t.name) + '"', kind: 'k' }, { text: 'type = "' + t.type + '"' }, { text: 'localIP = "' + P.esc(p[0]) + '"' }, { text: 'localPort = ' + p[1] });
      if (t.rport) L.push({ text: 'remotePort = ' + t.rport });
      if (t.domains && t.domains.length) L.push({ text: 'customDomains = [' + t.domains.map(function (d) { return '"' + P.esc(d) + '"'; }).join(', ') + ']' });
      if (t.enabled === false) L.push({ text: 'enabled = false' });
    });
    ts.filter(function (t) { return t.kind === 'visitor'; }).forEach(function (t) { L.push({ text: '', kind: 'ctx' }, { text: '[[visitors]]', kind: 'hd' }, { text: 'name = "' + P.esc(t.name) + '"', kind: 'k' }, { text: 'type = "' + t.type + '"' }); });
    return L;
  }

  P.route('/instances/:id', {
    title: function (p) { var i = P.inst(p.id); return i ? i.name : '实例'; }, menuKey: 'instances',
    render: function (el, params, query) {
      var i = P.inst(params.id);
      if (!i) { el.innerHTML = P.frame('', P.empty('实例不存在', '', 'box'), 'lay-1'); return; }
      var n = P.node(i.nid), b = P.binary(i.binId), ts = P.tunnelsOf(i.id), evs = P.eventsOf(i.id), isRun = running(i);
      var tab = query.tab || 'overview', logLv = '', sub = query.sub || 'original', range = '24h';
      var TABS = [['overview', '概览'], ['tunnels', '隧道', ts.length], ['logs', '日志'], ['config', '配置'], ['monitor', '监控'], ['events', '事件', evs.length]];

      var actions = (isRun ? '<button class="btn" data-op="stop">' + icon('pause') + '停止</button>' : '<button class="btn btn-primary" data-op="start">' + icon('play') + '启动</button>') +
        (isRun ? '<button class="btn" data-op="restart">' + icon('rotate-cw') + '重启</button>' : '') +
        (i.mode === 'enhanced' && isRun ? '<button class="btn" data-op="reload">' + icon('refresh') + '热重载</button>' : '') +
        '<button class="btn" data-op="more">' + icon('more') + '更多</button>';
      var head = P.pageHead('<span class="mono">' + P.esc(i.name) + '</span>&nbsp; ' + P.instPill(i) + (i.login ? ' &nbsp;' + P.pill(P.M.LOGIN, i.login) : ''), (i.note ? P.esc(i.note) + ' · ' : '') + '配置 ' + P.esc(P.config(i.cfgId).name) + '（v' + P.config(i.cfgId).version + '）', actions, { back: '/instances', backText: '实例', icon: 'box' });
      var strip = '<div class="strip">' +
        '<div>' + icon('radio') + P.esc(n.name) + ' <b>' + P.esc(n.host) + ':' + n.port + '</b></div>' +
        '<div>' + icon('package') + 'frpc <b>v' + P.esc(b.version) + '</b></div>' + '<div>' + icon('sliders') + P.modeTag(i) + '</div>' +
        '<div>' + icon('cpu') + 'PID <b>' + (i.pid || '—') + '</b></div>' +
        '<div>' + icon('clock') + '运行时长 <b>' + (i.upMin ? P.fmtDur(i.upMin) : '—') + '</b></div>' +
        '<div>' + icon('refresh') + '重启 <b style="color:' + (i.restarts >= 3 ? 'var(--red-text)' : 'inherit') + '">' + i.restarts + '</b> 次</div>' +
        (i.adminPort ? '<div>' + icon('plug') + '管理 API <b>127.0.0.1:' + i.adminPort + '</b></div>' : '') + '</div>';
      var err = i.errCode ? P.notice('danger', '诊断 · <span class="mono">' + i.errCode + '</span>', '<span class="mono" style="font-size:12px">' + P.esc(i.errMsg) + '</span><br>' + (HINTS[i.errCode] || '') + (i.state === 'CRASHED' ? '<br>已连续 5 次在同一处失败，<b>自动重试已停止</b>。处理后点击「启动」重新开始。' : '')) : '';
      el.innerHTML = P.frame(head + strip + err, '<section class="card tab-card"></section>', 'lay-1');
      var card = $('section.tab-card', el);

      function body(key) {
        if (key === 'overview') {
          var cpu = D.series.cpu[i.id], mem = D.series.mem[i.id];
          var res = cpu ? '<div class="grid g-2">' +
            '<div><div class="metric-big"><b>' + i.cpu.toFixed(1) + '</b><span>% CPU</span></div><div class="chart">' + P.lineChart([{ name: 'CPU', color: '#0284c7', data: cpu, area: true }], { w: 230, h: 78, hideLabels: true }) + '</div></div>' +
            '<div><div class="metric-big"><b>' + i.mem.toFixed(1) + '</b><span>MB 内存</span></div><div class="chart">' + P.lineChart([{ name: '内存', color: '#8b5cf6', data: mem, area: true }], { w: 230, h: 78, hideLabels: true }) + '</div></div></div>' :
            '<div class="muted" style="padding:10px 0;font-size:12.5px">进程未运行，暂无资源数据</div>';
          var left = P.card('隧道', tunnelTable(ts, false), { icon: 'route', flush: true, bodyCls: 'list-scroll', tools: '<button class="btn btn-xs" data-op="reload" ' + (i.mode === 'enhanced' && isRun ? '' : 'disabled') + '>' + icon('refresh') + '热重载</button>' });
          var right = '<div class="col hold info-top">' + P.card('进程资源', res, { icon: 'cpu' }) +
            P.card('最近事件', P.tl(evs.slice(0, 6).map(function (e) { return { time: e.time, kind: e.level === 'error' ? 'fail' : e.level === 'warn' ? 'warn' : e.code === 'LOGIN_OK' ? 'ok' : 'info', title: P.esc(e.msg), desc: e.code ? '<span class="mono">' + P.esc(e.code) + '</span>' : '' }; })), { icon: 'history', link: { path: '/instances/' + i.id + '?tab=events', text: '全部' } }) + '</div>';
          return '<div class="detail-grid wide" style="height:100%">' + left + right + '</div>';
        }
        if (key === 'tunnels') return tunnelTable(ts, true);
        if (key === 'logs') {
          // 日志条目形如 [时间, 级别, 消息] 或 [时间, 级别, 消息, 事件类型]，直接交给 P.console
          var lines = (D.logs[i.id] || []).filter(function (l) { return !logLv || l[1] === logLv; });
          var con = P.console(lines, null);
          return '<div class="console-card" style="display:grid;grid-template-rows:auto minmax(0,1fr);height:100%;min-height:0">' +
            '<div class="console-head" style="border-radius:12px 12px 0 0;gap:12px;flex-wrap:wrap;padding:8px 14px">' + icon('terminal') + '<b style="color:#c9d2ee">frpc · ' + P.esc(i.name) + '</b><span>logs/frpc/' + i.id + '.log</span>' +
            '<span style="margin-left:auto;display:inline-flex;gap:6px;align-items:center">' + P.seg([['', '全部'], ['I', 'INFO'], ['W', 'WARN'], ['E', 'ERROR']], logLv, 'data-lv') +
            '<button class="btn btn-xs btn-glass" data-op="pause">' + icon('pause') + '暂停</button><button class="btn btn-xs btn-glass" data-op="dl">' + icon('download') + '下载</button></span></div>' +
            con.replace('<pre class="console"', '<pre class="console" style="border-radius:0 0 12px 12px;max-height:none;height:100%;min-height:0"') + '</div>';
        }
        if (key === 'config') {
          var tabs2 = P.seg([['original', '原始文件'], ['derived', '派生配置'], ['diff', '差异对比']], sub, 'data-sub');
          var tags = '<span class="tag tag-mono tag-gray">' + P.config(i.cfgId).format.toUpperCase() + '</span><span class="tag tag-green">' + icon('scan-check') + '不变量校验通过</span>';
          var inner, note2 = '';
          if (sub === 'original') inner = P.codeBlock(tomlLines(i, false), { title: 'configs/' + i.cfgId + '/v' + P.config(i.cfgId).version + '/original.' + P.config(i.cfgId).format, tags: tags });
          else if (sub === 'derived') {
            if (i.mode === 'native') inner = P.empty('该实例使用原生模式', '原件直接交给 frpc，不生成派生配置。切换到增强模式后才能读取每条隧道的精确状态。', 'file-code', '<button class="btn btn-soft" data-op="overlay" style="margin-top:10px">了解增强模式</button>');
            else inner = P.codeBlock(tomlLines(i, true), { title: 'runtime/' + i.id + '/frpc.toml', tags: tags + '<span class="tag tag-cyan">增强模式</span>' });
          } else {
            var all = tomlLines(i, false), added = tomlLines(i, true).filter(function (l) { return l.kind === 'add'; });
            var cut = 0; all.forEach(function (l, idx) { if (!cut && l.text === 'loginFailExit = true') cut = idx + 1; });
            inner = P.codeBlock(all.slice(0, cut).concat(added, all.slice(cut).map(function (l) { return { text: l.text, kind: l.kind === 'k' || l.kind === 'hd' || l.kind === 'c' ? l.kind : 'ctx' }; })), { title: '原件 ⊕ 叠加项 = 派生配置', tags: '<span class="tag tag-green">新增 ' + added.filter(function (l) { return l.text; }).length + ' 行</span><span class="tag tag-gray">删除 0 行</span><span class="tag tag-green">[[proxies]] 段 0 处变更</span>' });
            note2 = P.notice('success', '隧道身份不变量成立', '差异只出现在 <b>[webServer]</b> 与 <b>[log]</b> 两组本地键；<code>user</code>、<code>auth</code>、<code>serverAddr</code> 与全部 <code>[[proxies]]</code> 逐字符一致。');
          }
          return '<div style="display:grid;grid-template-rows:auto auto minmax(0,1fr);height:100%;min-height:0;gap:10px"><div>' + tabs2 + '</div>' + (note2 || '<div></div>') + '<div style="min-height:0">' + inner + '</div></div>';
        }
        if (key === 'monitor') {
          var ch = Math.max(110, Math.min(220, window.innerHeight - 720));
          var cells = ts.filter(function (t) { return D.series.avail[t.id] && D.series.avail[t.id][0] != null; });
          var ok = 0, tot = 0; cells.forEach(function (t) { D.series.avail[t.id].forEach(function (v) { tot++; if (v >= 99) ok++; }); });
          var pct = tot ? (ok / tot * 100).toFixed(1) : '—';
          return '<div class="grid" style="grid-template-rows:auto minmax(0,1fr) minmax(0,1fr);height:100%;min-height:0">' +
            P.seg([['1h', '1 小时'], ['24h', '24 小时'], ['7d', '7 天']], range, 'data-range') +
            '<div class="grid g-2">' + P.card('可用性 · 最近 15 小时', P.band([[96, 'ok'], [2.4, 'warn'], [1.6, 'err']]) + '<div class="metric-big" style="margin-top:12px"><b>' + pct + '</b><span>% 隧道可用率 · ' + cells.length + ' 条隧道</span></div>', { icon: 'activity' }) +
            P.card('节点延迟', P.lineChart([{ name: n.name, color: '#0284c7', data: D.series.nodeLat[n.id], area: true }], { w: P.colW([1, 1], 0) - 60, h: ch - 60, labels: D.HOURS24, fmt: function (v) { return Math.round(v) + ' ms'; } }), { icon: 'gauge' }) + '</div>' +
            '<div class="grid g-2">' + P.card('CPU %', D.series.cpu[i.id] ? P.lineChart([{ name: 'CPU', color: '#0284c7', data: D.series.cpu[i.id] }], { w: P.colW([1, 1], 0) - 60, h: ch - 70, labels: D.HOURS24, fmt: function (v) { return v.toFixed(1) + '%'; } }) : '<div class="muted">进程未运行</div>', { icon: 'cpu' }) +
            P.card('内存 MB', D.series.mem[i.id] ? P.lineChart([{ name: '内存', color: '#8b5cf6', data: D.series.mem[i.id] }], { w: P.colW([1, 1], 0) - 60, h: ch - 70, labels: D.HOURS24, fmt: function (v) { return v.toFixed(0) + ' MB'; } }) : '<div class="muted">进程未运行</div>', { icon: 'memory' }) + '</div></div>';
        }
        return P.table([
          { title: '时间', render: function (e) { return '<span class="mono" style="font-size:12px">' + e.time + '</span>'; } },
          { title: '级别', render: function (e) { return P.pill({ info: ['blue', '信息'], warn: ['amber', '警告'], error: ['red', '错误'] }, e.level); } },
          { title: '类型', render: function (e) { return '<span class="tag tag-mono">' + ({ lifecycle: '生命周期', login: '登录', proxy: '隧道', config: '配置', alert: '告警', system: '系统' }[e.kind] || e.kind) + '</span>'; } },
          { title: '错误码', render: function (e) { return e.code ? '<span class="mono" style="font-size:12px">' + P.esc(e.code) + '</span>' : '<span class="muted">—</span>'; } },
          { title: '说明', render: function (e) { return P.esc(e.msg); } }
        ], evs, { empty: '暂无事件' });
      }

      function paint() {
        card.innerHTML = '<div class="tabs">' + P.tabsHtml(TABS, tab) + '</div><div class="tab-scroll' + (/^(tunnels|events|overview|logs|config|monitor)$/.test(tab) ? ' flush' : '') + '" style="' + (tab === 'tunnels' || tab === 'events' ? 'overflow:auto' : 'overflow:hidden') + '">' + body(tab) + '</div>';
        $$('.tab', card).forEach(function (t) { t.onclick = function () { tab = t.dataset.tab; sub = 'original'; paint(); }; });
        $$('[data-lv]', card).forEach(function (b) { b.onclick = function () { logLv = b.dataset.lv; paint(); }; });
        $$('[data-sub]', card).forEach(function (b) { b.onclick = function () { sub = b.dataset.sub; paint(); }; });
        $$('[data-range]', card).forEach(function (b) { b.onclick = function () { range = b.dataset.range; paint(); P.toast('info', '时间范围', '已切换到最近 ' + b.textContent); }; });
        bindOps();
      }
      function bindOps() { $$('[data-op]', el).forEach(function (b) { if (b._bound) return; b._bound = true; b.onclick = function (ev) {   // 打开弹出菜单时要阻止冒泡，否则会被 document 上的“点击别处关闭”立刻关掉
        var op = b.dataset.op;
        if (op === 'start') P.simulate([{ label: '启动前检查', meta: '通过' }, { label: '不变量校验', meta: ts.length + ' 个隧道名一致' }, { label: '拉起 frpc', meta: 'PID 493' + i.id }, { label: '登录成功', meta: 'run id a1b2c3' }], { title: '正在启动 ' + i.name, doneText: '实例已登录，隧道陆续上线' });
        else if (op === 'stop') P.confirm({ title: '停止实例', danger: true, okText: '停止', text: '停止后 ' + ts.length + ' 条隧道将全部离线。', onOk: function () { P.toast('success', '停止指令已下发', 'engine 正在终止 frpc 进程'); } });
        else if (op === 'restart') P.simulate([{ label: '停止', meta: '0.4 秒' }, { label: '启动', meta: 'PID 493' + i.id }, { label: '登录', meta: '成功' }], { title: '正在重启', doneText: '实例已重新登录' });
        else if (op === 'reload') P.simulate([{ label: '重写派生配置并通过不变量校验' }, { label: 'PUT /api/config' }, { label: 'GET /api/reload' }], { title: '热重载', doneText: '隧道已重载，登录未中断' });
        else if (op === 'pause') { b.innerHTML = icon('play') + (b.textContent.indexOf('暂停') >= 0 ? '继续' : '暂停'); }
        else if (op === 'dl') P.toast('success', '已开始下载', 'frpc-' + i.name + '-20261216.log');
        else if (op === 'overlay') overlayDrawer(i);
        else if (op === 'more') (ev.stopPropagation(), P.popover(b, '<div class="pop-head">更多</div><div class="pop-item" data-m="overlay">' + icon('sliders') + '编辑叠加项</div><div class="pop-item" data-m="cfg">' + icon('file-code') + '在配置文件库中打开</div><div class="pop-sep"></div><div class="pop-item danger" data-m="del">' + icon('trash') + '删除实例</div>', { align: 'right', width: 'w-sm', onOpen: function (p) { $$('[data-m]', p).forEach(function (it) { it.onclick = function () { P.closePop(); if (it.dataset.m === 'overlay') overlayDrawer(i); else if (it.dataset.m === 'cfg') P.go('/configs/' + i.cfgId); else P.confirm({ title: '删除实例', danger: true, okText: '删除', text: '配置文件与历史版本会保留。', onOk: function () { P.go('/instances'); } }); }; }); } }));
      } }); }
      bindOps(); paint();
    }
  });
})(window.P);
