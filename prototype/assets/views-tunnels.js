/* ============================================================
   视图：隧道列表（/tunnels）+ 右侧详情抽屉
   列表：状态页签 / 关键字与实例·类型·节点筛选 / 局部滚动表格 / 分页
   抽屉：链路图（本地服务 → frpc → frps → 公网入口）+ 字段 + 最近探测 + 诊断 + 相关日志
   ============================================================ */
window.P = window.P || {};
(function (P) {
  'use strict';
  var D = P.DATA, icon = P.icon, $ = P.$, $$ = P.$$;
  function esc(s) { return P.esc(s); }

  /* ---------- 筛选选项 ---------- */
  var instOpts = D.instances.map(function (i) { return [String(i.id), i.name]; });
  var nodeOpts = D.nodes.map(function (n) { return [String(n.id), n.name]; });
  var typeOpts = [['tcp', 'TCP'], ['udp', 'UDP'], ['http', 'HTTP'], ['https', 'HTTPS'], ['stcp', 'STCP'], ['sudp', 'SUDP'], ['xtcp', 'XTCP'], ['tcpmux', 'TCPMUX'], ['visitor', 'Visitor']];
  function opts(list, cur, allLabel) {
    var out = '<option value="">' + allLabel + '</option>';
    list.forEach(function (o) { out += '<option value="' + o[0] + '"' + (String(cur || '') === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; });
    return out;
  }

  /* ---------- 过滤 ---------- */
  function tunFilter(t, st) {
    var tab = st.tab || 'ALL', q = String(st.q || '').toLowerCase();
    if (tab === 'online' && t.status !== 'ONLINE') return false;
    if (tab === 'bad' && !(t.status === 'OFFLINE' || t.status === 'START_ERROR' || t.status === 'CHECK_FAILED')) return false;
    if (tab === 'other' && !(t.status === 'UNKNOWN' || t.status === 'DISABLED' || t.status === 'STARTING')) return false;
    var i = P.inst(t.iid);
    if (st.inst && t.iid !== Number(st.inst)) return false;
    if (st.type) { if (st.type === 'visitor') { if (t.kind !== 'visitor') return false; } else if (t.type !== st.type) return false; }
    if (st.node && (!i || i.nid !== Number(st.node))) return false;
    if (q) {
      var hay = (t.name + ' ' + t.full + ' ' + (t.remote || '') + ' ' + t.local + ' ' + (t.domains || []).join(' ') + ' ' + (i ? i.name : '')).toLowerCase();
      if (hay.indexOf(q) < 0) return false;
    }
    return true;
  }
  function tunToolbar(st) {
    var n = D.tunnels.filter(function (t) { return tunFilter(t, st); }).length;
    return P.searchInput('搜索隧道名、地址、域名…') +
      '<select class="fselect" data-f="inst" style="width:150px;height:34px">' + opts(instOpts, st.inst, '全部实例') + '</select>' +
      '<select class="fselect" data-f="type" style="width:150px;height:34px">' + opts(typeOpts, st.type, '全部类型') + '</select>' +
      '<select class="fselect" data-f="node" style="width:150px;height:34px">' + opts(nodeOpts, st.node, '全部节点') + '</select>' +
      '<span class="spacer"></span><span class="tag tag-mono">' + n + ' 条</span>';
  }

  /* ---------- 单元格片段 ---------- */
  function trafficCell(t) {
    if (t.tin == null) return '<span class="muted" title="该节点不提供流量数据，请到服务商面板查看">服务商面板</span>';
    return '<span class="num nw">' + P.fmtBytes(t.tin) + ' <span class="muted">/</span> ' + P.fmtBytes(t.tout) + '</span>';
  }
  function latCell(t) {
    if (t.latency == null || t.latency < 0) return '<span class="muted">—</span>';
    return '<b class="num">' + t.latency + '</b><span class="muted"> ms</span>';
  }
  function pubCell(t) {
    if (!t.remote) return '<span class="muted">—</span>';
    if (t.remote.charAt(0) === '（') return '<span class="muted">' + esc(t.remote) + '</span>';
    return '<span style="display:inline-block;max-width:200px;vertical-align:middle" title="' + esc(t.remote) + '">' + P.addr(t.remote) + '</span>';
  }
  function instCell(t) {
    var i = P.inst(t.iid); if (!i) return '<span class="muted">—</span>';
    return '<div class="ncell"><span class="ncell-ico bg-blue">' + icon('box') + '</span><div style="min-width:0"><b class="ellipsis" style="max-width:140px">' + esc(i.name) + '</b><span class="sub">' + P.instPill(i) + '</span></div></div>';
  }
  function nodeCell(t) {
    var i = P.inst(t.iid); if (!i) return '<span class="muted">—</span>';
    var n = P.node(i.nid); if (!n) return '<span class="muted">—</span>';
    return '<b style="font-weight:600;white-space:nowrap" title="' + esc(n.host) + '">' + esc(n.name) + '</b>';
  }
  function statusCell(t) {
    var p = P.tunPill(t);
    return t.err ? '<span title="' + esc(t.err) + '" style="cursor:help">' + p + '</span>' : p;
  }

  /* ---------- 复制 / 探测 ---------- */
  function copyText(text) { P.copyText(text); }
  function probeTunnel(t) {
    var i = P.inst(t.iid), n = i ? P.node(i.nid) : null;
    var pubAddr = t.remote && t.remote.charAt(0) !== '（' ? t.remote : '—';
    var steps = [
      { label: '本地服务 ' + esc(t.local), meta: t.lopen === true ? 'ok · 2 ms' : t.lopen === false ? 'connection refused' : '不适用' },
      { label: '服务端节点 ' + (n ? esc(n.name) : '—'), meta: n ? (n.status === 'reachable' ? n.latency + ' ms · TLS' : 'i/o timeout') : '—' },
      { label: '公网入口 ' + esc(pubAddr), meta: t.popen === true ? 'ok' : t.popen === false ? '不可达' : '未纳入探测' }
    ];
    var failAt = t.lopen === false ? 0 : (n && n.status !== 'reachable') ? 1 : (t.popen === false ? 2 : null);
    P.simulate(steps, {
      title: '立即探测 · ' + esc(t.name),
      failAt: failAt,
      failText: failAt === 0 ? '本地端口当前没有进程监听；隧道本身可能仍在线。' : failAt === 1 ? '节点 TCP 探测连续超时，实例无法登录。' : '公网入口不可达：' + esc(t.err || '连接超时'),
      doneText: '探测完成：本地服务、服务端节点与公网入口均可达' + (t.latency != null && t.latency >= 0 ? '（公网延迟 ' + t.latency + ' ms）' : ''),
      onDone: function (failed) { if (!failed) P.toast('success', '探测完成', esc(t.name) + ' · 链路各段均正常'); }
    });
  }

  /* ---------- 详情抽屉 ---------- */
  function remoteVal(t) {
    if (t.domains && t.domains.length) return t.domains.map(function (d) { return '<span class="mono">' + esc(d) + '</span>'; }).join(' ');
    if (t.rport) return '远端端口 <span class="mono">' + t.rport + '</span>';
    return '<span class="muted">' + esc(t.remote || '—') + '</span>';
  }
  function lvName(l) { return l === 'I' ? 'INFO' : l === 'W' ? 'WARN' : l === 'E' ? 'ERROR' : l; }
  function openTunnel(t) {
    var i = P.inst(t.iid), n = i ? P.node(i.nid) : null, c = i ? P.config(i.cfgId) : null;
    var clsLocal = t.lopen === true ? 'ok' : t.lopen === false ? 'warn' : '';
    var clsInst = !i ? '' : (i.state === 'RUNNING' || i.state === 'STARTING') ? 'ok' : i.state === 'RECONNECTING' ? 'warn' : i.state === 'STOPPED' ? '' : 'err';
    var clsNode = n ? (n.status === 'reachable' ? 'ok' : 'err') : '';
    var clsPub = t.popen === true ? 'ok' : t.popen === false ? 'err' : '';
    var pubAddr = t.remote && t.remote.charAt(0) !== '（' ? t.remote : '（由 visitor 接入）';

    var linkPath = '<div class="link-path">' +
      '<div class="lp-node ' + clsLocal + '"><small>本地服务</small><b title="' + esc(t.local) + '">' + esc(t.local) + '</b></div><span class="lp-link ' + clsLocal + '">→</span>' +
      '<div class="lp-node ' + clsInst + '"><small>frpc 实例</small><b>' + (i ? esc(i.name) : '—') + '</b></div><span class="lp-link ' + clsInst + '">→</span>' +
      '<div class="lp-node ' + clsNode + '"><small>frps 节点</small><b title="' + (n ? esc(n.host) : '') + '">' + (n ? esc(n.host) : '—') + '</b></div><span class="lp-link ' + clsNode + '">→</span>' +
      '<div class="lp-node ' + clsPub + '"><small>公网入口</small><b title="' + esc(pubAddr) + '">' + esc(pubAddr) + '</b></div></div>';

    var kv = P.kv([
      ['全名', '<span class="mono">' + esc(t.full) + '</span>'],
      ['类型', P.typeBadge(t.type, t.kind)],
      ['本地地址', P.addr(t.local)],
      ['远程端口 / 域名', remoteVal(t)],
      ['plugin', t.plugin ? '<span class="mono">' + esc(t.plugin) + '</span>' : '<span class="muted">—</span>'],
      ['运行模式', i ? P.modeTag(i) : '<span class="muted">—</span>'],
      ['所属配置', c ? '<a class="link" data-cfg-go="/configs/' + c.id + '">' + esc(c.name) + ' · v' + c.version + '</a>' : '<span class="muted">—</span>'],
      ['启用状态', t.enabled ? '<span class="tag tag-green">已启用</span>' : '<span class="tag">已停用</span>']
    ]);

    var probeChecks = [
      { level: t.lopen === true ? 'pass' : t.lopen === false ? 'fail' : 'info', title: '本地服务 · ' + esc(t.local),
        msg: t.lopen === true ? 'TCP 握手正常（本地探测 2 ms）' : t.lopen === false ? 'connection refused：本地端口当前没有进程监听' : 'visitor 隧道不探测本地服务' },
      { level: n ? (n.status === 'reachable' ? 'pass' : 'fail') : 'info', title: '服务端节点 · ' + (n ? esc(n.name) : '—'),
        msg: n ? (n.status === 'reachable' ? 'TLS 握手正常 · 延迟 ' + n.latency + ' ms' : 'TCP 探测连续超时（' + esc(n.host) + ':' + n.port + '）') : '未关联节点' },
      { level: t.popen === true ? 'pass' : t.popen === false ? 'fail' : 'info', title: '公网入口 · ' + esc(pubAddr),
        msg: t.popen === true ? ('入口可达' + (t.latency != null && t.latency >= 0 ? ' · 延迟 ' + t.latency + ' ms' : '')) : t.popen === false ? (t.err ? esc(t.err) : '从公网连接失败') : '隧道未在线或由 visitor 接入，未纳入探测' }
    ];

    var diag = '';
    if (t.status === 'START_ERROR' || t.status === 'CHECK_FAILED') {
      diag = P.notice(t.status === 'START_ERROR' ? 'danger' : 'warn', '诊断',
        '<span class="mono">' + esc(t.err || '') + '</span><div class="muted" style="margin-top:4px">隧道名是原样保留的，请到服务商面板核对登记的名称。</div>');
    }

    var logs = i ? (P.logsOf(i.id) || []) : [];
    var named = logs.filter(function (l) { return String(l[2]).indexOf('[' + t.name + ']') >= 0; });
    var use = (named.length ? named : logs).slice(-6);
    var cons = use.length
      ? P.console(use.map(function (l) { return [l[0], lvName(l[1]), esc(l[2])]; }),
          '实例 ' + (i ? esc(i.name) : '') + ' · frpc 日志 · 最近 ' + use.length + ' 行' + (named.length ? '（按隧道名过滤）' : ''))
      : '<div class="muted" style="font-size:12.5px">该实例暂无日志数据。</div>';

    function sec(label, html) {
      return '<div style="margin-top:18px"><div class="muted" style="font-size:12px;font-weight:700;letter-spacing:.3px;margin-bottom:8px">' + label + '</div>' + html + '</div>';
    }
    var body = '<div><div class="muted" style="font-size:12px;font-weight:700;letter-spacing:.3px;margin-bottom:8px">链路状态</div>' + linkPath + '</div>' +
      sec('字段', kv) + sec('最近探测', P.checks(probeChecks)) +
      (diag ? '<div style="margin-top:18px">' + diag + '</div>' : '') + sec('相关日志', cons);

    P.drawer({
      width: 'w-lg',
      title: '隧道 · ' + esc(t.name) + ' ' + P.tunPill(t),
      sub: '<span class="mono">' + esc(t.full) + '</span> · 名称来自配置文件，逐字符未改',
      body: body,
      foot: '<button class="btn" data-td="probe">' + icon('signal') + '立即探测</button><button class="btn btn-soft" data-td="inst">' + icon('box') + '查看实例</button>',
      onOpen: function (dw) {
        $$('[data-go]', dw).forEach(function (g) { g.onclick = function (ev) { ev.stopPropagation(); P.closeDrawer(); P.go(g.getAttribute('data-go')); }; });
        $$('[data-cfg-go]', dw).forEach(function (g) { g.onclick = function (ev) { ev.stopPropagation(); P.closeDrawer(); P.go(g.getAttribute('data-cfg-go')); }; });
        var pb = $('[data-td="probe"]', dw); if (pb) pb.onclick = function () { probeTunnel(t); };
        var ib = $('[data-td="inst"]', dw); if (ib && i) ib.onclick = function () { P.closeDrawer(); P.go('/instances/' + i.id); };
      }
    });
  }

  /* ---------- 路由 ---------- */
  P.route('/tunnels', {
    title: '隧道', menuKey: 'tunnels',
    render: function (el, params, query) {
      P.listPage(el, {
        title: '隧道',
        desc: '跨实例查看每一条隧道：对外地址是什么、现在通不通。隧道名称均来自配置文件，逐字符未改。',
        actions: '<button class="btn" id="tunRefresh">' + icon('refresh') + '刷新</button><button class="btn btn-primary" data-go="/import">' + icon('upload') + '导入配置</button>',
        tabs: [
          { key: 'ALL', label: '全部' },
          { key: 'online', label: '在线' },
          { key: 'bad', label: '异常', cls: 'danger' },
          { key: 'other', label: '未知或已停用' }
        ],
        pageSize: 10,
        toolbar: tunToolbar,
        rows: function () { return D.tunnels; },
        filter: tunFilter,
        rowCls: function (t) { return t.status === 'START_ERROR' ? 'hl-red' : t.status === 'CHECK_FAILED' ? 'hl-amber' : ''; },
        columns: function () {
          return [
            { title: '隧道', render: function (t) { return '<div class="ncell"><div style="min-width:0"><b class="mono">' + esc(t.name) + '</b><span class="sub muted ellipsis" style="display:block;max-width:200px">' + esc(t.full) + '</span></div></div>'; } },
            { title: '类型', width: '96px', render: function (t) { return P.typeBadge(t.type, t.kind); } },
            { title: '所属实例', pri: 'lg', render: instCell },
            { title: '节点', pri: 'lg', render: nodeCell },
            { title: '本地地址', pri: 'md', render: function (t) { return P.addr(t.local); } },
            { title: '公网地址', render: pubCell },
            { title: '状态', width: '116px', render: statusCell },
            { title: '延迟', pri: 'xl', cls: 'r', render: latCell },
            { title: '今日流量', pri: 'xl', render: trafficCell },
            { title: '', width: '176px', render: function () { return P.rowActions([{ act: 'copy', icon: 'copy', text: '复制地址', tip: '复制公网地址' }, { act: 'probe', icon: 'signal', text: '', tip: '立即探测' }, { act: 'detail', icon: 'external', text: '', tip: '详情' }]); } }
          ];
        },
        onRow: function (t) { openTunnel(t); },
        acts: {
          copy: function (t) { copyText(t.remote && t.remote.charAt(0) !== '（' ? t.remote : t.local); },
          probe: function (t) { probeTunnel(t); },
          detail: function (t) { openTunnel(t); }
        },
        empty: '没有符合条件的隧道',
        bind: function (pageEl, st, paint) {
          var rb = $('#tunRefresh', pageEl);
          if (rb) rb.onclick = function () { paint(true); P.toast('success', '已刷新', '隧道状态与探测结果已更新（演示数据）'); };
          // 下拉筛选：委托到页面根节点，重绘后依然有效
          if (!pageEl._tunBound) {
            pageEl._tunBound = true;
            pageEl.addEventListener('change', function (e) { if (pageEl._tunChange) pageEl._tunChange(e); });
          }
          pageEl._tunChange = function (e) {
            var f = e.target.getAttribute && e.target.getAttribute('data-f');
            if (!f) return;
            st[f] = e.target.value; st.page = 1; paint(true);
          };
        }
      });
      if (query && query.t) { var t0 = P.tunnel(query.t); if (t0) openTunnel(t0); }
    }
  });
})(window.P);
