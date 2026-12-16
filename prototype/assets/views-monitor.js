/* ============================================================
   视图：监控中心（/monitoring）、告警（/alerts）、日志中心（/logs）
   - 监控中心：范围 / 对象工具栏 + 流量 / 可用性 / 节点延迟 / 进程资源 四页签
   - 告警：事件 / 规则 / 通知渠道 / 静默 四页签（query.tab 直达）
   - 日志中心：frpc 日志（跨实例聚合 + 过滤）与系统日志，日志台内部滚动
   ============================================================ */
window.P = window.P || {};
(function (P) {
  'use strict';
  var D = P.DATA, icon = P.icon, pill = P.pill, esc = P.esc, $ = P.$, $$ = P.$$;

  /* ---------- 小工具 ---------- */
  function chartH() { return Math.max(120, Math.min(270, window.innerHeight - 690)); }
  function chartW(frs, i, pad) { return Math.max(300, P.colW(frs, i) - (pad || 40)); }
  // 整页只有一张图时可用的高度（卡片铺满标签页，图例占一到两行）
  function bigChartH() { return Math.max(160, Math.min(416, window.innerHeight - 470)); }
  function lastOf(arr) { for (var i = arr.length - 1; i >= 0; i--) if (arr[i] != null) return arr[i]; return null; }
  function statsOf(arr) {
    var nn = (arr || []).filter(function (v) { return v != null; });
    if (!nn.length) return { cur: null, avg: null, peak: null };
    return {
      cur: lastOf(arr),
      avg: Math.round(nn.reduce(function (a, b) { return a + b; }, 0) / nn.length * 10) / 10,
      peak: Math.max.apply(null, nn)
    };
  }
  function sumOf(arr) { return (arr || []).reduce(function (a, b) { return a + b; }, 0); }
  /* 可用性热力图横轴：30 桶 × 30 分钟，截止 10:30，隔桶标注（20:00 → 10:00 共 15 个） */
  function bucketLabels() {
    var out = [];
    for (var i = 0; i < 30; i++) {
      if (i % 2 === 0) { out.push(''); continue; }
      var m = 630 - (30 - i) * 30;             // 10:30 = 630 分
      while (m < 0) m += 1440;
      out.push(('0' + Math.floor(m / 60) % 24).slice(-2) + ':' + ('0' + m % 60).slice(-2));
    }
    return out;
  }
  function availStats(rows) {
    return rows.map(function (r) {
      var nn = r.cells.filter(function (v) { return v != null; });
      var bad = r.cells.filter(function (v) { return v != null && v < 100; }).length;
      return { id: r.id, name: r.name, pct: nn.length ? Math.round(nn.reduce(function (a, b) { return a + b; }, 0) / nn.length * 10) / 10 : null, bad: nn.length ? bad : null };
    }).sort(function (a, b) {
      if (a.pct == null) return 1;
      if (b.pct == null) return -1;
      return b.pct - a.pct;
    });
  }
  function plusMin(hhmm, add) {
    if (!/^\d{1,2}:\d{2}$/.test(hhmm)) return hhmm;
    var p = hhmm.split(':'), m = (Number(p[0]) * 60 + Number(p[1]) + add) % 1440;
    return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2);
  }
  function durText(a) {
    if (/^\d{1,2}:\d{2}$/.test(a.since)) return P.fmtDur(P.since(a.since));
    return esc(a.since) + ' 起';
  }
  function bindClose(w, fn) { $$('[data-x]', w).forEach(function (b) { b.onclick = fn; }); }

  /* ============================================================
     /monitoring 监控中心
     ============================================================ */
  P.route('/monitoring', {
    title: '监控中心', menuKey: 'monitoring',
    render: function (el, params, query) {
      el.classList.remove('dash');
      var st = { range: '24h', obj: 'all', tab: 'traffic' };
      var RANGE_N = { '1h': 2, '6h': 6, '24h': 24, '7d': 24, '30d': 24 };
      var RANGE_LABEL = { '1h': '最近 1 小时', '6h': '最近 6 小时', '24h': '最近 24 小时', '7d': '最近 7 天', '30d': '最近 30 天' };
      var NODE_COLORS = { 1: '#0284c7', 2: '#8b5cf6', 3: '#ef4444', 4: '#f5a524' };
      var PROC_IDS = [1, 2, 3, 9], PROC_COLORS = { 1: '#0284c7', 2: '#8b5cf6', 3: '#f5a524', 9: '#14b8a6' };
      var TABS = [['traffic', '流量'], ['avail', '可用性'], ['latency', '节点延迟'], ['proc', '进程资源']];
      if (query && query.tab && TABS.some(function (t) { return t[0] === query.tab; })) st.tab = query.tab;   // 支持 #/monitoring?tab=avail 深链接

      function sliceRange(arr) { return (arr || []).slice(-RANGE_N[st.range]); }
      function rangeNote() { return st.range === '7d' || st.range === '30d' ? ' · 演示原型复用 24 小时序列' : ''; }

      el.innerHTML = P.frame(
        P.pageHead('监控中心', '流量、可用性、节点延迟与进程资源。拿不到的指标会明确标注原因。', ''),
        '<div class="toolbar" style="border:1px solid var(--border);border-radius:var(--r-lg);background:#fff;box-shadow:var(--sh-sm);padding:9px 14px">' +
          '<span class="muted" style="font-size:12.5px;font-weight:600">时间范围</span>' +
          P.seg([['1h', '1 小时'], ['6h', '6 小时'], ['24h', '24 小时'], ['7d', '7 天'], ['30d', '30 天']], st.range) +
          '<span class="spacer"></span>' +
          '<span class="muted" style="font-size:12.5px;font-weight:600">对象</span>' +
          P.select('obj', [['all', '全部对象']].concat(D.instances.map(function (i) { return [String(i.id), i.name]; })), st.obj) +
          '<span class="muted" style="font-size:12px">数据截至 10:30 · 探测与采样持续进行</span>' +
        '</div>' + P.tabsCard(P.tabsHtml(TABS, st.tab), '', {}), 'lay-auto-1fr');

      /* ---------- 流量 ---------- */
      function trafficTab() {
        var tin = sliceRange(D.series.trafficIn), tout = sliceRange(D.series.trafficOut);
        var chart = P.lineChart([
          { name: '上行（frpc → 公网）', color: '#0284c7', data: tin, area: true },
          { name: '下行（公网 → frpc）', color: '#14b8a6', data: tout, area: true }
        ], { w: chartW([1], 0, 76), h: Math.max(110, chartH() - 20), labels: sliceRange(D.HOURS24), fmt: function (v) { return v >= 1000 ? (v / 1000).toFixed(1) + 'G' : Math.round(v) + 'M'; } });
        var rankRows = D.tunnels.filter(function (t) { return t.tin != null && (st.obj === 'all' || t.iid === Number(st.obj)); });
        rankRows.sort(function (a, b) { return (b.tin + b.tout) - (a.tin + a.tout); });
        var rankCols = [
          { title: '隧道', render: function (t) { var i = P.inst(t.iid); return '<div style="min-width:0"><b>' + esc(t.name) + '</b><div class="sub">' + esc(i ? i.name : '—') + ' · ' + esc(t.remote) + '</div></div>'; } },
          { title: '上行', width: '86px', cls: 'r', render: function (t) { return '<b class="num">' + P.fmtBytes(t.tin) + '</b>'; } },
          { title: '下行', width: '86px', cls: 'r', render: function (t) { return '<span class="num">' + P.fmtBytes(t.tout) + '</span>'; } },
          { title: '连接数', width: '76px', cls: 'r', render: function (t) { return '<span class="num">' + (t.conns == null ? '—' : t.conns) + '</span>'; } }
        ];
        return '<div style="padding:14px 16px;height:100%;min-height:0;display:grid;grid-template-rows:minmax(0,1.2fr) minmax(0,1fr);gap:14px">' +
          P.card('流量趋势 · ' + RANGE_LABEL[st.range],
            '<div class="chart">' + chart + '</div>',
            { icon: 'activity', sub: '仅自建节点 home-frps 的 dashboard API 提供流量' + rangeNote(),
              tools: P.legend([['上行（frpc → 公网）', '#0284c7', P.fmtBytes(sumOf(tin))], ['下行（公网 → frpc）', '#14b8a6', P.fmtBytes(sumOf(tout))]]) }) +
          '<div class="grid" style="grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);min-height:0">' +
            P.card('今日流量排行', P.table(rankCols, rankRows, { empty: '该对象没有流量数据（仅自建节点采集）' }), { icon: 'trending-up', flush: true, sub: '按上行 + 下行合计排序' }) +
            P.card('流量数据来源',
              P.notice('info', '购买的服务没有流量数据', 'frpc 不产生流量数据，服务商侧的用量请在服务商面板查看。') +
              '<div style="margin-top:12px">' + P.kv([
                ['数据来源', '自建 frps dashboard API'],
                ['采集间隔', '60 秒（metrics.traffic）'],
                ['今日上行', P.fmtBytes(sumOf(D.series.trafficIn))],
                ['今日下行', P.fmtBytes(sumOf(D.series.trafficOut))]
              ], 1) + '</div>',
              { icon: 'database' }) +
          '</div></div>';
      }

      /* ---------- 可用性 ---------- */
      function availTab() {
        var rows = D.tunnels.filter(function (t) { return st.obj === 'all' || t.iid === Number(st.obj); }).map(function (t) {
          return { id: t.id, name: (t.kind === 'visitor' ? '↳ ' : '') + t.name, cells: D.series.avail[t.id] || [] };
        });
        var rankCols = [
          { title: '隧道', render: function (r) { return '<b>' + esc(r.name) + '</b>'; } },
          { title: '可用率', width: '132px', render: function (r) {
              if (r.pct == null) return '<span class="muted">无数据</span>';
              var c = r.pct >= 99 ? 'var(--green)' : r.pct >= 95 ? 'var(--amber)' : 'var(--red)';
              return '<div class="days"><div class="bar"><i style="width:' + Math.min(100, r.pct) + '%;background:' + c + '"></i></div><b class="num">' + r.pct + '%</b></div>';
            } },
          { title: '异常', width: '56px', cls: 'r', render: function (r) { return r.bad == null ? '<span class="muted">—</span>' : '<span class="num">' + r.bad + ' 次</span>'; } }
        ];
        return '<div style="padding:14px 16px;height:100%;min-height:0;display:grid;grid-template-columns:minmax(0,2.1fr) minmax(0,1fr);gap:14px">' +
          P.card('隧道可用性热力图', P.heatmap(rows, bucketLabels()), { icon: 'grid', sub: '最近 15 小时 · 30 桶 × 30 分钟 · 灰色斜纹 = 无数据（未运行 / 无采样）' }) +
          P.card('可用率排行', P.table(rankCols, availStats(rows), { empty: '没有隧道' }), { icon: 'list-checks', flush: true, sub: '桶内 tunnel_up 采样占比' }) +
          '</div>';
      }

      /* ---------- 节点延迟 ---------- */
      function latencyTab() {
        var series = D.nodes.map(function (nd) {
          return { name: nd.name, color: NODE_COLORS[nd.id] || '#0284c7', data: sliceRange(D.series.nodeLat[nd.id]), dash: nd.status === 'unreachable' };
        });
        var chart = P.lineChart(series, { w: chartW([1], 0, 76), h: Math.max(110, chartH() - 16), labels: sliceRange(D.HOURS24), fmt: function (v) { return Math.round(v) + ' ms'; } });
        var legend = P.legend(D.nodes.map(function (nd) {
          var s = statsOf(D.series.nodeLat[nd.id]);
          return [esc(nd.name), NODE_COLORS[nd.id] || '#0284c7', nd.status === 'unreachable' ? '不可达' : (s.cur == null ? '—' : s.cur + ' ms')];
        }));
        var rows = D.nodes.map(function (nd) {
          var s = statsOf(D.series.nodeLat[nd.id]);
          return { id: nd.id, node: nd, cur: s.cur, avg: s.avg, peak: s.peak };
        });
        var num = function (v) { return v == null ? '<span class="muted">—</span>' : '<b class="num">' + v + ' ms</b>'; };
        var cols = [
          { title: '节点', render: function (r) { return '<div class="ncell"><span class="ncell-ico ' + (r.node.status === 'reachable' ? 'bg-blue' : 'bg-red') + '">' + icon('radio') + '</span><div style="min-width:0"><b>' + esc(r.node.name) + '</b> <span class="muted mono" style="font-size:11.5px;margin-left:6px">' + esc(r.node.host) + ':' + r.node.port + '</span></div></div>'; } },
          { title: '当前', width: '92px', cls: 'r', render: function (r) { return r.node.status === 'unreachable' ? '<span style="color:var(--red-text)">不可达</span>' : num(r.cur); } },
          { title: '均值', width: '92px', cls: 'r', render: function (r) { return num(r.avg); } },
          { title: '峰值', width: '92px', cls: 'r', render: function (r) { return num(r.peak); } },
          { title: '状态', width: '104px', render: function (r) { return P.nodePill(r.node); } }
        ];
        return '<div style="padding:14px 16px;height:100%;min-height:0;display:grid;grid-template-rows:minmax(0,1.15fr) minmax(0,1fr);gap:14px">' +
          P.card('节点延迟 · ' + RANGE_LABEL[st.range], '<div class="chart">' + chart + '</div>',
            { icon: 'signal', sub: 'TCP / TLS 探测 · 每 30 秒 · 断线 = 探测失败无数据（星链 · 北京 02）', tools: legend }) +
          P.card('当前 / 均值 / 峰值', P.table(cols, rows, { empty: '没有节点' }), { icon: 'gauge', flush: true, sub: '统计窗口：最近 24 小时' }) +
          '</div>';
      }

      /* ---------- 进程资源 ---------- */
      function procTab() {
        var ids = st.obj === 'all' ? PROC_IDS : [Number(st.obj)];
        var has = ids.filter(function (id) { return D.series.cpu[id] != null; });
        if (!has.length) {
          return '<div style="padding:14px 16px;height:100%;min-height:0;display:grid;grid-template-rows:minmax(0,1fr)">' +
            P.card('进程资源', P.notice('warn', '没有进程资源数据', 'engine 只为本机拉起的 frpc 进程采样（psutil）。该实例未运行或不在本机，因此没有 CPU / 内存序列。'), { icon: 'cpu' }) +
            '</div>';
        }
        var labels = sliceRange(D.HOURS24);
        var w2 = chartW([1, 1], 0, 76);
        var cpuSeries = has.map(function (id) { return { name: P.inst(id).name, color: PROC_COLORS[id] || '#0284c7', data: sliceRange(D.series.cpu[id]) }; });
        var memSeries = has.map(function (id) { return { name: P.inst(id).name, color: PROC_COLORS[id] || '#0284c7', data: sliceRange(D.series.mem[id]) }; });
        var cpuLegend = P.legend(has.map(function (id) { return [esc(P.inst(id).name), PROC_COLORS[id] || '#0284c7', lastOf(D.series.cpu[id]) + '%']; }));
        var memLegend = P.legend(has.map(function (id) { return [esc(P.inst(id).name), PROC_COLORS[id] || '#0284c7', lastOf(D.series.mem[id]) + ' MB']; }));
        return '<div class="grid g-2" style="padding:14px 16px;height:100%;min-height:0">' +
          P.card('CPU 占用 · ' + RANGE_LABEL[st.range],
            cpuLegend + '<div class="chart" style="margin-top:8px">' +
            P.lineChart(cpuSeries, { w: w2, h: bigChartH(), labels: labels, fmt: function (v) { return v.toFixed(1) + '%'; } }) + '</div>',
            { icon: 'cpu', sub: 'psutil · 每 5 秒采样' + rangeNote() }) +
          P.card('内存占用（RSS）· ' + RANGE_LABEL[st.range],
            memLegend + '<div class="chart" style="margin-top:8px">' +
            P.lineChart(memSeries, { w: w2, h: bigChartH(), labels: labels, fmt: function (v) { return Math.round(v) + ' MB'; } }) + '</div>',
            { icon: 'memory', sub: '进程常驻内存' + rangeNote() }) +
          '</div>';
      }

      function paint() {
        var body = st.tab === 'traffic' ? trafficTab() : st.tab === 'avail' ? availTab() : st.tab === 'latency' ? latencyTab() : procTab();
        $$('.tab', el).forEach(function (t) { t.classList.toggle('active', t.dataset.tab === st.tab); });
        $('.tab-scroll', el).innerHTML = body;
      }
      $$('[data-seg]', el).forEach(function (b) {
        b.onclick = function () {
          st.range = b.dataset.seg;
          $$('[data-seg]', el).forEach(function (x) { x.classList.toggle('active', x === b); });
          paint();
        };
      });
      var sel = $('select[name="obj"]', el);
      sel.onchange = function () { st.obj = sel.value; paint(); };
      $$('.tab', el).forEach(function (t) { t.onclick = function () { st.tab = t.dataset.tab; history.replaceState(null, '', '#/monitoring?tab=' + st.tab); paint(); }; });
      paint();
    }
  });

  /* ============================================================
     /alerts 告警
     ============================================================ */
  P.route('/alerts', {
    title: '告警', menuKey: 'alerts',
    render: function (el, params, query) {
      el.classList.remove('dash');
      var TAB_KEYS = ['events', 'rules', 'channels', 'silences'];
      var st = { tab: TAB_KEYS.indexOf(query.tab) >= 0 ? query.tab : 'events', sev: 'all', state: 'all', q: '' };

      function alertById(id) { var n = Number(id); return D.alerts.filter(function (a) { return a.id === n; })[0] || null; }
      function ruleById(id) { var n = Number(id); return D.alertRules.filter(function (r) { return r.id === n; })[0] || null; }
      function ruleByCode(code) { return D.alertRules.filter(function (r) { return r.code === code; })[0] || null; }
      function chanById(id) { var n = Number(id); return D.channels.filter(function (c) { return c.id === n; })[0] || null; }
      function silById(id) { var n = Number(id); return D.silences.filter(function (s) { return s.id === n; })[0] || null; }
      function silNextId() { var m = 0; D.silences.forEach(function (s) { if (s.id > m) m = s.id; }); return m + 1; }

      /* ---------- 页签骨架 ---------- */
      function tabsHtml() {
        return P.tabsHtml([
          ['events', '告警事件', D.alerts.filter(function (a) { return a.state !== 'resolved'; }).length, 'danger'],
          ['rules', '规则', D.alertRules.length],
          ['channels', '通知渠道', D.channels.length],
          ['silences', '静默', D.silences.length]
        ], st.tab);
      }
      function paintTabs() { $('.tabs', el).innerHTML = tabsHtml(); bindTabs(); }
      function bindTabs() { $$('.tab', el).forEach(function (t) { t.onclick = function () { st.tab = t.dataset.tab; paintTabs(); paintTab(); }; }); }
      function paintTab() { $('.tab-scroll', el).innerHTML = bodyOf(st.tab); bindTab(); }

      /* ---------- 告警事件 ---------- */
      function evFiltered() {
        return D.alerts.filter(function (a) {
          if (st.sev !== 'all' && a.severity !== st.sev) return false;
          if (st.state !== 'all' && a.state !== st.state) return false;
          if (st.q && (a.title + ' ' + a.target + ' ' + a.rule).toLowerCase().indexOf(st.q.toLowerCase()) < 0) return false;
          return true;
        });
      }
      function evActions(a) {
        if (a.state === 'firing') return P.rowActions([{ act: 'ack', text: '确认', cls: 'btn-soft' }, { act: 'mute', text: '静默' }]);
        if (a.state === 'acknowledged') return P.rowActions([{ act: 'resolve', text: '解决', cls: 'btn-soft' }]);
        return '<span class="muted">—</span>';
      }
      function evTable() {
        var cols = [
          { title: '级别', width: '86px', render: function (a) { return P.sevPill(a.severity); } },
          { title: '标题', render: function (a) { return '<b>' + esc(a.title) + '</b>'; } },
          { title: '对象', render: function (a) { return '<span class="mono" style="font-size:12px">' + esc(a.target) + '</span>'; } },
          { title: '规则', width: '176px', render: function (a) { return '<span class="tag tag-mono">' + esc(a.rule) + '</span>'; } },
          { title: '持续', width: '118px', render: function (a) { return '<span class="num">' + durText(a) + '</span>'; } },
          { title: '状态', width: '100px', render: function (a) { return P.pill(P.M.ALERT, a.state); } },
          { title: '通知', width: '70px', cls: 'r', render: function (a) { return '<span class="num">' + a.notify + ' 次</span>'; } },
          { title: '操作', width: '148px', render: function (a) { return evActions(a); } }
        ];
        return P.table(cols, evFiltered(), {
          rowCls: function (a) { return a.state === 'firing' ? (a.severity === 'critical' ? 'hl-red' : 'hl-amber') : ''; },
          onRow: function () { /* 行点击在 bindEvRows 绑定（onRow 仅用于让 P.table 输出 clickable 类） */ },
          empty: '没有符合条件的事件'
        });
      }
      function eventsBody() {
        return '<div style="display:grid;grid-template-rows:auto minmax(0,1fr);height:100%;min-height:0">' +
          '<div class="toolbar" style="border-bottom:1px solid var(--border)">' +
            P.select('sev', [['all', '全部级别'], ['critical', '严重'], ['warn', '警告'], ['info', '提示']], st.sev) +
            P.select('state', [['all', '全部状态'], ['firing', '未处理'], ['acknowledged', '已确认'], ['resolved', '已恢复']], st.state) +
            '<div class="input w-sm">' + icon('search') + '<input class="js-eq" placeholder="搜索标题 / 对象 / 规则…" value="' + esc(st.q) + '"></div>' +
            '<span class="spacer"></span>' +
            '<span class="muted js-evcount" style="font-size:12px">' + evFiltered().length + ' 条事件 · 演示时间 10:30</span>' +
          '</div>' +
          '<div class="list-scroll js-evlist">' + evTable() + '</div>' +
          '</div>';
      }
      function bindEvRows(scope) {
        if (!scope) return;
        $$('tr.clickable', scope).forEach(function (tr) {
          tr.onclick = function (e) {
            if (e.target.closest('button, a, .switch, .cbx, .cp, .el-box')) return;
            var a = alertById(tr.dataset.row);
            if (a) alertDrawer(a);
          };
        });
        $$('[data-act]', scope).forEach(function (b) {
          b.onclick = function (e) {
            e.stopPropagation();
            var tr = b.closest('tr[data-row]');
            var a = alertById(tr ? tr.dataset.row : b.dataset.id);
            if (!a) return;
            if (b.dataset.act === 'ack') ackModal(a);
            else if (b.dataset.act === 'mute') silenceModal(a.target);
            else if (b.dataset.act === 'resolve') resolveAlert(a);
          };
        });
      }
      function paintList() {
        var box = $('.js-evlist', el);
        if (box) box.innerHTML = evTable();
        var c = $('.js-evcount', el);
        if (c) c.textContent = evFiltered().length + ' 条事件 · 演示时间 10:30';
        bindEvRows($('.js-evlist', el));
      }
      function alertTl(a, chans) {
        var items = [
          { time: esc(a.since), title: '触发告警', desc: '规则 ' + esc(a.rule) + ' · ' + esc(a.target), kind: a.severity === 'critical' ? 'fail' : 'warn' },
          { time: esc(plusMin(a.since, (a.notify - 1) * 5)), title: '已通知 ' + a.notify + ' 次', desc: '渠道：' + chans.map(function (c) { return esc(c); }).join(' / ') + '（最小间隔 5 分钟）', kind: 'info' }
        ];
        if (a.state === 'acknowledged') items.push({ time: esc(a.last), title: '已确认 · ' + esc(a.ackBy || ''), desc: esc(a.ackNote || '（无备注）'), kind: 'run' });
        if (a.state === 'resolved') items.push({ time: esc(a.last), title: '已恢复', desc: '条件消失，系统自动判定恢复（非人工操作）', kind: 'ok' });
        else items.push({ time: esc(a.last), title: '仍在触发中', desc: '最近触发 ' + esc(a.last) + '；确认不会停止通知', kind: 'run' });
        return P.tl(items);
      }
      function notifyTable(a, chans) {
        var rows = [], n = Math.min(a.notify, 4);
        for (var k = 0; k < n; k++) {
          rows.push({ id: k + 1, ch: chans[k % chans.length], st: 'success', time: plusMin(a.since, k * 5), cost: (60 + k * 47) + ' ms' });
        }
        if (a.id === 4) rows.push({ id: rows.length + 1, ch: '备用 Webhook', st: 'failed', time: '10:05', cost: '—' });
        return P.table([
          { title: '渠道', render: function (r) { return esc(r.ch); } },
          { title: '结果', width: '110px', render: function (r) { return P.pill(P.M.CH, r.st); } },
          { title: '时间', width: '110px', render: function (r) { return '<span class="mono num">' + esc(r.time) + '</span>'; } },
          { title: '耗时', width: '90px', cls: 'r', render: function (r) { return '<span class="num muted">' + esc(r.cost) + '</span>'; } }
        ], rows, { empty: '没有通知记录' });
      }
      function alertDrawer(a) {
        var rule = ruleByCode(a.rule);
        var chans = rule ? rule.channels : ['站内'];
        var foot = a.state === 'firing'
          ? '<button class="btn" data-x>关闭</button><button class="btn btn-soft" data-ack>确认</button><button class="btn btn-primary" data-mute>静默</button>'
          : a.state === 'acknowledged'
            ? '<button class="btn" data-x>关闭</button><button class="btn btn-primary" data-resolve>标记为已恢复</button>'
            : '<button class="btn btn-primary" data-x>关闭</button>';
        P.drawer({
          title: esc(a.title), sub: esc(a.target) + ' · 规则 ' + esc(a.rule),
          body:
            '<div class="chips" style="margin-bottom:12px">' + P.sevPill(a.severity) + P.pill(P.M.ALERT, a.state) +
              '<span class="tag tag-mono">' + esc(a.rule) + '</span>' +
              '<span class="tag">持续 ' + durText(a) + '</span>' +
              '<span class="tag">已通知 ' + a.notify + ' 次</span>' +
            '</div>' +
            P.notice(a.severity === 'critical' ? 'danger' : a.severity === 'warn' ? 'warn' : 'info', '事件详情', esc(a.detail)) +
            '<h4 style="margin:16px 0 10px;font-size:13.5px">时间线</h4>' + alertTl(a, chans) +
            '<h4 style="margin:16px 0 10px;font-size:13.5px">通知记录</h4>' + notifyTable(a, chans),
          foot: foot,
          onOpen: function (w) {
            bindClose(w, P.closeDrawer);
            var ab = $('[data-ack]', w); if (ab) ab.onclick = function () { P.closeDrawer(); ackModal(a); };
            var mb = $('[data-mute]', w); if (mb) mb.onclick = function () { P.closeDrawer(); silenceModal(a.target); };
            var rb = $('[data-resolve]', w); if (rb) rb.onclick = function () { P.closeDrawer(); resolveAlert(a); };
          }
        });
      }
      function ackModal(a) {
        P.modal({
          width: 'w-sm', title: '确认告警', sub: esc(a.title) + ' · ' + esc(a.target),
          body: '<div style="font-size:13px;color:var(--t2);line-height:1.7;margin-bottom:12px">确认将记录认领人与备注。<b>确认不会停止通知</b>；条件消失后事件仍会自动置为已恢复。</div>' +
            P.field('备注', '<textarea class="ftextarea" name="acknote" placeholder="例如：已知悉，周一恢复"></textarea>'),
          foot: '<button class="btn" data-x>取消</button><button class="btn btn-primary" data-ok>确认告警</button>',
          onOpen: function (w) {
            bindClose(w, P.closeModal);
            $('[data-ok]', w).onclick = function () {
              a.state = 'acknowledged';
              a.ackBy = D.currentUser.name;
              a.ackNote = $('[name="acknote"]', w).value.trim() || '已知晓，处理中';
              P.closeModal();
              P.toast('success', '已确认', esc(a.title) + ' · 认领人 ' + esc(a.ackBy));
              paintTabs();
              if (st.tab === 'events') paintList();
            };
          }
        });
      }
      function resolveAlert(a) {
        P.confirm({
          title: '标记为已恢复',
          text: '恢复一般由系统在条件消失后自动判定。确认要手动将 <b>' + esc(a.title) + ' · ' + esc(a.target) + '</b> 标记为「已恢复」吗？',
          okText: '标记恢复',
          onOk: function () {
            a.state = 'resolved';
            P.toast('success', '已标记为恢复', esc(a.title) + ' · ' + esc(a.target));
            paintTabs();
            if (st.tab === 'events') paintList();
          }
        });
      }

      /* ---------- 静默（事件页签的「静默」动作与页头共用） ---------- */
      function silenceModal(target) {
        var objOpts = [['全部实例', '全部实例'], ['全部隧道', '全部隧道'], ['全部节点', '全部节点']];
        D.instances.forEach(function (i) { objOpts.push(['实例 ' + i.name, '实例 ' + i.name]); });
        D.nodes.forEach(function (n) { objOpts.push(['节点 ' + n.name, '节点 ' + n.name]); });
        var pre = '全部实例';
        if (target) {
          var key = String(target).split('（')[0];
          objOpts.forEach(function (o) { if (o[0].indexOf(key) >= 0 && pre === '全部实例') pre = o[0]; });
        }
        var ruleOpts = [['全部规则', '全部规则']].concat(D.alertRules.map(function (r) { return [r.name, r.name + ' · ' + r.code]; }));
        P.modal({
          title: '新建静默', sub: '静默期间事件照记，只是不发通知；到期自动失效',
          body: '<div class="form-grid">' +
            P.field('匹配对象', P.select('obj', objOpts, pre), { full: true }) +
            P.field('规则范围', P.select('rule', ruleOpts, '全部规则')) +
            P.field('生效至', P.input('until', '', { type: 'datetime-local', value: '2026-12-16T23:59' }), { hint: '到期自动失效' }) +
            P.field('备注', '<textarea class="ftextarea" name="note" placeholder="静默原因，让其他成员知道为什么"></textarea>', { full: true }) +
            '</div>',
          foot: '<button class="btn" data-x>取消</button><button class="btn btn-primary" data-ok>创建静默</button>',
          onOpen: function (w) {
            bindClose(w, P.closeModal);
            $('[data-ok]', w).onclick = function () {
              var obj = $('[name="obj"]', w).value, rule = $('[name="rule"]', w).value;
              var until = $('[name="until"]', w).value || '2026-12-16T23:59';
              until = until.indexOf('2026-12-16') === 0 ? '今日 ' + until.slice(11) : until.replace('T', ' ');
              D.silences.unshift({ id: silNextId(), match: obj + ' · ' + rule, until: until, by: D.currentUser.name, since: '今日 10:30', note: $('[name="note"]', w).value.trim() || '—' });
              P.closeModal();
              st.tab = 'silences';
              paintTabs(); paintTab();
              P.toast('success', '静默已创建', esc(obj) + ' · ' + esc(rule) + '，至 ' + esc(until));
            };
          }
        });
      }

      /* ---------- 规则 ---------- */
      function ruleCard(r) {
        return '<div class="rule-card' + (r.enabled ? '' : ' off') + '" data-rule="' + r.id + '">' +
          '<div style="min-width:0">' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><b>' + esc(r.name) + '</b><span class="tag tag-mono">' + esc(r.code) + '</span>' + P.pill(P.M.SEV, r.severity) + '</div>' +
            '<p>' + esc(r.desc) + '</p>' +
            '<div class="chips">' +
              '<span class="tag">条件 · ' + esc(r.cond) + '</span>' +
              '<span class="tag">范围 · ' + esc(r.scope) + '</span>' +
              r.channels.map(function (c) { return '<span class="tag tag-blue">' + esc(c) + '</span>'; }).join('') +
            '</div>' +
          '</div>' +
          '<div>' + P.switch(r.enabled) + '</div>' +
          '</div>';
      }
      function rulesBody() {
        return '<div style="padding:14px 16px;height:100%;min-height:0;display:grid;grid-template-rows:minmax(0,1fr)">' +
          '<div class="rule-list">' + D.alertRules.map(ruleCard).join('') + '</div></div>';
      }
      function ruleDrawer(r) {
        var chanList = ['站内', '邮件', '企业微信', '手机推送'];
        var m = /(\d+)/.exec(r.cond);
        P.drawer({
          title: '编辑规则', sub: esc(r.code) + ' · 内置规则不可删除，可调整阈值与渠道',
          body: '<div class="form-grid">' +
            P.field('阈值', P.input('threshold', '', { value: m ? m[1] : '', cls: 'mono' }), { hint: esc(r.cond) }) +
            P.field('持续时长', P.select('dur', [['60', '60 秒'], ['300', '5 分钟'], ['900', '15 分钟'], ['0', '立即']], /立即/.test(r.cond) ? '0' : '60')) +
            P.field('级别', P.select('sev', [['critical', '严重'], ['warn', '警告'], ['info', '提示']], r.severity)) +
            P.field('对象范围', P.select('scope', [['全部实例', '全部实例'], ['全部隧道', '全部隧道'], ['全部节点', '全部节点'], ['系统', '系统']], r.scope)) +
            P.field('通知渠道', '<div class="chips" style="gap:12px;padding-top:4px">' + chanList.map(function (c) {
              var on = r.channels.indexOf(c) >= 0;
              return '<span class="js-chan" data-c="' + esc(c) + '" style="display:inline-flex;align-items:center;gap:7px;font-size:13px;cursor:pointer"><span class="cbx' + (on ? ' on' : '') + '">' + icon('check') + '</span>' + esc(c) + '</span>';
            }).join('') + '</div>', { full: true, hint: '勾选后按渠道投递；同一事件按最小间隔 5 分钟去重' }) +
            '</div>' +
            '<div class="switch-row" style="margin-top:14px"><div><b>恢复时通知</b><span>条件消失自动恢复后，追加一条恢复通知</span></div>' + P.switch(true) + '</div>',
          foot: '<button class="btn" data-x>取消</button><button class="btn btn-primary" data-save>保存规则</button>',
          onOpen: function (w) {
            bindClose(w, P.closeDrawer);
            $$('.js-chan', w).forEach(function (c) { c.onclick = function () { $('.cbx', c).classList.toggle('on'); }; });
            var sw = $('.switch', w); if (sw) sw.onclick = function () { sw.classList.toggle('on'); };
            $('[data-save]', w).onclick = function () {
              r.channels = $$('.js-chan', w).filter(function (c) { return $('.cbx', c).classList.contains('on'); }).map(function (c) { return c.dataset.c; });
              P.closeDrawer();
              paintTab();
              P.toast('success', '规则已保存', esc(r.name) + ' · 下一轮评估（30 秒内）生效');
            };
          }
        });
      }
      function bindRules() {
        $$('.rule-card', el).forEach(function (card) {
          var r = ruleById(card.dataset.rule);
          if (!r) return;
          var sw = $('.switch', card);
          sw.onclick = function (e) {
            e.stopPropagation();
            r.enabled = !r.enabled;
            sw.classList.toggle('on', r.enabled);
            card.classList.toggle('off', !r.enabled);
            P.toast(r.enabled ? 'success' : 'info', r.enabled ? '规则已启用' : '规则已停用', esc(r.name) + '（' + esc(r.code) + '）');
          };
          card.onclick = function (e) { if (e.target.closest('.switch, .sw-box')) return; ruleDrawer(r); };
        });
      }

      /* ---------- 通知渠道 ---------- */
      function chanCard(c) {
        var t = { builtin: ['bell', 'blue'], email: ['mail', 'cyan'], wecom: ['message', 'green'], bark: ['send', 'violet'], webhook: ['webhook', 'amber'] }[c.type] || ['plug', 'gray'];
        return '<div class="chan-card' + (c.enabled ? '' : ' off') + '" data-chan-id="' + c.id + '">' +
          '<div class="chan-top"><span class="ticon bg-' + t[1] + '">' + icon(t[0]) + '</span><b>' + esc(c.name) + '</b>' + P.pill(P.M.CH, c.last) + '</div>' +
          '<div class="chan-to">' + esc(c.to) + '</div>' +
          '<div class="chan-foot"><span style="display:flex;align-items:center;gap:9px">' + P.switch(c.enabled) + '<span class="muted">最近 ' + esc(c.lastTime) + '</span></span>' +
            '<span style="display:flex;gap:6px"><button class="btn btn-xs" data-act="test">' + icon('send') + '发送测试</button><button class="btn btn-xs btn-ghost" data-act="edit">' + icon('edit') + '编辑</button></span></div>' +
          '</div>';
      }
      function channelsBody() {
        return '<div style="padding:14px 16px;height:100%;min-height:0;display:grid;grid-template-rows:minmax(0,1fr)">' +
          '<div class="chan-grid">' + D.channels.map(chanCard).join('') + '</div></div>';
      }
      function chanTest(c) {
        P.simulate([
          { label: '构造测试消息', meta: '[FrpManager] 测试通知 · 10:30' },
          { label: '投递到 ' + esc(c.name), meta: esc(c.type), failMeta: 'HTTP 502' },
          { label: '等待渠道响应', meta: '' }
        ], {
          title: '发送测试 · ' + esc(c.name),
          failAt: c.last === 'failed' ? 2 : null,
          failText: 'HTTP 502 Service Unavailable · 与最近一次真实发送结果一致',
          doneText: '测试消息已送达（模拟）',
          onDone: function (failed) {
            if (failed) P.toast('error', '测试失败', esc(c.name) + ' 投递失败，请检查渠道配置');
            else P.toast('success', '测试已发送', esc(c.name) + ' 渠道正常');
          }
        });
      }
      function chanDrawer(c) {
        P.drawer({
          title: '编辑通知渠道', sub: esc(c.name) + ' · 配置加密存储，界面打码显示',
          body: '<div class="form-grid">' +
            P.field('名称', P.input('name', '', { value: c.name })) +
            P.field('类型', P.select('type', [['builtin', '站内'], ['email', '邮件'], ['wecom', '企业微信'], ['bark', '手机推送'], ['webhook', 'Webhook']], c.type)) +
            P.field('目标地址', '<textarea class="ftextarea mono" name="to">' + esc(c.to) + '</textarea>', { full: true, hint: '敏感字段（口令 / key）已打码，保存时原样写回' }) +
            '</div>' +
            '<div class="switch-row" style="margin-top:14px"><div><b>启用渠道</b><span>停用后规则仍会评估，但不再向该渠道投递</span></div>' + P.switch(c.enabled) + '</div>',
          foot: '<button class="btn" data-x>取消</button><button class="btn btn-primary" data-save>保存渠道</button>',
          onOpen: function (w) {
            bindClose(w, P.closeDrawer);
            var sw = $('.switch', w); if (sw) sw.onclick = function () { sw.classList.toggle('on'); };
            $('[data-save]', w).onclick = function () { P.closeDrawer(); P.toast('success', '渠道已保存', esc(c.name) + ' · 下一次发送生效'); };
          }
        });
      }
      function bindChans() {
        $$('.chan-card', el).forEach(function (card) {
          var c = chanById(card.dataset.chanId);
          if (!c) return;
          var sw = $('.switch', card);
          sw.onclick = function (e) {
            e.stopPropagation();
            c.enabled = !c.enabled;
            sw.classList.toggle('on', c.enabled);
            card.classList.toggle('off', !c.enabled);
            P.toast(c.enabled ? 'success' : 'info', c.enabled ? '渠道已启用' : '渠道已停用', esc(c.name));
          };
          $('[data-act="test"]', card).onclick = function (e) { e.stopPropagation(); chanTest(c); };
          $('[data-act="edit"]', card).onclick = function (e) { e.stopPropagation(); chanDrawer(c); };
        });
      }

      /* ---------- 静默页签 ---------- */
      function silTable() {
        var cols = [
          { title: '匹配条件', render: function (s) { return '<b>' + esc(s.match) + '</b>'; } },
          { title: '生效至', width: '150px', render: function (s) { return '<span class="num">' + esc(s.until) + '</span>'; } },
          { title: '创建人', width: '96px', render: function (s) { return esc(s.by); } },
          { title: '创建时间', width: '140px', render: function (s) { return '<span class="num muted">' + esc(s.since) + '</span>'; } },
          { title: '备注', render: function (s) { return '<span class="muted">' + esc(s.note) + '</span>'; } },
          { title: '操作', width: '128px', render: function () { return P.rowActions([{ act: 'end', text: '提前结束', cls: 'btn-soft' }]); } }
        ];
        return P.table(cols, D.silences, { empty: '当前没有静默规则 · 点击上方「新建静默」创建' });
      }
      function silencesBody() {
        return '<div style="display:grid;grid-template-rows:auto minmax(0,1fr);height:100%;min-height:0">' +
          '<div class="toolbar" style="border-bottom:1px solid var(--border)">' +
            '<span class="muted" style="font-size:12.5px">静默期间事件照记、不发通知；到期自动失效。</span>' +
            '<span class="spacer"></span>' +
            '<button class="btn btn-sm btn-soft js-new-silence">' + icon('plus') + '新建静默</button>' +
          '</div>' +
          '<div class="list-scroll">' + silTable() + '</div>' +
          '</div>';
      }
      function bindSilences() {
        var nb = $('.js-new-silence', el);
        if (nb) nb.onclick = function () { silenceModal(null); };
        $$('[data-act="end"]', el).forEach(function (b) {
          b.onclick = function (e) {
            e.stopPropagation();
            var tr = b.closest('tr[data-row]');
            var s = silById(tr ? tr.dataset.row : 0);
            if (!s) return;
            P.confirm({
              title: '提前结束静默',
              text: '静默 <b>' + esc(s.match) + '</b> 将立即失效，命中对象恢复通知。',
              danger: true, okText: '结束静默',
              onOk: function () {
                D.silences = D.silences.filter(function (x) { return x.id !== s.id; });
                P.toast('success', '静默已结束', esc(s.match));
                paintTabs(); paintTab();
              }
            });
          };
        });
      }

      /* ---------- 装配 ---------- */
      function bodyOf(tab) {
        if (tab === 'rules') return rulesBody();
        if (tab === 'channels') return channelsBody();
        if (tab === 'silences') return silencesBody();
        return eventsBody();
      }
      function bindTab() {
        if (st.tab === 'events') {
          var s1 = $('select[name="sev"]', el), s2 = $('select[name="state"]', el), q = $('.js-eq', el), t;
          if (s1) s1.onchange = function () { st.sev = s1.value; paintList(); };
          if (s2) s2.onchange = function () { st.state = s2.value; paintList(); };
          if (q) q.oninput = function () { clearTimeout(t); t = setTimeout(function () { st.q = q.value.trim(); paintList(); }, 160); };
          bindEvRows($('.js-evlist', el));
        } else if (st.tab === 'rules') bindRules();
        else if (st.tab === 'channels') bindChans();
        else bindSilences();
      }

      el.innerHTML = P.frame(
        P.pageHead('告警', '告警事件、规则、通知渠道与静默。触发即写事件；确认只记录、不停止通知；恢复由系统自动判定。',
          '<button class="btn" data-act="new-silence">' + icon('bell-off') + '新建静默</button>'),
        P.tabsCard(tabsHtml(), '', { flush: true }), 'lay-1');
      $('[data-act="new-silence"]', el).onclick = function () { silenceModal(null); };
      bindTabs();
      paintTab();
    }
  });

  /* ============================================================
     /logs 日志中心
     ============================================================ */
  P.route('/logs', {
    title: '日志中心', menuKey: 'logs',
    render: function (el, params, query) {
      el.classList.remove('dash');
      var st = { tab: query && query.tab === 'sys' ? 'sys' : 'frpc', inst: 'all', lv: 'all', q: '', range: '', tail: false };   // 支持 #/logs?tab=sys；range：'' 或 [起, 止]
      var TABS = [['frpc', 'frpc 日志'], ['sys', '系统日志']];
      var LVL = { I: 'INFO', W: 'WARN', E: 'ERROR' };
      var DEMO_DAY = '2026-12-16';   // 演示日；日志行只有“时:分:秒”，按这一天换算成范围比较
      function rangeBounds() {
        if (!st.range) return null;
        var s0 = st.range[0], e0 = st.range[1];
        return { start: s0.slice(0, 10) < DEMO_DAY ? -1 : parseMin(s0.slice(11)), end: e0.slice(0, 10) > DEMO_DAY ? 1440 : parseMin(e0.slice(11)) };
      }

      function sysLines() {
        return [
          ['10:30:01.002', 'INFO', 'engine beat · alert evaluate · 0 fired / 0 resolved · lock=frpmgr:lock:alert_eval · trace=ev-4c81d0a9'],
          ['10:29:58.410', 'INFO', 'worker probe.nodes · 4 targets · 3 up · 1 down（bj02.xinglian）· 412ms · trace=pn-9f3a7c21'],
          ['10:29:52.201', 'INFO', 'worker probe.local · 22 targets · 0 fail · 203ms · trace=pl-0b1c2d3e'],
          ['10:29:41.330', 'WARN', 'prism shipper · batch retry · buffered=3 · last error=timeout · trace=ps-7a1b2c3d'],
          ['10:29:31.554', 'INFO', 'worker probe.public · 9 targets · 2 down（media / runner-api）· 1.8s · trace=pp-e5f6a7b8'],
          ['10:29:30.102', 'INFO', 'web prism.poll_changes · cursor=0x8f3e · 0 changes · trace=pc-b81d0f6a'],
          ['10:28:12.840', 'ERROR', 'web notify.webhook · 备用 Webhook send failed · HTTP 502 · retry 1/3 · trace=nt-4c81d0a9'],
          ['10:27:59.101', 'INFO', 'engine collector · psutil sample · home-nas cpu=1.2% rss=18.4MB · trace=co-a1b2c3d4'],
          ['10:25:12.067', 'INFO', 'web prism.pull_log_policy · policy=all（未变更）· trace=pp-3e2f1a0b'],
          ['10:22:08.930', 'INFO', 'web ws.push · tunnel.online nas-web → 6 clients · trace=ws-9f8e7d6c'],
          ['10:05:02.918', 'ERROR', 'engine frpc(inst:5) · proxy [media] start error: not registered on server · trace=eg-1f2e3d4c'],
          ['10:04:16.844', 'INFO', 'web config.import · yunsui-media.toml v1 · invariant pass · trace=ci-5c4d3e2f']
        ];
      }
      function parseMin(ts) { var p = String(ts).split(':'); return Number(p[0]) * 60 + Number(p[1]); }
      function inRange(ts, rb) { if (!rb) return true; var m = parseMin(ts); return m >= rb.start && m <= rb.end; }
      function instLabel() { return st.inst === 'all' ? '全部实例' : ((P.inst(Number(st.inst)) || {}).name || ''); }
      function frpcLines() {
        var out = [];
        Object.keys(D.logs).forEach(function (k) {
          var iid = Number(k);
          if (st.inst !== 'all' && st.inst !== String(iid)) return;
          var inst = P.inst(iid), rb = rangeBounds();
          D.logs[k].forEach(function (l) {
            if (!inRange(l[0], rb)) return;
            if (st.lv !== 'all' && l[1] !== st.lv) return;
            if (st.q && ((l[2] + ' ' + (inst ? inst.name : '')).toLowerCase().indexOf(st.q.toLowerCase()) < 0)) return;
            var msg = '<span class="tag tag-mono" style="background:rgba(255,255,255,.08);color:#8d97b8;margin-right:8px">' + esc(inst ? inst.name : 'inst:' + iid) + '</span>' + esc(l[2]);
            out.push([l[0], LVL[l[1]] || 'INFO', msg]);
          });
        });
        out.sort(function (a, b) { return a[0] === b[0] ? 0 : (a[0] < b[0] ? 1 : -1); });
        return out;
      }
      function consoleCard() {
        var lines = st.tab === 'frpc' ? frpcLines() : sysLines();
        var title = st.tab === 'frpc'
          ? 'frpc 运行日志 · ' + esc(instLabel()) + ' · ' + lines.length + ' 行 · 已脱敏'
          : 'FrpManager 系统日志 · web / worker / engine / prism shipper · trace_id 已保留';
        return P.card('', P.console(lines, title), { cls: 'console-card', flush: true });
      }
      function frpcBody() {
        return '<div style="padding:14px 16px;height:100%;min-height:0;display:grid;grid-template-rows:auto minmax(0,1fr);gap:12px">' +
          '<div class="toolbar" style="border:1px solid var(--border);border-radius:var(--r-lg);background:#fff;padding:9px 14px">' +
            P.select('inst', [['all', '全部实例']].concat(D.instances.map(function (i) { return [String(i.id), i.name]; })), st.inst) +
            P.select('lv', [['all', '全部级别'], ['I', '仅 INFO'], ['W', '仅 WARN'], ['E', '仅 ERROR']], st.lv) +
            '<div class="input w-sm">' + icon('search') + '<input class="js-lq" placeholder="搜索日志内容…" value="' + esc(st.q) + '"></div>' +
            P.elDateRange('range', st.range, { shortcuts: 'default', style: 'width:392px' }) +
            '<span class="spacer"></span><span class="muted js-lcount" style="font-size:12px"></span>' +
          '</div>' +
          '<div class="js-console" style="min-height:0;display:grid;grid-template-rows:minmax(0,1fr)">' + consoleCard() + '</div>' +
          '</div>';
      }
      function sysBody() {
        return '<div class="js-console" style="padding:14px 16px;height:100%;min-height:0;display:grid;grid-template-rows:minmax(0,1fr)">' +
          consoleCard() + '</div>';
      }
      function paintConsole() {
        var box = $('.js-console', el);
        if (box) box.innerHTML = consoleCard();
        var c = $('.js-lcount', el);
        if (c) c.textContent = frpcLines().length + ' 行匹配';
        if (st.tail) scrollBottom();
      }
      function scrollBottom() { var pre = $('.console', el); if (pre) pre.scrollTop = pre.scrollHeight; }
      function paintTabsCls() { $$('.tab', el).forEach(function (t) { t.classList.toggle('active', t.dataset.tab === st.tab); }); }
      function paintTab() {
        $('.tab-scroll', el).innerHTML = st.tab === 'frpc' ? frpcBody() : sysBody();
        bindTab();
        if (st.tail) scrollBottom();
      }
      function bindTab() {
        $$('.tab', el).forEach(function (t) { t.onclick = function () { st.tab = t.dataset.tab; history.replaceState(null, '', '#/logs?tab=' + st.tab); paintTabsCls(); paintTab(); }; });
        if (st.tab !== 'frpc') return;
        var s1 = $('select[name="inst"]', el), s2 = $('select[name="lv"]', el), q = $('.js-lq', el), t;
        if (s1) s1.onchange = function () { st.inst = s1.value; paintConsole(); };
        if (s2) s2.onchange = function () { st.lv = s2.value; paintConsole(); };
        var dr = $('[data-el="daterange"]', el);
        if (dr) dr.onchange = function () { st.range = dr.value; paintConsole(); };   // Element Plus 日期时间范围
        if (q) q.oninput = function () { clearTimeout(t); t = setTimeout(function () { st.q = q.value.trim(); paintConsole(); }, 160); };
      }
      function toggleTail() {
        st.tail = !st.tail;
        var b = $('.js-tail', el);
        b.className = 'btn ' + (st.tail ? 'btn-primary' : 'btn-soft') + ' js-tail';
        b.innerHTML = icon(st.tail ? 'pause' : 'play') + (st.tail ? '尾随中 · 点击暂停' : '实时尾随');
        if (st.tail) { scrollBottom(); P.toast('info', '实时尾随已开启', '新日志将从底部追加（演示为静态数据）'); }
        else P.toast('info', '实时尾随已暂停', '可随时重新开启');
      }

      el.innerHTML = P.frame(
        P.pageHead('日志中心', 'frpc 运行日志只保存在本地（10MB × 5 轮转），事件与错误已脱敏。',
          '<button class="btn" data-act="export">' + icon('download') + '导出</button>' +
          '<button class="btn btn-soft js-tail" data-act="tail">' + icon('play') + '实时尾随</button>'),
        P.tabsCard(P.tabsHtml(TABS, st.tab), '', { flush: true }), 'lay-1');
      $('[data-act="export"]', el).onclick = function () { P.toast('success', '导出任务已创建', 'logs-frpc-2026-12-16.txt（演示，不会真实下载）'); };
      $('.js-tail', el).onclick = toggleTail;
      paintTab();
      paintConsole();
    }
  });
})(window.P);
