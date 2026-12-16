/* ============================================================
   Element Plus 桥接层：在静态原型里使用真正的 Element Plus 组件
   ------------------------------------------------------------
   原型页面仍然用 HTML 字符串拼界面，这里负责把其中的表单控件换成真实的 Element Plus 组件
   （加载顺序：Vue → Element Plus → 语言包 → 本文件）：

     1. 页面里写的原生控件插入文档后自动升级：
          <select>                     → el-select
          <input class="finput">        → el-input（type=password 带密码可见切换，type=number → el-input-number，
                                          type=date / datetime-local → el-date-picker）
          <textarea class="ftextarea">  → el-input（textarea）
          <button class="switch">       → el-switch
          <span class="cbx">            → el-checkbox
          <div class="seg">             → el-segmented（分段控制器）
     2. P.elDateRange(name, value, opts) 生成日期时间范围（el-date-picker）。

   原生控件保留为隐藏的数据源，所以页面代码的写法完全不变：
     var sel = $('select[name="obj"]', el);
     sel.value                       // 读取当前值
     sel.onchange = function () { }  // 用户选择后触发；也可以用事件委托监听 change / input（会冒泡）
     sel.value = 'x'                 // 程序赋值：同步到组件，不触发事件
   选项仍然写在 <option> 里（value / 文本 / disabled / optgroup 都支持），页面重建选项后组件自动跟随。
   开关 / 复选框 / 分段的状态仍然是 class（.on / .active）：页面读取方式不变；用户点击组件时，
   桥接层会对隐藏的原生控件调用 click()，页面绑定的 onclick 照常执行，页面没有处理时才由组件写回 class。

   实现：MutationObserver 监听整棵文档树，新增节点里的控件立即挂载，
   节点被移除（页面重绘）时对应卸载，不残留弹层与监听器。
   ============================================================ */
window.P = window.P || {};
(function (P) {
  'use strict';
  var Vue = window.Vue, EP = window.ElementPlus, ZH = window.ElementPlusLocaleZhCn;
  var apps = [];          // 已挂载的 Vue 应用 [{ app, el }]
  var seq = 0;
  var FONT = '13px ' + getComputedStyle(document.documentElement).getPropertyValue('--font').trim();

  P.el = { ready: !!(Vue && EP && ZH), apps: apps, mounts: 0, counts: {} };

  /* Element Plus 或 Vue 没加载成功（文件缺失）时保持原生控件，原型仍可用。
     日期范围没有原生写法可以替代，退化成一个文本框：输入“起 ~ 止”后回车 / 失焦生效 */
  if (!P.el.ready) {
    P.elDateRange = function (name, value, opts) {
      opts = opts || {};
      var v = value == null || value === '' ? '' : (Array.isArray(value) ? value : String(value).split('~')).join(' ~ ');
      return '<span class="el-box el-date" data-el="daterange" data-el-value="' + P.esc(v) + '" name="' + P.esc(name) + '"' + (opts.style ? ' style="' + P.esc(opts.style) + '"' : '') + '>' +
        '<input class="finput" type="text" spellcheck="false" placeholder="起 ~ 止，如 2026-12-16 09:30:00 ~ 2026-12-16 10:30:00" value="' + P.esc(v) + '"></span>';
    };
    P.elDateRange.fmt = function (d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2) + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ':00'; };
    P.elDateRange.isEmpty = function (v) { return v == null || v === '' || (Array.isArray(v) && !v.length); };
    document.addEventListener('change', function (e) {
      var inp = e.target, slot = inp.parentElement;
      if (!inp.tagName || inp.tagName !== 'INPUT' || !slot || slot.getAttribute('data-el') !== 'daterange') return;
      var parts = inp.value.split('~').map(function (x) { return x.trim(); });
      Object.defineProperty(slot, 'value', { configurable: true, enumerable: true, get: function () { return parts.length === 2 && parts[0] && parts[1] ? parts : ''; } });
      slot.dispatchEvent(new Event('change', { bubbles: true }));
    }, true);
    return;
  }

  /* ---------- 通用 ---------- */
  function all(root, sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }
  function mount(el, root, kind) {
    var app = Vue.createApp(root);
    var vm = app.mount(el);
    apps.push({ app: app, el: el });
    P.el.mounts++;
    P.el.counts[kind] = (P.el.counts[kind] || 0) + 1;
    return vm;
  }
  function sweep() {
    for (var i = apps.length - 1; i >= 0; i--) {
      if (!document.contains(apps[i].el)) { try { apps[i].app.unmount(); } catch (e) { /* ignore */ } apps.splice(i, 1); }
    }
  }
  /* 是否有 Element 的弹层正开着（Esc 时先关它，再关原型的弹窗） */
  P.elPopperOpen = function () {
    var list = document.querySelectorAll('.fm-popper');
    for (var i = 0; i < list.length; i++) if (list[i].getBoundingClientRect().width > 0) return true;
    return false;
  };

  /* 文字宽度（估算下拉框的最小宽度，避免选项长短不一导致宽度跳动） */
  function textWidth(text) {
    var ctx = textWidth.ctx || (textWidth.ctx = document.createElement('canvas').getContext('2d'));
    if (!ctx) return text.length * 13;
    ctx.font = FONT;
    return ctx.measureText(text).width;
  }

  /* 原生控件上的属性读写代理：原生控件自己仍是数据源，组件值与它保持一致 */
  function nativeDesc(el, name) { return Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), name); }
  function proxyProp(el, name, onSet) {
    var d = nativeDesc(el, name);
    if (!d || !d.get || !d.set) return;
    Object.defineProperty(el, name, {
      configurable: true, enumerable: d.enumerable,
      get: function () { return d.get.call(el); },
      set: function (v) { d.set.call(el, v); onSet(v); }
    });
  }

  /* 包一层外框：原生控件藏进外框继续当数据源，组件挂载在它旁边。
     外框排在原生控件前面，所以页面用来“找控件”的钩子类（js-*）不能带到外框上；
     keep：要带到外框上的修饰类（正则筛选，不传 = 不带） */
  function wrap(native, boxCls, keep) {
    var parent = native.parentNode, cls = [];
    String(native.className || '').split(/\s+/).forEach(function (c) { if (c && (keep === true || (keep && keep.test(c)))) cls.push(c); });
    var box = document.createElement('span');
    box.className = cls.concat(['el-box', boxCls]).join(' ');
    if (native.getAttribute('style')) { box.setAttribute('style', native.getAttribute('style')); native.removeAttribute('style'); }
    var mountEl = document.createElement('span');
    mountEl.className = 'el-mount';
    native.classList.add('el-source');
    native.setAttribute('aria-hidden', 'true');
    native.setAttribute('tabindex', '-1');
    parent.replaceChild(box, native);
    box.appendChild(native);
    box.appendChild(mountEl);
    return { box: box, mountEl: mountEl, target: function () { return box.querySelector('input, textarea'); } };
  }

  /* “状态写在 class 上”的控件（开关 / 复选框 / 分段）：把用户在组件上的操作转给原生控件。
     组件挂在原生控件旁边，祖先元素上的 onclick 收不到它的点击，所以这里拦住冒泡，再对原生控件补一次 click()——
     页面的处理函数只收到一次点击，target 仍然是原生控件，和改造前完全一致。
     el-checkbox / el-segmented 的项是 <label>，点在方块或文字上时浏览器还会给内部的 input 再派发一次 click，这里去重。
     native：作为数据源的原生控件；pick(event)：这次操作对应的项（event 为空表示不是点出来的）；read / write：状态读写 */
  function clickBridge(box, native, pick, read, write) {
    var last = 0;
    var forward = function (target) { last = Date.now(); target.click(); };
    box.addEventListener('click', function (e) {
      if (native.contains(e.target)) return;      // 原生控件（或补发给它的项）上的点击照常冒泡给页面，不拦也不再补发
      e.stopPropagation();
      if (e.target.tagName === 'INPUT' && Date.now() - last < 120) return;
      var target = pick(e);
      if (target) forward(target);
    });
    // 组件的值变化后调用：等这次操作派发完再看。最近没有补发过 click，说明这次变化来自键盘（没有经过上面的监听），
    // 在这里补发；随后页面若没有改动状态，以组件的值为准
    return function (vm) {
      setTimeout(function () {
        if (!vm || !document.contains(box)) return;
        if (Date.now() - last >= 1500) { var target = pick(null); if (target) forward(target); }
        var cur = read();
        if (cur !== vm.value) write(vm.value);
      }, 0);
    };
  }
  function isOn(el) { return el.classList.contains('on'); }
  function setOn(el, v) { el.classList.toggle('on', v); }

  /* ---------- 下拉框：el-select ---------- */
  /* el-select 把 '' 当作“未选择”（只显示占位文字），而原型里“全部xx”选项的值正是 ''，
     所以组件内部用哨兵值表示空字符串选项，对外仍然读写 '' */
  var EMPTY = '\u0000fm-empty';
  function toEl(v) { return v == null || v === '' ? EMPTY : v; }
  function fromEl(v) { return v === EMPTY ? '' : v; }

  function optionsOf(sel) {
    var out = [], i, o;
    for (i = 0; i < sel.options.length; i++) {
      o = sel.options[i];
      out.push([o.value, o.textContent.trim(), !!o.disabled, o.parentElement && o.parentElement.tagName === 'OPTGROUP' ? o.parentElement.label : '']);
    }
    return out;
  }

  /* 每个控件一份根组件定义（渲染函数不依赖模板编译），状态通过闭包传入 */
  function selectRoot(state, fire) {
    return {
      data: function () { return { value: state.initial }; },
      render: function () {
        var h = Vue.h, self = this;
        return h(EP.ElConfigProvider, { locale: ZH }, { default: function () {
          return h(EP.ElSelect, {
            modelValue: self.value,
            'onUpdate:modelValue': function (v) { self.value = v; },
            onChange: function (v) { fire(v); },
            filterable: state.conf.filterable, clearable: false, disabled: state.conf.disabled,
            teleported: true, size: 'default', 'popper-class': 'fm-popper fm-select-popper',
            style: { width: '100%' }
          }, { default: function () { return optionNodes(h, state.conf.options); } });
        } });
      }
    };
  }

  function optionNodes(h, options) {
    var out = [], i, o, g;
    for (i = 0; i < options.length; i++) {
      o = options[i];
      if (o[3] && (!g || g.label !== o[3])) {
        // 每个分组要有自己的作用域，插槽函数才不会串到后面的分组
        g = { label: o[3], nodes: [] };
        out.push(h(EP.ElOptionGroup, { key: 'g' + i, label: o[3] }, (function (grp) {
          return { default: function () { return grp.nodes; } };
        })(g)));
      } else if (!o[3]) { g = null; }
      (g ? g.nodes : out).push(h(EP.ElOption, { key: String(o[0]), label: o[1], value: toEl(o[0]), disabled: o[2] }));
    }
    return out;
  }

  function enhanceSelect(sel) {
    if (sel.__el || sel.multiple) return;
    if (!sel.parentNode) return;
    sel.__el = true;

    var opts = optionsOf(sel), widest = 0, i;
    for (i = 0; i < opts.length; i++) widest = Math.max(widest, textWidth(opts[i][1]));
    var nativeGet = nativeDesc(sel, 'value');

    var state = {
      initial: toEl(sel.value),
      conf: Vue.reactive({ options: opts, filterable: opts.length > 8, disabled: sel.disabled }),
      vm: null
    };
    var userChange = function (v) {
      // 只走原生 setter，避免再触发组件更新；随后派发冒泡的 change，onchange 与事件委托都能收到
      v = fromEl(v);
      nativeGet.set.call(sel, v);
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    };

    // 外框沿用原 class 与行内样式（.field .fselect { width:100% } 之类的宽度规则继续生效），原生 select 藏在里面
    var w = wrap(sel, 'sel-box', /^(?!js-)/);   // js- 开头的是页面查控件用的钩子，不能带到外框上
    w.box.style.minWidth = Math.ceil(widest + 46) + 'px';
    w.box.style.maxWidth = '100%';

    proxyProp(sel, 'value', function (v) { if (state.vm) state.vm.value = toEl(v); });
    proxyProp(sel, 'disabled', function (v) { state.conf.disabled = !!v; });

    // 页面重建选项（innerHTML / add(new Option) / 改 selected）后同步到组件
    new MutationObserver(function () {
      state.conf.options = optionsOf(sel);
      state.conf.filterable = state.conf.options.length > 8;
      if (state.vm) state.vm.value = toEl(nativeGet.get.call(sel));
    }).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['selected', 'disabled', 'label'] });

    state.vm = mount(w.mountEl, selectRoot(state, userChange), 'select');
  }

  /* ---------- 输入框 / 文本域 / 数字 / 单个日期 ---------- */
  var INPUT_PROP = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  var TA_PROP = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');

  /* 文本域的最小行数：有 rows 用 rows，否则按原型的 min-height 换算（行高约 21px + 上下内边距 18px） */
  function minRows(ta) {
    if (ta.rows > 0) return ta.rows;
    var px = parseFloat(getComputedStyle(ta).minHeight);
    return isNaN(px) ? 3 : Math.max(1, Math.round((px - 18) / 21));
  }

  function inputConf(el, ta) {
    var type = ta ? 'textarea' : el.type;
    return Vue.reactive({
      placeholder: el.placeholder, disabled: el.disabled, readonly: el.readOnly,
      maxlength: el.maxLength > 0 ? el.maxLength : undefined,
      password: type === 'password', number: type === 'number',
      textType: /^(number|search|url|email|tel)$/.test(type) ? type : 'text',
      date: type === 'date' ? 'date' : type === 'datetime-local' ? 'datetime' : '',
      mono: el.classList.contains('mono'),
      autosize: null
    });
  }

  function inputRoot(state, fire) {
    return {
      data: function () { return { value: state.initial }; },
      render: function () {
        var h = Vue.h, self = this, c = state.conf;
        return h(EP.ElInput, {
          modelValue: self.value,
          'onUpdate:modelValue': function (v) { self.value = v; },
          onInput: function (v) { fire(v, 'input'); },
          onChange: function (v) { fire(v, 'change'); },
          type: c.textType, showPassword: c.password, clearable: !c.password && c.textType === 'text',
          placeholder: c.placeholder, disabled: c.disabled, readonly: c.readonly, maxlength: c.maxlength,
          autocomplete: 'off', spellcheck: !c.mono, size: 'default', style: { width: '100%' }
        });
      }
    };
  }
  function textareaRoot(state, fire) {
    return {
      data: function () { return { value: state.initial }; },
      render: function () {
        var h = Vue.h, self = this, c = state.conf;
        return h(EP.ElInput, {
          type: 'textarea', modelValue: self.value,
          'onUpdate:modelValue': function (v) { self.value = v; },
          onInput: function (v) { fire(v, 'input'); },
          onChange: function (v) { fire(v, 'change'); },
          autosize: c.autosize, resize: 'none',
          placeholder: c.placeholder, disabled: c.disabled, readonly: c.readonly, maxlength: c.maxlength,
          autocomplete: 'off', spellcheck: !c.mono, size: 'default', style: { width: '100%' }
        });
      }
    };
  }
  function numberRoot(state, fire) {
    return {
      data: function () { return { value: state.initial }; },
      render: function () {
        var h = Vue.h, self = this, c = state.conf;
        return h(EP.ElInputNumber, {
          modelValue: self.value,
          'onUpdate:modelValue': function (v) { self.value = v; },
          onInput: function (v) { fire(v, 'input'); },
          onChange: function (v) { fire(v, 'input'); fire(v, 'change'); },
          controlsPosition: 'right', disabled: c.disabled, placeholder: c.placeholder,
          autocomplete: 'off', size: 'default', style: { width: '100%' }
        });
      }
    };
  }
  /* 单个日期：值格式与原生控件保持一致（date → YYYY-MM-DD，datetime-local → YYYY-MM-DDTHH:mm），页面照旧读 input.value */
  var PICKER_FMT = { date: ['YYYY-MM-DD', 'YYYY-MM-DD', '选择日期'], datetime: ['YYYY-MM-DDTHH:mm', 'YYYY-MM-DD HH:mm', '选择时间'] };
  function pickerRoot(state, fire) {
    var f = PICKER_FMT[state.conf.date];
    return {
      data: function () { return { value: state.initial || null }; },
      render: function () {
        var h = Vue.h, self = this, c = state.conf;
        return h(EP.ElConfigProvider, { locale: ZH }, { default: function () {
          return h(EP.ElDatePicker, {
            modelValue: self.value,
            'onUpdate:modelValue': function (v) { self.value = v; },
            onChange: function (v) { fire(v, 'input'); fire(v, 'change'); },
            type: c.date, valueFormat: f[0], format: f[1], placeholder: f[2],
            clearable: true, disabled: c.disabled, teleported: true, size: 'default',
            'popper-class': 'fm-popper fm-date-popper', style: { width: '100%' }
          });
        } });
      }
    };
  }

  function enhanceInput(el) {
    var ta = el.tagName === 'TEXTAREA';
    if (el.__el) return;
    // 只升级表单输入框；工具栏搜索框、复选框等保持原型自己的结构
    if (ta ? !el.classList.contains('ftextarea') : (el.tagName !== 'INPUT' || !el.classList.contains('finput') || /^(checkbox|radio|hidden|file|submit|button|range|color)$/.test(el.type))) return;
    if (!el.parentNode) return;
    el.__el = true;
    var prop = ta ? TA_PROP : INPUT_PROP, conf = inputConf(el, ta), rows = ta ? minRows(el) : 0;
    if (ta) conf.autosize = { minRows: rows, maxRows: Math.max(rows, 14) };
    var kind = conf.date ? 'date' : conf.number ? 'number' : ta ? 'textarea' : 'input';
    var initial = el.value;
    if (conf.number) { var n = parseFloat(initial); initial = isNaN(n) ? null : n; }
    var state = { initial: initial, conf: conf, vm: null };
    var fire = function (v, type) {
      // 只走原生 setter，避免再触发组件更新；随后派发冒泡的 input / change，oninput 与事件委托都能收到
      prop.set.call(el, v == null ? '' : v);
      el.dispatchEvent(new Event(type, { bubbles: true }));
    };
    var w = wrap(el, 'in-box', /^(mono|sm)$/);
    proxyProp(el, 'value', function (v) { if (state.vm) state.vm.value = conf.number ? (v === '' || isNaN(+v) ? null : +v) : (v || null); });
    proxyProp(el, 'disabled', function (v) { conf.disabled = !!v; });
    // 焦点与选区转到组件内部的输入框
    ['focus', 'blur', 'select'].forEach(function (m) { el[m] = function () { var t = w.target(); if (t) t[m](); }; });
    el.setSelectionRange = function (a, b) { var t = w.target(); if (t) { try { t.setSelectionRange(a, b); } catch (e) { /* ignore */ } } };
    state.vm = mount(w.mountEl, conf.date ? pickerRoot(state, fire) : conf.number ? numberRoot(state, fire) : ta ? textareaRoot(state, fire) : inputRoot(state, fire), kind);
  }

  /* ---------- 开关：el-switch（状态 = 原生按钮的 .on） ---------- */
  function switchRoot(state, fire) {
    return {
      data: function () { return { value: state.initial }; },
      render: function () {
        var h = Vue.h, self = this;
        return h(EP.ElSwitch, {
          modelValue: self.value,
          'onUpdate:modelValue': function (v) { self.value = v; },
          onChange: function (v) { fire(v); },
          disabled: state.conf.disabled, size: state.conf.small ? 'small' : 'default'
        });
      }
    };
  }
  function enhanceSwitch(btn) {
    if (btn.__el || btn.tagName !== 'BUTTON') return;
    if (!btn.parentNode) return;
    btn.__el = true;
    var state = { initial: isOn(btn), conf: Vue.reactive({ disabled: btn.disabled, small: btn.classList.contains('sm') }), vm: null };
    var w = wrap(btn, 'sw-box', /^sm$/);
    var after = clickBridge(w.box, btn, function () { return btn; }, function () { return isOn(btn); }, function (x) { setOn(btn, x); });
    new MutationObserver(function () { if (state.vm) state.vm.value = isOn(btn); }).observe(btn, { attributes: true, attributeFilter: ['class'] });
    proxyProp(btn, 'disabled', function (v) { state.conf.disabled = !!v; });
    state.vm = mount(w.mountEl, switchRoot(state, function () { after(state.vm); }), 'switch');
  }

  /* ---------- 复选框：el-checkbox（状态 = 原生 .cbx 的 .on，半选 = .part） ---------- */
  function checkboxRoot(state, fire) {
    return {
      data: function () { return { value: state.initial }; },
      render: function () {
        var h = Vue.h, self = this;
        return h(EP.ElCheckbox, {
          modelValue: self.value,
          'onUpdate:modelValue': function (v) { self.value = v; },
          onChange: function (v) { fire(v); },
          indeterminate: state.conf.part, disabled: state.conf.disabled
        });
      }
    };
  }
  function enhanceCheckbox(cbx) {
    if (cbx.__el || cbx.tagName !== 'SPAN') return;
    if (!cbx.parentNode) return;
    cbx.__el = true;
    var state = {
      initial: isOn(cbx),
      conf: Vue.reactive({ part: cbx.classList.contains('part'), disabled: cbx.classList.contains('disabled') }),
      vm: null
    };
    var w = wrap(cbx, 'cbx-box', false);
    var after = clickBridge(w.box, cbx, function () { return cbx; }, function () { return isOn(cbx); }, function (x) { setOn(cbx, x); });
    new MutationObserver(function () {
      state.conf.part = cbx.classList.contains('part');
      if (state.vm) state.vm.value = isOn(cbx);
    }).observe(cbx, { attributes: true, attributeFilter: ['class'] });
    state.vm = mount(w.mountEl, checkboxRoot(state, function () { after(state.vm); }), 'checkbox');
  }

  /* ---------- 分段控制器：el-segmented（选中项 = .seg-item.active） ---------- */
  function segmentedRoot(state, fire) {
    return {
      data: function () { return { value: state.initial }; },
      render: function () {
        var h = Vue.h, self = this;
        return h(EP.ElSegmented, {
          modelValue: self.value,
          'onUpdate:modelValue': function (v) { self.value = v; },
          onChange: function (v) { fire(v); },
          options: state.conf.options
        });
      }
    };
  }
  function enhanceSeg(seg) {
    if (seg.__el) return;
    if (!seg.parentNode) return;
    var first = seg.querySelector('.seg-item');
    if (!first) return;
    seg.__el = true;
    // 取值属性默认是 data-seg，P.seg(items, active, attr) 也可以指定别的（如 data-sub）
    var attr = 'data-seg';
    for (var i = 0; i < first.attributes.length; i++) if (first.attributes[i].name.indexOf('data-') === 0) { attr = first.attributes[i].name; break; }
    var items = function () { return all(seg, '.seg-item'); };
    var val = function (b) { return b.getAttribute(attr); };
    var activeVal = function () { var a = seg.querySelector('.seg-item.active'); return a ? val(a) : ''; };
    var options = function () { return items().map(function (b) { return { label: b.textContent.trim(), value: val(b), disabled: b.disabled }; }); };
    var state = { initial: activeVal(), conf: Vue.reactive({ options: options() }), vm: null };
    var w = wrap(seg, 'seg-box', false);
    var after = clickBridge(w.box, seg, function (e) {
      // 点的是哪一段，就转给对应的原生按钮；不是点出来的（键盘方向键）按组件当前的值找
      var it = e && e.target.closest ? e.target.closest('.el-segmented__item') : null;
      if (it) return items()[all(w.box, '.el-segmented__item').indexOf(it)];
      return items().filter(function (x) { return val(x) === String(state.vm.value); })[0];
    }, activeVal, function (x) { items().forEach(function (it) { it.classList.toggle('active', val(it) === x); }); });
    new MutationObserver(function () {
      state.conf.options = options();
      if (state.vm) state.vm.value = activeVal();
    }).observe(seg, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    state.vm = mount(w.mountEl, segmentedRoot(state, function () { after(state.vm); }), 'segmented');
  }

  /* ---------- 日期时间范围：el-date-picker ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmt(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); }
  function dayStart(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function ago(days) { var d = dayStart(P.NOW); d.setDate(d.getDate() - days); return d; }
  function range(a, b) { return [a, b || P.NOW]; }
  function sc(text, fn) { return { text: text, value: fn }; }

  /* 快捷选项以演示时间（P.NOW = 2026-12-16 10:30）为基准计算 */
  var SHORTCUTS = {
    default: [
      sc('最近 15 分钟', function () { return range(new Date(P.NOW.getTime() - 15 * 60000)); }),
      sc('最近 1 小时', function () { return range(new Date(P.NOW.getTime() - 3600000)); }),
      sc('最近 24 小时', function () { return range(new Date(P.NOW.getTime() - 24 * 3600000)); }),
      sc('今天', function () { return range(dayStart(P.NOW)); })
    ],
    audit: [
      sc('今天', function () { return range(dayStart(P.NOW)); }),
      sc('最近 7 天', function () { return range(ago(6)); }),
      sc('最近 30 天', function () { return range(ago(29)); })
    ]
  };

  function dateRoot(state, fire) {
    return {
      data: function () { return { value: state.initial }; },
      render: function () {
        var h = Vue.h, self = this;
        return h(EP.ElConfigProvider, { locale: ZH }, { default: function () {
          return h(EP.ElDatePicker, {
            modelValue: isEmpty(self.value) ? null : self.value,
            'onUpdate:modelValue': function (v) {
              var cleared = isEmpty(v) && !isEmpty(self.value);
              self.value = v;
              if (cleared) fire(v);       // 点清除按钮时 Element 不触发 change，这里补上
            },
            onChange: function (v) { fire(v); },
            type: 'datetimerange', valueFormat: 'YYYY-MM-DD HH:mm:ss', format: 'YYYY-MM-DD HH:mm',
            startPlaceholder: '开始时间', endPlaceholder: '结束时间', rangeSeparator: '至',
            shortcuts: state.conf.shortcuts, unlinkPanels: true, clearable: true, teleported: true,
            'popper-class': 'fm-popper fm-date-popper', size: 'default',
            defaultTime: [new Date(2000, 0, 1, 0, 0, 0), new Date(2000, 0, 1, 23, 59, 59)],
            style: { width: '100%' }
          });
        } });
      }
    };
  }

  function isEmpty(v) { return v == null || v === '' || (Array.isArray(v) && !v.length); }
  function normalize(v) {
    if (isEmpty(v)) return '';
    if (Array.isArray(v)) return v.slice();
    return String(v).split('~');
  }

  /* 生成占位元素；value 为 null（未选）或 ['YYYY-MM-DD HH:mm:ss', 'YYYY-MM-DD HH:mm:ss'] */
  P.elDateRange = function (name, value, opts) {
    opts = opts || {};
    var key = 'eldate' + (++seq);
    P.elDateRange._conf = P.elDateRange._conf || {};
    P.elDateRange._conf[key] = {
      shortcuts: SHORTCUTS[opts.shortcuts] || SHORTCUTS.default
    };
    return '<span class="el-box el-date fselect" data-el="daterange" data-el-key="' + key + '" name="' + P.esc(name) + '"' +
      (opts.attrs ? ' ' + opts.attrs : '') + (opts.style ? ' style="' + P.esc(opts.style) + '"' : '') +
      ' data-el-value="' + P.esc(isEmpty(value) ? '' : value.join('~')) + '"></span>';
  };
  P.elDateRange.fmt = fmt;
  P.elDateRange.isEmpty = isEmpty;

  function enhanceDate(slot) {
    if (slot.__el) return;
    slot.__el = true;
    var conf = (P.elDateRange._conf || {})[slot.getAttribute('data-el-key')] || {};
    var initial = normalize(slot.getAttribute('data-el-value'));
    var state = { initial: initial, conf: { shortcuts: conf.shortcuts || SHORTCUTS.default } };
    var vm = mount(slot, dateRoot(state, function () { slot.dispatchEvent(new Event('change', { bubbles: true })); }), 'daterange');
    Object.defineProperty(slot, 'value', {
      configurable: true, enumerable: true,
      get: function () { return isEmpty(vm.value) ? '' : vm.value; },
      set: function (v) { vm.value = normalize(v); }
    });
  }

  /* ---------- 监听文档：新增即升级，移除即卸载 ---------- */
  function scan(node) {
    var list, i;
    if (node.nodeType !== 1) return;
    if (node.tagName === 'SELECT') enhanceSelect(node);
    else if (node.tagName === 'INPUT' || node.tagName === 'TEXTAREA') enhanceInput(node);
    else if (node.tagName === 'BUTTON' && node.classList.contains('switch')) enhanceSwitch(node);
    else if (node.tagName === 'SPAN' && node.classList.contains('cbx')) enhanceCheckbox(node);
    else if (node.tagName === 'DIV' && node.classList.contains('seg')) enhanceSeg(node);
    if (node.hasAttribute && node.getAttribute('data-el') === 'daterange') enhanceDate(node);
    if (!node.querySelectorAll) return;
    list = node.querySelectorAll('select');
    for (i = 0; i < list.length; i++) enhanceSelect(list[i]);
    list = node.querySelectorAll('input.finput, textarea.ftextarea');
    for (i = 0; i < list.length; i++) enhanceInput(list[i]);
    list = node.querySelectorAll('button.switch');
    for (i = 0; i < list.length; i++) enhanceSwitch(list[i]);
    list = node.querySelectorAll('span.cbx');
    for (i = 0; i < list.length; i++) enhanceCheckbox(list[i]);
    list = node.querySelectorAll('.seg');
    for (i = 0; i < list.length; i++) enhanceSeg(list[i]);
    list = node.querySelectorAll('[data-el="daterange"]');
    for (i = 0; i < list.length; i++) enhanceDate(list[i]);
  }
  new MutationObserver(function (records) {
    for (var i = 0; i < records.length; i++) {
      var added = records[i].addedNodes;
      for (var j = 0; j < added.length; j++) if (added[j].nodeType === 1) scan(added[j]);
    }
    sweep();
  }).observe(document.body, { childList: true, subtree: true });
  scan(document.body);
})(window.P);
