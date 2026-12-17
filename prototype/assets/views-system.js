/* ============================================================
   视图：系统管理（frpc 程序 / 成员与角色 / 审计日志 / 系统设置）
   路由：/binaries · /members · /audit · /settings
   布局：每页铺满主区（CSS Grid），仅表格区 / 卡片体 / 设置表单内部滚动
   ============================================================ */
window.P = window.P || {};
(function (P) {
  'use strict';
  var D = P.DATA, icon = P.icon, pill = P.pill, $ = P.$, $$ = P.$$;

  /* ---------- 通用小工具 ---------- */
  var AV_GRADS = [
    'linear-gradient(135deg,#0284c7,#06b6d4)',
    'linear-gradient(135deg,#7b61ff,#b388ff)',
    'linear-gradient(135deg,#12b76a,#4ade9a)',
    'linear-gradient(135deg,#64748b,#94a3b8)'
  ];
  function esc(s) { return P.esc(s); }
  function tag(s, cls) { return '<span class="tag' + (cls ? ' ' + cls : '') + '">' + esc(s) + '</span>'; }
  function avatar(name, idx, sm) {
    return '<span class="avatar' + (sm ? ' sm' : '') + '" style="margin:0;background:' + AV_GRADS[(idx || 0) % AV_GRADS.length] + '">' + esc(String(name || '?').charAt(0)) + '</span>';
  }
  function copyBtn(text) { return '<button class="cp" data-copy="' + esc(text) + '" title="复制">' + icon('copy') + '</button>'; }
  function bindCopy(root) {
    $$('[data-copy]', root).forEach(function (b) {
      b.onclick = function (e) { e.stopPropagation(); P.copyText(b.dataset.copy); };
    });
  }
  function memberIndex(name) { var idx = -1; D.members.forEach(function (m, i) { if (m.name === name) idx = i; }); return idx; }
  function userCell(name) {
    var idx = memberIndex(name);
    return '<div class="ncell">' + avatar(name, idx < 0 ? 3 : idx, true) + '<b>' + esc(name) + '</b></div>';
  }
  function memberCell(m) {
    return '<div class="ncell">' + avatar(m.name, m.id - 1, true) + '<div><b>' + esc(m.name) + '</b><span class="sub mono">' + esc(m.username) + '</span></div></div>';
  }
  function bindClose(w, fn) { $$('[data-close]', w).forEach(function (b) { b.onclick = fn || P.closeModal; }); }

  /* ---------- 角色权限预置（抽屉勾选态） ---------- */
  var OPS_RULE = { '实例': ['list', 'view', 'start', 'stop', 'restart', 'reload'], '配置': ['view', 'import'], '隧道': 'ALL', '节点': 'ALL', '监控': 'ALL', '告警': ['list', 'ack'], '日志': ['view'], '程序': 'ALL', '成员': [], '审计': 'ALL', '设置': ['view'] };
  function gName(g) { return g[0].split(' ')[0]; }
  function gCode(g) { var i = g[0].indexOf(' '); return i >= 0 ? g[0].slice(i + 1) : g[0]; }
  function pCode(p) { return p.split(' ')[0]; }
  function pLabel(p) { var i = p.indexOf(' '); return i >= 0 ? p.slice(i + 1) : p; }
  function permOn(role, g, pi) {
    if (role.code === 'R_ADMIN') return true;
    var c = pCode(g[1][pi]);
    if (role.code === 'R_VIEWER') return c === 'list' || c === 'view';
    var rule = OPS_RULE[gName(g)];
    if (rule === 'ALL') return true;
    return rule.indexOf(c) >= 0;
  }
  function permCountOn(role) {
    var n = 0;
    D.PERM_GROUPS.forEach(function (g) { g[1].forEach(function (p, pi) { if (permOn(role, g, pi)) n++; }); });
    return n;
  }

  /* ============================================================
     /binaries — frpc 程序
     ============================================================ */
  function binSource(b) {
    if (b.source === 'github') return tag('GitHub', 'tag-cyan');
    if (b.source === 'provider') return tag('服务商定制 · ' + (b.provider || '服务商'), 'tag-violet');
    return tag('手动上传', '');
  }
  function usedCell(b) {
    var names = D.instances.filter(function (i) { return i.binId === b.id; }).map(function (i) { return i.name; });
    if (!b.used) return '<span class="muted">—</span>';
    return '<span class="num nw" title="使用中的实例：' + esc(names.join('、')) + '">' + b.used + ' 个</span>';
  }
  function binActs(b) {
    return '<div class="actions">' +
      '<button class="btn btn-xs"' + (b.isDefault ? ' disabled title="已是默认程序"' : ' data-act="default"') + '>设为默认</button>' +
      '<button class="btn btn-xs" data-act="verify"' + (b.status === 'verified' ? ' title="已校验，可再次对照"' : '') + '>校验</button>' +
      '<button class="btn btn-xs btn-danger"' + (b.used > 0 ? ' disabled title="有 ' + b.used + ' 个实例正在使用，不能删除"' : ' data-act="del"') + '>删除</button>' +
      '</div>';
  }
  function nextBinId() { return D.binaries.reduce(function (m, b) { return Math.max(m, b.id); }, 0) + 1; }

  function openUpload() {
    var picked = '';
    P.modal({
      title: '上传 frpc 程序', sub: '上传后自动计算 SHA-256 并与官方校验文件对照，通过才会进入列表',
      body: '<div class="dropzone" id="upDrop">' + icon('upload') + '<b>点击选择文件</b><span>frpc 各平台压缩包，单个 ≤ 100 MB</span></div>' +
        '<div class="form-grid" style="margin-top:14px">' +
        P.field('服务商定制', P.select('provider', [['', '不关联'], ['云隧', '云隧'], ['星链穿透', '星链穿透']], ''), { hint: '选择后来源标记为「服务商定制」' }) +
        P.field('备注', P.input('note', '例如：开发机联调用')) + '</div>',
      foot: '<button class="btn" data-close>取消</button><button class="btn btn-primary" data-up>' + icon('upload') + '上传并校验</button>',
      onOpen: function (w) {
        bindClose(w);
        var dz = $('#upDrop', w);
        dz.onclick = function () {
          picked = 'frpc_0.72.1_linux_amd64.tar.gz';
          dz.classList.add('has');
          dz.innerHTML = icon('package') + '<div style="min-width:0"><b>' + esc(picked) + '</b><span class="sub" style="display:block;font-size:11.5px;color:var(--t3)">11.8 MB · 点击可重新选择</span></div>';
        };
        $('[data-up]', w).onclick = function () {
          if (!picked) { P.toast('warn', '请先选择文件', '点击上方拖拽区选择 frpc 压缩包'); return; }
          var provider = $('select[name="provider"]', w).value;
          var note = $('input[name="note"]', w).value.trim();
          P.closeModal();
          P.simulate([
            { label: '读取文件', meta: '11.8 MB' },
            { label: '计算 SHA-256', meta: '7c21e4b0…' },
            { label: '解压并检查文件头', meta: 'ELF x86-64' },
            { label: '对照官方校验文件', meta: 'GitHub · checksums.txt' }
          ], { title: '上传并校验 frpc 程序', sub: esc(picked), doneText: '校验通过，程序已入库', onDone: function (failed) {
            if (failed) return;
            D.binaries.push({ id: nextBinId(), version: '0.72.1', platform: 'linux', arch: 'amd64', source: provider ? 'provider' : 'manual', provider: provider, size: '11.8 MB', sha: '7c21e4b0d58a9f3a', status: 'verified', isDefault: false, note: note || (provider ? '服务商定制构建' : '手动上传'), used: 0, time: '2026-12-16 10:30' });
            P.toast('success', '程序已入库', 'v0.72.1 · linux/amd64 · 可在实例设置中选择');
            setTimeout(function () { P.closeModal(); P.render(); }, 1000);
          } });
        };
      }
    });
  }

  function openDownload() {
    P.modal({
      title: '从 GitHub 下载', sub: 'fatedier/frp Releases · 下载后自动对照官方校验文件再入库',
      body: '<div class="form-grid">' +
        P.field('版本', P.select('ver', [['0.72.1', 'v0.72.1（最新稳定）'], ['0.68.0', 'v0.68.0'], ['0.61.2', 'v0.61.2']], '0.72.1')) +
        P.field('平台', P.select('plat', [['linux', 'linux'], ['darwin', 'darwin (macOS)'], ['windows', 'windows']], 'linux')) +
        P.field('架构', P.select('arch', [['amd64', 'amd64 (x86_64)'], ['arm64', 'arm64']], 'amd64')) +
        '<div class="field full"><label>下载方式</label><div class="switch-row"><div><b>镜像加速</b><span>经国内镜像代理下载，适合直连 GitHub 超时的情况</span></div>' + P.switch(false) + '</div></div>' +
        '</div>',
      foot: '<button class="btn" data-close>取消</button><button class="btn btn-primary" data-dl>' + icon('download') + '开始下载</button>',
      onOpen: function (w) {
        bindClose(w);
        $('.switch', w).onclick = function () { this.classList.toggle('on'); };
        $('[data-dl]', w).onclick = function () {
          var ver = $('select[name="ver"]', w).value, plat = $('select[name="plat"]', w).value, arch = $('select[name="arch"]', w).value;
          var mirror = $('.switch', w).classList.contains('on');
          P.closeModal();
          P.simulate([
            { label: '连接 GitHub Releases', meta: mirror ? '经镜像加速' : '直连' },
            { label: '下载 frp_' + esc(ver) + '_' + esc(plat) + '_' + esc(arch) + '.tar.gz', meta: '12.4 MB' },
            { label: '解压并计算 SHA-256', meta: 'd1e2f3a4…' },
            { label: '对照官方校验文件' },
            { label: '入库' }
          ], { title: '从 GitHub 下载 frpc', sub: 'v' + esc(ver) + ' · ' + esc(plat) + '/' + esc(arch), doneText: '下载完成，已入库并标记为已校验', onDone: function (failed) {
            if (failed) return;
            D.binaries.push({ id: nextBinId(), version: ver, platform: plat, arch: arch, source: 'github', provider: '', size: '11.8 MB', sha: 'd1e2f3a4b5c6d7e8', status: 'verified', isDefault: false, note: mirror ? '经镜像加速下载' : '从 GitHub 下载', used: 0, time: '2026-12-16 10:30' });
            P.toast('success', '下载完成', 'v' + esc(ver) + ' · ' + esc(plat) + '/' + esc(arch));
            setTimeout(function () { P.closeModal(); P.render(); }, 1000);
          } });
        };
      }
    });
  }

  P.route('/binaries', {
    title: 'frpc 程序', menuKey: 'binaries',
    render: function (el) {
      var B = D.binaries;
      var verified = B.filter(function (b) { return b.status === 'verified'; }).length;
      var unchecked = B.filter(function (b) { return b.status !== 'verified'; }).length;
      var usedTotal = B.reduce(function (a, b) { return a + b.used; }, 0);
      var def = B.filter(function (b) { return b.isDefault; })[0];
      var strip = '<div class="strip">' +
        '<div>' + icon('package') + '程序 <b>' + B.length + '</b></div>' +
        '<div>' + icon('check-circle') + '默认 <b>' + (def ? 'v' + esc(def.version) : '—') + '</b></div>' +
        '<div>' + icon('scan-check') + '已校验 <b>' + verified + '</b><span>· 未对照 ' + unchecked + '</span></div>' +
        '<div>' + icon('box') + '被实例引用 <b>' + usedTotal + '</b><span>个</span></div></div>';

      var upd = (D.binaryUpdate && D.binaryUpdate.available && !B.some(function (b) { return b.version === D.binaryUpdate.version; })) ?
        '<div class="notice warn" style="margin-bottom:14px"><div><b>frpc v' + esc(D.binaryUpdate.version) + ' 已发布</b>' +
        '<di' + 'v>发布于 ' + esc(D.binaryUpdate.published) + ' · 每日自动检查 GitHub Releases；下载仍走校验入库流程，不自动升级。</di' + 'v></div>' +
        '<button class="btn btn-xs btn-soft" data-act="download">去下载</button></div>' : '';
      var cols = [
        { title: '版本', render: function (b) { return '<div class="nw"><b>v' + esc(b.version) + '</b>' + (b.isDefault ? ' ' + tag('默认', 'tag-blue') : '') + '</div>' + (b.note ? '<span class="sub ellipsis" style="display:block;max-width:180px" title="' + esc(b.note) + '">' + esc(b.note) + '</span>' : ''); } },
        { title: '平台 / 架构', pri: 'md', render: function (b) { return '<span class="nw" style="display:inline-flex;gap:6px">' + tag(b.platform, 'tag-mono') + tag(b.arch, 'tag-mono') + '</span>'; } },
        { title: '来源', pri: 'lg', render: binSource },
        { title: '大小', pri: 'xl', cls: 'r', tdCls: 'num r nw', render: function (b) { return esc(b.size); } },
        { title: 'SHA-256', pri: 'lg', render: function (b) { return P.addr(String(b.sha).slice(0, 12) + '…'); } },
        { title: '状态', render: function (b) { return pill(P.M.BIN, b.status); } },
        { title: '使用中的实例', pri: 'md', render: usedCell },
        { title: '添加时间', pri: 'xl', tdCls: 'num nw', render: function (b) { return esc(b.time); } },
        { title: '操作', cls: 'r', tdCls: 'r', render: binActs }
      ];

      el.innerHTML = P.frame(
        P.pageHead('frpc 程序', '多个版本并存，按实例指定。上传或下载后都会先校验再启用。',
          '<button class="btn btn-primary" data-act="upload">' + icon('upload') + '上传程序</button>' +
          '<button class="btn" data-act="download">' + icon('download') + '从 GitHub 下载</button>'),
        upd + strip + P.card('程序列表', P.table(cols, B, { empty: '还没有 frpc 程序，从 GitHub 下载或上传一个' }), { icon: 'package', flush: true, sub: '正在被实例使用的程序不能删除' }),
        'lay-auto-1fr');

      $$('[data-act="upload"]', el).forEach(function (b) { b.onclick = openUpload; });
      $$('[data-act="download"]', el).forEach(function (b) { b.onclick = openDownload; });
      $$('[data-act="default"]', el).forEach(function (btn) {
        btn.onclick = function (e) {
          e.stopPropagation();
          var tr = btn.closest('tr[data-row]');
          var b = P.binary(Number(tr.dataset.row));
          if (!b) return;
          D.binaries.forEach(function (x) { x.isDefault = x.id === b.id; });
          P.toast('success', '已设为默认程序', 'v' + esc(b.version) + ' · 新实例将默认使用该版本');
          P.render();
        };
      });
      $$('[data-act="verify"]', el).forEach(function (btn) {
        btn.onclick = function (e) {
          e.stopPropagation();
          var tr = btn.closest('tr[data-row]');
          var b = P.binary(Number(tr.dataset.row));
          if (!b) return;
          P.simulate([
            { label: '读取文件', meta: b.size },
            { label: '计算 SHA-256', meta: b.sha.slice(0, 8) + '…' },
            { label: '对照官方校验文件', meta: b.source === 'github' ? 'GitHub · checksums.txt' : '上次保存的校验值' },
            { label: '更新状态' }
          ], { title: '校验 frpc 程序', sub: 'v' + esc(b.version) + ' · ' + esc(b.platform) + '/' + esc(b.arch), doneText: 'SHA-256 一致，状态已更新为已校验', onDone: function (failed) {
            if (failed) return;
            b.status = 'verified';
            setTimeout(function () { P.closeModal(); P.render(); }, 1000);
          } });
        };
      });
      $$('[data-act="del"]', el).forEach(function (btn) {
        btn.onclick = function (e) {
          e.stopPropagation();
          var tr = btn.closest('tr[data-row]');
          var b = P.binary(Number(tr.dataset.row));
          if (!b) return;
          P.confirm({
            title: '删除 frpc 程序', danger: true, okText: '删除',
            text: '将删除 <b>v' + esc(b.version) + '（' + esc(b.platform) + '/' + esc(b.arch) + '）</b>。删除后新实例无法再选择该程序，已在运行中的实例不受影响。'
          , onOk: function () {
            var i = D.binaries.indexOf(b);
            if (i >= 0) D.binaries.splice(i, 1);
            P.toast('success', '已删除程序', 'v' + esc(b.version) + ' · ' + esc(b.platform) + '/' + esc(b.arch));
            P.render();
          } });
        };
      });
      bindCopy(el);
    }
  });

  /* ============================================================
     /members — 成员与角色（query.tab = users | roles）
     ============================================================ */
  P.route('/members', {
    title: '成员与角色', menuKey: 'members',
    render: function (el, params, query) {
      var st = { tab: query.tab === 'roles' ? 'roles' : 'users', q: '', role: '', status: '' };
      el.innerHTML = P.frame(
        P.pageHead('成员与角色', '账号由基座 Prism 统一管理，这里只能查看并分配本系统内的角色。') +
        P.notice('info', '账号在基座管理', '新增 / 停用 / 重置密码 / 访问授权都在基座完成；本页成员为只读的影子用户。'),
        '<section class="card list-card"></section>', 'lay-1');
      var card = $('section.list-card', el);

      function roleCount(r) { return D.members.filter(function (m) { return m.roles.indexOf(r.id) >= 0; }).length; }

      function openAssign(m) {
        var sel = m.roles.slice();
        var cards = function () {
          return D.roles.map(function (r) {
            var on = sel.indexOf(r.id) >= 0;
            return '<div class="rc' + (on ? ' active' : '') + '" data-rid="' + r.id + '" style="display:flex;align-items:center;gap:12px">' +
              '<div style="flex:1;min-width:0"><b>' + esc(r.name) + ' <span class="mono muted" style="font-size:12px;font-weight:500">' + esc(r.code) + '</span></b><span>' + esc(r.desc) + '</span></div>' +
              '<span class="cbx' + (on ? ' on' : '') + '">' + icon('check') + '</span></div>';
          }).join('');
        };
        P.drawer({
          title: '分配本地角色',
          sub: '影子用户 ' + esc(m.username) + ' · ' + esc(m.dept) + ' · ' + (m.source === 'prism' ? '经基座登录互通进入' : '本地应急账号'),
          body: '<div class="ncell" style="margin-bottom:14px">' + avatar(m.name, m.id - 1) + '<div><b style="font-size:15px">' + esc(m.name) + '</b><span class="sub mono">' + esc(m.username) + '</span></div></div>' +
            P.notice('info', '本地角色只决定本系统内的权限', '没有任何角色的成员无法通过登录互通进入本系统。') +
            '<div style="display:grid;gap:10px" id="asCards">' + cards() + '</div>',
          foot: '<button class="btn" data-close>取消</button><button class="btn btn-primary" data-save>保存</button>',
          onOpen: function (w) {
            bindClose(w, P.closeDrawer);
            $$('#asCards .rc', w).forEach(function (c) {
              c.onclick = function () {
                var id = Number(c.dataset.rid), i = sel.indexOf(id);
                if (i >= 0) sel.splice(i, 1); else sel.push(id);
                c.classList.toggle('active');
                var cbx = $('.cbx', c);
                if (cbx) cbx.classList.toggle('on');
              };
            });
            $('[data-save]', w).onclick = function () {
              m.roles = sel;
              P.closeDrawer();
              var names = sel.map(function (id) { var r = P.role(id); return r ? r.name : ''; }).filter(Boolean);
              P.toast('success', '角色已更新', esc(m.name) + '：' + (names.length ? esc(names.join('、')) : '暂无角色（将无法经登录互通进入）'));
              paint(true);
            };
          }
        });
      }

      function openPerms(role) {
        function groupsHtml() {
          return D.PERM_GROUPS.map(function (g, gi) {
            var chips = g[1].map(function (p, pi) {
              var on = permOn(role, g, pi);
              return '<span class="chip" data-gi="' + gi + '" data-pi="' + pi + '" style="cursor:pointer" title="' + esc(gCode(g) + ':' + pCode(p)) + '">' +
                '<span class="cbx' + (on ? ' on' : '') + '">' + icon('check') + '</span>' + esc(pLabel(p)) +
                '<span class="mono muted" style="font-size:11px">' + esc(pCode(p)) + '</span></span>';
            }).join('');
            return '<div style="border:1px solid var(--border);border-radius:12px;padding:12px 14px">' +
              '<div style="display:flex;align-items:center;gap:8px;margin-bottom:10px"><b>' + esc(gName(g)) + '</b>' + tag(gCode(g), 'tag-mono') +
              '<span class="spacer"></span><span class="muted" style="font-size:12px">' + g[1].length + ' 项</span></div>' +
              '<div class="chips">' + chips + '</div></div>';
          }).join('');
        }
        P.drawer({
          width: 'w-lg', title: '编辑权限 · ' + esc(role.name),
          sub: esc(role.code) + ' · ' + esc(role.desc),
          body: '<div class="muted" style="font-size:12.5px;margin-bottom:12px">已选 <b id="permCnt" class="num" style="color:var(--p-strong)">' + permCountOn(role) + '</b> 项权限 · 勾选立即生效预览，保存后写入</div>' +
            '<div style="display:grid;gap:10px" id="permTree">' + groupsHtml() + '</div>',
          foot: '<span class="muted" style="margin-right:auto;display:inline-flex;align-items:center;gap:5px;font-size:12.5px">' + icon('info') + '内置角色不可删除</span>' +
            '<button class="btn" data-close>取消</button><button class="btn btn-primary" data-save>保存</button>',
          onOpen: function (w) {
            bindClose(w, P.closeDrawer);
            $$('#permTree .chip', w).forEach(function (chip) {
              chip.onclick = function () {
                var cbx = $('.cbx', chip);
                if (cbx) cbx.classList.toggle('on');
                var n = $$('#permTree .cbx.on', w).length;
                var cnt = $('#permCnt', w);
                if (cnt) cnt.textContent = String(n);
              };
            });
            $('[data-save]', w).onclick = function () {
              role.perms = $$('#permTree .cbx.on', w).length;
              P.closeDrawer();
              P.toast('success', '权限已保存', esc(role.name) + '（' + esc(role.code) + '）共 ' + role.perms + ' 项权限');
              paint(true);
            };
          }
        });
      }

      function paint(keep) {
        var ae = document.activeElement, qFocus = !!(ae && ae.classList && ae.classList.contains('js-q'));
        var sc = $('.list-scroll', card), top = keep && sc ? sc.scrollTop : 0;
        var tabs = '<div class="tabs">' + P.tabsHtml([['users', '成员', D.members.length], ['roles', '角色', D.roles.length]], st.tab) + '</div>';
        var toolbar = '', tableHtml = '';

        if (st.tab === 'users') {
          var rows = D.members.filter(function (m) {
            if (st.q && (m.name + ' ' + m.username + ' ' + m.dept).toLowerCase().indexOf(st.q) < 0) return false;
            if (st.role && m.roles.indexOf(Number(st.role)) < 0) return false;
            if (st.status && m.status !== st.status) return false;
            return true;
          });
          toolbar = '<div class="toolbar bordered">' + P.searchInput('搜索姓名 / 用户名 / 部门') +
            P.select('frole', [['', '全部角色']].concat(D.roles.map(function (r) { return [String(r.id), r.name]; })), st.role) +
            P.select('fstatus', [['', '全部状态'], ['active', '启用'], ['disabled', '已停用']], st.status) +
            '<span class="spacer"></span><span class="muted" style="font-size:12.5px">' + rows.length + ' / ' + D.members.length + ' 名成员</span></div>';
          var cols = [
            { title: '成员', render: memberCell },
            { title: '部门', key: 'dept', pri: 'md' },
            { title: '来源', render: function (m) { return m.source === 'prism' ? tag('基座', 'tag-blue') : tag('本地账号', '') + ' ' + tag('应急账号', 'tag-amber'); } },
            { title: '本地角色', pri: 'lg', render: function (m) { var t = m.roles.map(function (id) { var r = P.role(id); return r ? tag(r.name, 'tag-cyan') : ''; }).join(''); return t || '<span class="muted">—</span>'; } },
            { title: '最近登录', key: 'lastLogin', pri: 'lg', tdCls: 'num nw' },
            { title: '状态', render: function (m) { return pill(P.M.USER, m.status); } },
            { title: '操作', cls: 'r', tdCls: 'r', render: function () { return P.rowActions([{ act: 'assign', text: '分配角色', cls: 'btn-soft' }]); } }
          ];
          tableHtml = P.table(cols, rows, { empty: '没有匹配的成员' });
        } else {
          toolbar = '<div class="toolbar bordered"><span class="muted" style="font-size:12.5px">角色只决定本系统内的权限，账号与访问授权在基座管理</span><span class="spacer"></span><span class="muted" style="font-size:12.5px">' + D.roles.length + ' 个内置角色</span></div>';
          var rcols = [
            { title: '角色', render: function (r) { return '<b>' + esc(r.name) + '</b><span class="sub mono">' + esc(r.code) + '</span>'; } },
            { title: '说明', key: 'desc', pri: 'lg' },
            { title: '成员数', cls: 'r', tdCls: 'num r', render: function (r) { return String(roleCount(r)); } },
            { title: '权限项', pri: 'md', cls: 'r', tdCls: 'num r', render: function (r) { return permCountOn(r) + ' 项'; } },
            { title: '操作', cls: 'r', tdCls: 'r', render: function () { return P.rowActions([{ act: 'perms', text: '编辑权限', cls: 'btn-soft', icon: 'edit' }]); } }
          ];
          tableHtml = P.table(rcols, D.roles, { empty: '暂无角色' });
        }

        card.innerHTML = tabs + toolbar + '<div class="list-scroll">' + tableHtml + '</div>';
        $$('.tab', card).forEach(function (t) {
          t.onclick = function () { st.tab = t.dataset.tab; st.q = ''; st.role = ''; st.status = ''; paint(); };
        });
        var q = $('.js-q', card);
        if (q) {
          q.value = st.q;
          if (qFocus) { q.focus(); try { q.setSelectionRange(q.value.length, q.value.length); } catch (e) { /* ignore */ } }
          var timer;
          q.oninput = function () { clearTimeout(timer); timer = setTimeout(function () { st.q = q.value.trim().toLowerCase(); paint(true); }, 160); };
          q.onkeydown = function (e) { if (e.key === 'Escape') { q.value = ''; st.q = ''; paint(true); } };
        }
        var fsel = $('select[name="frole"]', card);
        if (fsel) fsel.onchange = function () { st.role = fsel.value; paint(true); };
        var fss = $('select[name="fstatus"]', card);
        if (fss) fss.onchange = function () { st.status = fss.value; paint(true); };
        $$('[data-act="assign"]', card).forEach(function (b) {
          b.onclick = function (e) {
            e.stopPropagation();
            var tr = b.closest('tr[data-row]');
            var m = P.member(Number(tr.dataset.row));
            if (m) openAssign(m);
          };
        });
        $$('[data-act="perms"]', card).forEach(function (b) {
          b.onclick = function (e) {
            e.stopPropagation();
            var tr = b.closest('tr[data-row]');
            var r = P.role(Number(tr.dataset.row));
            if (r) openPerms(r);
          };
        });
        sc = $('.list-scroll', card);
        if (sc) sc.scrollTop = top;
        bindCopy(card);
      }
      paint();
    }
  });

  /* ============================================================
     /audit — 审计日志（query.tab = operations | logins）
     ============================================================ */
  function apiPath(r) {
    var parts = r.action.split('.');
    return '/api/v1/' + parts[0] + '/' + parts.slice(1).join('_') + '/';
  }
  function openOpDrawer(r) {
    var ship = r.ok
      ? P.lamp('ok', '已回传基座', '业务日志 · event_id ' + esc(r.trace.slice(0, 4)) + '… · 下批 5 秒内发出')
      : P.lamp('warn', '回传失败 · 等待重试', '第 2 次重试 · 退避 32 秒 · 基座当时不可达，本地留底完整');
    P.drawer({
      title: '请求详情',
      sub: esc(r.module) + ' · ' + esc(r.action) + ' · trace ' + esc(r.trace),
      body: P.kv([
        ['操作人', esc(r.user)], ['时间', '<span class="num">' + esc(r.time) + '</span>'],
        ['模块', '<span class="mono">' + esc(r.module) + '</span>'], ['动作', '<span class="mono">' + esc(r.action) + '</span>'],
        ['方法', 'POST'], ['路径', '<span class="mono">' + esc(apiPath(r)) + '</span>'],
        ['对象', '<span class="mono">' + esc(r.target) + '</span>'], ['IP', '<span class="mono">' + esc(r.ip) + '</span>'],
        ['耗时', '<span class="num">' + r.cost + ' ms</span>'], ['结果', (r.ok ? pill(P.M.CH, 'success') : pill(P.M.CH, 'failed')) + ' <span class="mono muted">code ' + r.code + '</span>'],
        ['trace_id', P.addr(r.trace)], ['event_id', '<span class="mono">' + esc(r.trace.slice(0, 8)) + '…</span>']
      ]) +
        '<div class="field" style="margin-top:16px"><label>请求参数（敏感键已打码）</label><pre class="code" style="margin:0">' + esc(r.params) + '</pre></div>' +
        '<div class="field" style="margin-top:16px"><label>回传状态</label>' + ship + '</div>',
      foot: '<button class="btn" data-close>关闭</button>',
      onOpen: function (w) { bindClose(w, P.closeDrawer); bindCopy(w); }
    });
  }

  P.route('/audit', {
    title: '审计日志', menuKey: 'audit',
    render: function (el, params, query) {
      var st = { tab: query.tab === 'logins' ? 'logins' : 'operations', q: '', module: '', result: '', range: '' };   // range：'' 或 [起, 止]
      el.innerHTML = P.frame(
        P.pageHead('审计日志', '所有写操作与登录行为都在本地留底，并按三类回传基座（operation / login / error）。',
          '<button class="btn" data-act="export">' + icon('download') + '导出</button>'),
        '<section class="card list-card"></section>', 'lay-1');
      var card = $('section.list-card', el);

      $$('[data-act="export"]', el).forEach(function (b) {
        b.onclick = function () { P.toast('success', '已导出', '已按当前页签与筛选导出 CSV（模拟）'); };
      });

      // 审计记录的时间只有“今日 10:29”“昨 18:03”“12-14 09:12”，换算成 2026 年的时间戳再与所选范围比较
      function tsOf(t) {
        var m = /^(今日|昨)?\s*(\d{1,2}):(\d{2})/.exec(t);
        if (m) return new Date(2026, 11, m[1] === '昨' ? 15 : 16, Number(m[2]), Number(m[3])).getTime();
        m = /^(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})/.exec(t);
        return m ? new Date(2026, Number(m[1]) - 1, Number(m[2]), Number(m[3]), Number(m[4])).getTime() : NaN;
      }
      function inRange(t) {
        if (!st.range) return true;
        var x = tsOf(t);
        return x >= new Date(st.range[0].replace(' ', 'T')).getTime() && x <= new Date(st.range[1].replace(' ', 'T')).getTime();
      }

      function paint(keep) {
        var ae = document.activeElement, qFocus = !!(ae && ae.classList && ae.classList.contains('js-q'));
        var sc = $('.list-scroll', card), top = keep && sc ? sc.scrollTop : 0;
        var tabs = '<div class="tabs">' + P.tabsHtml([['operations', '操作日志', D.opLogs.length], ['logins', '登录日志', D.loginLogs.length]], st.tab) + '</div>';
        var toolbar = '', tableHtml = '';

        if (st.tab === 'operations') {
          var mods = [];
          D.opLogs.forEach(function (l) { if (mods.indexOf(l.module) < 0) mods.push(l.module); });
          var rows = D.opLogs.filter(function (r) {
            if (st.q && (r.action + ' ' + r.target + ' ' + r.user + ' ' + r.trace).toLowerCase().indexOf(st.q) < 0) return false;
            if (st.module && r.module !== st.module) return false;
            if (st.result === 'ok' && !r.ok) return false;
            if (st.result === 'fail' && r.ok) return false;
            if (!inRange(r.time)) return false;
            return true;
          });
          var ofail = D.opLogs.filter(function (l) { return !l.ok; }).length;
          toolbar = '<div class="toolbar bordered">' + P.searchInput('搜索动作 / 对象 / trace') +
            P.select('fmodule', [['', '全部模块']].concat(mods.map(function (m) { return [m, m]; })), st.module) +
            P.select('fresult', [['', '全部结果'], ['ok', '成功'], ['fail', '失败']], st.result) +
            P.elDateRange('range', st.range, { shortcuts: 'audit', style: 'width:392px' }) +
            '<span class="spacer"></span><span class="chips">' + tag('operation 已发送 ' + (D.opLogs.length - ofail) + ' · 失败 ' + ofail, 'tag-green') + '</span></div>';
          var cols = [
            { title: '时间', tdCls: 'num nw', key: 'time' },
            { title: '操作人', render: function (r) { return userCell(r.user); } },
            { title: '模块', pri: 'lg', tdCls: 'mono', key: 'module' },
            { title: '动作', pri: 'md', tdCls: 'mono', key: 'action' },
            { title: '对象', pri: 'lg', render: function (r) { return '<span class="mono ellipsis" style="display:inline-block;max-width:200px;vertical-align:middle" title="' + esc(r.target) + '">' + esc(r.target) + '</span>'; } },
            { title: '结果', render: function (r) { return (r.ok ? pill(P.M.CH, 'success') : pill(P.M.CH, 'failed')) + ' <span class="mono muted num">' + r.code + '</span>'; } },
            { title: 'IP', pri: 'md', tdCls: 'mono', key: 'ip' },
            { title: '耗时', pri: 'xl', cls: 'r', tdCls: 'num r', render: function (r) { return r.cost + ' ms'; } },
            { title: 'trace_id', pri: 'lg', render: function (r) { return '<span class="addr"><code class="num">' + esc(r.trace.slice(0, 8)) + '…</code>' + copyBtn(r.trace) + '</span>'; } }
          ];
          tableHtml = P.table(cols, rows, { onRow: function () { /* 行点击在下方绑定 */ }, empty: '没有匹配的操作日志' });
        } else {
          toolbar = '<div class="toolbar bordered"><span class="muted" style="font-size:12.5px">回传状态</span>' +
            '<span class="chips">' + tag('login 已发送 ' + D.loginLogs.length + ' · 失败 0', 'tag-green') + '</span>' +
            '<span class="spacer"></span><span class="muted" style="font-size:12.5px">会话被基座结束、票据被拒等认证行为都会写入本表</span></div>';
          var lcols = [
            { title: '时间', tdCls: 'nw', key: 'time' },
            { title: '用户', tdCls: 'mono', key: 'user' },
            { title: '方式', render: function (l) { return l.way === 'sso' ? tag('基座登录互通', 'tag-blue') : tag('本地账号', ''); } },
            { title: '结果', render: function (l) { return pill(P.M.CH, l.ok ? 'success' : 'failed'); } },
            { title: '原因码', pri: 'md', render: function (l) { return '<span class="mono"' + (l.ok ? ' class="muted"' : ' style="color:var(--red-text)"') + '>' + esc(l.msg) + '</span>'; } },
            { title: 'IP', pri: 'lg', tdCls: 'mono', key: 'ip' },
            { title: '浏览器', pri: 'xl', key: 'ua' }
          ];
          tableHtml = P.table(lcols, D.loginLogs, { empty: '暂无登录记录' });
        }

        card.innerHTML = tabs + toolbar + '<div class="list-scroll">' + tableHtml + '</div>';
        $$('.tab', card).forEach(function (t) {
          t.onclick = function () { st.tab = t.dataset.tab; st.q = ''; st.module = ''; st.result = ''; st.range = ''; paint(); };
        });
        var dr = $('[data-el="daterange"]', card);
        if (dr) dr.onchange = function () { st.range = dr.value; paint(true); };   // Element Plus 日期时间范围
        var q = $('.js-q', card);
        if (q) {
          q.value = st.q;
          if (qFocus) { q.focus(); try { q.setSelectionRange(q.value.length, q.value.length); } catch (e) { /* ignore */ } }
          var timer;
          q.oninput = function () { clearTimeout(timer); timer = setTimeout(function () { st.q = q.value.trim().toLowerCase(); paint(true); }, 160); };
          q.onkeydown = function (e) { if (e.key === 'Escape') { q.value = ''; st.q = ''; paint(true); } };
        }
        var fm = $('select[name="fmodule"]', card);
        if (fm) fm.onchange = function () { st.module = fm.value; paint(true); };
        var fr = $('select[name="fresult"]', card);
        if (fr) fr.onchange = function () { st.result = fr.value; paint(true); };
        $$('tr.clickable', card).forEach(function (tr) {
          tr.onclick = function (e) {
            if (e.target.closest('button, a, .cp, .switch, .cbx, .el-box')) return;
            var id = Number(tr.dataset.row), log = null;
            D.opLogs.forEach(function (x) { if (x.id === id) log = x; });
            if (log) openOpDrawer(log);
          };
        });
        sc = $('.list-scroll', card);
        if (sc) sc.scrollTop = top;
        bindCopy(card);
      }
      paint();
    }
  });

  /* ============================================================
     /settings — 系统设置（query.tab ∈ 8 组，默认 general）
     ============================================================ */
  var ERR_RULES = 'AUTH_TOKEN_MISMATCH | token in login doesn\'t match\nNODE_UNREACHABLE    | dial tcp: i/o timeout\nTUNNEL_REJECTED     | proxy not registered on server';

  function section(ic, title, inner) { return '<div class="setting-section"><h4>' + icon(ic) + esc(title) + '</h4>' + inner + '</div>'; }
  function swRow(t, d, on) { return '<div class="switch-row"><div><b>' + esc(t) + '</b><span>' + esc(d) + '</span></div>' + P.switch(on) + '</div>'; }
  function numField(label, val, unit, hint) {
    return P.field(label, '<div class="input-group">' + P.input(label, '', { value: val }) + '<span class="suffix">' + esc(unit) + '</span></div>', { hint: hint });
  }
  function foot() {
    return '<div class="setting-section" style="position:sticky;bottom:0;z-index:2;display:flex;gap:8px;justify-content:flex-end;background:linear-gradient(180deg,rgba(255,255,255,.4),#fff 45%);margin-bottom:2px">' +
      '<button class="btn" data-act="reset">' + icon('rollback') + '重置</button>' +
      '<button class="btn btn-primary" data-act="save">' + icon('check') + '保存修改</button></div>';
  }
  function shipStat(v, label) { return '<div class="ship-stat"><b class="num">' + v + '</b><span>' + esc(label) + '</span></div>'; }
  function binOptions() {
    return D.binaries.map(function (b) {
      return [String(b.id), 'v' + b.version + ' · ' + b.platform + '/' + b.arch + (b.isDefault ? '（默认）' : '')];
    });
  }

  function gGeneral() {
    return section('sliders', '基本信息', '<div class="form-grid">' +
      P.field('系统名称', P.input('sysName', '', { value: 'FrpManager' })) +
      P.field('时区', P.select('tz', [['Asia/Shanghai', '(UTC+8) Asia/Shanghai · 北京'], ['UTC', 'UTC'], ['Asia/Tokyo', '(UTC+9) Asia/Tokyo · 东京']], 'Asia/Shanghai')) +
      P.field('语言', P.select('lang', [['zh-CN', '简体中文'], ['en-US', 'English (US)']], 'zh-CN')) +
      P.field('数据目录', P.input('datadir', '', { value: './var', disabled: true }), { hint: '随部署固定，界面只读' }) +
      P.field('访问地址', P.input('publicUrl', '', { value: 'http://127.0.0.1:3008' }), { hint: '用于拼接登录互通回调地址，例如 http://127.0.0.1:3008/#/sso-callback', full: true }) +
      '</div>') + foot();
  }

  function gEngine() {
    var defBin = D.binaries.filter(function (b) { return b.isDefault; })[0];
    return section('cpu', '进程管理', '<div class="form-grid">' +
      P.field('默认运行模式', P.select('mode', [['enhanced', '增强模式（推荐）'], ['native', '原生模式']], 'enhanced'), { hint: '增强模式叠加管理端口与日志；原生模式派生配置与原件完全一致' }) +
      P.field('默认 frpc 程序', P.select('bin', binOptions(), String(defBin ? defBin.id : '')), { hint: '导入配置时可按实例单独指定版本' }) +
      '</div>' +
      '<div style="display:grid;gap:10px;margin-top:14px">' + swRow('自动重启', '实例退出后按退避计划自动拉起，连续失败达到上限后停止并告警', true) + '</div>' +
      '<div class="form-grid" style="margin-top:14px">' +
      numField('退避上限', '300', '秒', '重启间隔逐次加倍，到此上限后停止重试') +
      numField('启动超时', '20', '秒', '超时视为启动失败，进入退避或报错') +
      P.field('管理端口池', P.input('ports', '', { value: '7401–7499', disabled: true }), { hint: '增强模式实例的管理 API 端口从此池分配，界面只读' }) +
      '</div>') +
      section('file-code', '环境与错误特征', '<div class="form-grid">' +
        P.field('透传环境变量白名单', P.input('envwl', '', { value: 'PATH, LANG, HTTPS_PROXY' }), { hint: '逗号分隔；只有名单内的变量会传给 frpc 子进程', full: true }) +
        P.field('错误特征库', '<textarea class="ftextarea mono" name="errrules" rows="4">' + esc(ERR_RULES) + '</textarea>', { hint: '每行一条，格式：错误码 | 特征。用于把 frpc 原始报错归因成原因码', full: true }) +
        '</div>') + foot();
  }

  function gMonitor() {
    return section('activity', '探测', '<div class="form-grid">' +
      numField('节点探测间隔', '30', '秒', 'TCP / TLS 探测全部节点') +
      '<div class="full" style="display:grid;gap:10px">' +
      swRow('本地服务探测', '探测隧道指向的本地端口，连续连接被拒时告警', true) +
      swRow('公网入口探测', '从外部访问对外开放地址，验证入口可达', true) +
      '</div></div>') +
      section('database', '指标保留', '<div class="form-grid">' +
        numField('原始指标保留', '48', '小时', '来自管理 API 轮询与 psutil 采样') +
        numField('小时聚合保留', '90', '天') +
        numField('日聚合保留', '365', '天', '到期由 cleanup 任务清理') +
        '</div>') +
      section('globe', '流量数据源', '<div class="form-grid">' +
        P.field('流量数据源', P.select('traffic', [['dashboard', 'frps dashboard API（仅自建节点）'], ['none', '无，不采集流量']], 'dashboard'), { hint: '购买的服务商节点没有 dashboard，流量列显示 —', full: true }) +
        '</div>') + foot();
  }

  function gNotify() {
    return section('bell', '通知策略', '<div style="display:grid;gap:10px">' + swRow('全局静默', '打开后所有告警只写入事件表，不推送任何渠道', false) + '</div>' +
      '<div class="form-grid" style="margin-top:14px">' +
      numField('最小通知间隔', '5', '分钟', '同一告警两次通知的最小间隔') +
      numField('聚合窗口', '60', '秒', '窗口内重复事件合并为一条通知') +
      '</div>' +
      '<div style="display:grid;gap:10px;margin-top:14px">' + swRow('critical 未确认升级', 'critical 告警 30 分钟未确认，再次通知全部渠道', true) + '</div>') + foot();
  }

  function gSecurity() {
    return section('shield', '会话与登录', '<div class="form-grid">' +
      numField('会话时长', '2', '小时', '超过后需重新登录，刷新令牌可续期') +
      numField('刷新令牌有效期', '7', '天') +
      '<div class="full">' + swRow('允许本地账号登录', '应急入口；影子用户没有本地口令，基座未配置时为唯一入口', true) + '</div>' +
      numField('登录失败锁定阈值', '5', '次', '连续失败达到阈值后锁定账号') +
      numField('锁定时长', '15', '分钟') +
      '</div>') +
      section('key', '审计与凭证', '<div class="form-grid">' +
        numField('审计日志保留', '180', '天', '本地审计表是完整留底，基座只承接三类回传') +
        P.field('允许显示凭证的角色', P.select('reveal', D.roles.map(function (r) { return [r.code, r.name]; }), 'R_ADMIN'), { hint: '对应 frp:config:reveal；每次显示都会写入审计日志' }) +
        '</div>') + foot();
  }

  function gPrism() {
    var pr = D.prism, sh = pr.shipper;
    return section('plug', '连接状态', '<div class="grid g-3" style="gap:10px">' +
      P.lamp('ok', '基座连接', esc(pr.base) + ' · 心跳 ' + esc(pr.heartbeat)) +
      P.lamp(pr.sso ? 'ok' : 'off', '登录互通', pr.sso ? '已开通 · 回调地址在基座逐个登记' : '未开通') +
      P.lamp('ok', '日志回传', '策略 ' + esc(sh.mode) + ' · 最近一批 ' + esc(sh.lastBatch)) + '</div>' +
      '<div style="margin-top:14px">' + P.kv([
        ['系统标识 appKey', '<span class="mono">' + esc(pr.appKey) + '</span>'],
        ['最近人员同步', '<span class="num">' + esc(pr.lastSync) + '</span>'],
        ['回传策略', '<span class="mono">' + esc(sh.mode) + '</span>'],
        ['心跳间隔', '<span class="num">60 秒</span>']
      ]) + '</div>' +
      '<div class="field" style="margin-top:14px"><label>接口权限 scopes（基座登记）</label><div class="chips">' +
      pr.scopes.map(function (s) { return tag(s, 'tag-mono'); }).join('') + '</div></div>') +
      P.notice('info', '配置在环境变量', 'PRISM_OPEN_BASE_URL / PRISM_OPEN_APP_KEY / PRISM_OPEN_APP_SECRET 只存在于 <b>.env</b>，界面不可修改；回调地址必须在基座「业务系统」里逐个登记。') +
      section('send', '日志回传', '<div class="ship-stats">' +
        shipStat(sh.sent, '已发送') + shipStat(sh.failed, '失败') + shipStat(sh.dropped, '丢弃') + shipStat(sh.buffered, '缓冲中') + '</div>' +
        '<div class="muted" style="font-size:12px;margin-top:10px">最近一批 ' + esc(sh.lastBatch) + ' · 缓冲满 100 条或间隔 5 秒即发送；失败按 1s → 60s 指数退避，最多 6 次，超限丢弃最旧并告警</div>' +
        '<div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">' +
        '<button class="btn btn-soft" data-act="prism-test">' + icon('plug') + '测试连接</button>' +
        '<button class="btn" data-act="prism-log">' + icon('send') + '发送测试日志</button>' +
        '<button class="btn" data-act="prism-sync">' + icon('users') + '立即同步人员</button></div>');
  }

  function gJobs() {
    var cols = [
      { title: '任务', render: function (j) { return '<b>' + esc(j.name) + '</b>'; } },
      { title: '计划', pri: 'md', tdCls: 'num nw', key: 'schedule' },
      { title: '说明', pri: 'lg', key: 'desc' },
      { title: '最近执行', tdCls: 'num nw', key: 'last' },
      { title: '状态', render: function (j) { return pill(P.M.CH, j.status); } },
      { title: '耗时', pri: 'md', cls: 'r', tdCls: 'num r', key: 'dur' }
    ];
    return section('list-checks', '周期任务', P.table(cols, D.jobs, {}) +
      '<div class="muted" style="font-size:12px;margin-top:10px">由 Celery beat 调度；engine 进程内的探测与守护任务不回传基座。</div>');
  }

  function gAbout() {
    return section('info', '关于 FrpManager',
      '<div style="display:flex;align-items:center;gap:14px;margin-bottom:16px"><div class="brand-logo" style="width:48px;height:48px;font-size:15px">FM</div>' +
      '<div><div style="font-weight:750;font-size:16px">FrpManager V1.0 · 设计阶段</div><div class="muted" style="font-size:12.5px">frp 穿透管理平台 · 导入即运行 · 原名不改</div></div></div>' +
      P.kv([
        ['默认 frpc 程序', 'v0.72.1'], ['基座 SDK', '<span class="mono">prism-open 0.1.0 · prism-sso 0.1.0</span>'],
        ['后端', 'Python 3.12 · Django 5'], ['前端', 'Vue 3.5 · Element Plus'],
        ['演示时间', '<span class="num">2026-12-16 10:30 (UTC+8)</span>'], ['数据说明', '全部为虚构演示数据']
      ]) +
      '<div class="muted" style="font-size:12.5px;margin-top:14px">文档中心 /docs/ · 原型 /prototype/ · 页面规格见 docs/modules.html</div>');
  }

  var GROUPS = { general: gGeneral, engine: gEngine, monitor: gMonitor, notify: gNotify, security: gSecurity, prism: gPrism, jobs: gJobs, about: gAbout };

  function prismTest() {
    P.simulate([
      { label: '检查配置', meta: 'PRISM_OPEN_* · .env' },
      { label: '换取访问令牌', meta: 'client_credentials' },
      { label: '读取系统信息', meta: 'open.system.me' },
      { label: '版本匹配', meta: 'prism-open 0.1.0' }
    ], { title: '测试基座连接', sub: esc(D.prism.base), doneText: '基座连接正常，基座侧「调用记录」应出现本次 open.system.me 调用' });
  }
  function prismSync() {
    P.simulate([
      { label: '拉取变更流水', meta: 'changes · 游标 2026-12-16 10:29' },
      { label: '比对影子用户', meta: '成员 ' + D.members.length + ' 人' },
      { label: '校准游标' }
    ], { title: '立即同步人员', sub: '变更流水为增量拉取，全量同步用 prism_full_sync', doneText: '人员已是最新：' + D.members.length + ' 名成员，无待应用变更', onDone: function (failed) {
      if (!failed) P.toast('success', '人员同步完成', '成员 ' + D.members.length + ' 人，无变更');
    } });
  }

  P.route('/settings', {
    title: '系统设置', menuKey: 'settings',
    render: function (el, params, query) {
      var NAV = [['general', 'sliders', '常规'], ['engine', 'cpu', '引擎'], ['monitor', 'activity', '监控'], ['notify', 'bell', '通知'], ['security', 'shield', '安全'], ['prism', 'shield-check', '基座接入'], ['jobs', 'list-checks', '后台任务'], ['about', 'info', '关于']];
      var valid = false;
      NAV.forEach(function (n) { if (n[0] === query.tab) valid = true; });
      var st = { tab: valid ? query.tab : 'general' };
      var navHtml = NAV.map(function (n) {
        return '<div class="item' + (n[0] === st.tab ? ' active' : '') + '" data-tab="' + n[0] + '">' + icon(n[1]) + n[2] + '</div>';
      }).join('');
      el.innerHTML = P.frame(
        P.pageHead('系统设置', '本地引擎、监控、通知与安全的默认值；基座接入的凭据只存在于环境变量。'),
        '<div class="settings-grid"><section class="card"><div class="settings-nav">' + navHtml + '</div></section><div class="settings-body"></div></div>',
        'lay-1');
      var body = $('.settings-body', el);

      function paintBody() {
        body.innerHTML = (GROUPS[st.tab] || gGeneral)();
        body.scrollTop = 0;
        $$('.switch', body).forEach(function (s) { s.onclick = function () { s.classList.toggle('on'); }; });
        $$('[data-act]', body).forEach(function (b) {
          var a = b.dataset.act;
          if (a === 'save') b.onclick = function () { P.toast('success', '设置已保存', '引擎类设置在下次实例启动时生效'); };
          else if (a === 'reset') b.onclick = function () { paintBody(); P.toast('info', '已还原', '恢复为上次保存的值（演示）'); };
          else if (a === 'prism-test') b.onclick = prismTest;
          else if (a === 'prism-log') b.onclick = function () { P.toast('success', '测试日志已发送', '到基座「业务日志」确认（约 5 秒内到达）'); };
          else if (a === 'prism-sync') b.onclick = prismSync;
        });
        bindCopy(body);
      }

      $$('.settings-nav .item', el).forEach(function (item) {
        item.onclick = function () {
          st.tab = item.dataset.tab;
          $$('.settings-nav .item', el).forEach(function (i2) { i2.classList.toggle('active', i2 === item); });
          paintBody();
        };
      });
      paintBody();
    }
  });
})(window.P);
