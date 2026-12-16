/* ============================================================
   视图：登录页 / 登录互通回调页 / 403 / 404（登录相关页面不套用后台外壳）
   ============================================================ */
window.P = window.P || {};
(function (P) {
  'use strict';
  var D = P.DATA, icon = P.icon, $ = P.$;

  function brand() {
    return '<div class="login-brand">' +
      '<div class="login-logo"><div class="brand-logo" style="background:rgba(255,255,255,.2);box-shadow:none">FM</div>FrpManager</div>' +
      '<div class="login-slogan">导入即运行，原名不改<br /><span style="opacity:.86">把每一道隧道都看清楚</span></div>' +
      '<div class="login-feats">' + [['upload', '配置文件导入即运行'], ['scan-check', '隧道名逐字符不变'], ['activity', '六层监控 · 分层告警'], ['shield-check', '账号由基座统一管理']].map(function (f) { return '<div class="login-feat">' + icon(f[0]) + f[1] + '</div>'; }).join('') + '</div>' +
      '<div class="login-foot-brand">V1.0 · frp Tunnel Management · 登录互通 Prism</div></div>';
  }
  function side(card) { return '<div class="login">' + brand() + '<div class="login-form-side"><div class="login-card">' + card + '</div></div></div>'; }

  function shell(el, card, bind) {
    el.innerHTML = side(card);
    if (bind) bind(el);
  }

  /* ---------- 登录页 ---------- */
  function ssoCard() {
    return '<h1>登录 FrpManager</h1><p class="lead">使用基座账号登录。人员、密码与访问授权由基座 Prism 统一管理。</p>' +
      '<button class="btn btn-sso btn-block btn-lg" id="btnSso"><span class="plogo">P</span>使用基座账号登录</button>' +
      '<div class="or-line">或</div>' +
      '<div style="text-align:center"><a class="link" id="localToggle" style="font-size:13.5px">使用本地账号登录</a><span class="muted" style="font-size:12px;margin-left:6px">应急入口</span></div>' +
      '<div class="notice info" style="margin-top:22px">' + icon('info') + '<div>还没有权限？请联系基座管理员在「业务系统 › FrpManager › 访问授权」里为你开通，并在本系统分配角色。</div></div>' +
      '<div class="login-foot">生产环境请使用 HTTPS 访问</div>';
  }
  function localCard(err) {
    return '<h1>本地账号登录</h1><p class="lead">应急入口，仅在基座不可用时使用。经基座同步的影子用户没有本地口令。</p>' +
      (err ? '<div class="notice danger" style="margin-bottom:16px">' + icon('alert-circle') + '<div><b>账号或密码错误</b><div>还剩 4 次尝试机会，超过将被锁定 15 分钟</div></div></div>' : '') +
      '<div class="form-grid" style="grid-template-columns:1fr;gap:14px">' +
      P.field('用户名', P.input('username', '本地账号，如 fm-admin', { value: 'fm-admin' }), { full: true }) +
      P.field('密码', P.input('password', '密码', { type: 'password', value: '••••••••' }), { full: true }) +
      P.field('验证码', '<div style="display:flex;gap:10px">' + P.input('captcha', '右图字符', { value: '' }) + '<div class="captcha" id="captcha" title="点击刷新">7K3Q</div></div>', { full: true }) +
      '</div>' +
      '<button class="btn btn-primary btn-lg btn-block" id="btnLocal" style="margin-top:18px">登录</button>' +
      '<div style="text-align:center;margin-top:16px"><a class="link" id="backSso" style="font-size:13.5px">返回基座登录</a></div>' +
      '<div class="login-foot">登录互通不可用时，隧道运行不受影响</div>';
  }

  P.route('/login', {
    title: '登录',
    render: function (el, params, query) {
      var local = query.local === '1';
      function bind() {
        var t = $('#localToggle', el); if (t) t.onclick = function () { P.go('/login?local=1'); };
        var b = $('#backSso', el); if (b) b.onclick = function () { P.go('/login'); };
        var s = $('#btnSso', el);
        if (s) s.onclick = function () {
          s.disabled = true; s.innerHTML = '<span class="sso-spinner"></span>正在跳转到基座授权页…';
          setTimeout(function () { P.go('/sso-callback'); }, 900);
        };
        var l = $('#btnLocal', el), cap = $('#captcha', el);
        if (cap) cap.onclick = function () { cap.textContent = 'XM' + Math.floor(Math.random() * 90 + 10) + 'P'; };
        if (l) l.onclick = function () {
          var v = $('input[name=captcha]', el).value.trim();
          if (!v) { P.toast('warn', '请输入验证码'); return; }
          if (v.toUpperCase() !== cap.textContent.toUpperCase()) { shell(el, localCard(true), bind); return; }
          l.disabled = true; l.innerHTML = '登录中…';
          setTimeout(function () { P.go('/dashboard'); }, 600);
        };
      }
      shell(el, local ? localCard(false) : ssoCard(), bind);
    }
  });

  /* ---------- 登录互通回调页：三种状态 ---------- */
  P.route('/sso-callback', {
    title: '登录互通',
    render: function (el, params, query) {
      var err = query.err || '';
      var ERR = {
        ticket: ['登录链接已过期或已使用', '票据一次性有效（60 秒）。你已在基座登录，直接重试即可通过。'],
        denied: ['你没有该系统的访问权限', '请联系基座管理员在「访问授权」里开通 FrpManager。'],
        role: ['账号尚未分配本系统角色', '你已通过基座认证，但本系统里还没有角色。请联系管理员在「成员与角色」里分配。'],
        unavailable: ['登录互通暂不可用', '基座暂时无法访问。可以稍后重试，或使用本地账号登录。'],
        state: ['链接校验失败', '请从本系统登录页重新发起登录，不要直接使用收藏的回调地址。'],
        kicked: ['登录会话已被基座结束', '你在基座退出了登录、被管理员强制下线，或访问授权被撤销。请重新登录。']
      }[err];
      var retry = '<button class="btn btn-primary btn-block" id="btnRetry">' + icon('refresh') + '重试登录互通</button>' +
        '<div style="text-align:center;margin-top:14px"><a class="link" id="localToggle" style="font-size:13.5px">使用本地账号登录</a></div>';
      var card;
      if (!err) {
        card = '<h1>正在登录</h1><p class="lead"><span class="sso-spinner"></span>正在使用基座账号登录，请稍候…</p>' +
          '<div class="chk" id="cbSteps"></div>' + '<div class="login-foot">票据已校验 · 地址栏已清理，刷新不会重复使用票据</div>';
      } else if (err === 'kicked') {
        card = '<div style="display:flex;gap:14px;align-items:center;margin-bottom:18px"><span class="ticon bg-red" style="width:44px;height:44px;border-radius:13px">' + icon('logout') + '</span><div><div style="font-weight:700;font-size:13px;color:var(--t3)">会话已结束</div></div></div>' +
          '<h1>登录会话已被基座结束</h1><p class="lead">' + ERR[1] + '</p>' +
          '<button class="btn btn-primary btn-block" id="btnRetry">' + icon('shield-check') + '重新登录</button>' +
          '<div style="text-align:center;margin-top:14px"><a class="link" id="localToggle" style="font-size:13.5px">使用本地账号登录</a></div>';
      } else {
        card = '<h1>登录未完成</h1><p class="lead">使用基座账号登录时遇到了问题：</p>' +
          '<div class="notice danger" style="margin-bottom:18px">' + icon('alert-circle') + '<div><b>' + ERR[0] + '</b><div>' + ERR[1] + '</div><div class="mono" style="margin-top:6px;font-size:11.5px;opacity:.8">' + { ticket: 'AUTH.SSO_TICKET_INVALID', denied: 'AUTH.SSO_ACCESS_DENIED', role: 'AUTH.SSO_NO_LOCAL_ROLE', unavailable: 'AUTH.SSO_UNAVAILABLE', state: 'PRISM_SSO_STATE_MISMATCH' }[err] + '</div></div></div>' +
          '<div class="notice info">' + icon('info') + '<div>可以重试登录互通，或改用本地账号登录，功能不受影响。</div></div>' +
          '<div style="margin-top:18px">' + retry + '</div>';
      }
      shell(el, card, function () {
        var t = $('#localToggle', el); if (t) t.onclick = function () { P.go('/login?local=1'); };
        var r = $('#btnRetry', el); if (r) r.onclick = function () { P.go(err === 'kicked' ? '/login' : '/sso-callback'); };
        var box = $('#cbSteps', el);
        if (box) {
          var steps = ['校验 state', '票据换身份', '建立影子用户', '读取本地角色', '签发本地会话'], i = 0;
          var paint = function () {
            box.innerHTML = steps.map(function (s, idx) { var st = idx < i ? 'ok' : idx === i ? 'run' : 'wait'; return '<div class="chk-row ' + st + '">' + icon(st === 'run' ? 'refresh' : st === 'ok' ? 'check-circle' : 'clock', st === 'run' ? 'spin' : '') + '<b>' + s + '</b>' + (st === 'run' ? '<span class="meta">…</span>' : st === 'ok' ? '<span class="meta" style="color:var(--green-text)">完成</span>' : '') + '</div>'; }).join('');
          };
          paint();
          var timer = setInterval(function () { i++; if (i > steps.length) { clearInterval(timer); P.go('/dashboard'); } else paint(); }, 420);
        }
      });
    }
  });

  /* ---------- 403 / 404 ---------- */
  function errPage(code, title, desc, btnText, path) {
    return '<div class="err-page"><div class="box"><div class="code">' + code + '</div><h2 style="margin:14px 0 6px;font-size:20px">' + title + '</h2><p class="muted" style="margin:0 0 20px;line-height:1.7">' + desc + '</p>' +
      '<div style="display:flex;gap:8px;justify-content:center"><button class="btn btn-primary" data-go="' + path + '">' + icon('dashboard') + btnText + '</button><a class="btn" href="../docs/index.html" target="_blank">' + icon('help') + '查看文档</a></div></div></div>';
  }
  P.route('/403', { title: '无权限', render: function (el) { el.innerHTML = errPage('403', '没有权限访问这个页面', '当前账号缺少权限点 <span class="mono">frp:member:manage</span>。如需访问，请联系系统管理员分配「系统管理员」角色。', '返回仪表盘', '/dashboard'); } });
  P.route('/404', { title: '页面不存在', render: function (el) { el.innerHTML = errPage('404', '页面不存在', '你访问的地址不存在或已被移动。可以从左侧菜单或顶部搜索（⌘K）重新进入。', '返回仪表盘', '/dashboard'); } });
})(window.P);
