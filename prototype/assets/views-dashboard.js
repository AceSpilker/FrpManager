/* ============================================================
   视图：仪表盘（Hero / 指标卡 / 流量与拓扑 / 告警·事件·基座状态）
   布局：主体四行网格铺满主区，图表与列表只在各自卡片内部滚动
   ============================================================ */
window.P = window.P || {};
(function (P) {
  'use strict';
  var D = P.DATA, icon = P.icon, $ = P.$, $$ = P.$$;

  function nodeCls(i) { return i.state === 'RUNNING' ? 'ok' : i.state === 'RECONNECTING' ? 'warn' : i.state === 'STARTING' ? 'ok' : 'err'; }
  function dotCls(i) { return i.state === 'RUNNING' ? 'ok' : i.state === 'RECONNECTING' || i.state === 'STARTING' ? 'warn' : i.state === 'STOPPED' ? '' : 'err'; }
  function linkCls(s) { return s === 'ok' ? 'ok' : s === 'warn' ? 'warn' : 'err'; }

  /* 一条链路：本地服务 → frpc 实例 → frps 节点 → 公网入口，逐段着色 */
  function topoRow(t) {
    var i = P.inst(t.iid), n = P.node(i.nid);
    var l1 = t.lopen === false ? 'warn' : i.state === 'STOPPED' ? 'off' : 'ok';
    var l2 = nodeCls(i), l3 = n.status === 'reachable' ? 'ok' : 'err';
    var l4 = t.status === 'ONLINE' ? 'ok' : t.popen === false ? 'err' : t.status === 'DISABLED' ? 'off' : 'warn';
    return '<div class="topo-row">' +
      '<div class="topo-node" data-go="/tunnels?t=' + t.id + '" title="' + P.esc(t.local) + '"><span class="topo-dot ' + (l1 === 'ok' ? 'ok' : l1 === 'off' ? '' : l1) + '"></span><div><b>' + P.esc(t.name) + '</b><span>' + P.esc(t.local) + '</span></div></div><span class="topo-link ' + linkCls(l1) + '"></span>' +
      '<div class="topo-node" data-go="/instances/' + i.id + '"><span class="topo-dot ' + dotCls(i) + '"></span><div><b>' + P.esc(i.name) + '</b><span>' + P.M.INST[i.state][1] + '</span></div></div><span class="topo-link ' + linkCls(l2) + '"></span>' +
      '<div class="topo-node" data-go="/nodes/' + n.id + '" title="' + P.esc(n.host + ':' + n.port) + '"><span class="topo-dot ' + (n.status === 'reachable' ? 'ok' : 'err') + '"></span><div><b>' + P.esc(n.name) + '</b><span>' + P.esc(n.host) + '</span></div></div><span class="topo-link ' + linkCls(l3) + '"></span>' +
      '<div class="topo-node" title="' + P.esc(t.remote) + '"><span class="topo-dot ' + (l4 === 'ok' ? 'ok' : l4 === 'off' ? '' : l4) + '"></span><div><b>' + P.esc(t.remote.replace(/^https?:\/\//, '')) + '</b><span>' + P.M.TUN[t.status][1] + '</span></div></div></div>';
  }

  P.route('/dashboard', {
    title: '仪表盘', menuKey: 'dashboard',
    render: function (el) {
      var I = D.instances, T = D.tunnels, N = D.nodes, A = D.alerts;
      var running = I.filter(function (i) { return i.state === 'RUNNING' || i.state === 'RECONNECTING'; }).length;
      var trouble = I.filter(function (i) { return /CRASHED|ERROR|BACKOFF|RECONNECTING/.test(i.state) || P.tunnelsOf(i.id).some(function (t) { return t.status === 'START_ERROR'; }); }).length;
      var online = T.filter(function (t) { return t.status === 'ONLINE'; }).length;
      var bad = T.filter(function (t) { return /OFFLINE|START_ERROR|CHECK_FAILED/.test(t.status); }).length;
      var reach = N.filter(function (n) { return n.status === 'reachable'; }).length;
      var open = A.filter(function (a) { return a.state !== 'resolved'; }).length;
      var firing = A.filter(function (a) { return a.state === 'firing'; }).length;
      var dow = ['日', '一', '二', '三', '四', '五', '六'][P.NOW.getDay()];
      var ch = Math.max(120, Math.min(270, window.innerHeight - 690));

      /* --- Hero --- */
      var hero = '<div class="hero"><div class="hero-main"><div class="hero-eyebrow">总览 · 2026-12-16 周' + dow + ' · 数据截至 10:30</div>' +
        '<div class="hero-title">' + (trouble ? trouble + ' 个实例需要处理' : '全部实例运行正常') + ' <span class="pill" style="background:rgba(255,209,102,.22);color:#fff3c4"><span class="dot" style="background:#ffd166"></span>' + open + ' 项告警待处理</span></div>' +
        '<div class="hero-sub">' + I.length + ' 个 frpc 实例 · ' + T.length + ' 条隧道 · ' + N.length + ' 个节点 · engine 心跳 10:30:01 · 隧道名逐字符不变</div></div>' +
        '<div class="hero-metrics">' +
        '<div class="hm" data-go="/instances"><b>' + running + '<span style="font-size:14px;opacity:.75">/' + I.length + '</span></b><span>实例运行</span></div>' +
        '<div class="hm" data-go="/tunnels"><b>' + online + '<span style="font-size:14px;opacity:.75">/' + T.length + '</span></b><span>隧道在线</span></div>' +
        '<div class="hm" data-go="/nodes"><b>' + reach + '<span style="font-size:14px;opacity:.75">/' + N.length + '</span></b><span>节点可达</span></div>' +
        '<div class="hm" data-go="/alerts"><b>' + firing + '</b><span>未确认告警</span></div></div>' +
        '<div class="hero-right"><div style="text-align:center">' + P.ring(D.series.uptime7, { size: 96, label: D.series.uptime7 + '%', sub: '7 日可用性', c2: '#a5f3fc' }) + '</div>' +
        '<div class="hero-btns"><button class="btn btn-white" data-go="/import">' + icon('upload') + '导入配置</button><button class="btn btn-glass" data-go="/alerts">' + icon('alert-triangle') + '查看告警</button></div></div></div>';

      /* --- 指标卡 --- */
      var stats = '<div class="stats four stagger">' +
        P.stat({ icon: 'box', grad: 'g-blue', label: 'frpc 实例', value: I.length, unit: '个', foot: '运行 <b style="color:var(--green-text)">' + running + '</b> · 需处理 <b style="color:var(--red-text)">' + trouble + '</b>', spark: D.series.sparks.inst, path: '/instances' }) +
        P.stat({ icon: 'route', grad: 'g-cyan', label: '隧道', value: T.length, unit: '条', foot: '在线 <b style="color:var(--green-text)">' + online + '</b> · 异常 <b style="color:var(--red-text)">' + bad + '</b>', spark: D.series.sparks.tun, sparkColor: '#06b6d4', path: '/tunnels' }) +
        P.stat({ icon: 'radio', grad: 'g-violet', label: 'frps 节点', value: N.length, unit: '个', foot: '可达 <b style="color:var(--green-text)">' + reach + '</b> · 自建 1 · 购买 3', spark: D.series.sparks.lat, sparkColor: '#8b5cf6', path: '/nodes' }) +
        P.stat({ icon: 'bell', grad: 'g-amber', label: '今日告警', value: 6, unit: '条', foot: '未确认 <b style="color:var(--red-text)">' + firing + '</b> · 已恢复 3', spark: D.series.sparks.alert, sparkColor: '#f5a524', path: '/alerts' }) +
        '</div>';

      /* --- 图表行 --- */
      var chart = P.lineChart([
        { name: '上行', color: '#0284c7', data: D.series.trafficIn, area: true },
        { name: '下行', color: '#14b8a6', data: D.series.trafficOut, area: true }
      ], { w: P.colW([1.3, 1], 0) - 40, h: ch, labels: D.HOURS24, fmt: function (v) { return v >= 1000 ? (v / 1000).toFixed(1) + ' GB' : Math.round(v) + ' MB'; } });
      var inSum = D.series.trafficIn.reduce(function (a, b) { return a + b; }, 0), outSum = D.series.trafficOut.reduce(function (a, b) { return a + b; }, 0);
      var traffic = P.card('流量趋势 · 最近 24 小时',
        P.legend([['上行（frpc → 公网）', '#0284c7', P.fmtBytes(inSum)], ['下行（公网 → frpc）', '#14b8a6', P.fmtBytes(outSum)]]) + '<div class="chart" style="margin-top:6px">' + chart + '</div>' +
        '<div class="muted" style="font-size:12px;margin-top:4px">' + icon('info') + ' 仅自建节点 home-frps 提供流量数据；购买的服务请在服务商面板查看</div>',
        { icon: 'activity', tools: P.seg([['1h', '1 小时'], ['24h', '24 小时'], ['7d', '7 天']], '24h') });
      var chains = [1, 5, 12, 8, 20, 18].map(P.tunnel);
      var topo = P.card('链路拓扑', '<div class="topo"><div class="topo-head"><span>本地服务</span><span></span><span>frpc 实例</span><span></span><span>frps 节点</span><span></span><span>公网入口</span></div>' + chains.map(topoRow).join('') + '</div>',
        { icon: 'git-branch', link: { path: '/tunnels', text: '全部隧道' } });

      /* --- 状态行 --- */
      var alertRows = A.filter(function (a) { return a.state !== 'resolved'; }).slice(0, 5).map(function (a) {
        return '<div style="display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid var(--border)">' +
          '<span class="ticon bg-' + (a.severity === 'critical' ? 'red' : 'amber') + '" style="width:30px;height:30px;border-radius:9px">' + icon('alert-triangle') + '</span>' +
          '<div style="flex:1;min-width:0"><div class="ellipsis" style="font-weight:650;font-size:13px">' + P.esc(a.title) + ' · ' + P.esc(a.target) + '</div><div class="muted" style="font-size:11.5px;margin-top:1px">' + a.since + ' 起 · 已通知 ' + a.notify + ' 次</div></div>' +
          (a.state === 'firing' ? '<button class="btn btn-xs" data-alert-ack="' + a.id + '">确认</button>' : '<span class="pill pill-amber"><span class="dot"></span>已确认</span>') + '</div>';
      }).join('');
      var alerts = P.card('待处理告警', alertRows + '<div style="padding-top:10px"><a class="link" href="#/alerts" style="font-size:12.5px;font-weight:600">查看全部 ' + open + ' 项' + icon('arrow-right') + '</a></div>',
        { icon: 'bell', link: { path: '/alerts', text: '告警中心' } });
      var ev = D.events.slice(0, 8).map(function (e) {
        return { time: e.time, kind: e.level === 'error' ? 'fail' : e.level === 'warn' ? 'warn' : e.code === 'LOGIN_OK' ? 'ok' : 'info',
          title: (e.iid ? '<span class="tag tag-mono" style="background:var(--surface-3);color:var(--t2)">' + P.esc(P.inst(e.iid).name) + '</span> ' : '') + P.esc(e.msg),
          desc: e.code ? '<span class="mono">' + P.esc(e.code) + '</span> · ' + ({ lifecycle: '生命周期', login: '登录', proxy: '隧道', config: '配置', alert: '告警', system: '系统' }[e.kind] || e.kind) : '' };
      });
      var events = P.card('最近事件', P.tl(ev), { icon: 'history', link: { path: '/logs', text: '日志中心' } });
      var base = P.card('运行环境', '<div style="display:grid;gap:8px">' +
        P.lamp('ok', 'frp-engine 守护进程', '心跳正常 · 托管 ' + I.length + ' 个实例') +
        P.lamp('ok', '基座 Prism · 心跳', D.prism.base + ' · 最近 ' + D.prism.heartbeat) +
        (D.binaryUpdate && D.binaryUpdate.available ? P.lamp('warn', 'frpc 新版本 v' + P.esc(D.binaryUpdate.version) + ' 可用', '发布于 ' + P.esc(D.binaryUpdate.published) + ' · 程序库可下载，不自动升级') : '') +
        P.lamp('ok', '日志回传基座', '策略 ' + D.prism.shipper.mode + ' · 已发送 ' + D.prism.shipper.sent + ' 条 · 失败 ' + D.prism.shipper.failed) +
        P.lamp('ok', '人员同步', '最近 ' + D.prism.lastSync + ' · 成员 ' + D.members.length + ' 人') + '</div>' +
        '<div class="kv cols-1" style="grid-template-columns:1fr;margin-top:12px">' + P.kv([['登录互通', '已开通'], ['frpc 程序', D.binaries.filter(function (b) { return b.isDefault; })[0].version + ' 默认'], ['数据目录', './var']]) + '</div>',
        { icon: 'shield-check', link: { path: '/settings?tab=prism', text: '基座接入' } });

      el.innerHTML = hero + stats +
        '<div class="grid" style="grid-template-columns:minmax(0,1fr) minmax(0,1.18fr);min-height:0">' + traffic + topo + '</div>' +
        '<div class="grid" style="grid-template-columns:minmax(0,1.1fr) minmax(0,1.25fr) minmax(0,.9fr);min-height:0">' + alerts + events + base + '</div>';
      el.classList.add('dash');
      $$('[data-alert-ack]', el).forEach(function (b) { b.onclick = function () { P.toast('success', '已确认告警', '仍会按最小通知间隔继续提醒，直到恢复'); }; });
    }
  });
})(window.P);
