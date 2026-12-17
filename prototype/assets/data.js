/* ============================================================
   FrpManager 原型演示数据
   - 全部为虚构数据；example.com / .net / .org 为文档保留域名，服务商名称均为虚构
   - 演示时间冻结在 2026-12-16 10:30 (UTC+8)，保证各页面状态稳定
   - 趋势类数据用固定种子的伪随机生成，保证每次打开都一样
   ============================================================ */
window.P = window.P || {};
(function (P) {
  'use strict';
  P.NOW = new Date('2026-12-16T10:30:00+08:00');
  var D = P.DATA = {};

  /* ---------- 确定性伪随机（LCG） ---------- */
  function rng(seed) { var s = seed >>> 0; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  // 生成 n 个围绕 base 波动 ±amp 的点；dips: [[索引, 比例], …]
  function wave(n, base, amp, seed, dips) {
    var r = rng(seed), out = [];
    for (var i = 0; i < n; i++) {
      var v = base + (r() - 0.5) * 2 * amp;
      (dips || []).forEach(function (d) { if (i >= d[0] && i <= d[1]) v = typeof d[2] === 'function' ? d[2](v) : d[2]; });
      out.push(v == null ? null : Math.max(0, Math.round(v * 10) / 10));   // null = 无数据（例如探测失败），不能被 Math.max 压成 0
    }
    return out;
  }
  P.wave = wave;
  function hours(n) { var out = [], h = 11; for (var i = 0; i < n; i++) { out.push((h < 10 ? '0' : '') + h + ':00'); h = (h + 1) % 24; } return out; } // 24 点：昨日 11:00 → 今日 10:00
  D.HOURS24 = hours(24);

  D.currentUser = { name: '林晓', username: 'linxiao', role: '系统管理员', dept: '运维部', viaPrism: true, initials: '林' };

  /* ---------- frpc 程序 ---------- */
  D.binaries = [
    { id: 1, version: '0.72.1', platform: 'linux', arch: 'amd64', source: 'github', provider: '', size: '11.8 MB', sha: '9f3a7c21e4b0d58a', status: 'verified', isDefault: true, note: '最新稳定版，已对照官方校验文件', used: 5, time: '2026-12-12 09:20' },
    { id: 2, version: '0.61.2', platform: 'linux', arch: 'amd64', source: 'provider', provider: '云隧', size: '10.9 MB', sha: '4c81d0a97b3f2e16', status: 'verified', isDefault: false, note: '云隧要求 ≤ 0.61，随其面板下载', used: 3, time: '2026-11-28 15:02' },
    { id: 3, version: '0.72.1', platform: 'darwin', arch: 'arm64', source: 'github', provider: '', size: '12.1 MB', sha: 'b81d0f6a3c9e2d47', status: 'verified', isDefault: false, note: '开发机联调用', used: 0, time: '2026-12-12 09:25' },
    { id: 4, version: '0.72.1', platform: 'linux', arch: 'arm64', source: 'github', provider: '', size: '11.3 MB', sha: 'e5f6a7b8c9d0e1f2', status: 'unchecked', isDefault: false, note: '下载时未取到官方校验文件', used: 0, time: '2026-12-14 21:40' }
  ];

  /* ---------- 节点（frps 服务端） ---------- */
  D.nodes = [
    { id: 1, name: 'home-frps', host: 'home.example.com', port: 7000, provider: '自建', ptype: 'self', region: '上海 · 家宽', tls: true, protocol: 'tcp', status: 'reachable', latency: 12, expire: null, dashboard: true, geo: '203.0.113.10 · 中国 上海' },
    { id: 2, name: 'yunsui-sh-01', host: 'sh01.yunsui.example.net', port: 443, provider: '云隧', ptype: 'purchased', region: '上海', tls: true, protocol: 'tcp', status: 'reachable', latency: 38, expire: '2027-03-01', dashboard: false, geo: '203.0.113.24 · 中国 上海' },
    { id: 3, name: 'xinglian-bj-02', host: 'bj02.xinglian.example.org', port: 4433, provider: '星链穿透', ptype: 'purchased', region: '北京', tls: true, protocol: 'tcp', status: 'unreachable', latency: -1, expire: '2027-01-15', dashboard: false, geo: '203.0.113.37 · 中国 北京' },
    { id: 4, name: 'yunsui-hk-03', host: 'hk03.yunsui.example.net', port: 443, provider: '云隧', ptype: 'purchased', region: '香港', tls: true, protocol: 'tcp', status: 'reachable', latency: 326, expire: '2027-03-01', dashboard: false, geo: '203.0.113.52 · 中国 香港' }
  ];

  /* ---------- 实例（一个 frpc 进程） ---------- */
  // since：启动时间；upMin：运行分钟数；cpu / mem：当前占用
  D.instances = [
    { id: 1, name: 'home-nas', nid: 1, cfgId: 1, binId: 1, mode: 'enhanced', enabled: true, state: 'RUNNING', login: 'LOGGED_IN', pid: 48213, since: '12-04 06:12', upMin: 17448, restarts: 0, cpu: 1.2, mem: 18.4, tags: ['自建', '核心'], adminPort: 7401, errCode: '', errMsg: '', note: '家里 NAS 的全部对外服务' },
    { id: 2, name: 'office-pc', nid: 2, cfgId: 2, binId: 2, mode: 'native', enabled: true, state: 'RUNNING', login: 'LOGGED_IN', pid: 48290, since: '12-13 03:41', upMin: 4689, restarts: 1, cpu: 0.4, mem: 12.9, tags: ['云隧', '办公'], adminPort: null, errCode: '', errMsg: '', note: '云隧要求原生配置 + 指定版本客户端' },
    { id: 3, name: 'cam-rtmp', nid: 2, cfgId: 3, binId: 2, mode: 'native', enabled: true, state: 'RUNNING', login: 'LOGGED_IN', pid: 48301, since: '12-13 03:41', upMin: 4689, restarts: 0, cpu: 2.8, mem: 14.2, tags: ['云隧', '监控'], adminPort: null, errCode: '', errMsg: '', note: '摄像头推流' },
    { id: 4, name: 'lab-box', nid: 4, cfgId: 4, binId: 1, mode: 'enhanced', enabled: true, state: 'CRASHED', stateNote: '已停止自动重试', login: 'LOGIN_FAILED', pid: null, since: '10:04:58', upMin: null, restarts: 5, exit: 1, cpu: 0, mem: 0, tags: ['实验'], adminPort: 7404, errCode: 'AUTH_TOKEN_MISMATCH', errMsg: "login to the server failed: token in login doesn't match token from configuration", note: '' },
    { id: 5, name: 'media-srv', nid: 2, cfgId: 5, binId: 2, mode: 'enhanced', enabled: true, state: 'RUNNING', login: 'LOGGED_IN', pid: 48355, since: '10:05:00', upMin: 25, restarts: 0, cpu: 0.9, mem: 13.6, tags: ['云隧', '媒体'], adminPort: 7405, errCode: '', errMsg: '', note: '' },
    { id: 6, name: 'backup-node', nid: 1, cfgId: 6, binId: 1, mode: 'enhanced', enabled: true, state: 'STARTING', stateNote: '6 秒', login: 'NOT_LOGGED_IN', pid: 49120, since: '10:29:54', upMin: null, restarts: 0, cpu: 0.3, mem: 6.1, tags: ['自建'], adminPort: 7406, errCode: '', errMsg: '', note: '' },
    { id: 7, name: 'rpi-lab', nid: 1, cfgId: 7, binId: 1, mode: 'enhanced', enabled: false, state: 'STOPPED', login: null, pid: null, since: '12-15 18:02', upMin: null, restarts: 0, cpu: 0, mem: 0, tags: ['实验'], adminPort: 7407, errCode: '', errMsg: '', note: '周末实验用，平时停着' },
    { id: 8, name: 'ci-runner', nid: 3, cfgId: 8, binId: 1, mode: 'enhanced', enabled: true, state: 'BACKOFF', stateNote: '16 秒后重试', login: 'LOGIN_FAILED', pid: null, since: '10:12:06', upMin: null, restarts: 3, exit: 1, cpu: 0, mem: 0, tags: ['星链'], adminPort: 7408, errCode: 'NODE_UNREACHABLE', errMsg: 'dial tcp 203.0.113.37:4433: i/o timeout', note: '' },
    { id: 9, name: 'hk-grafana', nid: 4, cfgId: 9, binId: 1, mode: 'enhanced', enabled: true, state: 'RECONNECTING', stateNote: '第 4 次', login: 'NOT_LOGGED_IN', pid: 48410, since: '12-15 22:10', upMin: 744, restarts: 0, cpu: 0.6, mem: 11.0, tags: ['云隧'], adminPort: 7409, errCode: '', errMsg: '', note: '' }
  ];

  /* ---------- 隧道（name 为配置文件里的原名；full = user.name） ---------- */
  D.tunnels = [
    { id: 1, iid: 1, name: 'nas-web', full: 'lin.nas-web', kind: 'proxy', type: 'http', local: '127.0.0.1:5000', remote: 'https://nas.example.com', domains: ['nas.example.com'], status: 'ONLINE', latency: 14, tin: 1286, tout: 342, conns: 6, lopen: true, popen: true, enabled: true, plugin: '' },
    { id: 2, iid: 1, name: 'nas-ssh', full: 'lin.nas-ssh', kind: 'proxy', type: 'tcp', local: '127.0.0.1:22', remote: 'home.example.com:6022', rport: 6022, status: 'ONLINE', latency: 12, tin: 96, tout: 41, conns: 1, lopen: true, popen: true, enabled: true, plugin: '' },
    { id: 3, iid: 1, name: 'jellyfin', full: 'lin.jellyfin', kind: 'proxy', type: 'http', local: '127.0.0.1:8096', remote: 'https://jellyfin.example.com', domains: ['jellyfin.example.com'], status: 'ONLINE', latency: 15, tin: 4820, tout: 918, conns: 2, lopen: true, popen: true, enabled: true, plugin: '' },
    { id: 4, iid: 1, name: 'ha', full: 'lin.ha', kind: 'proxy', type: 'https', local: '127.0.0.1:8123', remote: 'https://ha.example.com', domains: ['ha.example.com'], status: 'ONLINE', latency: 13, tin: 214, tout: 60, conns: 3, lopen: true, popen: true, enabled: true, plugin: '' },
    { id: 5, iid: 2, name: 'rdp-win', full: 'u88213.rdp-win', kind: 'proxy', type: 'tcp', local: '127.0.0.1:3389', remote: 'sh01.yunsui.example.net:6022', rport: 6022, status: 'ONLINE', latency: 41, tin: null, tout: null, conns: null, lopen: true, popen: true, enabled: true, plugin: '' },
    { id: 6, iid: 2, name: 'ssh-dev', full: 'u88213.ssh-dev', kind: 'proxy', type: 'tcp', local: '127.0.0.1:2222', remote: 'sh01.yunsui.example.net:6023', rport: 6023, status: 'ONLINE', latency: 39, tin: null, tout: null, conns: null, lopen: true, popen: true, enabled: true, plugin: '' },
    { id: 7, iid: 2, name: 'gitlab', full: 'u88213.gitlab', kind: 'proxy', type: 'http', local: '127.0.0.1:8088', remote: 'https://git-lab.example.com', domains: ['git-lab.example.com'], status: 'ONLINE', latency: 44, tin: null, tout: null, conns: null, lopen: true, popen: true, enabled: true, plugin: '' },
    { id: 8, iid: 3, name: 'cam-rtmp', full: 'u88213.cam-rtmp', kind: 'proxy', type: 'tcp', local: '127.0.0.1:1935', remote: 'sh01.yunsui.example.net:6030', rport: 6030, status: 'ONLINE', latency: 40, tin: null, tout: null, conns: null, lopen: false, popen: true, enabled: true, plugin: '' },
    { id: 9, iid: 3, name: 'cam-hls', full: 'u88213.cam-hls', kind: 'proxy', type: 'http', local: '127.0.0.1:8080', remote: 'https://cam.example.com', domains: ['cam.example.com'], status: 'CHECK_FAILED', err: 'health check failed: connection refused (127.0.0.1:8080)', latency: null, tin: null, tout: null, conns: null, lopen: false, popen: false, enabled: true, plugin: '' },
    { id: 10, iid: 4, name: 'lab-ssh', full: 'labman.lab-ssh', kind: 'proxy', type: 'tcp', local: '127.0.0.1:2224', remote: 'hk03.yunsui.example.net:6081', rport: 6081, status: 'UNKNOWN', latency: null, tin: null, tout: null, conns: null, lopen: true, popen: null, enabled: true, plugin: '' },
    { id: 11, iid: 4, name: 'lab-web', full: 'labman.lab-web', kind: 'proxy', type: 'http', local: '127.0.0.1:8081', remote: 'https://lab.example.com', domains: ['lab.example.com'], status: 'UNKNOWN', latency: null, tin: null, tout: null, conns: null, lopen: true, popen: null, enabled: true, plugin: '' },
    { id: 12, iid: 5, name: 'media', full: 'u88213.media', kind: 'proxy', type: 'http', local: '127.0.0.1:8096', remote: 'https://media.example.com', domains: ['media.example.com'], status: 'START_ERROR', err: 'proxy [media] not registered on server（隧道名未在服务商处登记）', latency: null, tin: null, tout: null, conns: null, lopen: true, popen: false, enabled: true, plugin: '' },
    { id: 13, iid: 5, name: 'emby', full: 'u88213.emby', kind: 'proxy', type: 'tcp', local: '127.0.0.1:8096', remote: 'sh01.yunsui.example.net:6024', rport: 6024, status: 'ONLINE', latency: 38, tin: null, tout: null, conns: null, lopen: true, popen: true, enabled: true, plugin: '' },
    { id: 14, iid: 6, name: 'backup-sync', full: 'lin.backup-sync', kind: 'proxy', type: 'stcp', local: '127.0.0.1:873', remote: '（secret tcp，由 visitor 接入）', status: 'STARTING', latency: null, tin: null, tout: null, conns: null, lopen: true, popen: null, enabled: true, plugin: '' },
    { id: 15, iid: 6, name: 'files-xtp', full: 'lin.files-xtp', kind: 'proxy', type: 'xtcp', local: '127.0.0.1:445', remote: '（p2p，由 visitor 接入）', status: 'STARTING', latency: null, tin: null, tout: null, conns: null, lopen: false, popen: null, enabled: true, plugin: '' },
    { id: 16, iid: 7, name: 'pi-ssh', full: 'lin.pi-ssh', kind: 'proxy', type: 'tcp', local: '127.0.0.1:2223', remote: 'home.example.com:6023', rport: 6023, status: 'UNKNOWN', latency: null, tin: null, tout: null, conns: null, lopen: false, popen: null, enabled: true, plugin: '' },
    { id: 17, iid: 7, name: 'pi-web', full: 'lin.pi-web', kind: 'proxy', type: 'http', local: '127.0.0.1:80', remote: 'https://pi.example.com', domains: ['pi.example.com'], status: 'DISABLED', latency: null, tin: null, tout: null, conns: null, lopen: false, popen: null, enabled: false, plugin: '' },
    { id: 18, iid: 8, name: 'runner-api', full: 'ci.runner-api', kind: 'proxy', type: 'tcp', local: '127.0.0.1:8081', remote: 'bj02.xinglian.example.org:6081', rport: 6081, status: 'OFFLINE', latency: -1, tin: null, tout: null, conns: null, lopen: true, popen: false, enabled: true, plugin: '' },
    { id: 19, iid: 8, name: 'runner-ssh', full: 'ci.runner-ssh', kind: 'proxy', type: 'tcp', local: '127.0.0.1:22', remote: 'bj02.xinglian.example.org:6082', rport: 6082, status: 'OFFLINE', latency: -1, tin: null, tout: null, conns: null, lopen: true, popen: false, enabled: true, plugin: '' },
    { id: 20, iid: 9, name: 'grafana', full: 'ops.grafana', kind: 'proxy', type: 'http', local: '127.0.0.1:3000', remote: 'https://grafana-lab.example.com', domains: ['grafana-lab.example.com'], status: 'OFFLINE', latency: null, tin: null, tout: null, conns: null, lopen: true, popen: false, enabled: true, plugin: '' },
    { id: 21, iid: 9, name: 'prometheus', full: 'ops.prometheus', kind: 'proxy', type: 'http', local: '127.0.0.1:9090', remote: 'https://prom-lab.example.com', domains: ['prom-lab.example.com'], status: 'OFFLINE', latency: null, tin: null, tout: null, conns: null, lopen: true, popen: false, enabled: true, plugin: '' },
    { id: 22, iid: 9, name: 'nas-visitor', full: 'ops.nas-visitor', kind: 'visitor', type: 'stcp', local: '→ lin.backup-sync', remote: '127.0.0.1:9527', status: 'OFFLINE', latency: null, tin: null, tout: null, conns: null, lopen: null, popen: null, enabled: true, plugin: '' }
  ];

  /* ---------- 配置文件 ---------- */
  D.configs = [
    { id: 1, name: 'frpc-home-nas.toml', format: 'toml', version: 3, status: 'active', iid: 1, nid: 1, tunnels: 4, updated: '2026-12-04 06:10', by: '林晓', sha: '9f3a7c21e4b0d58a', size: '1.2 KB', source: 'upload', versions: [
      { no: 3, time: '2026-12-04 06:10', by: '林晓', note: '新增 ha 隧道；nas-web 更换域名' },
      { no: 2, time: '2026-11-18 21:44', by: '林晓', note: 'jellyfin 本地端口 8096 → 8097（后又改回）' },
      { no: 1, time: '2026-11-02 09:12', by: '林晓', note: '首次导入' }] },
    { id: 2, name: 'yunsui-office.ini', format: 'ini', version: 1, status: 'active', iid: 2, nid: 2, tunnels: 3, updated: '2026-11-28 15:00', by: '林晓', sha: '4c81d0a97b3f2e16', size: '0.9 KB', source: 'upload', versions: [{ no: 1, time: '2026-11-28 15:00', by: '林晓', note: '服务商面板导出' }] },
    { id: 3, name: 'yunsui-cam.ini', format: 'ini', version: 2, status: 'active', iid: 3, nid: 2, tunnels: 2, updated: '2026-12-10 11:30', by: '陈默', sha: 'a02e8d7c6b5a4938', size: '0.7 KB', source: 'upload', versions: [
      { no: 2, time: '2026-12-10 11:30', by: '陈默', note: '新增 cam-hls' }, { no: 1, time: '2026-11-28 15:20', by: '林晓', note: '首次导入' }] },
    { id: 4, name: 'lab-box.toml', format: 'toml', version: 2, status: 'active', drift: true, checked: '今日 04:10', iid: 4, nid: 4, tunnels: 2, updated: '2026-12-09 14:02', by: '陈默', sha: 'c13f9e8d7c6b5a49', size: '1.0 KB', source: 'paste', versions: [
      { no: 2, time: '2026-12-09 14:02', by: '陈默', note: 'token 更新（服务商重置）' }, { no: 1, time: '2026-12-01 10:15', by: '陈默', note: '首次导入' }] },
    { id: 5, name: 'yunsui-media.toml', format: 'toml', version: 1, status: 'active', iid: 5, nid: 2, tunnels: 2, updated: '2026-12-16 10:04', by: '林晓', sha: 'b81d0f6a3c9e2d47', size: '0.8 KB', source: 'upload', versions: [{ no: 1, time: '2026-12-16 10:04', by: '林晓', note: '首次导入（隧道名与服务商面板不一致，待核对）' }] },
    { id: 6, name: 'frpc-backup.toml', format: 'toml', version: 1, status: 'active', iid: 6, nid: 1, tunnels: 2, updated: '2026-12-16 10:29', by: '林晓', sha: 'e5f6a7b8c9d0e1f2', size: '0.6 KB', source: 'upload', versions: [{ no: 1, time: '2026-12-16 10:29', by: '林晓', note: '首次导入' }] },
    { id: 7, name: 'frpc-rpi.toml', format: 'toml', version: 4, status: 'active', iid: 7, nid: 1, tunnels: 2, updated: '2026-12-15 18:00', by: '周宁', sha: '04b5c6d7e8f9a0b1', size: '0.5 KB', source: 'upload', versions: [
      { no: 4, time: '2026-12-15 18:00', by: '周宁', note: '停用 pi-web' }, { no: 3, time: '2026-12-12 10:00', by: '周宁', note: '' }, { no: 2, time: '2026-12-08 10:00', by: '周宁', note: '' }, { no: 1, time: '2026-12-01 10:00', by: '周宁', note: '首次导入' }] },
    { id: 8, name: 'xinglian-ci.yaml', format: 'yaml', version: 1, status: 'active', iid: 8, nid: 3, tunnels: 2, updated: '2026-12-11 16:40', by: '陈默', sha: '7a1b2c3d4e5f6071', size: '0.9 KB', source: 'upload', versions: [{ no: 1, time: '2026-12-11 16:40', by: '陈默', note: '首次导入' }] },
    { id: 9, name: 'frpc-hk-grafana.json', format: 'json', version: 2, status: 'active', iid: 9, nid: 4, tunnels: 3, updated: '2026-12-13 09:05', by: '林晓', sha: '1f2e3d4c5b6a7980', size: '1.4 KB', source: 'paste', versions: [
      { no: 2, time: '2026-12-13 09:05', by: '林晓', note: '新增 nas-visitor' }, { no: 1, time: '2026-12-03 09:00', by: '林晓', note: '首次导入' }] },
    { id: 10, name: 'frpc-old-gateway.toml', format: 'toml', version: 2, status: 'archived', iid: null, nid: 1, tunnels: 3, updated: '2026-10-20 10:00', by: '林晓', sha: '0a9b8c7d6e5f4a3b', size: '1.1 KB', source: 'upload', versions: [{ no: 2, time: '2026-10-20 10:00', by: '林晓', note: '归档' }, { no: 1, time: '2026-08-02 10:12', by: '林晓', note: '首次导入' }] },
    { id: 11, name: 'draft-iot-gw.toml', format: 'toml', version: 1, status: 'invalid', iid: null, nid: null, tunnels: 0, updated: '2026-12-15 16:22', by: '周宁', sha: '9c0d1e2f3a4b5c6d', size: '0.4 KB', source: 'paste', versions: [{ no: 1, time: '2026-12-15 16:22', by: '周宁', note: '解析失败：第 14 行缺少引号' }] }
  ];

  /* frpc 最新稳定版（binaries.check_update 每日检查的演示结果；提醒但不自动升级） */
  D.binaryUpdate = { available: true, version: '0.72.2', published: '2026-12-10' };

  /* ---------- 事件流 ---------- */
  D.events = [
    { id: 15, iid: 4, tid: null, time: '04:10:00', level: 'warn', kind: 'config', code: 'CONFIG_DRIFT', msg: '漂移巡检：原件 SHA-256 与版本 v2 记录不一致，文件在库外被修改' },
    { id: 1, iid: 6, tid: null, time: '10:29:54', level: 'info', kind: 'lifecycle', code: 'START', msg: '启动 frpc（v0.72.1 · 增强模式 · PID 49120）' },
    { id: 2, iid: 9, tid: null, time: '10:29:41', level: 'warn', kind: 'login', code: 'RECONNECT', msg: '与 frps 的控制连接断开，第 4 次重连中' },
    { id: 3, iid: 8, tid: null, time: '10:29:12', level: 'error', kind: 'login', code: 'NODE_UNREACHABLE', msg: 'dial tcp 203.0.113.37:4433: i/o timeout，16 秒后重试' },
    { id: 4, iid: 1, tid: 1, time: '10:22:08', level: 'info', kind: 'proxy', code: '', msg: '[nas-web] this proxy is working now' },
    { id: 5, iid: 5, tid: 12, time: '10:21:40', level: 'error', kind: 'alert', code: 'tunnel_offline', msg: '告警触发：隧道离线 · media' },
    { id: 6, iid: 4, tid: null, time: '10:12:36', level: 'error', kind: 'lifecycle', code: 'STOP_RETRY', msg: '连续 5 次在同一处失败，已停止自动重试' },
    { id: 7, iid: 8, tid: null, time: '10:12:06', level: 'error', kind: 'lifecycle', code: 'CRASH', msg: 'frpc 退出（exit code 1），进入退避重启' },
    { id: 8, iid: 5, tid: 12, time: '10:05:02', level: 'error', kind: 'proxy', code: 'TUNNEL_REJECTED', msg: '[media] start error: proxy [media] not registered on server' },
    { id: 9, iid: 5, tid: null, time: '10:05:00', level: 'info', kind: 'login', code: 'LOGIN_OK', msg: 'login to server success, get run id [b7d2e40a9]' },
    { id: 10, iid: 4, tid: null, time: '10:04:58', level: 'error', kind: 'login', code: 'AUTH_TOKEN_MISMATCH', msg: "login to the server failed: token in login doesn't match token from configuration" },
    { id: 11, iid: 5, tid: null, time: '10:04:20', level: 'info', kind: 'config', code: 'IMPORT', msg: '导入配置 yunsui-media.toml（v1），不变量校验通过' },
    { id: 12, iid: 1, tid: null, time: '10:04:12', level: 'info', kind: 'lifecycle', code: 'RELOAD', msg: '热重载完成：4 条隧道全部在线' },
    { id: 13, iid: 7, tid: null, time: '12-15 18:02', level: 'info', kind: 'lifecycle', code: 'STOP', msg: '用户手动停止实例' },
    { id: 14, iid: 1, tid: 2, time: '12-15 03:17', level: 'info', kind: 'config', code: 'APPLY', msg: '应用配置版本 v3（热重载）' }
  ];

  /* ---------- frpc 日志（每行 [时间, 级别, 内容]；第四项可选，标记事件类型） ---------- */
  D.logs = {
    1: [
      ['10:29:57.102', 'I', '[nas-web] [9f3c21e1] get a new work connection: 203.0.113.10:51234'],
      ['10:29:41.330', 'I', '[jellyfin] [9f3c21e1] get a new work connection: 203.0.113.10:51235'],
      ['10:28:16.874', 'I', '[nas-web] [9f3c21e1] get a new work connection: 203.0.113.10:51233'],
      ['10:22:08.411', 'I', '[nas-web] [9f3c21e1] this proxy is working now', 'proxy'],
      ['10:17:41.205', 'I', '[client/service.go:389] [9f3c21e1] login to server success, get run id [9f3c21e1]', 'login'],
      ['10:17:40.118', 'W', '[client/control.go:522] [9f3c21e1] connection with server closed, retry to connect…', 'login'],
      ['10:04:12.907', 'I', '[client/control.go:168] [9f3c21e1] [ha] proxy registered success', 'proxy'],
      ['10:04:12.902', 'I', '[client/control.go:168] [9f3c21e1] [jellyfin] proxy registered success', 'proxy'],
      ['10:04:12.898', 'I', '[client/control.go:168] [9f3c21e1] [nas-ssh] proxy registered success', 'proxy'],
      ['10:04:12.890', 'I', '[client/control.go:168] [9f3c21e1] [nas-web] proxy registered success', 'proxy'],
      ['10:04:12.884', 'I', '[proxy/proxy_manager.go:173] [9f3c21e1] proxy added: [nas-web nas-ssh jellyfin ha]'],
      ['10:04:12.311', 'I', '[client/service.go:389] [9f3c21e1] login to server success, get run id [9f3c21e1]', 'login'],
      ['10:04:12.300', 'I', 'start frpc service for config file [runtime/1/frpc.toml] with aggregated configuration']
    ],
    5: [
      ['10:21:40.012', 'W', '[media] [b7d2e40a9] proxy is not working, status: start error', 'proxy'],
      ['10:05:02.918', 'E', '[client/control.go:164] [b7d2e40a9] [media] start error: proxy [media] not registered on server', 'proxy'],
      ['10:05:02.112', 'I', '[client/control.go:168] [b7d2e40a9] [emby] proxy registered success', 'proxy'],
      ['10:05:00.842', 'I', '[client/service.go:389] [b7d2e40a9] login to server success, get run id [b7d2e40a9]', 'login'],
      ['10:05:00.001', 'I', 'start frpc service for config file [runtime/5/frpc.toml] with aggregated configuration']
    ],
    4: [
      ['10:12:35.900', 'I', 'frpc service for config file [runtime/4/frpc.toml] stopped'],
      ['10:12:35.884', 'E', 'login to the server failed: token in login doesn\'t match token from configuration. With loginFailExit enabled, no additional retries will be attempted', 'login'],
      ['10:12:35.100', 'I', 'start frpc service for config file [runtime/4/frpc.toml] with aggregated configuration'],
      ['10:06:02.330', 'E', 'login to the server failed: token in login doesn\'t match token from configuration. With loginFailExit enabled, no additional retries will be attempted', 'login'],
      ['10:04:58.001', 'I', 'start frpc service for config file [runtime/4/frpc.toml] with aggregated configuration']
    ],
    8: [
      ['10:29:12.410', 'E', 'dial tcp 203.0.113.37:4433: i/o timeout', 'login'],
      ['10:28:41.220', 'E', 'dial tcp 203.0.113.37:4433: i/o timeout', 'login'],
      ['10:28:10.018', 'E', 'dial tcp 203.0.113.37:4433: i/o timeout', 'login'],
      ['10:12:06.330', 'E', 'login to the server failed: dial tcp 203.0.113.37:4433: i/o timeout', 'login']
    ],
    9: [
      ['10:29:41.118', 'W', '[client/control.go:522] [d2c4b6a8] connection with server closed, retry to connect…', 'login'],
      ['10:29:12.905', 'W', '[client/service.go:372] [d2c4b6a8] login to server failed: read tcp 203.0.113.52:443→203.0.113.8:50123: i/o timeout', 'login'],
      ['10:28:41.330', 'W', '[client/control.go:522] [d2c4b6a8] connection with server closed, retry to connect…', 'login'],
      ['10:28:10.204', 'I', '[client/service.go:389] [d2c4b6a8] login to server success, get run id [d2c4b6a8]', 'login']
    ],
    2: [
      ['10:20:14.002', 'I', '[rdp-win] [a1b2c3d4] get a new work connection: 203.0.113.24:40021'],
      ['03:41:20.117', 'I', '[client/service.go:389] [a1b2c3d4] login to server success, get run id [a1b2c3d4]', 'login'],
      ['03:41:19.900', 'W', 'ini format is deprecated and the support will be removed in the future, please use yaml/json/toml format instead!'],
      ['03:41:19.880', 'I', 'start frpc service for config file [configs/2/v1/original.ini]']
    ]
  };

  /* ---------- 告警 ---------- */
  D.alerts = [
    { id: 1, severity: 'critical', state: 'firing', title: '节点不可达', target: '星链 · 北京 02', rule: 'node_unreachable', since: '10:12', last: '10:29', notify: 3, detail: '连续 3 次探测失败：dial tcp 203.0.113.37:4433: i/o timeout。该节点上的实例 ci-runner 无法登录。' },
    { id: 2, severity: 'critical', state: 'firing', title: '实例未运行', target: 'ci-runner', rule: 'instance_not_running', since: '10:13', last: '10:29', notify: 2, detail: '期望保持运行，但实例处于「等待重启」已超过 60 秒。原因：NODE_UNREACHABLE。' },
    { id: 3, severity: 'critical', state: 'firing', title: '登录失败', target: 'lab-box', rule: 'instance_login_failed', since: '09:58', last: '10:12', notify: 4, detail: 'AUTH_TOKEN_MISMATCH：token in login doesn\'t match token from configuration。已连续 5 次失败并停止自动重试，请导入服务商最新的配置。' },
    { id: 4, severity: 'critical', state: 'firing', title: '隧道离线', target: 'media（media-srv）', rule: 'tunnel_offline', since: '10:05', last: '10:21', notify: 3, detail: 'TUNNEL_REJECTED：proxy [media] not registered on server。隧道名与服务商面板登记的不一致 —— 配置里的名字是原样保留的，请在面板核对。' },
    { id: 5, severity: 'warn', state: 'firing', title: '隧道离线', target: 'grafana、prometheus（hk-grafana）', rule: 'tunnel_offline', since: '10:21', last: '10:29', notify: 1, detail: '实例重连中，2 条隧道离线超过 90 秒。' },
    { id: 6, severity: 'warn', state: 'acknowledged', title: '本地服务未监听', target: 'cam-rtmp（127.0.0.1:1935）', rule: 'local_service_down', since: '09:48', last: '10:29', notify: 2, ackBy: '林晓', ackNote: '推流服务周末停机，周一恢复', detail: '隧道在线，但本地 127.0.0.1:1935 连续 3 次连接被拒。' },
    { id: 7, severity: 'warn', state: 'firing', title: '节点延迟偏高', target: '云隧 · 香港 03', rule: 'node_latency', since: '09:30', last: '10:29', notify: 1, detail: '5 分钟平均延迟 326 ms（阈值 300 ms）。' },
    { id: 11, severity: 'warn', state: 'firing', title: '配置原件变动', target: 'lab-box', rule: 'config_drift', since: '04:10', last: '04:10', notify: 1, detail: '每日巡检发现数据目录里的原件与版本 v2 记录哈希不一致；请核对文件来源，或将其作为新版本重新导入。' },
    { id: 8, severity: 'warn', state: 'resolved', title: '重连风暴', target: 'lab-box', rule: 'instance_reconnect_storm', since: '08:52', last: '09:10', notify: 2, detail: '10 分钟内重连 11 次，09:10 后恢复。' },
    { id: 9, severity: 'critical', state: 'resolved', title: '公网入口不可达', target: 'nas-web（home-nas）', rule: 'public_endpoint_down', since: '03:14', last: '03:26', notify: 2, detail: '家宽维护期间入口不可达，03:26 恢复。' },
    { id: 10, severity: 'info', state: 'resolved', title: '基座连接异常', target: 'Prism 基座', rule: 'base_degraded', since: '昨 22:40', last: '昨 22:52', notify: 1, detail: '基座升级，心跳连续失败 5 分钟；期间本地会话不受影响。' }
  ];

  D.alertRules = [
    { id: 1, code: 'instance_not_running', name: '实例未运行', desc: '期望保持运行的实例不在「运行中 / 重连中」', cond: '持续 60 秒', severity: 'critical', scope: '全部实例', enabled: true, channels: ['站内', '邮件', '企业微信'] },
    { id: 2, code: 'instance_login_failed', name: '登录失败', desc: '登录状态为失败，或因登录类错误进入启动失败', cond: '持续 60 秒', severity: 'critical', scope: '全部实例', enabled: true, channels: ['站内', '邮件', '企业微信'] },
    { id: 3, code: 'instance_crash_loop', name: '频繁崩溃', desc: '实例反复崩溃重启', cond: '10 分钟内 ≥ 5 次', severity: 'critical', scope: '全部实例', enabled: true, channels: ['站内', '企业微信'] },
    { id: 4, code: 'tunnel_offline', name: '隧道离线', desc: '隧道状态为离线 / 启动被拒 / 健康检查失败', cond: '持续 90 秒（启动被拒立即）', severity: 'critical', scope: '全部隧道', enabled: true, channels: ['站内', '邮件', '企业微信'] },
    { id: 5, code: 'instance_reconnect_storm', name: '重连风暴', desc: '短时间内反复重连服务端', cond: '10 分钟内 ≥ 10 次', severity: 'warn', scope: '全部实例', enabled: true, channels: ['站内'] },
    { id: 6, code: 'node_unreachable', name: '节点不可达', desc: 'frps 地址 TCP 探测连续失败', cond: '连续 3 次', severity: 'critical', scope: '全部节点', enabled: true, channels: ['站内', '邮件', '企业微信'] },
    { id: 7, code: 'node_latency', name: '节点延迟偏高', desc: '节点平均延迟超过阈值', cond: '5 分钟均值 > 300 ms', severity: 'warn', scope: '全部节点', enabled: true, channels: ['站内'] },
    { id: 8, code: 'local_service_down', name: '本地服务未监听', desc: '隧道在线但本地端口连不上', cond: '连续 3 次', severity: 'warn', scope: '全部隧道', enabled: true, channels: ['站内', '邮件'] },
    { id: 9, code: 'public_endpoint_down', name: '公网入口不可达', desc: '对外开放的地址从外部连不上', cond: '连续 3 次', severity: 'critical', scope: '全部隧道', enabled: true, channels: ['站内', '邮件', '企业微信'] },
    { id: 10, code: 'engine_offline', name: '引擎离线', desc: 'frp-engine 守护进程心跳缺失', cond: '15 秒', severity: 'critical', scope: '系统', enabled: true, channels: ['站内', '邮件', '企业微信'] },
    { id: 11, code: 'instance_error', name: '启动失败', desc: '实例因配置或程序问题无法启动', cond: '进入 ERROR 即触发', severity: 'critical', scope: '全部实例', enabled: true, channels: ['站内', '企业微信'] },
    { id: 12, code: 'invariant_broken', name: '不变量校验失败', desc: '派生配置与原件的服务端可见投影不一致', cond: '立即', severity: 'critical', scope: '系统', enabled: true, channels: ['站内', '邮件', '企业微信'] },
    { id: 13, code: 'base_degraded', name: '基座连接异常', desc: 'Prism 基座心跳或开放接口不可达', cond: '连续 5 分钟', severity: 'info', scope: '系统', enabled: true, channels: ['站内'] },
    { id: 14, code: 'config_drift', name: '配置原件变动', desc: '漂移巡检发现库内记录与数据目录里的原件不一致', cond: '巡检发现即触发', severity: 'warn', scope: '全部配置', enabled: true, channels: ['站内', '邮件'] }
  ];

  D.channels = [
    { id: 1, name: '站内通知', type: 'builtin', to: '所有在线用户 · 铃铛与 WebSocket', enabled: true, last: '-', lastTime: '-' },
    { id: 2, name: '运维邮箱', type: 'email', to: 'smtp.example.com:465 · ops@example.com', enabled: true, last: 'success', lastTime: '10:21' },
    { id: 3, name: '运维群机器人', type: 'wecom', to: 'qyapi.example.com/cgi-bin/webhook/send?key=••••a9f3', enabled: true, last: 'success', lastTime: '10:21' },
    { id: 4, name: '手机推送', type: 'bark', to: 'api.day.app ••••7c21', enabled: false, last: 'success', lastTime: '12-15 18:02' },
    { id: 5, name: '备用 Webhook', type: 'webhook', to: 'hooks.example.com/frpmgr ••••0b1d', enabled: true, last: 'failed', lastTime: '10:05' }
  ];

  D.silences = [
    { id: 1, match: '实例 rpi-lab · 全部规则', until: '长期（手动提前结束）', by: '林晓', since: '12-11 09:00', note: '实验实例，周末才开' },
    { id: 2, match: '节点 yunsui-hk-03 · node_latency', until: '今日 23:59', by: '陈默', since: '今日 09:35', note: '服务商已知跨境抖动，维护中' }
  ];

  /* ---------- 成员与角色 ---------- */
  D.roles = [
    { id: 1, name: '系统管理员', code: 'R_ADMIN', desc: '全部权限，含成员角色、系统设置、凭证显示', count: 1, perms: 26 },
    { id: 2, name: '运维', code: 'R_OPS', desc: '实例启停、导入配置、日志监控、处理告警', count: 1, perms: 18 },
    { id: 3, name: '只读', code: 'R_VIEWER', desc: '只能查看，不能做任何写操作', count: 1, perms: 9 }
  ];
  D.members = [
    { id: 1, name: '林晓', username: 'linxiao', dept: '运维部', roles: [1], source: 'prism', ssoId: 12, lastLogin: '今日 08:52', status: 'active' },
    { id: 2, name: '陈默', username: 'chenmo', dept: '运维部', roles: [2], source: 'prism', ssoId: 15, lastLogin: '今日 09:31', status: 'active' },
    { id: 3, name: '周宁', username: 'zhouning', dept: '研发部', roles: [3], source: 'prism', ssoId: 23, lastLogin: '昨 18:03', status: 'active' },
    { id: 4, name: 'fm-admin', username: 'fm-admin', dept: '—', roles: [1], source: 'local', ssoId: null, lastLogin: '12-01 09:00', status: 'active' }
  ];
  D.PERM_GROUPS = [
    ['实例 frp:instance', ['list 查看列表', 'view 查看详情', 'start 启动', 'stop 停止', 'restart 重启', 'reload 热重载', 'create 创建', 'update 编辑', 'delete 删除']],
    ['配置 frp:config', ['list 查看列表', 'view 查看内容', 'reveal 显示明文', 'edit 编辑 / 应用 / 回滚', 'import 导入', 'export 导出']],
    ['隧道 frp:tunnel', ['list 查看列表', 'view 查看详情']],
    ['节点 frp:node', ['list 查看列表', 'view 查看详情', 'probe 探测', 'update 编辑']],
    ['监控 frp:monitor', ['view 查看监控']],
    ['告警 frp:alert', ['list 查看事件', 'ack 确认 / 静默', 'manage 规则与渠道']],
    ['日志 frp:log', ['view 查看日志', 'export 导出']],
    ['程序 frp:binary', ['manage 上传 / 下载 / 删除']],
    ['成员 frp:member', ['list 查看成员', 'manage 分配角色']],
    ['审计 frp:audit', ['list 查看审计日志']],
    ['设置 frp:setting', ['view 查看设置', 'manage 修改设置']]
  ];

  /* ---------- 审计 ---------- */
  D.opLogs = [
    { id: 1, time: '10:29:52', user: '林晓', module: 'frp.config', action: 'config.import', target: 'cfg:frpc-backup.toml', ok: true, code: 0, ip: '192.168.5.20', cost: 214, trace: 'a1b2c3d4e5f60718', params: '{"name": "frpc-backup.toml", "run_mode": "enhanced", "start_now": true}' },
    { id: 2, time: '10:22:02', user: '陈默', module: 'frp.alert', action: 'alert.ack', target: 'alert:6', ok: true, code: 0, ip: '192.168.5.31', cost: 18, trace: '0b1c2d3e4f5a6b17', params: '{"note": "已知悉，周一恢复"}' },
    { id: 3, time: '10:04:16', user: '林晓', module: 'frp.config', action: 'config.import', target: 'cfg:yunsui-media.toml', ok: true, code: 0, ip: '192.168.5.20', cost: 388, trace: '9f8e7d6c5b4a3210', params: '{"name": "yunsui-media.toml", "run_mode": "enhanced", "start_now": true}' },
    { id: 4, time: '10:02:40', user: '林晓', module: 'frp.config', action: 'config.reveal', target: 'cfg:lab-box.toml v2', ok: true, code: 0, ip: '192.168.5.20', cost: 6, trace: '7a6b5c4d3e2f1a0b', params: '{"field": "auth.token"}' },
    { id: 5, time: '12-15 18:02', user: '周宁', module: 'frp.instance', action: 'instance.stop', target: 'inst:rpi-lab', ok: true, code: 0, ip: '192.168.5.44', cost: 912, trace: '5c4d3e2f1a0b9c8d', params: '{}' },
    { id: 6, time: '12-15 18:00', user: '周宁', module: 'frp.config', action: 'config.apply', target: 'cfg:frpc-rpi.toml v4 → inst:rpi-lab', ok: true, code: 0, ip: '192.168.5.44', cost: 1260, trace: '3e2f1a0b9c8d7e6f', params: '{"strategy": "restart"}' },
    { id: 7, time: '12-15 16:22', user: '周宁', module: 'frp.config', action: 'config.parse', target: 'draft-iot-gw.toml', ok: false, code: 4101, ip: '192.168.5.44', cost: 4, trace: '2f1a0b9c8d7e6f5a', params: '{"source": "paste"}' },
    { id: 8, time: '12-15 09:30', user: '林晓', module: 'frp.member', action: 'member.assign_roles', target: 'user:zhouning', ok: true, code: 0, ip: '192.168.5.20', cost: 22, trace: '1a0b9c8d7e6f5a4b', params: '{"role_ids": [3]}' },
    { id: 9, time: '12-14 21:48', user: '陈默', module: 'frp.instance', action: 'instance.restart', target: 'inst:lab-box', ok: true, code: 0, ip: '192.168.5.31', cost: 2405, trace: '0b9c8d7e6f5a4b3c', params: '{}' },
    { id: 10, time: '12-14 11:12', user: '陈默', module: 'frp.setting', action: 'setting.update', target: 'setting:engine', ok: true, code: 0, ip: '192.168.5.31', cost: 31, trace: 'b9c8d7e6f5a4b3c2', params: '{"engine.maxBackoffSeconds": 300}' },
    { id: 11, time: '12-13 09:05', user: '林晓', module: 'frp.config', action: 'config.apply', target: 'cfg:frpc-hk-grafana.json v2 → inst:hk-grafana', ok: true, code: 0, ip: '192.168.5.20', cost: 1180, trace: 'a8d7e6f5a4b3c2d1', params: '{"strategy": "reload"}' },
    { id: 12, time: '12-12 09:25', user: '林晓', module: 'frp.binary', action: 'binary.download', target: 'bin:0.72.1/darwin/arm64', ok: true, code: 0, ip: '192.168.5.20', cost: 14200, trace: '8d7e6f5a4b3c2d1e', params: '{"version": "0.72.1", "mirror": false}' }
  ];
  D.loginLogs = [
    { id: 1, time: '今日 09:31', user: 'chenmo', way: 'sso', ok: true, msg: 'SYS.OK', ip: '192.168.5.31', ua: 'Chrome 131 · macOS' },
    { id: 2, time: '今日 09:30', user: 'chenmo', way: 'sso', ok: false, msg: 'AUTH.SSO_TICKET_INVALID', ip: '192.168.5.31', ua: 'Chrome 131 · macOS' },
    { id: 3, time: '今日 08:52', user: 'linxiao', way: 'sso', ok: true, msg: 'SYS.OK', ip: '192.168.5.20', ua: 'Safari 18 · macOS' },
    { id: 4, time: '今日 08:50', user: 'linxiao', way: 'local', ok: false, msg: 'AUTH.CAPTCHA_INVALID', ip: '192.168.5.20', ua: 'Safari 18 · macOS' },
    { id: 5, time: '昨 18:03', user: 'zhouning', way: 'sso', ok: true, msg: 'SYS.OK', ip: '192.168.5.44', ua: 'Firefox 133 · Windows' },
    { id: 6, time: '昨 18:00', user: 'zhouning', way: 'sso', ok: false, msg: 'AUTH.SSO_NO_LOCAL_ROLE', ip: '192.168.5.44', ua: 'Firefox 133 · Windows' },
    { id: 7, time: '12-14 09:12', user: 'zhouning', way: 'sso', ok: true, msg: 'SYS.OK', ip: '192.168.5.44', ua: 'Firefox 133 · Windows' },
    { id: 8, time: '12-12 11:40', user: '—', way: 'local', ok: false, msg: 'AUTH.LOCKED', ip: '192.168.5.99', ua: 'Edge 131 · Windows' },
    { id: 9, time: '12-01 09:00', user: 'fm-admin', way: 'local', ok: true, msg: 'SYS.OK', ip: '127.0.0.1', ua: 'Chrome 130 · macOS' }
  ];

  /* ---------- 后台任务 ---------- */
  D.jobs = [
    { id: 1, name: 'node_probe 节点探测', schedule: '每 30 秒', last: '10:29:58', status: 'success', dur: '0.4 秒', desc: 'TCP / TLS 探测全部节点' },
    { id: 2, name: 'local_probe 本地服务探测', schedule: '每 30 秒', last: '10:29:52', status: 'success', dur: '0.2 秒', desc: '隧道指向的本地端口' },
    { id: 3, name: 'public_probe 公网入口探测', schedule: '每 60 秒', last: '10:29:31', status: 'success', dur: '1.8 秒', desc: '对外开放地址' },
    { id: 4, name: 'alert_evaluate 告警评估', schedule: '每 30 秒', last: '10:30:01', status: 'success', dur: '0.1 秒', desc: '规则评估与事件写入' },
    { id: 5, name: 'prism_sync 人员变更同步', schedule: '每 1 分钟', last: '10:29:30', status: 'success', dur: '0.3 秒', desc: '拉取基座变更流水' },
    { id: 6, name: 'prism_mode 回传策略刷新', schedule: '每 5 分钟', last: '10:25:12', status: 'success', dur: '0.2 秒', desc: '读取基座下发的回传策略' },
    { id: 7, name: 'metrics_hourly 小时聚合', schedule: '每小时 :05', last: '10:05:00', status: 'success', dur: '2.1 秒', desc: '原始采样 → 小时聚合' },
    { id: 8, name: 'metrics_daily 日聚合', schedule: '每日 01:05', last: '今日 01:05', status: 'success', dur: '4.8 秒', desc: '小时聚合 → 日聚合' },
    { id: 9, name: 'cleanup 数据清理', schedule: '每日 03:10', last: '今日 03:10', status: 'success', dur: '6.3 秒', desc: '按保留期清理事件、日志、指标' },
    { id: 10, name: 'drift_check 原件漂移巡检', schedule: '每日 04:10', last: '今日 04:10', status: 'success', dur: '1.2 秒', desc: '使用中的配置重算原件哈希；不一致触发告警' },
    { id: 11, name: 'check_update frpc 新版本检查', schedule: '每日 09:00', last: '今日 09:00', status: 'success', dur: '0.9 秒', desc: '查询 frp 最新稳定版，供程序页与仪表盘提醒' }
  ];

  /* ---------- 基座接入状态 ---------- */
  D.prism = {
    base: 'http://127.0.0.1:8000', appKey: 'frpmanager', heartbeat: '10:29:58', sso: true, logMode: 'all', lastSync: '10:29:30', health: 'ok',
    shipper: { sent: 1284, failed: 0, dropped: 0, buffered: 3, mode: 'all', lastBatch: '10:29:41' },
    scopes: ['user:read', 'role:read', 'dict:read', 'change:read', 'log:write', 'heartbeat:write', 'sso:user', 'sso:session']
  };

  /* ---------- 趋势数据（确定性生成） ---------- */
  D.series = {};
  D.series.trafficIn = wave(24, 900, 500, 11, [[0, 6, 120], [17, 19, 60]]);      // MB/小时，自建节点的上行
  D.series.trafficOut = wave(24, 260, 120, 12, [[0, 6, 40]]);
  D.series.nodeLat = {
    1: wave(24, 12, 4, 21), 2: wave(24, 38, 8, 22), 3: wave(24, 42, 9, 23, [[8, 23, null]]), 4: wave(24, 210, 90, 24, [[12, 23, 330]])
  };
  D.series.cpu = { 1: wave(24, 1.4, 1.0, 31), 2: wave(24, 0.5, 0.4, 32), 3: wave(24, 2.9, 1.2, 33), 9: wave(24, 0.8, 0.6, 34) };
  D.series.mem = { 1: wave(24, 18, 1.5, 41), 2: wave(24, 12.8, 0.6, 42), 3: wave(24, 14, 1.0, 43), 9: wave(24, 11, 0.8, 44) };
  // 可用率：每条隧道 30 个桶（每桶 30 分钟，覆盖最近 15 小时）
  D.series.avail = {};
  D.tunnels.forEach(function (t, idx) {
    var base = { ONLINE: 100, START_ERROR: 0, CHECK_FAILED: 62, OFFLINE: 0, DISABLED: null, UNKNOWN: null, STARTING: null }[t.status];
    var cells = [];
    for (var i = 0; i < 30; i++) {
      if (base === null) { cells.push(null); continue; }
      var v = base === 100 ? (rng(idx * 97 + i)() > 0.96 ? 94 : 100) : base === 0 ? (i < 28 ? 100 : 0) : base === 62 ? (i < 24 ? 100 : (rng(idx + i)() > 0.5 ? 100 : 0)) : base;
      cells.push(v);
    }
    if (t.id === 2) { cells[17] = 0; cells[18] = 88; }                     // nas-ssh 昨夜家宽维护
    if (t.id === 9) { for (var k = 0; k < 30; k++) cells[k] = k < 25 ? 100 : 0; } // cam-hls 今日起失败
    D.series.avail[t.id] = cells;
  });
  D.series.sparks = { inst: [3, 3, 4, 4, 5, 5, 5, 6, 6, 6, 6, 6], tun: [8, 9, 11, 12, 13, 14, 14, 15, 16, 17, 17, 17], alert: [2, 0, 0, 0, 5, 3, 1, 0, 0, 2, 1, 6], lat: [16, 14, 13, 12, 15, 12, 13, 12, 12, 13, 12, 12] };
  D.series.uptime7 = 99.2;
})(window.P);
