/* ============================================================
   视图：节点列表（/nodes）与节点详情（/nodes/:id）
   - 列表：概览条（.strip）+ 节点卡片网格（.node-grid，网格内部滚动）
   - 详情：信息条 + 延迟 / 可用性 + 该节点实例与隧道 + 地理归属
   ============================================================ */
window.P = window.P || {};
(function (P) {
  'use strict';
  var D = P.DATA, icon = P.icon, pill = P.pill, esc = P.esc, $ = P.$, $$ = P.$$;

  /* ---------- 小工具 ---------- */
  function chartH() { return Math.max(120, Math.min(270, window.innerHeight - 690)); }
  function lastOf(arr) { for (var i = arr.length - 1; i >= 0; i--) if (arr[i] != null) return arr[i]; return null; }
  function statsOf(arr) {
    var nn = arr.filter(function (v) { return v != null; });
    if (!nn.length) return { cur: null, avg: null, peak: null };
    return {
      cur: lastOf(arr),
      avg: Math.round(nn.reduce(function (a, b) { return a + b; }, 0) / nn.length * 10) / 10,
      peak: Math.max.apply(null, nn)
    };
  }
  /* 卡片内的迷你曲线（P.spark 依赖 .stat 定位，这里就地绘制一份） */
  function sparkSvg(values, color, w, h) {
    w = w || 96; h = h || 34;
    var max = Math.max.apply(null, values), min = Math.min.apply(null, values);
    var pts = values.map(function (v, i) { return [i * w / (values.length - 1), h - 3 - (v - min) / ((max - min) || 1) * (h - 8)]; });
    var d = P.smoothPath(pts);
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" style="width:' + w + 'px;height:' + h + 'px;flex:none">' +
      '<path d="' + d + 'L' + w + ' ' + h + 'L0 ' + h + 'Z" fill="' + color + '1f"/>' +
      '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="1.8" stroke-linecap="round"/></svg>';
  }
  function protoText(n) { return String(n.protocol).toUpperCase() + (n.tls ? ' · TLS' : ' · 不加密'); }
  function instIcoCls(i) {
    return i.state === 'RUNNING' ? 'bg-green'
      : i.state === 'RECONNECTING' || i.state === 'STARTING' ? 'bg-amber'
      : i.state === 'STOPPED' ? 'bg-gray' : 'bg-red';
  }
  /* 24 点延迟序列 → 色带：正常 / 偏高（≥300ms）/ 探测失败 */
  function latBand(lat) {
    var segs = [], cur = null, cnt = 0;
    lat.forEach(function (v) {
      var k = v == null ? 'err' : v >= 300 ? 'warn' : 'ok';
      if (k === cur) { cnt++; return; }
      if (cur) segs.push([cnt, cur]);
      cur = k; cnt = 1;
    });
    if (cur) segs.push([cnt, cur]);
    return segs;
  }
  /* 与该节点相关的未恢复告警（节点不可达 / 延迟偏高） */
  function nodeRelAlert(n) {
    var found = null;
    D.alerts.forEach(function (a) {
      if (a.state === 'resolved') return;
      if (a.rule !== 'node_unreachable' && a.rule !== 'node_latency') return;
      if (a.target.indexOf(n.region) >= 0 || a.target.indexOf(n.name) >= 0) found = a;
    });
    return found;
  }

  /* ---------- 节点卡片 ---------- */
  function nodeCard(n) {
    var bad = n.status !== 'reachable';
    var lat = D.series.nodeLat[n.id] || [];
    var insts = P.instsOfNode(n.id), tuns = P.tunnelsOfNode(n.id);
    var v = bad
      ? '<div class="v" style="font-size:20px;color:var(--red-text)">不可达</div>'
      : '<div class="v" style="color:' + (n.latency > 300 ? 'var(--amber-text)' : 'var(--t1)') + '">' + n.latency + '<small>ms</small></div>';
    var spark = (!bad && lat.length) ? sparkSvg(lat.slice(-12), n.latency > 300 ? '#f5a524' : '#0284c7') : '';
    var meta = '<div class="node-meta">' +
      '<div>地址 ' + P.addr(n.host + ':' + n.port) + '</div>' +
      '<div>地区 <b>' + esc(n.region) + '</b> <span class="tag tag-mono">' + esc(String(n.protocol).toUpperCase()) + '</span>' + (n.tls ? ' <span class="tag tag-mono">TLS</span>' : '') + '</div>' +
      '<div>实例 <b>' + insts.length + '</b> · 隧道 <b>' + tuns.length + '</b></div>' +
      (n.ptype === 'purchased' ? '<div>套餐到期 <b>' + esc(n.expire || '—') + '</b></div>' : '') +
      '<div>归属 <b>' + esc(n.geo) + '</b></div>' +
      '</div>';
    return '<div class="node-card" data-go="/nodes/' + n.id + '">' +
      '<div class="node-top"><span class="ticon bg-' + (bad ? 'red' : 'blue') + '">' + icon('radio') + '</span><b>' + esc(n.name) + '</b>' +
      (n.ptype === 'self' ? '<span class="tag tag-blue">自建</span>' : '<span class="tag tag-violet">购买</span>') + P.nodePill(n) + '</div>' +
      '<div class="node-lat">' + v + spark + '</div>' + meta + '</div>';
  }

  /* ---------- 探测 / 编辑 ---------- */
  function probeAll() {
    P.simulate([
      { label: '连接 worker 探测器', meta: 'Celery io 队列 · 并发 4' },
      { label: 'TCP 探测 4 个节点', meta: 'serverAddr:serverPort' },
      { label: 'TLS 握手校验', meta: '4 个节点启用 TLS' },
      { label: '写入延迟序列', meta: 'node_latency_ms' }
    ], {
      title: '立即探测全部节点', sub: '探测间隔：每 30 秒（系统设置 › 监控）',
      doneText: '可达 3 · 不可达 1（星链 · 北京 02）',
      onDone: function () { P.toast('success', '探测完成', '结果已写入延迟序列'); }
    });
  }
  function probeOne(n) {
    var bad = n.status === 'unreachable';
    var ip = String(n.geo).split(' ')[0];
    P.simulate([
      { label: '解析节点地址', meta: esc(n.host) + ':' + n.port },
      { label: 'TCP 建连计时', meta: bad ? '' : n.latency + ' ms', failMeta: 'i/o timeout' },
      { label: 'TLS 握手校验', meta: n.tls ? 'TLS 1.3 · 不校验证书' : '未启用' },
      { label: '写入探测结果', meta: 'node_up / node_latency_ms' }
    ], {
      title: '立即探测 · ' + esc(n.name), sub: 'TCP / TLS 探测 · 每 30 秒',
      failAt: bad ? 1 : null,
      failText: 'dial tcp ' + esc(ip) + ':' + n.port + ': i/o timeout（已连续失败 3 次）',
      doneText: '可达 · 延迟 ' + n.latency + ' ms',
      onDone: function (failed) {
        if (failed) P.toast('error', '探测失败', esc(n.name) + ' 连续 3 次无响应，请检查服务商状态');
        else P.toast('success', '探测完成', esc(n.name) + ' 可达 · ' + n.latency + ' ms');
      }
    });
  }
  function addNodeModal() {
    P.modal({
      title: '添加节点', sub: '接入一个新的 frps 服务端（自建或服务商）',
      body: '<div class="form-grid">' +
        P.field('名称', P.input('name', '例如 home-frps', { cls: 'mono' }), { req: true }) +
        P.field('地址', P.input('host', 'frps.example.com', { cls: 'mono' }), { req: true }) +
        P.field('端口', P.input('port', '7000', { type: 'number', value: '7000' })) +
        P.field('服务商', P.select('provider', [['自建', '自建'], ['云隧', '云隧'], ['星链穿透', '星链穿透'], ['其他', '其他']])) +
        P.field('类型', P.select('ptype', [['self', '自建（dashboard 可采集流量）'], ['purchased', '购买的服务']])) +
        P.field('到期日', P.input('expire', '', { type: 'date' }), { hint: '购买的套餐到期日；自建可留空' }) +
        '</div>',
      foot: '<button class="btn" data-x>取消</button><button class="btn btn-primary" data-ok>保存节点</button>',
      onOpen: function (w) {
        $$('[data-x]', w).forEach(function (b) { b.onclick = P.closeModal; });
        $('[data-ok]', w).onclick = function () { P.closeModal(); P.toast('success', '节点已保存', '原型不持久化数据，刷新后还原'); };
      }
    });
  }
  function editNodeDrawer(n) {
    P.drawer({
      title: '编辑节点', sub: esc(n.name) + ' · ' + esc(n.host) + ':' + n.port,
      body: '<div class="form-grid">' +
        P.field('名称', P.input('name', '', { value: n.name, cls: 'mono' }), { req: true }) +
        P.field('服务商', P.input('provider', '', { value: n.provider })) +
        P.field('到期日', P.input('expire', '', { type: 'date', value: n.expire || '' }), { hint: '购买套餐到期日；自建留空' }) +
        P.field('备注', '<textarea class="ftextarea" name="note" placeholder="用途、联系人、工单链接…">' + esc(n.note || '') + '</textarea>', { full: true, hint: '备注仅团队成员可见' }) +
        '</div>',
      foot: '<button class="btn" data-x>取消</button><button class="btn btn-primary" data-save>保存修改</button>',
      onOpen: function (w) {
        $$('[data-x]', w).forEach(function (b) { b.onclick = P.closeDrawer; });
        $('[data-save]', w).onclick = function () { P.closeDrawer(); P.toast('success', '节点已更新', '变更已写入审计日志'); };
      }
    });
  }

  /* ---------- /nodes 列表 ---------- */
  P.route('/nodes', {
    title: '节点', menuKey: 'nodes',
    render: function (el) {
      el.classList.remove('dash');
      var N = D.nodes;
      var reach = N.filter(function (n) { return n.status === 'reachable'; });
      var lats = reach.map(function (n) { return n.latency; });
      var avgLat = lats.length ? Math.round(lats.reduce(function (a, b) { return a + b; }, 0) / lats.length) : null;
      var selfN = N.filter(function (n) { return n.ptype === 'self'; }).length;
      var actions = '<button class="btn" data-act="probe-all">' + icon('rotate-cw') + '立即探测全部</button>' +
        '<button class="btn btn-primary" data-act="add">' + icon('plus') + '添加节点</button>';
      var strip = '<div class="strip">' +
        '<div>' + icon('radio') + '节点 <b>' + N.length + '</b></div>' +
        '<div>' + icon('check-circle') + '可达 <b style="color:var(--green-text)">' + reach.length + '</b> · 不可达 <b style="color:var(--red-text)">' + (N.length - reach.length) + '</b></div>' +
        '<div>' + icon('activity') + '平均延迟 <b>' + (avgLat == null ? '—' : avgLat + ' ms') + '</b></div>' +
        '<div>' + icon('server') + '自建 <b>' + selfN + '</b> · 购买 <b>' + (N.length - selfN) + '</b></div>' +
        '<div>' + icon('clock') + '最近探测 <b>' + esc(D.jobs[0].last) + '</b></div>' +
        '</div>';
      el.innerHTML = P.frame(
        P.pageHead('节点', 'frps 服务端：自建或购买。延迟来自 TCP 探测，每 30 秒一次。', actions),
        strip + '<div class="node-grid">' + N.map(nodeCard).join('') + '</div>', 'lay-auto-1fr');
      $('[data-act="probe-all"]', el).onclick = probeAll;
      $('[data-act="add"]', el).onclick = addNodeModal;
    }
  });

  /* ---------- /nodes/:id 详情 ---------- */
  P.route('/nodes/:id', {
    title: function (p) { var n = P.node(p.id); return n ? n.name : '节点详情'; },
    menuKey: 'nodes',
    render: function (el, params) {
      el.classList.remove('dash');
      var n = P.node(params.id);
      if (!n) {
        el.innerHTML = P.frame('', P.empty('节点不存在', '没有找到节点 ' + esc(params.id), 'radio', '<button class="btn btn-soft" data-go="/nodes">返回节点列表</button>'), 'lay-1');
        return;
      }
      var bad = n.status === 'unreachable';
      var lat = D.series.nodeLat[n.id] || [];
      var s = statsOf(lat);
      var insts = P.instsOfNode(n.id), tuns = P.tunnelsOfNode(n.id);
      var job = D.jobs[0];
      var rel = nodeRelAlert(n);

      var actions = '<button class="btn" data-act="probe">' + icon('rotate-cw') + '立即探测</button>' +
        '<button class="btn btn-soft" data-act="edit">' + icon('edit') + '编辑</button>';
      var desc = esc(n.provider) + ' · ' + esc(n.region) + ' · TCP 探测每 30 秒，最近一次 ' + esc(job.last);

      var strip = '<div class="strip">' +
        '<div>' + icon('network') + P.addr(n.host + ':' + n.port) + '</div>' +
        '<div>' + icon('layers') + '类型 <b>' + (n.ptype === 'self' ? '自建' : '购买 · ' + esc(n.provider)) + '</b></div>' +
        '<div>' + icon('map-pin') + '地区 <b>' + esc(n.region) + '</b></div>' +
        '<div>' + icon('shield') + '<b>' + esc(String(n.protocol).toUpperCase()) + '</b>' + (n.tls ? ' · TLS' : ' · 不加密') + '</div>' +
        '<div>' + P.nodePill(n) + '</div>' +
        '<div>' + icon('activity') + '当前延迟 <b' + (bad ? ' style="color:var(--red-text)"' : '') + '>' + (bad ? '不可达' : n.latency + ' ms') + '</b></div>' +
        '<div>' + icon('calendar') + '套餐到期 <b>' + esc(n.expire || '—') + '</b></div>' +
        '</div>';

      var w1 = Math.max(280, P.colW([1, 1], 0) - 40);
      var latCard = P.card('延迟 · 最近 24 小时',
        P.legend([
          ['当前', '#0284c7', bad ? '不可达' : (s.cur == null ? '—' : s.cur + ' ms')],
          ['均值', '#8b5cf6', s.avg == null ? '—' : s.avg + ' ms'],
          ['峰值', '#f5a524', s.peak == null ? '—' : s.peak + ' ms']
        ]) +
        '<div class="chart" style="margin-top:8px">' +
        P.lineChart([{ name: n.name, color: bad ? '#ef4444' : '#0284c7', data: lat, dash: bad }],
          { w: w1, h: chartH(), labels: D.HOURS24, fmt: function (v) { return Math.round(v) + ' ms'; } }) + '</div>' +
        (rel ? '<div style="margin-top:10px">' +
          P.notice(rel.severity === 'critical' ? 'danger' : 'warn', esc(rel.title) + ' · ' + esc(rel.since) + ' 起', esc(rel.detail)) + '</div>' : ''),
        { icon: 'activity', sub: 'TCP / TLS 探测 · 每 30 秒 · 断点 = 探测失败无数据' });

      var availCard = P.card('可用性 · 最近 15 小时',
        P.band(latBand(lat)) +
        '<div class="kv" style="margin-top:16px">' + P.kv([
          ['探测方式', 'TCP' + (n.tls ? ' + TLS 握手' : '')],
          ['探测间隔', '30 秒'],
          ['连续失败', bad ? '3 次' : '0 次'],
          ['最近探测', esc(job.last)]
        ]) + '</div>' +
        '<div class="muted" style="font-size:12px;margin-top:14px">' + icon('info') + ' 色带按 24 小时延迟序列分段：可用 / 偏高（≥300 ms）/ 探测失败。</div>',
        { icon: 'shield-check', sub: '按节点探测结果着色' });

      var instCard = P.card('该节点上的实例', P.table([
        { title: '实例', render: function (i) { var c = P.config(i.cfgId); return '<div class="ncell"><span class="ncell-ico ' + instIcoCls(i) + '">' + icon('box') + '</span><div style="min-width:0"><b>' + esc(i.name) + '</b><span class="sub">' + esc(c ? c.name : '—') + '</span></div></div>'; } },
        { title: '状态', width: '118px', render: function (i) { return P.instPill(i); } },
        { title: '隧道在线比', width: '150px', render: function (i) { var ts = P.tunnelsOf(i.id); var on = ts.filter(function (t) { return t.status === 'ONLINE'; }).length; return P.ratio(on, ts.length); } },
        { title: '运行模式', width: '110px', render: function (i) { return P.modeTag(i); } }
      ], insts, { empty: '该节点上还没有实例' }), { icon: 'box', flush: true, cls: 'js-inst-card', sub: insts.length + ' 个实例 · ' + tuns.length + ' 条隧道', link: { path: '/instances', text: '全部实例' } });

      // 右栏较窄：类型用方形徽标放在名称前，不再单独占一列
      var tunCard = P.card('隧道', P.table([
        { title: '隧道', render: function (t) { return '<div style="min-width:0"><div style="display:flex;align-items:center;gap:7px"><span class="tb tb-' + (t.kind === 'visitor' ? 'visitor' : t.type) + ' tb-sq" title="' + esc((P.TYPES[t.type] || [''])[1] || t.type) + '">' + icon((P.TYPES[t.type] || ['hash'])[0]) + '</span><b class="mono ellipsis" style="font-size:12.5px">' + esc(t.full) + '</b></div><div class="sub mono ellipsis" title="' + esc(t.remote) + '">' + esc(t.remote) + '</div></div>'; } },
        { title: '状态', width: '96px', render: function (t) { return P.tunPill(t); } }
      ], tuns, { empty: '该节点上还没有隧道' }), { icon: 'route', flush: true, cls: 'js-tun-card' });

      var geoCard = P.card('地理与归属', P.kv([
        ['IP 归属', esc(n.geo)],
        ['服务商', esc(n.provider)],
        ['节点类型', n.ptype === 'self' ? '自建' : '购买的服务'],
        ['协议', esc(protoText(n))],
        ['Dashboard', n.dashboard ? '已配置（流量数据来源）' : '未配置 · 服务商面板查看'],
        ['套餐到期', esc(n.expire || '—')]
      ]), { icon: 'map-pin' });

      var body = '<div class="grid" style="grid-template-rows:minmax(0,1.15fr) minmax(0,1fr);min-height:0">' +
        '<div class="grid g-2" style="min-height:0">' + latCard + availCard + '</div>' +
        '<div class="grid" style="grid-template-columns:minmax(0,1.55fr) minmax(0,1fr);min-height:0">' + instCard +
        '<div class="col hold">' + tunCard + geoCard + '</div>' +
        '</div></div>';

      el.innerHTML = P.frame(
        P.pageHead(esc(n.name), desc, actions, { back: '/nodes', backText: '节点', icon: 'radio' }),
        strip + body, 'lay-auto-1fr');

      $('[data-act="probe"]', el).onclick = function () { probeOne(n); };
      $('[data-act="edit"]', el).onclick = function () { editNodeDrawer(n); };
      var ic = $('.js-inst-card', el);
      $$('tr[data-row]', ic).forEach(function (tr) { tr.setAttribute('data-go', '/instances/' + tr.dataset.row); tr.classList.add('clickable'); });
      var tc = $('.js-tun-card', el);
      $$('tr[data-row]', tc).forEach(function (tr) { tr.setAttribute('data-go', '/tunnels?t=' + tr.dataset.row); tr.classList.add('clickable'); });
    }
  });
})(window.P);
