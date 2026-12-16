/* ============================================================
   视图：导入配置向导（/import · 4 步）
   ① 选择来源（上传 / 粘贴 / URL）② 解析与预检（原名保证横幅 + 预检清单）
   ③ 运行设置（实例名 / 程序 / 运行模式 / 叠加项预览）④ 完成（导入模拟 + 结果卡）
   ============================================================ */
window.P = window.P || {};
(function (P) {
  'use strict';
  var D = P.DATA, icon = P.icon, $ = P.$, $$ = P.$$;
  function esc(s) { return P.esc(s); }

  /* 预填的示例配置（虚构）：与演示数据中 media-srv 实例的两条隧道对应 */
  var SAMPLE = [
    '# yunsui-media-v2 —— 云隧 · 上海 01 节点',
    '# 由服务商面板导出，2026-12-16',
    '',
    'serverAddr = "sh01.yunsui.example.net"',
    'serverPort = 443',
    'user = "u88213"',
    '',
    '[auth]',
    'token = "REPLACE_WITH_YOUR_TOKEN"',
    '',
    '[transport]',
    'tls.enable = true',
    '',
    '[[proxies]]',
    'name = "media"',
    'type = "http"',
    'localIP = "127.0.0.1"',
    'localPort = 8096',
    'customDomains = ["media.example.com"]',
    '',
    '[[proxies]]',
    'name = "emby"',
    'type = "tcp"',
    'localIP = "127.0.0.1"',
    'localPort = 8096',
    'remotePort = 6024'
  ].join('\n');
  var FULLNAMES = ['u88213.media', 'u88213.emby'];
  var PROXY_ROWS = [
    { name: 'media', type: 'http', from: '127.0.0.1:8096', to: 'media.example.com（HTTP 域名路由）' },
    { name: 'emby', type: 'tcp', from: '127.0.0.1:8096', to: 'sh01.yunsui.example.net:6024' }
  ];
  var LINUX_BINS = D.binaries.filter(function (b) { return b.platform === 'linux'; });
  function binOf(id) {
    for (var k = 0; k < LINUX_BINS.length; k++) if (String(LINUX_BINS[k].id) === String(id)) return LINUX_BINS[k];
    return LINUX_BINS[0];
  }
  function binLabel(b) { return 'v' + b.version + (b.isDefault ? '（默认）' : '') + (b.provider ? ' · ' + b.provider : '') + ' · linux/' + b.arch; }
  var STEPS = [
    ['选择来源', '上传文件、粘贴内容或从 URL 下载'],
    ['解析与预检', '格式、语法与隧道身份核对'],
    ['运行设置', '实例名称、frpc 程序与运行模式'],
    ['完成', '保存原件并创建实例']
  ];

  function freshState() {
    return { step: 1, src: '', has: false, mode: 'enhanced', startNow: true, name: 'yunsui-media-v2', tags: '', bin: '2', done: false };
  }
  function bigIcon(n) { return icon(n).replace('class="ico ', 'style="width:26px;height:26px" class="ico '); }

  P.route('/import', {
    title: '导入配置', menuKey: 'import',
    render: function (el) {
      var S = freshState();

      el.innerHTML = P.frame(
        P.pageHead('导入配置', '一份配置文件 = 一个实例。导入不会修改任何隧道名称。'),
        '<div class="wz" style="grid-template-rows:minmax(0,1fr)">' +
          '<div class="card"><div class="card-body wz-steps" id="wzSteps"></div></div>' +
          '<div class="card"><div class="card-body wz-main"><div class="wz-body" id="wzBody"></div><div class="wz-foot" id="wzFoot"></div></div></div>' +
        '</div>', 'lay-1');

      /* ---------- 左侧步骤条 ---------- */
      function paintSteps() {
        $('#wzSteps', el).innerHTML = STEPS.map(function (sd, idx) {
          var no = idx + 1;
          var cls = no < S.step ? ' done' : no === S.step ? ' active' : '';
          return '<div class="wz-step' + cls + '"' + (no < S.step ? ' data-back="' + no + '" style="cursor:pointer"' : '') + '>' +
            '<span class="no">' + no + '</span><div><b>' + sd[0] + '</b><span>' + sd[1] + '</span></div></div>';
        }).join('');
        $$('[data-back]', el).forEach(function (n2) {
          n2.onclick = function () { S.step = Number(n2.getAttribute('data-back')); S.done = false; paint(); };
        });
      }

      /* ---------- 步骤 1：选择来源 ---------- */
      function srcCards() {
        var defs = [
          ['upload', '上传文件', '拖拽或点击，支持 .toml .ini .yaml .yml .json .zip', 'upload', 'bg-blue'],
          ['paste', '粘贴内容', '把服务商面板或文档里的配置原样粘贴进来', 'file-text', 'bg-teal'],
          ['url', '从 URL 下载', '输入服务商提供的配置下载链接', 'cloud', 'bg-violet']
        ];
        return '<div class="src-cards">' + defs.map(function (d) {
          return '<div class="src-card' + (S.src === d[0] ? ' active' : '') + '" data-src="' + d[0] + '">' +
            '<span class="ticon ' + d[4] + '">' + icon(d[3]) + '</span><b>' + d[1] + '</b><span>' + d[2] + '</span></div>';
        }).join('') + '</div>';
      }
      function step1() {
        var input = '';
        if (S.src === 'upload') {
          input = S.has
            ? '<div class="dropzone has" id="dz"><span class="ticon bg-green">' + icon('check-circle') + '</span>' +
              '<div style="flex:1;min-width:0"><b>yunsui-media-v2.toml</b><span class="muted" style="display:block;font-size:12px;margin-top:2px">1.1 KB · TOML · 已读取 ' + SAMPLE.split('\n').length + ' 行</span></div>' +
              '<a class="link" data-dz="change">更换</a></div>'
            : '<div class="dropzone" id="dz">' + icon('upload') + '<b>点击或拖拽文件到此处</b><span>支持 .toml / .ini / .yaml / .yml / .json / .zip，最大 2 MB</span></div>';
        } else if (S.src === 'paste') {
          input = '<textarea class="ftextarea mono" id="pasteTa" style="min-height:220px" spellcheck="false">' + esc(SAMPLE) + '</textarea>' +
            '<div class="muted" style="font-size:12px;margin-top:8px">' + icon('info') + ' 已预填示例内容，粘贴会整体替换；内容按原样解析，不会做任何改写。</div>';
        } else if (S.src === 'url') {
          input = '<div class="input-group"><input class="finput mono" id="urlIn" value="https://pan.yunsui.example.net/dl/frpc/yunsui-media-v2.toml" spellcheck="false"><button class="btn" id="urlDl">' + icon('download') + '下载</button></div>' +
            '<div class="muted" style="font-size:12px;margin-top:8px">从服务商面板复制的下载链接；下载后同样进入解析与预检。</div>';
        }
        return '<div style="max-width:760px">' + srcCards() +
          (S.src ? '<div style="margin-top:18px">' + input + '</div>' : '<div class="muted" style="margin-top:18px;font-size:12.5px">选择一种来源后，这里会出现对应的输入区。</div>') + '</div>';
      }
      function srcReady() {
        if (S.src === 'upload' || S.src === 'url') return S.has;
        if (S.src === 'paste') return true;
        return false;
      }
      function bindStep1() {
        $$('[data-src]', el).forEach(function (cd) { cd.onclick = function () { S.src = cd.getAttribute('data-src'); paint(); }; });
        var dz = $('#dz', el);
        if (dz) dz.onclick = function (e) {
          if (e.target.closest && e.target.closest('[data-dz="change"]')) { S.has = false; paint(); return; }
          if (!S.has) { S.has = true; paint(); }
        };
        var dl = $('#urlDl', el);
        if (dl) dl.onclick = function () {
          P.simulate([
            { label: '连接下载源', meta: 'pan.yunsui.example.net' },
            { label: '下载 yunsui-media-v2.toml', meta: '1.1 KB · 200 OK' }
          ], { title: '正在下载', doneText: '下载完成，已读取 ' + SAMPLE.split('\n').length + ' 行', onDone: function () { S.has = true; paint(); } });
        };
      }

      /* ---------- 步骤 2：解析与预检 ---------- */
      function checksFor() {
        var lines = SAMPLE.split('\n').length, bin = binOf(S.bin);
        var out = [
          { level: 'pass', title: '格式识别', msg: 'TOML · 新版字段命名（serverAddr / [[proxies]]）' },
          { level: 'pass', title: '语法解析通过', msg: lines + ' 行 · 0 错误 · 0 警告' },
          { level: 'pass', title: '隧道身份核对', msg: '2 个全名将原样保留：' + FULLNAMES.map(esc).join('、') }
        ];
        if (bin.provider === '云隧') {
          out.push({ level: 'pass', title: 'frpc verify 通过', msg: 'v' + esc(bin.version) + '（云隧定制版）· 退出码 0' });
          out.push({ level: 'pass', title: '程序匹配', msg: 'v' + esc(bin.version) + ' 满足云隧要求（≤ 0.61）' });
        } else {
          out.push({ level: 'pass', title: 'frpc verify 通过', msg: 'v' + esc(bin.version) + ' · 退出码 0' });
          out.push({ level: 'warn', title: '程序匹配', msg: '云隧节点要求 frpc ≤ 0.61，v' + esc(bin.version) + ' 登录可能被服务端拒绝，建议改用 v0.61.2' });
        }
        out.push({ level: 'warn', title: '隧道冲突', msg: 'u88213.media 与实例 media-srv 在同一节点存在同名隧道（frps 只接受先登录的一方）' });
        out.push({ level: 'pass', title: '节点可达', msg: 'sh01.yunsui.example.net:443 · TCP 38 ms · TLS' });
        out.push({ level: 'info', title: '本地服务可连', msg: '127.0.0.1:8096 当前可连（HTTP 200）' });
        return out;
      }
      function step2() {
        var lines = SAMPLE.split('\n').length;
        var warns = checksFor().filter(function (c2) { return c2.level === 'warn'; }).length;
        // 长值（地址、认证方式）独占一行，短值两列并排，避免窄卡片里把域名从中间折断
        var gap = '<div style="height:12px"></div>';
        var left = '<div class="muted" style="font-size:12px;font-weight:700;margin-bottom:10px">公共段</div>' +
          P.kv([
            ['serverAddr', '<span class="mono">sh01.yunsui.example.net</span>']
          ], 1) + gap +
          P.kv([
            ['serverPort', '<span class="mono">443</span>'],
            ['user', '<span class="mono">u88213</span>']
          ]) + gap +
          P.kv([
            ['认证方式', '<span class="mono">token</span> <span class="mask">••••••a9f3</span>']
          ], 1) + gap +
          P.kv([
            ['TLS', '<span class="tag tag-green">已启用</span>'],
            ['loginFailExit', '<span class="mono">true</span> <span class="muted" style="font-size:11.5px">沿用原件</span>']
          ]) +
          '<div class="muted" style="font-size:12px;font-weight:700;margin:16px 0 8px">隧道 · 2 条（名称原样保留）</div>' +
          P.table([
            { title: '名称', render: function (r) { return '<b class="mono">' + esc(r.name) + '</b>'; } },
            { title: '类型', width: '84px', render: function (r) { return '<span style="display:inline-flex;white-space:nowrap">' + P.typeBadge(r.type) + '</span>'; } },
            { title: '本地 → 远程', render: function (r) { return '<div style="font-family:var(--mono);font-size:12px;line-height:1.7;color:var(--t2)">' + esc(r.from) + '<br><span class="muted">→</span> ' + esc(r.to) + '</div>'; } }
          ], PROXY_ROWS, {});
        var right = P.checks(checksFor()) +
          '<div class="muted" style="font-size:12px;margin-top:12px">' + icon('info') + ' 存在「阻断」项时不能进入下一步；「警告」项人工确认后可以继续。隧道冲突是提示而不是改名 —— 系统不会修改任何名字。</div>';
        var pledge = '<div class="pledge"><div class="pledge-ico">' + icon('scan-check') + '</div>' +
          '<div><b>隧道名称 2 个，导入前后逐字符一致</b><p>导入、保存、启动的全程都不会改写 user、name、auth 等服务端可见字段；需要增强能力时只叠加本机本地键，并以三道校验兜底。</p></div>' +
          '<div class="pledge-names">' + FULLNAMES.map(function (f2) { return '<span class="name-chip">' + esc(f2) + '</span>'; }).join('') + '</div></div>';
        return pledge +
          '<div class="grid" style="grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);margin-top:14px;align-items:start">' +
          P.card('解析结果', left, { icon: 'file-code', sub: 'TOML · 新版字段命名 · ' + lines + ' 行' }) +
          P.card('预检清单', right, { icon: 'list-checks', sub: '8 项 · 0 阻断 · ' + warns + ' 警告' }) + '</div>';
      }

      /* ---------- 步骤 3：运行设置 ---------- */
      function step3() {
        var bin = binOf(S.bin);
        var binHint = bin.provider === '云隧'
          ? '已按原件自动选择：云隧要求 frpc ≤ 0.61，随其面板下载的 v' + esc(bin.version) + ' 最稳妥。'
          : 'v' + esc(bin.version) + ' 为系统默认；原件来自云隧等要求指定版本的服务商时，请改用其定制版本。';
        var modes = '<div class="radio-cards">' +
          '<div class="rc' + (S.mode === 'enhanced' ? ' active' : '') + '" data-mode="enhanced"><span class="tag tag-cyan" style="position:absolute;top:10px;right:10px">推荐</span><b>增强模式（推荐）</b><span>生成派生配置，开启本机管理接口，可读到每条隧道的精确状态、支持热重载。只叠加 webServer / log 等本地键，三道校验保证隧道身份不变。</span></div>' +
          '<div class="rc' + (S.mode === 'native' ? ' active' : '') + '" data-mode="native"><b>原生模式</b><span>把原件原样交给 frpc，一个字节都不动。状态靠日志推断，不支持热重载。适合对文件零改动有硬性要求的服务商。</span></div></div>';
        var overlay = S.mode === 'enhanced'
          ? '<div style="margin-top:14px">' + P.card('叠加项预览',
              P.kv([
                ['webServer.addr', '<span class="mono">127.0.0.1</span> <span class="muted" style="font-size:11.5px">只监听本机</span>'],
                ['webServer.port', '<span class="mono">7410</span> <span class="muted" style="font-size:11.5px">自动分配</span>'],
                ['webServer.user', '随机生成（加密存储）'],
                ['webServer.password', '<span class="mask">••••••••</span>'],
                ['log.to', '<span class="mono">console</span>'],
                ['loginFailExit', '沿用原件，不覆盖']
              ]) + '<div class="muted" style="font-size:12px;margin-top:10px">以上键只存在于 frpc 本机，frps 既收不到也不关心；[[proxies]] 段 0 处变更。</div>',
              { icon: 'layers', sub: '只叠加以下本地键 · 隧道身份三道校验' }) + '</div>'
          : '';
        return '<div class="form-grid">' +
          P.field('实例名称', P.input('iname', '给实例起个名字', { value: S.name }), { req: true, hint: '默认取文件名；仅用于本系统展示，不会写进配置、不影响隧道身份。' }) +
          P.field('标签', P.input('itags', '用逗号分隔，如：云隧, 媒体', { value: S.tags })) +
          P.field('frpc 程序', P.select('ibin', LINUX_BINS.map(function (b) { return [String(b.id), binLabel(b)]; }), S.bin), { full: true, hint: binHint }) +
          '</div>' +
          '<div class="muted" style="font-size:12px;font-weight:700;margin:16px 0 8px">运行模式</div>' + modes +
          '<div class="switch-row" style="margin-top:14px"><div><b>导入后立即启动并保持运行</b><span>engine 守护进程会保持实例在线；进程意外退出时按退避策略自动拉起。</span></div>' + P.switch(S.startNow) + '</div>' + overlay;
      }
      function bindStep3() {
        var nm = $('[name="iname"]', el); if (nm) nm.oninput = function () { S.name = nm.value; };
        var tg = $('[name="itags"]', el); if (tg) tg.oninput = function () { S.tags = tg.value; };
        var bn = $('[name="ibin"]', el); if (bn) bn.onchange = function () { S.bin = bn.value; };
        $$('[data-mode]', el).forEach(function (r2) { r2.onclick = function () { S.mode = r2.getAttribute('data-mode'); paint(); }; });
        var sw = $('.switch', el);
        if (sw) sw.onclick = function () { sw.classList.toggle('on'); S.startNow = sw.classList.contains('on'); };
      }

      /* ---------- 步骤 4：完成 ---------- */
      function step4() {
        if (!S.done) {
          return '<div style="min-height:240px;display:grid;place-items:center"><div style="text-align:center">' +
            '<span class="ticon bg-blue" style="width:46px;height:46px;border-radius:14px;margin:0 auto 12px">' + icon('refresh', 'spin') + '</span>' +
            '<div style="font-size:13px;font-weight:650;color:var(--t2)">导入任务执行中…</div>' +
            '<div class="muted" style="font-size:12px;margin-top:3px">保存原件 → 生成派生配置 → 校验 → 创建实例</div></div></div>';
        }
        var modeLabel = S.mode === 'enhanced' ? '增强模式' : '原生模式';
        return '<div style="display:grid;place-items:center;text-align:center;padding:10px 0 2px">' +
          '<span class="ticon bg-green" style="width:54px;height:54px;border-radius:18px">' + bigIcon('check-circle') + '</span>' +
          '<b style="font-size:19px;margin-top:12px">导入完成</b>' +
          '<div class="muted" style="font-size:12.5px;margin-top:4px">原件只读保存 · 派生配置通过不变量校验 · 隧道名逐字符未改</div></div>' +
          '<div class="card" style="margin-top:16px"><div class="card-body" style="padding:16px 18px">' +
          P.kv([
            ['配置', '<span class="mono">' + esc(S.name || 'yunsui-media-v2') + '.toml · v1 · TOML</span>'],
            ['SHA-256', '<span class="mono">b81d0f6a…c9e2d47</span>'],
            ['实例', esc(S.name || 'yunsui-media-v2') + ' <span class="tag tag-cyan">' + modeLabel + '</span>'],
            ['隧道在线', '<b style="color:var(--green-text)">2 / 2</b>']
          ]) + '</div></div>' +
          '<div style="display:flex;gap:10px;justify-content:center;margin-top:16px">' +
          '<button class="btn" data-fin="again">' + icon('upload') + '继续导入</button>' +
          '<button class="btn btn-primary" data-go="/instances/5">' + icon('box') + '查看实例</button></div>';
      }
      function startImport() {
        S.step = 4; S.done = false; paint();
        var name = S.name || 'yunsui-media-v2';
        P.simulate([
          { label: '保存原件', meta: 'sha256 e5f6… · 只读' },
          { label: '生成派生配置并通过不变量校验', meta: '2 个隧道名一致' },
          { label: 'frpc verify', meta: 'ok · v' + binOf(S.bin).version },
          { label: '创建实例并启动', meta: 'PID 49880' }
        ], { title: '正在导入', sub: esc(name) + '.toml · TOML · 2 条隧道', doneText: '实例 ' + esc(name) + ' 已启动，2 条隧道在线', onDone: function () { S.done = true; paint(); } });
      }

      /* ---------- 底部按钮 ---------- */
      function footHtml() {
        if (S.step === 4) return '<span style="flex:1"></span><button class="btn" data-foot="cancel">' + (S.done ? '返回配置文件库' : '取消') + '</button>';
        var can = S.step === 1 ? srcReady() : true;
        return (S.step === 1 && !can ? '<span class="muted" style="font-size:12px;flex:1">请先选择来源并填入配置内容</span>' : '<span style="flex:1"></span>') +
          '<button class="btn" data-foot="cancel">取消</button>' +
          '<button class="btn"' + (S.step === 1 ? ' disabled' : '') + ' data-foot="prev">上一步</button>' +
          '<button class="btn btn-primary"' + (can ? '' : ' disabled') + ' data-foot="next">' + (S.step === 3 ? icon('play') : '') + (S.step === 3 ? '开始导入' : '下一步') + '</button>';
      }

      function paintMain() {
        $('#wzBody', el).innerHTML = S.step === 1 ? step1() : S.step === 2 ? step2() : S.step === 3 ? step3() : step4();
        $('#wzFoot', el).innerHTML = footHtml();
        $$('[data-foot]', el).forEach(function (b) {
          b.onclick = function () {
            var a = b.getAttribute('data-foot');
            if (a === 'cancel') { P.go('/configs'); return; }
            if (a === 'prev') { S.step = Math.max(1, S.step - 1); paint(); return; }
            if (a === 'next') { if (S.step === 3) { startImport(); } else { S.step++; paint(); } }
          };
        });
        if (S.step === 1) bindStep1();
        if (S.step === 3) bindStep3();
        if (S.step === 4 && S.done) {
          var ag = $('[data-fin="again"]', el);
          if (ag) ag.onclick = function () { S = freshState(); paint(); };
        }
      }
      function paint() { paintSteps(); paintMain(); }
      paint();
    }
  });
})(window.P);
