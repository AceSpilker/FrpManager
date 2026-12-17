/* ============================================================
   视图：配置文件库（/configs 列表 + /configs/:id 详情）
   列表：状态页签 / 关键字与格式筛选 / 局部滚动表格 / 比较抽屉
   详情：原始文件 / 派生配置 / 差异对比 / 版本历史 四页签 + 右侧元信息栏
   ============================================================ */
window.P = window.P || {};
(function (P) {
  'use strict';
  var D = P.DATA, icon = P.icon, $ = P.$, $$ = P.$$;
  function esc(s) { return P.esc(s); }
  var MASK = '••••••a9f3';
  var SRC = { upload: '上传文件', paste: '粘贴内容', url: 'URL 下载' };

  function opts(list, cur, allLabel) {
    var out = '<option value="">' + allLabel + '</option>';
    list.forEach(function (o) { out += '<option value="' + o[0] + '"' + (String(cur || '') === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; });
    return out;
  }
  function copyText(text) { P.copyText(text); }

  /* ================= 列表页 /configs ================= */

  function cfgFilter(c, st) {
    var tab = st.tab || 'ALL';
    if (tab !== 'ALL' && c.status !== tab) return false;
    if (st.fmt && c.format !== st.fmt) return false;
    var q = String(st.q || '').toLowerCase();
    if (q) {
      var i = c.iid ? P.inst(c.iid) : null;
      var hay = (c.name + ' ' + c.sha + ' ' + c.by + ' ' + (i ? i.name : '')).toLowerCase();
      if (hay.indexOf(q) < 0) return false;
    }
    return true;
  }
  function cfgToolbar(st) {
    var n = D.configs.filter(function (c) { return cfgFilter(c, st); }).length;
    return P.searchInput('搜索文件名、短码、导入人…') +
      '<select class="fselect" data-f="fmt" style="width:140px;height:34px">' +
      opts([['toml', 'TOML'], ['ini', 'INI'], ['yaml', 'YAML'], ['json', 'JSON']], st.fmt, '全部格式') + '</select>' +
      '<span class="spacer"></span><span class="tag tag-mono">' + n + ' 份</span>';
  }
  function icoCls(c) { return c.status === 'invalid' ? 'bg-red' : c.status === 'archived' ? 'bg-gray' : c.status === 'draft' ? 'bg-violet' : 'bg-blue'; }

  function importNewVersion(c) {
    P.simulate([
      { label: '读取上传内容', meta: 'frpc-next.toml · 1.0 KB' },
      { label: '语法解析与预检', meta: '通过 · 隧道名原样保留' },
      { label: '保存为新版本', meta: 'v' + (c.version + 1) + ' · sha256 6d5c4b3a…' }
    ], {
      title: '导入新版本', sub: esc(c.name) + ' · 当前 v' + c.version,
      doneText: '已保存 v' + (c.version + 1) + '，应用前不会影响正在运行的实例',
      onDone: function (failed) {
        if (!failed) { P.toast('success', '新版本已导入', esc(c.name) + ' → v' + (c.version + 1)); if (P.currentList) P.currentList.refresh(); }
      }
    });
  }

  /* 比较抽屉：当前版本 vs 上一版本（虚构差异，按各版本的变更说明编写） */
  function diffLines(c) {
    if (c.id === 1) return [
      { text: '# v3 vs v2 —— 新增 ha 隧道；nas-web 更换域名', kind: 'hd' },
      { text: '# [[proxies]] · nas-web', kind: 'hd' },
      { text: 'customDomains = ["nas-old.example.com"]', kind: 'del' },
      { text: 'customDomains = ["nas.example.com"]', kind: 'add' },
      { text: '', kind: 'ctx' },
      { text: '# [[proxies]] · ha（新增）', kind: 'hd' },
      { text: 'name = "ha"', kind: 'add' },
      { text: 'type = "https"', kind: 'add' },
      { text: 'localIP = "127.0.0.1"', kind: 'add' },
      { text: 'localPort = 8123', kind: 'add' },
      { text: 'customDomains = ["ha.example.com"]', kind: 'add' }
    ];
    if (c.id === 3) return [
      { text: '# v2 vs v1 —— 新增 cam-hls 隧道', kind: 'hd' },
      { text: '# [[proxies]] · cam-hls（新增）', kind: 'hd' },
      { text: 'name = "cam-hls"', kind: 'add' },
      { text: 'type = "http"', kind: 'add' },
      { text: 'localIP = "127.0.0.1"', kind: 'add' },
      { text: 'localPort = 8080', kind: 'add' },
      { text: 'customDomains = ["cam.example.com"]', kind: 'add' }
    ];
    if (c.id === 4) return [
      { text: '# v2 vs v1 —— token 更新（服务商重置）', kind: 'hd' },
      { text: '[auth]', kind: 'hd' },
      { text: 'token = "' + MASK + '"', kind: 'del' },
      { text: 'token = "••••••7c21"', kind: 'add' }
    ];
    if (c.id === 7) return [
      { text: '# v4 vs v3 —— 停用 pi-web', kind: 'hd' },
      { text: '# [[proxies]] · pi-web', kind: 'hd' },
      { text: 'name = "pi-web"', kind: 'del' },
      { text: 'type = "http"', kind: 'del' },
      { text: 'localPort = 80', kind: 'del' },
      { text: 'customDomains = ["pi.example.com"]', kind: 'del' },
      { text: '', kind: 'ctx' },
      { text: '# 停用改为注释保留，隧道名不变', kind: 'ctx' }
    ];
    if (c.id === 9) return [
      { text: '# v2 vs v1 —— 新增 nas-visitor', kind: 'hd' },
      { text: '"visitors": [', kind: 'hd' },
      { text: '  { "name": "nas-visitor", "type": "stcp",', kind: 'add' },
      { text: '    "serverName": "lin.backup-sync", "bindPort": 9527 }', kind: 'add' },
      { text: ']', kind: 'add' }
    ];
    if (c.id === 10) return [
      { text: '# v2 vs v1 —— 归档：无字段变更，仅状态标注', kind: 'hd' },
      { text: '# gateway v1（在用）', kind: 'del' },
      { text: '# gateway v2（已归档）', kind: 'add' }
    ];
    return null;
  }
  function openCompare(c) {
    var lines = diffLines(c);
    var body;
    if (!lines) {
      body = '<div class="empty">' + icon('git-branch') + '<b>暂无可比较的版本</b><div>' + esc(c.name) + ' 只有 v1，导入新版本后即可在两个版本之间比较。</div></div>';
    } else {
      var nadd = lines.filter(function (l) { return l.kind === 'add'; }).length;
      var ndel = lines.filter(function (l) { return l.kind === 'del'; }).length;
      body = '<div class="chips" style="margin-bottom:10px"><span class="tag tag-green">+ ' + nadd + ' 行</span><span class="tag tag-red">- ' + ndel + ' 行</span>' +
        '<span class="tag tag-mono">v' + c.version + '（当前）↔ v' + (c.version - 1) + '</span></div>' +
        P.codeBlock(displayLines(lines), { title: esc(c.name), tags: '<span class="tag tag-mono">' + c.format.toUpperCase() + '</span>' });
    }
    P.drawer({
      width: 'w-lg', title: '比较 · ' + esc(c.name), sub: '原件快照按版本保存，比较不会修改任何文件', body: body,
      onOpen: function (dw) {
        $$('[data-reveal]', dw).forEach(function (a2) {
          a2.onclick = function () { P.toast('info', '已记录审计：显示明文', 'frp:config:reveal · auth.token · 已写入审计日志'); };
        });
      }
    });
  }

  P.route('/configs', {
    title: '配置文件', menuKey: 'configs',
    render: function (el) {
      P.listPage(el, {
        title: '配置文件',
        desc: '每份配置的原件、版本与校验结果。原件只读，永不修改。',
        actions: '<button class="btn" id="cfgExportAll">' + icon('download') + '导出全部</button><button class="btn btn-primary" data-go="/import">' + icon('upload') + '导入配置</button>',
        tabs: [
          { key: 'ALL', label: '全部' },
          { key: 'active', label: '使用中' },
          { key: 'draft', label: '草稿' },
          { key: 'archived', label: '已归档' },
          { key: 'invalid', label: '校验失败', cls: 'danger' }
        ],
        pageSize: 10,
        toolbar: cfgToolbar,
        rows: function () { return D.configs; },
        filter: cfgFilter,
        rowCls: function (c) { return c.status === 'invalid' ? 'hl-red' : ''; },
        columns: function () {
          return [
            { title: '名称', render: function (c) { return '<div class="ncell"><span class="ncell-ico ' + icoCls(c) + '">' + icon('file-code') + '</span><div style="min-width:0"><b class="mono">' + esc(c.name) + '</b><span class="sub muted mono" style="font-size:11px">sha256 ' + esc(String(c.sha).slice(0, 8)) + '… · ' + esc(c.size) + '</span></div></div>'; } },
            { title: '格式', width: '82px', render: function (c) { return '<span class="tag tag-mono">' + c.format.toUpperCase() + '</span>'; } },
            { title: '版本', width: '126px', render: function (c) { return '<b class="num">v' + c.version + '</b><span class="sub muted" style="display:block">' + esc(c.updated) + '</span>'; } },
            { title: '隧道数', width: '72px', cls: 'r', render: function (c) { return '<b class="num">' + c.tunnels + '</b>'; } },
            { title: '关联实例', pri: 'lg', render: function (c) { var i = c.iid ? P.inst(c.iid) : null; return i ? '<b style="white-space:nowrap">' + esc(i.name) + '</b>' : '<span class="muted">—</span>'; } },
            { title: '节点', pri: 'lg', render: function (c) { var n2 = c.nid ? P.node(c.nid) : null; return n2 ? '<span style="white-space:nowrap">' + esc(n2.name) + '</span>' : '<span class="muted">—</span>'; } },
            { title: '状态', width: '168px', render: function (c) { return P.pill(P.M.CFG, c.status) + (c.drift ? ' <span class="tag tag-amber" title="原件与版本记录的哈希不一致">原件变动</span>' : ''); } },
            { title: '导入人', pri: 'md', render: function (c) { return esc(c.by); } },
            { title: '', width: '216px', render: function () { return P.rowActions([{ act: 'view', icon: 'eye', text: '查看' }, { act: 'newver', icon: 'upload', text: '导入新版本' }, { act: 'cmp', icon: 'git-branch', text: '', tip: '比较版本' }, { act: 'export', icon: 'download', text: '', tip: '导出原件' }]); } }
          ];
        },
        onRow: function (c) { P.go('/configs/' + c.id); },
        acts: {
          view: function (c) { P.go('/configs/' + c.id); },
          newver: function (c) { importNewVersion(c); },
          cmp: function (c) { openCompare(c); },
          'export': function (c) { P.toast('success', '已导出', esc(c.name) + ' · v' + c.version + ' · ' + esc(c.size)); }
        },
        empty: '没有符合条件的配置文件',
        bind: function (pageEl, st, paint) {
          var ea = $('#cfgExportAll', pageEl);
          if (ea) ea.onclick = function () { P.toast('success', '已导出全部配置', D.configs.length + ' 份原件 + 版本历史 → frp-configs-20261216.zip'); };
          // 格式筛选：委托到页面根节点，重绘后依然有效
          if (!pageEl._cfgListBound) {
            pageEl._cfgListBound = true;
            pageEl.addEventListener('change', function (e) { if (pageEl._cfgListChange) pageEl._cfgListChange(e); });
          }
          pageEl._cfgListChange = function (e) {
            var f = e.target.getAttribute && e.target.getAttribute('data-f');
            if (!f) return;
            st[f] = e.target.value; st.page = 1; paint(true);
          };
        }
      });
    }
  });

  /* ================= 详情页 /configs/:id ================= */

  /* 配置原文生成：按格式与关联实例 / 节点 / 隧道拼出可信内容（纯文本，脱敏占位） */
  function ctxOf(c) {
    var i = c.iid ? P.inst(c.iid) : null;
    var n = c.nid ? P.node(c.nid) : null;
    var ts = i ? P.tunnelsOf(i.id) : [];
    var user = 'lin';
    for (var k = 0; k < ts.length; k++) { if (ts[k].kind !== 'visitor') { user = String(ts[k].full).split('.')[0]; break; } }
    return { i: i, n: n, ts: ts, user: user };
  }
  var REVEAL = '<span class="mask">' + MASK + '</span> <a class="link" data-reveal="1" style="font-size:11px">显示</a>';
  function maskToken() { return REVEAL; }
  function displayLines(lines) {
    return lines.map(function (l) {
      var o = typeof l === 'string' ? { text: l } : { text: l.text, kind: l.kind, no: l.no };
      var tx = String(o.text);
      if (tx.indexOf('"' + MASK + '"') >= 0) tx = tx.replace('"' + MASK + '"', REVEAL);
      else if (tx.indexOf(MASK) >= 0) tx = tx.replace(MASK, REVEAL);
      o.text = tx;
      return o;
    });
  }
  function tomlLines(c) {
    var cx = ctxOf(c);
    var L = [
      { text: '# ' + esc(c.name), kind: 'ctx' },
      { text: '# 原件 v' + c.version + ' · ' + (cx.n ? esc(cx.n.name) + '（' + esc(cx.n.provider) + '）' : '未关联节点') + ' · 导入人 ' + esc(c.by), kind: 'ctx' },
      { text: '' },
      { text: 'serverAddr = "' + esc(cx.n ? cx.n.host : 'unknown.example.com') + '"' },
      { text: 'serverPort = ' + (cx.n ? cx.n.port : 7000) },
      { text: 'user = "' + esc(cx.user) + '"' },
      { text: '' },
      { text: '[auth]', kind: 'hd' },
      { text: 'token = "' + MASK + '"' },
      { text: '' },
      { text: '[transport]', kind: 'hd' },
      { text: 'tls.enable = true' },
      { text: '' }
    ];
    var proxies = cx.ts.filter(function (t) { return t.kind !== 'visitor'; });
    proxies.slice(0, 2).forEach(function (t) {
      L.push({ text: '[[proxies]]', kind: 'hd' });
      L.push({ text: 'name = "' + esc(t.name) + '"' });
      L.push({ text: 'type = "' + esc(t.type) + '"' });
      L.push({ text: 'localIP = "127.0.0.1"' });
      L.push({ text: 'localPort = ' + String(t.local).split(':')[1] });
      if (t.type === 'tcp') L.push({ text: 'remotePort = ' + (t.rport || 0) });
      if (t.domains && t.domains.length) L.push({ text: 'customDomains = ["' + t.domains.map(esc).join('", "') + '"]' });
      if (t.type === 'stcp' || t.type === 'xtcp') L.push({ text: 'secretKey = "' + MASK + '"' });
      L.push({ text: '' });
    });
    if (proxies.length > 2) L.push({ text: '# … 其余 ' + (proxies.length - 2) + ' 条隧道省略（完整内容以原件文件为准）', kind: 'ctx' });
    var vis = cx.ts.filter(function (t) { return t.kind === 'visitor'; });
    if (vis.length) {
      L.push({ text: '[[visitors]]', kind: 'hd' });
      L.push({ text: 'name = "' + esc(vis[0].name) + '"' });
      L.push({ text: 'type = "stcp"' });
      L.push({ text: 'serverName = "' + esc(String(vis[0].local).replace('→ ', '')) + '"' });
      L.push({ text: 'bindPort = ' + String(vis[0].remote).split(':').pop() });
    }
    return L;
  }
  function iniLines(c) {
    var cx = ctxOf(c);
    var L = [
      { text: '# ' + esc(c.name), kind: 'ctx' },
      { text: '# 原件 v' + c.version + ' · 服务商面板导出 · 导入人 ' + esc(c.by), kind: 'ctx' },
      { text: '' },
      { text: '[common]', kind: 'hd' },
      { text: 'server_addr = ' + esc(cx.n ? cx.n.host : 'unknown.example.com') },
      { text: 'server_port = ' + (cx.n ? cx.n.port : 443) },
      { text: 'user = ' + esc(cx.user) },
      { text: 'token = ' + MASK },
      { text: 'tls_enable = true' },
      { text: '' }
    ];
    var proxies = cx.ts.filter(function (t) { return t.kind !== 'visitor'; });
    proxies.slice(0, 2).forEach(function (t) {
      L.push({ text: '[' + esc(t.name) + ']', kind: 'hd' });
      L.push({ text: 'type = ' + esc(t.type) });
      L.push({ text: 'local_ip = 127.0.0.1' });
      L.push({ text: 'local_port = ' + String(t.local).split(':')[1] });
      if (t.type === 'tcp') L.push({ text: 'remote_port = ' + (t.rport || 0) });
      if (t.domains && t.domains.length) L.push({ text: 'custom_domains = ' + t.domains.map(esc).join(',') });
      L.push({ text: '' });
    });
    if (proxies.length > 2) L.push({ text: '# … 其余隧道省略', kind: 'ctx' });
    return L;
  }
  function yamlLines(c) {
    var cx = ctxOf(c);
    var L = [
      { text: '# ' + esc(c.name) + ' · 原件 v' + c.version, kind: 'ctx' },
      { text: 'serverAddr: ' + esc(cx.n ? cx.n.host : 'unknown.example.com') },
      { text: 'serverPort: ' + (cx.n ? cx.n.port : 7000) },
      { text: 'user: ' + esc(cx.user) },
      { text: '' },
      { text: 'auth:', kind: 'hd' },
      { text: '  token: ' + MASK },
      { text: '' },
      { text: 'transport:', kind: 'hd' },
      { text: '  tls: true' },
      { text: '' },
      { text: 'proxies:', kind: 'hd' }
    ];
    cx.ts.filter(function (t) { return t.kind !== 'visitor'; }).slice(0, 2).forEach(function (t) {
      L.push({ text: '  - name: ' + esc(t.name) });
      L.push({ text: '    type: ' + esc(t.type) });
      L.push({ text: '    localIP: 127.0.0.1' });
      L.push({ text: '    localPort: ' + String(t.local).split(':')[1] });
      if (t.type === 'tcp') L.push({ text: '    remotePort: ' + (t.rport || 0) });
      if (t.domains && t.domains.length) { L.push({ text: '    customDomains:' }); t.domains.forEach(function (d) { L.push({ text: '      - ' + esc(d) }); }); }
      L.push({ text: '' });
    });
    return L;
  }
  function jsonLines(c) {
    // JSON 用 JSON.stringify 输出：引号由序列化器处理，值为演示数据（无 < > & 字符），无需再转义
    var cx = ctxOf(c);
    var obj = {
      serverAddr: cx.n ? cx.n.host : 'unknown.example.com',
      serverPort: cx.n ? cx.n.port : 7000,
      user: cx.user,
      auth: { token: MASK },
      transport: { tls: { enable: true } },
      proxies: []
    };
    cx.ts.filter(function (t) { return t.kind !== 'visitor'; }).slice(0, 2).forEach(function (t) {
      var p = { name: t.name, type: t.type, localIP: '127.0.0.1', localPort: Number(String(t.local).split(':')[1] || 0) };
      if (t.type === 'tcp') p.remotePort = t.rport || 0;
      if (t.domains && t.domains.length) p.customDomains = t.domains;
      obj.proxies.push(p);
    });
    var vis = cx.ts.filter(function (t) { return t.kind === 'visitor'; });
    if (vis.length) obj.visitors = [{ name: vis[0].name, type: 'stcp', serverName: String(vis[0].local).replace('→ ', ''), bindPort: Number(String(vis[0].remote).split(':').pop() || 0) }];
    var str = JSON.stringify(obj, null, 2);
    return str.split('\n').map(function (line) {
      if (line.indexOf('"' + MASK + '"') >= 0) return { text: line.replace('"' + MASK + '"', MASK) };
      if (/"(auth|transport|proxies|visitors)":/.test(line)) return { text: line, kind: 'hd' };
      return { text: line };
    });
  }
  function codeLines(c) {
    if (c.format === 'ini') return iniLines(c);
    if (c.format === 'yaml') return yamlLines(c);
    if (c.format === 'json') return jsonLines(c);
    return tomlLines(c);
  }

  /* 派生配置叠加项（增强模式）：[webServer] 与 [log] 两组本地键 */
  function deriveAdds() {
    return [
      { text: '', kind: 'add' },
      { text: '[webServer]', kind: 'add' },
      { text: 'addr = "127.0.0.1"', kind: 'add' },
      { text: 'port = 7410', kind: 'add' },
      { text: 'user = "fm_e91c"', kind: 'add' },
      { text: 'password = "••••••••"', kind: 'add' },
      { text: '', kind: 'add' },
      { text: '[log]', kind: 'add' },
      { text: 'to = "console"', kind: 'add' },
      { text: 'level = "info"', kind: 'add' }
    ];
  }
  function derivedAll(c) {
    var base = tomlLines(c), adds = deriveAdds(), idx = -1;
    for (var k = 0; k < base.length; k++) { if (base[k].text === '[[proxies]]') { idx = k; break; } }
    var cut = idx < 0 ? base.length : idx;
    return base.slice(0, cut).concat(adds).concat(base.slice(cut));
  }

  P.route('/configs/:id', {
    title: function (p) { var c = P.config(p.id); return c ? c.name : '配置详情'; },
    menuKey: 'configs',
    render: function (el, params) {
      var c = P.config(params.id);
      if (!c) {
        el.innerHTML = P.frame('', P.empty('配置不存在', '没有找到编号 ' + esc(params.id) + ' 的配置文件。', 'file-code', '<button class="btn btn-soft" data-go="/configs">返回配置文件库</button>'), 'lay-1');
        return;
      }
      var i = c.iid ? P.inst(c.iid) : null;
      var n = c.nid ? P.node(c.nid) : null;
      var curTab = 'orig';

      /* ---- 页头 ---- */
      var actions =
        '<button class="btn" id="cfgRescan">' + icon('scan-check') + '重新核对</button>' +
        '<button class="btn" id="cfgExport">' + icon('download') + '导出</button>' +
        '<button class="btn" id="cfgNewVer">' + icon('upload') + '导入新版本</button>' +
        (i ? '<button class="btn btn-primary" id="cfgApply">' + icon('play') + '应用到实例</button>' : '');
      var head = P.pageHead(
        esc(c.name) + ' ' + P.pill(P.M.CFG, c.status),
        c.format.toUpperCase() + ' · ' + esc(c.size) + ' · sha256 <span class="mono">' + esc(c.sha) + '</span> · 来源 ' + (SRC[c.source] || esc(c.source)),
        actions, { back: '/configs', backText: '配置文件库', icon: 'file-code' });

      /* ---- 顶部细条 ---- */
      var strip;
      if (c.drift) strip = P.notice('warn', '检测到原件变动', '每日巡检（' + esc(c.checked || '今日 04:10') + '）发现数据目录里的文件与版本 v' + c.version + ' 记录的哈希不一致。请确认改动来源：把当前文件作为新版本重新导入，或恢复原文件后重新核对。');
      else if (c.status === 'invalid') strip = P.notice('danger', '语法解析失败', '第 14 行缺少引号（字符串未闭合）—— 修复后可重新预检；原件已按原样存档。');
      else if (c.status === 'archived') strip = P.notice('info', '已归档', '不再关联运行实例；原件保留在库中，可随时导出或恢复。');
      else if (i && i.mode === 'enhanced') strip = P.notice('success', '不变量校验通过', '原件与派生配置的服务端投影深度相等 · 全名 ' + P.tunnelsOf(i.id).length + ' 个、顺序一致 · [[proxies]] 段 0 处变更');
      else if (i) strip = P.notice('info', '原生模式运行', '原件直接交给 frpc，一个字节都不动；隧道身份天然不变，状态由日志推断。');
      else strip = P.notice('info', '未关联实例', '该配置当前没有运行实例，仅作为原件保存在库中。');

      /* ---- 页签内容 ---- */
      function toolsHtml() {
        return '<button class="btn btn-xs btn-ghost" data-tool="copy">' + icon('copy') + '复制</button><button class="btn btn-xs btn-ghost" data-tool="download">' + icon('download') + '下载</button>';
      }
      function origBody() {
        return '<div class="chips" style="margin-bottom:10px">' +
          '<span class="tag tag-mono">' + c.format.toUpperCase() + '</span><span class="tag">v' + c.version + ' · 当前</span>' +
          '<span class="muted" style="font-size:12px">' + icon('lock') + ' 敏感值默认打码；显示明文需要 frp:config:reveal 权限并写入审计。</span></div>' +
          P.codeBlock(displayLines(codeLines(c)), {
            title: 'v' + c.version + '/original.' + c.format,
            tags: '<span class="tag tag-mono">' + esc(c.size) + '</span>',
            tools: toolsHtml()
          });
      }
      function nativeEmpty() {
        return P.empty('该实例使用原生模式', '原件直接交给 frpc，没有派生配置。', 'file-code', '<button class="btn btn-soft" data-learn="mode">了解运行模式</button>');
      }
      function derivedBody() {
        if (!i) return P.empty('未关联实例', '没有运行实例就没有派生配置。', 'inbox');
        if (i.mode !== 'enhanced') return nativeEmpty();
        var conv = c.format !== 'toml'
          ? '<div style="margin-bottom:10px">' + P.notice('info', '格式转换', '原件为 ' + c.format.toUpperCase() + '：增强模式下先无损转换为 TOML 文档树再叠加本地键，转换本身也通过不变量校验。') + '</div>'
          : '';
        return conv +
          '<div class="chips" style="margin-bottom:10px"><span class="tag tag-cyan">叠加 ' + deriveAdds().length + ' 行</span><span class="tag tag-green">不变量校验通过</span>' +
          '<span class="muted" style="font-size:12px">差异只会出现在 [webServer] 与 [log] 两组本地键。</span></div>' +
          P.codeBlock(displayLines(derivedAll(c)), {
            title: 'v' + c.version + '/derived.toml',
            tags: '<span class="tag tag-mono">增强模式</span>',
            tools: toolsHtml()
          });
      }
      function diffBody() {
        if (!i) return P.empty('未关联实例', '没有运行实例就没有派生配置，可先应用到某个实例。', 'inbox');
        if (i.mode !== 'enhanced') return P.empty('该实例使用原生模式', '原件直接交给 frpc，没有派生配置，因此没有差异。', 'file-code', '<button class="btn btn-soft" data-learn="mode">了解运行模式</button>');
        return '<div class="chips" style="margin-bottom:10px">' +
          '<span class="tag tag-green">+ ' + deriveAdds().length + ' 行</span><span class="tag tag-red">- 0 行</span><span class="tag tag-mono">[[proxies]] 段 0 处变更</span>' +
          '<span class="muted" style="font-size:12px">' + icon('shield-check') + ' 服务端可见字段逐字符一致，差异只包含本地键。</span></div>' +
          P.codeBlock(displayLines(derivedAll(c)), {
            title: 'v' + c.version + ' · original ↔ derived.toml',
            tags: '<span class="tag tag-cyan">统一对比</span>'
          });
      }
      function histBody() {
        return P.table([
          { title: '版本', width: '110px', render: function (v) { return '<b class="num">v' + v.no + '</b>' + (v.no === c.version ? ' <span class="tag tag-green">当前</span>' : ''); } },
          { title: '时间', width: '150px', render: function (v) { return '<span class="num">' + esc(v.time) + '</span>'; } },
          { title: '导入人', width: '90px', render: function (v) { return esc(v.by); } },
          { title: '变更说明', render: function (v) { return v.note ? esc(v.note) : '<span class="muted">—</span>'; } },
          { title: '', width: '132px', render: function (v) { return v.no === c.version ? '<span class="muted" style="font-size:12px">当前版本</span>' : '<button class="btn btn-xs" data-rb="' + v.no + '">' + icon('rollback') + '回滚到此版本</button>'; } }
        ], c.versions, { empty: '没有版本记录' });
      }
      function tabBody(key) {
        if (key === 'derived') return derivedBody();
        if (key === 'diff') return diffBody();
        if (key === 'hist') return histBody();
        return origBody();
      }

      /* ---- 右栏 ---- */
      function metaCard() {
        return P.card('元信息', P.kv([
          ['格式', '<span class="tag tag-mono">' + c.format.toUpperCase() + '</span>'],
          ['大小', esc(c.size)],
          ['SHA-256', P.addr(c.sha)],
          ['原件核对', c.drift ? '<span class="tag tag-amber">发现变动</span> · ' + esc(c.checked || '今日 04:10') : esc(c.checked || '今日 04:10') + ' · 一致'],
          ['来源', SRC[c.source] || esc(c.source)],
          ['当前版本', '<b class="num">v' + c.version + '</b>'],
          ['更新', esc(c.by) + ' · ' + esc(c.updated)]
        ]), { icon: 'info' });
      }
      function checksForCfg() {
        var ver = (i && i.binId && P.binary(i.binId)) ? P.binary(i.binId).version : '0.72.1';
        if (c.status === 'invalid') return [
          { level: 'fail', title: '语法解析', msg: '解析失败：第 14 行缺少引号（字符串未闭合）' },
          { level: 'fail', title: 'frpc verify', msg: '未执行（解析未通过）' },
          { level: 'info', title: '敏感信息识别', msg: 'auth.token 已识别并打码' }
        ];
        var out = [{ level: 'pass', title: 'frpc verify', msg: 'v' + ver + ' · 退出码 0' }];
        out.push(c.drift ? { level: 'fail', title: '原件核对', msg: 'SHA-256 与版本记录不一致 —— 文件在库外被修改' } : { level: 'pass', title: '原件核对', msg: 'SHA-256 与版本记录一致 · ' + esc(c.checked || '今日 04:10') + ' 巡检' });
        if (i && i.mode === 'enhanced') out.push({ level: 'pass', title: '不变量校验', msg: '原件与派生配置的服务端投影深度相等 · 全名 ' + P.tunnelsOf(i.id).length + ' 个一致' });
        else out.push({ level: 'info', title: '不变量校验', msg: i ? '原生模式：不生成派生配置，无需比对' : '未关联实例，暂不执行' });
        out.push({ level: 'pass', title: '附件完整性', msg: 'includes / 证书路径均在数据目录内' });
        if (c.id === 5) out.push({ level: 'warn', title: '隧道冲突', msg: 'u88213.media 未在服务商面板登记（实例 media-srv 启动被拒中）' });
        if (c.status === 'archived') out.push({ level: 'info', title: '已归档', msg: '原件转入冷存储，保留 90 天' });
        return out;
      }
      function instCard() {
        if (!i) return P.card('关联实例', '<div class="muted" style="font-size:12.5px;line-height:1.7">未关联实例。可将此配置通过导入向导应用到新实例，或导出留档。</div>', { icon: 'box' });
        var ts = P.tunnelsOf(i.id);
        return P.card('关联实例',
          '<div class="ncell" data-go="/instances/' + i.id + '" style="cursor:pointer">' +
            '<span class="ncell-ico bg-blue">' + icon('box') + '</span>' +
            '<div style="min-width:0;flex:1"><b class="ellipsis">' + esc(i.name) + '</b><span class="sub muted">' + (n ? esc(n.name) : '—') + ' · ' + ts.length + ' 条隧道</span></div>' +
            '<span class="link" style="font-size:12px">查看' + icon('chevron-right') + '</span></div>' +
          '<div style="display:flex;gap:6px;margin-top:12px">' + P.instPill(i) + P.modeTag(i) + '</div>',
          { icon: 'box' });
      }

      /* ---- 组装 ---- */
      var tabs = P.tabsHtml([['orig', '原始文件'], ['derived', '派生配置'], ['diff', '差异对比'], ['hist', '版本历史', c.versions.length]], curTab);
      var left = '<div style="display:grid;grid-template-rows:auto minmax(0,1fr);gap:14px;min-height:0">' + strip +
        P.tabsCard(tabs, tabBody(curTab), {}) + '</div>';
      var right = '<div class="col">' + metaCard() + checksForCfgCard() + instCard() + '</div>';
      function checksForCfgCard() { return P.card('校验结果', P.checks(checksForCfg()), { icon: 'list-checks' }); }
      el.innerHTML = P.frame(head, left + right, 'lay-31');

      /* ---- 交互绑定 ---- */
      function bindTab(root) {
        $$('[data-reveal]', root).forEach(function (a2) {
          if (a2._bound) return; a2._bound = 1;
          a2.onclick = function (e2) { e2.stopPropagation(); P.toast('info', '已记录审计：显示明文', 'frp:config:reveal · auth.token · 已写入审计日志'); };
        });
        $$('[data-tool="copy"]', root).forEach(function (b2) {
          if (b2._bound) return; b2._bound = 1;
          b2.onclick = function () {
            var txt = codeLines(c).map(function (l) { return typeof l === 'string' ? l : l.text; }).join('\n');
            P.copyText(txt);
            P.toast('success', '已复制原件内容', 'v' + c.version + '/original.' + c.format + '（token 保持打码）');
          };
        });
        $$('[data-tool="download"]', root).forEach(function (b2) {
          if (b2._bound) return; b2._bound = 1;
          b2.onclick = function () { P.toast('success', '已下载', 'v' + c.version + '/original.' + c.format + '（脱敏版）'); };
        });
        $$('[data-learn]', root).forEach(function (b2) {
          if (b2._bound) return; b2._bound = 1;
          b2.onclick = function () { P.toast('info', '运行模式', '原生：原件原样交给 frpc；增强：只叠加 webServer / log 本地键生成派生配置，三道校验保证隧道身份不变。'); };
        });
        $$('[data-rb]', root).forEach(function (b2) {
          if (b2._bound) return; b2._bound = 1;
          b2.onclick = function () {
            var no = Number(b2.getAttribute('data-rb'));
            P.confirm({
              title: '回滚到 v' + no, okText: '回滚',
              text: '将把 <b>v' + no + '</b> 的原件写回' + (i ? '实例 <b>' + esc(i.name) + '</b>' : '运行目录') + '并重启生效。隧道名保持逐字符不变。',
              onOk: function () {
                P.simulate([
                  { label: '读取 v' + no + ' 原件', meta: 'sha256 ' + String(c.sha).slice(0, 8) + '…' },
                  { label: '写回运行目录', meta: 'original.' + c.format },
                  { label: '重启实例', meta: 'strategy restart' }
                ], { title: '正在回滚', doneText: '已回滚到 v' + no, onDone: function (f2) { if (!f2) P.toast('success', '回滚完成', '当前版本 → v' + no); } });
              }
            });
          };
        });
        $$('[data-copy]', root).forEach(function (b2) {
          if (b2._bound) return; b2._bound = 1;
          b2.onclick = function (e2) { e2.stopPropagation(); copyText(b2.getAttribute('data-copy')); };
        });
      }
      $$('.tab', el).forEach(function (t) {
        t.onclick = function () {
          curTab = t.getAttribute('data-tab');
          $$('.tab', el).forEach(function (x) { x.classList.toggle('active', x === t); });
          var sc = $('.tab-scroll', el);
          if (sc) { sc.innerHTML = tabBody(curTab); sc.scrollTop = 0; bindTab(sc); }
        };
      });
      bindTab(el);

      var ex = $('#cfgExport', el);
      if (ex) ex.onclick = function () { P.toast('success', '已导出', esc(c.name) + ' · v' + c.version + '（含版本历史）'); };
      var rs = $('#cfgRescan', el);
      if (rs) rs.onclick = function () {
        P.simulate([{ label: '读取数据目录里的原件' }, { label: '重算 SHA-256' }, { label: '与版本记录比对' }], { title: '正在核对原件 · ' + esc(c.name), failAt: c.drift ? 2 : null, failText: '哈希不一致：文件在库外被修改。请把当前文件作为新版本重新导入，或恢复原件后重试。', doneText: 'SHA-256 与版本记录一致，无漂移。' });
      };
      var nv = $('#cfgNewVer', el);
      if (nv) nv.onclick = function () { importNewVersion(c); };
      var ap = $('#cfgApply', el);
      if (ap && i) ap.onclick = function () {
        P.confirm({
          title: '应用到实例', okText: '应用',
          text: '将把 <b class="mono">' + esc(c.name) + '</b> v' + c.version + ' 写回实例 <b>' + esc(i.name) + '</b> 的运行目录。' +
            (i.mode === 'enhanced' ? '增强模式会重新生成派生配置并通过三道校验 —— 隧道名逐字符不变。' : '原生模式将原件原样写回，一个字节都不改。'),
          onOk: function () {
            P.simulate([
              { label: '校验原件', meta: 'sha256 ' + String(c.sha).slice(0, 8) + '… 一致' },
              { label: '生成派生配置并通过不变量校验', meta: i.mode === 'enhanced' ? '全名 ' + P.tunnelsOf(i.id).length + ' 个一致' : '原生模式，跳过' },
              { label: i.mode === 'enhanced' ? '热重载生效' : '重启实例', meta: i.mode === 'enhanced' ? '公共段未变' : 'strategy restart' }
            ], { title: '正在应用', doneText: 'v' + c.version + ' 已生效，隧道全部在线', onDone: function (f2) { if (!f2) P.toast('success', '应用完成', esc(c.name) + ' v' + c.version + ' → ' + esc(i.name)); } });
          }
        });
      };
    }
  });
})(window.P);
