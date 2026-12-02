(function () {
  'use strict';
  var CFG = (typeof SITE_CONFIG !== 'undefined' && SITE_CONFIG) || {};
  var API = (CFG.api || '').replace(/\/+$/, '');
  var SITE_URL = (CFG.siteUrl || '').replace(/\/+$/, '');
  var TOKEN = null;
  try { TOKEN = sessionStorage.getItem('adm'); } catch (e) {}
  var $ = function (id) { return document.getElementById(id); };
  var z = function (n) { return String(n).padStart(2, '0'); };
  function fmt(iso) {
    var d = new Date(iso);
    if (!iso || isNaN(d)) return '';
    return d.getFullYear() + '/' + z(d.getMonth() + 1) + '/' + z(d.getDate()) + ' ' + z(d.getHours()) + ':' + z(d.getMinutes());
  }

  // ---------- 小さな部品づくり ----------
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else if (k === 'value') e.value = v;
      else if (k === 'checked') e.checked = !!v;
      else e.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) {
      if (c == null || c === false) return;
      e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return e;
  }
  function btn(label, cls, fn) { return h('button', { type: 'button', class: 'btn ' + (cls || ''), text: label, onclick: fn }); }
  function field(label, control) { return h('div', { class: 'field' }, [label ? h('label', { text: label }) : null, control]); }
  function textInput(value, ph, max, onInput) {
    return h('input', { type: 'text', value: value || '', placeholder: ph || '', maxlength: max || null, oninput: function (e) { onInput(e.target.value); } });
  }
  function area(value, ph, max, onInput, cls) {
    var t = h('textarea', { class: cls || '', placeholder: ph || '', maxlength: max || null, oninput: function (e) { onInput(e.target.value); } });
    t.value = value || '';
    return t;
  }
  // オリジナルのスイッチ
  function toggle(text, checked, onChange) {
    var i = h('input', { type: 'checkbox', checked: checked, onchange: function (e) { onChange(e.target.checked); } });
    return h('label', { class: 'sw' }, [i, h('span', { class: 'track' }), h('span', { text: text })]);
  }
  // おしらせ
  var toastTimer;
  function toast(msg, type) {
    var t = $('toast');
    t.textContent = msg;
    t.className = 'toast show' + (type === 'err' ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = 'toast'; }, type === 'err' ? 5000 : 2600);
  }
  // 確認ダイアログ（ブラウザ標準ではなく、オリジナル）
  function modal(build) {
    var m = $('modal');
    m.textContent = '';
    var box = h('div', { class: 'box' });
    m.appendChild(box);
    m.hidden = false;
    var close = function () { m.hidden = true; m.textContent = ''; };
    m.onclick = function (e) { if (e.target === m) close(); };
    build(box, close);
  }
  function confirmBox(message, okLabel) {
    return new Promise(function (resolve) {
      modal(function (box, close) {
        box.appendChild(h('p', { text: message }));
        box.appendChild(h('div', { class: 'btns' }, [
          btn('やめる', 'ghost', function () { close(); resolve(false); }),
          btn(okLabel || 'OK', 'danger', function () { close(); resolve(true); })
        ]));
      });
    });
  }

  // ---------- SVGアイコン（安全な部品だけで組み立てる） ----------
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var SVG_TAGS = 'svg g path circle ellipse rect line polyline polygon defs lineargradient radialgradient stop clippath mask'.split(' ');
  var SVG_ATTRS = ('viewBox width height d fill fill-rule fill-opacity clip-rule stroke stroke-width stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-dasharray stroke-dashoffset opacity transform cx cy r rx ry x y x1 y1 x2 y2 points id offset stop-color stop-opacity gradientUnits gradientTransform clip-path mask preserveAspectRatio').split(' ');
  var SVG_OK = /^(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i;
  var SVG_BAD = /<script|<foreignObject|<iframe|<embed|<object|\son[a-z]+\s*=|javascript:/i;
  function buildSvg(text, size, cls) {
    try {
      var doc = new DOMParser().parseFromString(String(text), 'image/svg+xml');
      var root = doc.documentElement;
      if (!root || root.localName !== 'svg' || doc.getElementsByTagName('parsererror').length) return null;
      var copy = function (node) {
        if (SVG_TAGS.indexOf(node.localName.toLowerCase()) < 0) return null;
        var out = document.createElementNS(SVG_NS, node.localName);
        Array.prototype.forEach.call(node.attributes, function (a) {
          if (a.namespaceURI || SVG_ATTRS.indexOf(a.name) < 0) return;
          var v = a.value;
          if (/javascript:|data:|<|&#/i.test(v)) return;
          if (/url\(/i.test(v) && !/^url\(#[\w-]+\)$/.test(v.trim())) return;
          out.setAttribute(a.name, v);
        });
        Array.prototype.forEach.call(node.childNodes, function (c) {
          if (c.nodeType === 1) { var k = copy(c); if (k) out.appendChild(k); }
        });
        return out;
      };
      var svg = copy(root);
      if (!svg) return null;
      if (!svg.getAttribute('viewBox')) {
        var w = parseFloat(root.getAttribute('width')), hh = parseFloat(root.getAttribute('height'));
        if (w > 0 && hh > 0) svg.setAttribute('viewBox', '0 0 ' + w + ' ' + hh);
      }
      svg.setAttribute('width', size || 20); svg.setAttribute('height', size || 20);
      svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
      if (cls) svg.setAttribute('class', cls);
      return svg;
    } catch (e) { return null; }
  }
  function iconOf(obj, size) { return obj && obj.icon ? buildSvg(obj.icon, size || 20, 'ico' + (obj.iconWhite ? ' white' : '')) : null; }

  // ---------- Worker への呼び出し ----------
  function api(path, body) {
    var headers = { 'Content-Type': 'application/json' };
    if (TOKEN) headers['Authorization'] = 'Bearer ' + TOKEN;
    return fetch(API + path, { method: 'POST', headers: headers, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, body: j }; }); });
  }
  function getJson(path) {
    return fetch(API + path, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  function dropSession() { TOKEN = null; try { sessionStorage.removeItem('adm'); } catch (e) {} }
  function show(which) {
    $('loginCard').hidden = which !== 'login';
    $('pkCard').hidden = which !== 'pk';
    $('app').hidden = which !== 'app';
  }
  // 保存。成功したら本体を返す。失敗したらお知らせを出して例外にする
  function post(path, body, okMsg) {
    return api(path, body).then(function (r) {
      if (r.status === 401) { dropSession(); show('login'); throw new Error('ログインの有効期限が切れました。もう一度ログインしてください'); }
      if (r.status === 403) throw new Error('この場所からは操作できません（Workerの ADMIN_ORIGIN を確認してね）');
      if (r.status === 429) throw new Error((r.body && r.body.error) || '回数が多すぎます。しばらく待ってね');
      if (r.status >= 400 && r.body && r.body.error) throw new Error(r.body.error);
      if (r.status < 200 || r.status >= 300) throw new Error('うまくいきませんでした (' + r.status + ')');
      if (okMsg) toast(okMsg);
      return r.body;
    }).catch(function (e) { toast(e.message || 'エラーが発生しました', 'err'); throw e; });
  }

  // =====================================================
  // データ（メモリ上）と「未保存」の管理
  // =====================================================
  var hk = { text: '', updatedAt: null, history: [] };
  var rules = { title: 'ルール', intro: '', categories: [], links: [] };
  var site = {
    profile: { name: '天舞宙', kana: 'そらぴよ', birthday: '3月23日', age: '10億歳', oshi: '山田ハジメ' },
    sns: [{ label: 'TikTok', url: 'https://www.tiktok.com/@sorapiyo_zeta', icon: '', iconWhite: false }, { label: 'X (Twitter)', url: 'https://x.com/sorapiyochan', icon: '', iconWhite: false }],
    likes: ['山田ハジメ'], dislikes: ['フォロワー限定のポイピク', 'ア⭕️ムクリニックの広告'],
    ruleUrl: SITE_URL ? SITE_URL + '/rule/' : ''
  };
  var pages = [], pageHosts = [], passkeys = [];
  var dirty = { rules: false, site: false };
  var bars = [];
  function touch(kind) { dirty[kind] = true; refreshBars(); }
  function refreshBars() {
    bars.forEach(function (b) {
      var d = dirty[b.kind];
      b.st.textContent = d ? '未保存の変更があります' : '保存済み';
      b.st.className = 'st' + (d ? ' dirty' : '');
      b.btn.disabled = !d || b.busy;
    });
    Array.prototype.forEach.call(document.querySelectorAll('.tile .dot'), function (el) { el.hidden = !dirty[el.dataset.kind]; });
  }
  function saveBar(kind, saveFn) {
    var st = h('span', { class: 'st' });
    var b = btn('保存する', '', function () {
      rec.busy = true; refreshBars();
      Promise.resolve(saveFn()).catch(function () {}).then(function () { rec.busy = false; refreshBars(); });
    });
    var rec = { kind: kind, st: st, btn: b, busy: false };
    bars.push(rec);
    refreshBars();
    return h('div', { class: 'savebar' }, [h('div', {}, [st, b])]);
  }
  window.addEventListener('beforeunload', function (e) { if (dirty.rules || dirty.site) { e.preventDefault(); e.returnValue = ''; } });

  // =====================================================
  // 画面（ハッシュで切り替え）
  // =====================================================
  var view = null;
  function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }
  function setTitle(text, backHash) {
    $('ttl').textContent = text;
    $('back').hidden = !backHash;
    $('back').onclick = backHash ? function () { go(backHash); } : null;
  }
  function route() {
    if ($('app').hidden) return;
    var parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
    view = $('view');
    view.textContent = '';
    bars = [];
    var a = parts[0] || '', b = parts[1];
    var screens = {
      '': vHome, hitokoto: vHitokoto, profile: vProfile, sns: vSns, likes: vLikes, pages: vPages, passkey: vPasskey,
      rules: function () { if (b === 'page') vRulePage(); else if (b != null && rules.categories[Number(b)]) vRuleCat(Number(b)); else vRules(); }
    };
    (screens[a] || vHome)();
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);

  // ---------- ホーム ----------
  function vHome() {
    setTitle('管理ページ', null);
    var itemCount = rules.categories.reduce(function (n, c) { return n + (c.items || []).filter(function (t) { return t.trim(); }).length; }, 0);
    function tile(em, title, sub, hash, kind) {
      var t = h('button', { type: 'button', class: 'tile', onclick: function () { go(hash); } }, [
        h('div', { class: 'em', text: em }), h('b', { text: title }), h('span', { text: sub }),
        kind ? h('i', { class: 'dot', 'data-kind': kind, hidden: !dirty[kind] }) : null
      ]);
      return t;
    }
    view.appendChild(h('div', { class: 'grid' }, [
      tile('💬', '一言', hk.text ? hk.text.slice(0, 16) : '未設定', '#/hitokoto'),
      tile('📜', 'ルール', rules.categories.length + '種目・' + itemCount + '件', '#/rules', 'rules'),
      tile('🧑', 'プロフィール', site.profile.name || '', '#/profile', 'site'),
      tile('🔗', 'SNS', site.sns.length + '個', '#/sns', 'site'),
      tile('❤️', '好き・嫌い', site.likes.length + ' / ' + site.dislikes.length, '#/likes', 'site'),
      tile('✨', 'ページ作成', pages.length + 'ページ公開中', '#/pages'),
      tile('🔑', 'パスキー', passkeys.length ? passkeys.length + '個登録' : '未登録', '#/passkey')
    ]));
  }

  // ---------- 一言 ----------
  function vHitokoto() {
    setTitle('一言', '#/');
    var text = hk.text;
    var count = h('span', { class: 'muted', text: text.length + ' / 120' });
    var ta = area(text, 'いまの気持ちとか、お知らせとか', 120, function (v) { text = v; count.textContent = v.length + ' / 120'; });
    var save = btn('更新する', '', function () {
      var t = text.trim();
      if (!t) return toast('一言を入力してください', 'err');
      if (t === hk.text) return toast('いまの一言と同じです', 'err');
      var next = { text: t, updatedAt: new Date().toISOString(), history: hk.history.slice() };
      if (hk.text) next.history.unshift({ text: hk.text, at: hk.updatedAt || new Date().toISOString() });
      next.history = next.history.slice(0, 10);
      save.disabled = true;
      post('/', next, '更新しました').then(function () { hk = next; route(); }).catch(function () { save.disabled = false; });
    });
    view.appendChild(h('div', { class: 'card' }, [
      field('新しい一言', ta), h('div', { class: 'inline' }, [save, count]),
      hk.updatedAt ? h('p', { class: 'muted', text: '最終更新: ' + fmt(hk.updatedAt) }) : null
    ]));
    var list = h('div', { class: 'list' });
    if (!hk.history.length) list.appendChild(h('div', { class: 'empty', text: 'まだありません' }));
    hk.history.forEach(function (it, i) {
      list.appendChild(h('div', { class: 'row' }, [
        h('div', { class: 'grow' }, [it.text, h('small', { text: fmt(it.at) })]),
        btn('削除', 'danger sm', function () {
          confirmBox('この履歴を削除しますか？', '削除').then(function (ok) {
            if (!ok) return;
            var next = { text: hk.text, updatedAt: hk.updatedAt, history: hk.history.filter(function (_, j) { return j !== i; }) };
            post('/', next, '削除しました').then(function () { hk = next; route(); });
          });
        })
      ]));
    });
    view.appendChild(h('div', { class: 'card' }, [h('h2', { text: '過去の一言' }), list]));
  }

  // ---------- ルール：種目の一覧 ----------
  function vRules() {
    setTitle('ルール', '#/');
    var list = h('div', { class: 'list' });
    if (!rules.categories.length) list.appendChild(h('div', { class: 'empty', text: 'まだ種目がありません。「種目を追加」から作ってね' }));
    rules.categories.forEach(function (c, i) {
      var n = (c.items || []).filter(function (t) { return t.trim(); }).length;
      list.appendChild(h('button', { type: 'button', class: 'row', onclick: function () { go('#/rules/' + i); } }, [
        iconOf(c) || h('span', { text: c.emoji || '📄' }),
        h('div', { class: 'grow' }, [c.name || '（名前なし）', h('small', { text: n + '件のルール' })]),
        h('span', { class: 'arrow', text: '›' })
      ]));
    });
    view.appendChild(h('div', { class: 'card' }, [list, h('div', { class: 'btns' }, [btn('＋ 種目を追加', 'ghost', addCategory)])]));
    view.appendChild(h('div', { class: 'card' }, [
      h('button', { type: 'button', class: 'row', onclick: function () { go('#/rules/page'); } }, [
        h('span', { text: '⚙️' }), h('div', { class: 'grow' }, ['ページの設定', h('small', { text: 'タイトル・説明文・上のボタン' })]), h('span', { class: 'arrow', text: '›' })
      ])
    ]));
    view.appendChild(saveBar('rules', saveRules));
  }

  // 種目を追加：SNSから選ぶ／全般／自分で名前
  function addCategory() {
    if (rules.categories.length >= 12) return toast('種目は12個までです', 'err');
    modal(function (box, close) {
      function make(name, src) {
        close();
        rules.categories.push({ name: name, emoji: '', icon: src && src.icon || '', iconWhite: !!(src && src.iconWhite), items: [] });
        touch('rules');
        go('#/rules/' + (rules.categories.length - 1));
      }
      box.appendChild(h('h2', { text: 'どの種目にする？' }));
      var used = rules.categories.map(function (c) { return c.name; });
      var list = h('div', { class: 'list' });
      site.sns.filter(function (s) { return s.label && used.indexOf(s.label) < 0; }).forEach(function (s) {
        list.appendChild(h('button', { type: 'button', class: 'row', onclick: function () { make(s.label, s); } }, [iconOf(s) || h('span', { text: '🔗' }), h('div', { class: 'grow', text: s.label })]));
      });
      if (used.indexOf('全般') < 0) list.appendChild(h('button', { type: 'button', class: 'row', onclick: function () { make('全般'); } }, [h('span', { text: '✦' }), h('div', { class: 'grow', text: '全般（SNSに関係ないルール）' })]));
      box.appendChild(list);
      var name = '';
      box.appendChild(h('div', { class: 'sub', text: 'または、自分で名前をつける' }));
      box.appendChild(h('div', { class: 'inline' }, [
        textInput('', '例: 配信', 30, function (v) { name = v; }),
        btn('作る', '', function () { if (!name.trim()) return toast('名前を入力してください', 'err'); make(name.trim()); })
      ]));
      box.appendChild(h('div', { class: 'btns' }, [btn('とじる', 'ghost', close)]));
    });
  }

  // ---------- ルール：1つの種目を編集 ----------
  function vRuleCat(i) {
    var c = rules.categories[i];
    setTitle(c.name || '種目', '#/rules');
    if (!Array.isArray(c.items)) c.items = [];
    view.appendChild(h('div', { class: 'card' }, [
      h('div', { class: 'two' }, [
        field('種目の名前', textInput(c.name, '例: TikTok', 30, function (v) { c.name = v; touch('rules'); })),
        field('絵文字（なくてもOK）', textInput(c.emoji, '例: 🎵', 8, function (v) { c.emoji = v; touch('rules'); }))
      ]),
      iconOf(c) ? h('p', { class: 'muted', text: 'この種目は、SNSのアイコンを使っています' }) : null
    ]));
    var wrap = h('div');
    function drawItems() {
      wrap.textContent = '';
      if (!c.items.length) wrap.appendChild(h('div', { class: 'empty', text: 'まだルールがありません' }));
      c.items.forEach(function (t, k) {
        var ta = area(t, 'ルールを書く', 300, function (v) { c.items[k] = v; touch('rules'); }, '');
        wrap.appendChild(h('div', { class: 'rule' }, [
          h('div', { class: 'no', text: String(k + 1) }), ta,
          h('div', { class: 'tools' }, [
            h('button', { type: 'button', class: 'mini', text: '↑', onclick: function () { if (k > 0) { c.items.splice(k - 1, 0, c.items.splice(k, 1)[0]); touch('rules'); drawItems(); } } }),
            h('button', { type: 'button', class: 'mini', text: '↓', onclick: function () { if (k < c.items.length - 1) { c.items.splice(k + 1, 0, c.items.splice(k, 1)[0]); touch('rules'); drawItems(); } } }),
            h('button', { type: 'button', class: 'mini del', text: '×', onclick: function () { c.items.splice(k, 1); touch('rules'); drawItems(); } })
          ])
        ]));
      });
    }
    drawItems();
    view.appendChild(h('div', { class: 'card' }, [
      h('h2', { text: 'ルール' }), wrap,
      h('div', { class: 'btns' }, [btn('＋ ルールを追加', 'ghost', function () {
        if (c.items.length >= 60) return toast('1つの種目に60個までです', 'err');
        c.items.push(''); touch('rules'); drawItems();
        var all = wrap.querySelectorAll('textarea'); if (all.length) all[all.length - 1].focus();
      })])
    ]));
    view.appendChild(h('div', { class: 'card' }, [btn('この種目を削除', 'danger', function () {
      confirmBox('「' + (c.name || 'この種目') + '」と、中のルールを削除しますか？\n（保存するまでは、元に戻せます）', '削除').then(function (ok) {
        if (!ok) return;
        rules.categories.splice(i, 1); touch('rules'); go('#/rules');
      });
    })]));
    view.appendChild(saveBar('rules', saveRules));
  }

  // ---------- ルール：ページの設定 ----------
  function vRulePage() {
    setTitle('ルールページの設定', '#/rules');
    view.appendChild(h('div', { class: 'card' }, [
      field('タイトル', textInput(rules.title, 'ルール', 60, function (v) { rules.title = v; touch('rules'); })),
      field('説明文', area(rules.intro, 'ページの上に出す文章', 400, function (v) { rules.intro = v; touch('rules'); }))
    ]));
    var box = h('div');
    function draw() {
      box.textContent = '';
      if (!rules.links.length) box.appendChild(h('div', { class: 'empty', text: 'ボタンはありません' }));
      rules.links.forEach(function (l, k) {
        box.appendChild(h('div', { class: 'inline' }, [
          textInput(l.label, 'ボタンの名前', 30, function (v) { l.label = v; touch('rules'); }),
          textInput(l.url, 'https://…', 300, function (v) { l.url = v; touch('rules'); }),
          h('button', { type: 'button', class: 'mini del', text: '×', onclick: function () { rules.links.splice(k, 1); touch('rules'); draw(); } })
        ]));
      });
    }
    draw();
    view.appendChild(h('div', { class: 'card' }, [
      h('h2', { text: '上に並ぶボタン' }), h('p', { class: 'muted', text: 'URLは https:// から始めてください' }), box,
      h('div', { class: 'btns' }, [btn('＋ ボタンを追加', 'ghost', function () {
        if (rules.links.length >= 8) return toast('ボタンは8個までです', 'err');
        rules.links.push({ label: '', url: '' }); touch('rules'); draw();
      })])
    ]));
    view.appendChild(saveBar('rules', saveRules));
  }

  function saveRules() {
    var body = {
      title: rules.title, intro: rules.intro,
      categories: rules.categories.map(function (c) {
        return { name: c.name, emoji: c.emoji, icon: c.icon || '', iconWhite: !!c.iconWhite, items: (c.items || []).map(function (t) { return t.trim(); }).filter(Boolean) };
      }).filter(function (c) { return c.name.trim(); }),
      links: rules.links.filter(function (l) { return l.label.trim() && l.url.trim(); })
    };
    if (!body.title.trim()) { toast('タイトルを入力してください', 'err'); return Promise.reject(); }
    return post('/content/rules', body, 'ルールを保存しました').then(function () {
      rules.categories = body.categories; rules.links = body.links;
      dirty.rules = false;
      var p = location.hash.replace(/^#\/?/, '').split('/');
      if (p[0] === 'rules' && p[1] != null && p[1] !== 'page' && !rules.categories[Number(p[1])]) go('#/rules'); else route();
    });
  }

  // ---------- プロフィール ----------
  function vProfile() {
    setTitle('プロフィール', '#/');
    var p = site.profile;
    function f(label, key, ph, max) { return field(label, textInput(p[key], ph, max, function (v) { p[key] = v; touch('site'); })); }
    view.appendChild(h('div', { class: 'card' }, [
      h('div', { class: 'two' }, [f('名前', 'name', '', 30), f('よみ', 'kana', '', 30), f('誕生日', 'birthday', '例: 3月23日', 30), f('年齢', 'age', '例: 10億歳', 30)]),
      f('推し', 'oshi', '', 40)
    ]));
    view.appendChild(h('div', { class: 'card' }, [
      field('「ルールを見る」ボタンのリンク先', textInput(site.ruleUrl, 'https://…/rule/', 300, function (v) { site.ruleUrl = v; touch('site'); }))
    ]));
    view.appendChild(saveBar('site', saveSite));
  }

  // ---------- SNS ----------
  function vSns() {
    setTitle('SNS', '#/');
    var box = h('div', { class: 'list' });
    function draw() {
      box.textContent = '';
      if (!site.sns.length) box.appendChild(h('div', { class: 'empty', text: 'SNSはありません' }));
      site.sns.forEach(function (l, k) {
        var ico = iconOf(l, 24);
        var file = h('input', { type: 'file', accept: '.svg,image/svg+xml', hidden: true, onchange: function (e) { readSvg(e.target.files && e.target.files[0], l, draw); } });
        var iconLine = h('div', { class: 'inline' }, [
          ico || h('span', { class: 'muted', text: 'アイコンなし' }),
          btn(l.icon ? 'SVGを変える' : 'SVGを選ぶ', 'ghost sm', function () { file.click(); }),
          file,
          l.icon ? toggle('白くする', !!l.iconWhite, function (v) { l.iconWhite = v; touch('site'); draw(); }) : null,
          l.icon ? btn('消す', 'danger sm', function () { l.icon = ''; l.iconWhite = false; touch('site'); draw(); }) : null
        ]);
        box.appendChild(h('div', { class: 'card' }, [
          h('div', { class: 'two' }, [
            textInput(l.label, 'SNSの名前', 30, function (v) { l.label = v; touch('site'); }),
            textInput(l.url, 'https://…', 300, function (v) { l.url = v; touch('site'); })
          ]),
          h('div', { class: 'sub', text: 'アイコン（SVG）' }),
          iconLine,
          h('div', { class: 'btns' }, [btn('このSNSを削除', 'danger sm', function () {
            confirmBox('「' + (l.label || 'このSNS') + '」を削除しますか？\n（保存するまでは、元に戻せます）', '削除').then(function (ok) {
              if (!ok) return; site.sns.splice(k, 1); touch('site'); draw();
            });
          })])
        ]));
      });
    }
    draw();
    view.appendChild(box);
    view.appendChild(h('div', { class: 'btns' }, [btn('＋ SNSを追加', 'ghost', function () {
      if (site.sns.length >= 10) return toast('SNSは10個までです', 'err');
      site.sns.push({ label: '', url: '', icon: '', iconWhite: false }); touch('site'); draw();
    })]));
    view.appendChild(h('p', { class: 'muted', text: 'アイコンは、背景が暗いと見えないことがあります。そのときは「白くする」をオンにしてね。' }));
    view.appendChild(saveBar('site', saveSite));
  }

  function readSvg(file, target, redraw) {
    if (!file) return;
    if (file.size > 30000) return toast('SVGは30KB以下のファイルにしてください', 'err');
    var rd = new FileReader();
    rd.onload = function () {
      var t = String(rd.result).trim();
      if (!SVG_OK.test(t) || !/<\/svg>\s*$/i.test(t) || SVG_BAD.test(t) || !buildSvg(t)) return toast('このファイルはSVGアイコンとして使えません', 'err');
      target.icon = t; touch('site'); redraw();
    };
    rd.readAsText(file);
  }

  // ---------- 好き・嫌い ----------
  function tagEditor(list, ph, kind) {
    var wrap = h('div');
    function draw() {
      wrap.textContent = '';
      var tags = h('div', { class: 'tagbox' });
      if (!list.length) tags.appendChild(h('span', { class: 'muted', text: 'まだありません' }));
      list.forEach(function (t, k) {
        tags.appendChild(h('span', { class: 'tag' }, [t, h('button', { type: 'button', 'aria-label': '削除', text: '×', onclick: function () { list.splice(k, 1); touch(kind); draw(); } })]));
      });
      var val = '';
      var inp = h('input', { type: 'text', placeholder: ph, maxlength: 40, oninput: function (e) { val = e.target.value; }, onkeydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); add(); } } });
      function add() {
        var v = val.trim();
        if (!v) return;
        if (list.length >= 60) return toast('60個までです', 'err');
        list.push(v); touch(kind); draw();
        var again = wrap.querySelector('input'); if (again) again.focus();
      }
      wrap.appendChild(tags);
      wrap.appendChild(h('div', { class: 'inline' }, [inp, btn('追加', 'ghost sm', add)]));
    }
    draw();
    return wrap;
  }
  function vLikes() {
    setTitle('好き・嫌い', '#/');
    view.appendChild(h('div', { class: 'card' }, [h('h2', { text: '好きなもの' }), tagEditor(site.likes, '好きなものを入力して追加', 'site')]));
    view.appendChild(h('div', { class: 'card' }, [h('h2', { text: '嫌いなもの' }), tagEditor(site.dislikes, '嫌いなものを入力して追加', 'site')]));
    view.appendChild(saveBar('site', saveSite));
  }

  function saveSite() {
    var body = {
      profile: site.profile,
      sns: site.sns.filter(function (l) { return l.label.trim() && l.url.trim(); }),
      likes: site.likes, dislikes: site.dislikes, ruleUrl: (site.ruleUrl || '').trim()
    };
    return post('/content/site', body).then(function () {
      // 保存された内容を読み直して、アイコンが残っているか確かめる（古いWorkerだと消えてしまうため）
      return getJson('/content/site').catch(function () { return null; }).then(function (back) {
        var want = body.sns.filter(function (s) { return s.icon; }).length;
        var got = back && Array.isArray(back.sns) ? back.sns.filter(function (s) { return s.icon; }).length : want;
        site.sns = body.sns; dirty.site = false;
        if (got < want) toast('保存しましたが、アイコンが保存されていません。Workerが古い可能性があります（worker.js を貼り替えて Deploy してね）', 'err');
        else toast('サイト設定を保存しました');
        route();
      });
    });
  }

  // ---------- ページ作成（AIで作って公開） ----------
  var pg = { prompt: '', host: '', name: '', title: '', html: '', published: null, busy: false };
  var EXAMPLES = ['かわいい自己紹介ページ', '作業用のポモドーロタイマー', 'おみくじが引けるページ', 'お知らせ用の1ページ'];
  function pageUrl(host, name) { return 'https://' + host + '/' + name; }

  function vPages() {
    setTitle('ページ作成', '#/');
    if (!pg.host) pg.host = pageHosts[0] || (SITE_URL.replace(/^https?:\/\//, '')) || '';
    var out = h('div');

    // ① AIに頼む
    var genBtn = btn('AIで作る', '', function () {
      if (pg.prompt.trim().length < 5) return toast('作りたいものを書いてください', 'err');
      genBtn.disabled = true;
      genBtn.textContent = '作っています…（30秒ほど）';
      post('/ai/generate', { prompt: pg.prompt }).then(function (r) {
        pg.html = r.html; pg.published = null;
        toast('できました！ プレビューで確認してね');
        drawAll();
      }).catch(function () {}).then(function () { genBtn.disabled = false; genBtn.textContent = 'AIで作る'; });
    });
    var promptBox = area(pg.prompt, '例: ゲーム好きの自己紹介ページ。ダークでネオンっぽい雰囲気で', 3000, function (v) { pg.prompt = v; });
    promptBox.style.minHeight = '90px';
    var ex = h('div', { class: 'chips' }, EXAMPLES.map(function (t) {
      return h('button', { type: 'button', class: 'chip', 'aria-checked': 'false', text: t, onclick: function () { pg.prompt = t; promptBox.value = t; } });
    }));
    view.appendChild(h('div', { class: 'card' }, [
      h('h2', { text: '① どんなページを作る？' }),
      h('p', { class: 'muted', text: '書いたことをGeminiが読んで、ページのコードを作ります。' }),
      promptBox, h('div', { class: 'sub', text: '例（押すと入ります）' }), ex,
      h('div', { class: 'btns' }, [genBtn])
    ]));

    // ② 公開の設定
    var hostChips = h('div', { class: 'chips', role: 'radiogroup' });
    function drawHosts() {
      hostChips.textContent = '';
      (pageHosts.length ? pageHosts : [pg.host]).forEach(function (hst) {
        hostChips.appendChild(h('button', { type: 'button', class: 'chip', role: 'radio', 'aria-checked': hst === pg.host ? 'true' : 'false', text: hst, onclick: function () { pg.host = hst; drawHosts(); drawUrl(); } }));
      });
    }
    var urlText = h('b');
    function drawUrl() { urlText.textContent = pageUrl(pg.host || '…', pg.name || '名前'); }
    var nameInput = h('input', { type: 'text', value: pg.name, placeholder: 'my-page', maxlength: 30, autocapitalize: 'off', autocomplete: 'off', oninput: function (e) {
      var v = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '');
      if (v !== e.target.value) e.target.value = v;
      pg.name = v; drawUrl();
    } });
    drawHosts(); drawUrl();

    // コード
    var size = h('span', { class: 'muted' });
    var code = area(pg.html, '<!DOCTYPE html> から始まるコード（AIで作ると自動で入ります。自分で貼ってもOK）', null, function (v) { pg.html = v; size.textContent = v.length.toLocaleString() + ' 文字'; }, 'code');
    code.spellcheck = false;
    size.textContent = pg.html ? pg.html.length.toLocaleString() + ' 文字' : '';
    var det = h('details', pg.html ? { open: true } : {}, [h('summary', { text: 'コードを見る・直す・貼り付ける' }), code, h('div', { class: 'inline' }, [size, h('span', { class: 'muted', text: '300KBまで' })])]);

    var previewBtn = btn('プレビュー', 'ghost', function () {
      if (!pg.html.trim()) return toast('コードがありません', 'err');
      var w = window.open('', '_blank');   // ポップアップを止められないよう、先に開いておく
      if (w) w.opener = null;
      post('/preview/save', { html: pg.html }).then(function (r) {
        var u = SITE_URL + '/__preview/' + r.id;
        if (w) w.location.href = u; else window.open(u, '_blank');
      }).catch(function () { if (w) w.close(); });
    });
    var pubBtn = btn('公開する', '', function () {
      if (!/^[a-z0-9][a-z0-9-]{1,29}$/.test(pg.name)) return toast('URLの名前は、英小文字・数字・ハイフンで2〜30文字にしてください', 'err');
      if (!pg.html.trim()) return toast('コードがありません', 'err');
      pubBtn.disabled = true;
      post('/pages/save', { host: pg.host, name: pg.name, title: pg.title, html: pg.html }, '公開しました！').then(function () {
        pg.published = pageUrl(pg.host, pg.name);
        return loadPages();
      }).catch(function () {}).then(function () { pubBtn.disabled = false; drawAll(); });
    });
    view.appendChild(h('div', { class: 'card' }, [
      h('h2', { text: '② 公開するURLを決める' }),
      h('div', { class: 'lbl', text: 'ドメイン' }), hostChips,
      field('名前（英小文字・数字・ハイフン）', h('div', { class: 'inline' }, [h('span', { class: 'prefix', text: '/' }), nameInput])),
      h('p', { class: 'muted' }, ['公開されるURL: ', urlText]),
      field('タイトル（空のままでOK）', textInput(pg.title, '', 60, function (v) { pg.title = v; })),
      det,
      h('div', { class: 'btns' }, [previewBtn, pubBtn]),
      pg.published ? h('div', { class: 'result' }, [h('b', { text: '公開しました！' }), h('a', { href: pg.published, target: '_blank', rel: 'noopener noreferrer', text: pg.published }), h('div', { class: 'btns' }, [btn('URLをコピー', 'ghost sm', function () { copyText(pg.published); })])]) : null,
      h('p', { class: 'muted', text: '安全のため、公開ページは「外部への通信ができない」「パスワード入力欄は使えない」設定になります。' })
    ]));

    // ③ 公開中の一覧
    var list = h('div', { class: 'list' });
    if (!pages.length) list.appendChild(h('div', { class: 'empty', text: 'まだ公開しているページはありません' }));
    pages.forEach(function (p) {
      list.appendChild(h('div', { class: 'row' }, [
        h('div', { class: 'grow' }, [p.title || p.name, h('small', { text: p.host + '/' + p.name + (p.updatedAt ? '　' + fmt(p.updatedAt) : '') })]),
        h('a', { class: 'btn ghost sm', href: pageUrl(p.host, p.name), target: '_blank', rel: 'noopener noreferrer', text: '開く' }),
        btn('編集', 'ghost sm', function () {
          post('/pages/get', { host: p.host, name: p.name }).then(function (g) {
            pg.host = g.host; pg.name = g.name; pg.title = g.title || ''; pg.html = g.html; pg.published = null;
            toast('読み込みました。直して「公開する」で上書きされます');
            drawAll();
          }).catch(function () {});
        }),
        btn('削除', 'danger sm', function () {
          confirmBox('「' + p.host + '/' + p.name + '」を削除しますか？\n公開が止まります。', '削除').then(function (ok) {
            if (!ok) return;
            post('/pages/delete', { host: p.host, name: p.name }, '削除しました').then(function () { return loadPages(); }).then(drawAll);
          });
        })
      ]));
    });
    view.appendChild(h('div', { class: 'card' }, [h('h2', { text: '公開中のページ' }), list]));
    function drawAll() { if (location.hash.indexOf('#/pages') === 0) route(); }
  }

  function copyText(t) {
    function fallback() {
      var ta = h('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast('コピーしました'); } catch (e) { toast('コピーできませんでした', 'err'); }
      ta.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { toast('コピーしました'); }, fallback); else fallback();
  }
  function loadPages() {
    return api('/pages/list').then(function (r) {
      pages = (r.body && r.body.pages) || [];
      pageHosts = (r.body && r.body.hosts) || pageHosts;
      if (!pg.host && pageHosts.length) pg.host = pageHosts[0];
    }).catch(function () {});
  }

  // ---------- パスキー ----------
  function b64uToBuf(s) {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u.buffer;
  }
  function bufToB64u(buf) {
    var b = new Uint8Array(buf), s = '';
    for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function loadPasskeys() {
    return api('/auth/pk/list').then(function (r) { passkeys = (r.body && r.body.keys) || []; }).catch(function () {});
  }
  function vPasskey() {
    setTitle('パスキー', '#/');
    var list = h('div', { class: 'list' });
    if (!passkeys.length) list.appendChild(h('div', { class: 'empty', text: '登録されていません（Googleログインだけで入れる状態です）' }));
    passkeys.forEach(function (k) {
      list.appendChild(h('div', { class: 'row' }, [
        h('span', { text: '🔑' }), h('div', { class: 'grow' }, ['パスキー', h('small', { text: '登録: ' + fmt(k.created) })]),
        btn('削除', 'danger sm', function () {
          confirmBox('このパスキーを削除しますか？', '削除').then(function (ok) {
            if (!ok) return;
            post('/auth/pk/delete', { id: k.id }, '削除しました').then(loadPasskeys).then(route);
          });
        })
      ]));
    });
    var add = btn('このデバイスのパスキーを追加', '', function () {
      if (!window.PublicKeyCredential) return toast('このブラウザはパスキーに対応していません', 'err');
      toast('デバイスの指示に従ってください…');
      api('/auth/pk/reg-options').then(function (r) {
        if (r.status !== 200) throw new Error('準備に失敗しました');
        var o = r.body;
        o.challenge = b64uToBuf(o.challenge); o.user.id = b64uToBuf(o.user.id);
        (o.excludeCredentials || []).forEach(function (c) { c.id = b64uToBuf(c.id); });
        return navigator.credentials.create({ publicKey: o });
      }).then(function (cred) {
        return api('/auth/pk/reg-verify', { credential: { clientDataJSON: bufToB64u(cred.response.clientDataJSON), attestationObject: bufToB64u(cred.response.attestationObject) } });
      }).then(function (r) {
        if (r.status !== 200) throw new Error((r.body && r.body.error) || '登録に失敗しました');
        toast('登録しました。次回からパスキー認証が必要になります');
        return loadPasskeys();
      }).then(route).catch(function (e) {
        toast(e && e.name === 'NotAllowedError' ? 'キャンセルされました' : (e.message || '登録に失敗しました'), 'err');
      });
    });
    view.appendChild(h('div', { class: 'card' }, [
      h('p', { class: 'muted', text: '1つでも登録すると、次回から「Googleログイン → パスキー認証」が必要になります。予備にもう1台登録しておくと安心です。' }),
      list, h('div', { class: 'btns' }, [add])
    ]));
  }

  function authWithPasskey(pre) {
    var st = $('pkStatus');
    function say(m, cls) { st.className = 'msg ' + (cls || ''); st.textContent = m; }
    say('デバイスの指示に従ってください…', 'info');
    api('/auth/pk/auth-options', { pre: pre }).then(function (r) {
      if (r.status === 401) throw new Error('時間切れです。最初からログインし直してください');
      if (r.status === 429) throw new Error('試行回数が多すぎます。しばらく待ってね');
      if (r.status !== 200) throw new Error('準備に失敗しました');
      var o = r.body;
      o.challenge = b64uToBuf(o.challenge);
      (o.allowCredentials || []).forEach(function (c) { c.id = b64uToBuf(c.id); });
      return navigator.credentials.get({ publicKey: o });
    }).then(function (cred) {
      return api('/auth/pk/auth-verify', { pre: pre, credential: {
        id: cred.id, authenticatorData: bufToB64u(cred.response.authenticatorData),
        clientDataJSON: bufToB64u(cred.response.clientDataJSON), signature: bufToB64u(cred.response.signature)
      } });
    }).then(function (r) {
      if (r.status !== 200 || !r.body.token) throw new Error('パスキー認証に失敗しました');
      TOKEN = r.body.token;
      try { sessionStorage.setItem('adm', TOKEN); } catch (e) {}
      enterApp();
    }).catch(function (e) { say(e && e.name === 'NotAllowedError' ? 'キャンセルされました' : (e.message || '認証に失敗しました'), 'err'); });
  }

  // ---------- 起動 ----------
  $('logout').addEventListener('click', function () {
    api('/auth/logout').then(function () {}, function () {}).then(function () { dropSession(); show('login'); });
  });

  function enterApp() {
    show('app');
    if (!/^#\//.test(location.hash)) history.replaceState(null, '', location.pathname + '#/');
    Promise.all([
      getJson('/').then(function (j) { hk = { text: j.text || '', updatedAt: j.updatedAt || null, history: Array.isArray(j.history) ? j.history : [] }; }).catch(function () {}),
      getJson('/content/rules').then(function (j) {
        if (j && typeof j === 'object' && (j.title || (j.categories || []).length)) rules = { title: j.title || 'ルール', intro: j.intro || '', categories: j.categories || [], links: j.links || [] };
      }).catch(function () {}),
      getJson('/content/site').then(function (j) {
        if (j && j.profile) site = { profile: j.profile, sns: j.sns || [], likes: j.likes || [], dislikes: j.dislikes || [], ruleUrl: j.ruleUrl || '' };
      }).catch(function () {}),
      loadPages(), loadPasskeys()
    ]).then(route);
  }

  (function start() {
    if (!API) {
      show('login');
      $('gbtn').hidden = true;
      $('apiWarn').textContent = 'config.js の api に、WorkerのURLを入れてください。';
      return;
    }
    var hh = new URLSearchParams(location.hash.replace(/^#/, ''));
    var s = hh.get('s'), p = hh.get('p'), err = hh.get('error');
    if (s || p || err) history.replaceState(null, '', location.pathname);   // URLからトークンを消す
    $('gbtn').href = API + '/auth/start';

    if (s) { TOKEN = s; try { sessionStorage.setItem('adm', s); } catch (e) {} return enterApp(); }
    if (p) { show('pk'); $('pkBtn').addEventListener('click', function () { authWithPasskey(p); }); return; }
    if (TOKEN) {
      return api('/auth/pk/list').then(function (r) {
        if (r.status === 200) return enterApp();
        dropSession(); show('login');
      }).catch(function () { show('login'); });
    }
    show('login');
    if (err) {
      var msgs = {
        denied: 'このGoogleアカウントでは入れません',
        state: 'ログインの有効期限が切れました。もう一度お試しください',
        google: 'Googleとの通信に失敗しました。もう一度お試しください',
        blocked: '試行回数が多すぎます。しばらく待ってね'
      };
      var st = $('loginStatus'); st.className = 'msg err'; st.textContent = msgs[err] || 'ログインに失敗しました';
    }
  })();
})();
