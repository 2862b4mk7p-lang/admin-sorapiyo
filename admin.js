(function () {
  'use strict';
  var API = ((typeof SITE_CONFIG !== 'undefined' && SITE_CONFIG.api) || '').replace(/\/+$/, '');
  var TOKEN = null;
  try { TOKEN = sessionStorage.getItem('adm'); } catch (e) {}
  var $ = function (id) { return document.getElementById(id); };
  var z = function (n) { return String(n).padStart(2, '0'); };
  function fmt(iso) {
    var d = new Date(iso);
    if (!iso || isNaN(d)) return '';
    return d.getFullYear() + '/' + z(d.getMonth() + 1) + '/' + z(d.getDate()) + ' ' + z(d.getHours()) + ':' + z(d.getMinutes());
  }
  function say(id, msg, cls) { $(id).className = 'status ' + (cls || ''); $(id).textContent = msg; }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function btn(label, cls, fn) {
    var b = el('button', cls, label);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }
  function input(cls, value, ph, max, onInput) {
    var i = el('input', cls);
    i.value = value || '';
    if (ph) i.placeholder = ph;
    if (max) i.maxLength = max;
    i.addEventListener('input', function () { onInput(i.value); });
    return i;
  }

  // ---------- base64url ----------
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

  // ---------- Worker への呼び出し ----------
  function api(path, body) {
    var headers = { 'Content-Type': 'application/json' };
    if (TOKEN) headers['Authorization'] = 'Bearer ' + TOKEN;
    return fetch(API + path, { method: 'POST', headers: headers, body: JSON.stringify(body || {}) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, body: j }; });
      });
  }
  function getJson(path) {
    return fetch(API + path, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  function dropSession() { TOKEN = null; try { sessionStorage.removeItem('adm'); } catch (e) {} }
  function show(which) {
    $('loginCard').hidden = which !== 'login';
    $('pkCard').hidden = which !== 'pk';
    $('editor').hidden = which !== 'editor';
  }
  // 保存して、結果をステータスに出す（ログイン切れも面倒を見る）
  function saveTo(path, body, statusId, okMsg) {
    say(statusId, '保存中…', 'info');
    return api(path, body).then(function (r) {
      if (r.status === 401) { dropSession(); show('login'); throw new Error('ログインの有効期限が切れました。もう一度ログインしてください'); }
      if (r.status === 403) throw new Error('この場所からは保存できません（ADMIN_ORIGIN の設定を確認してね）');
      if (r.status === 400 && r.body && r.body.error) throw new Error(r.body.error);   // 名前が使えない等の理由をそのまま表示
      if (r.status < 200 || r.status >= 300) throw new Error('保存に失敗しました (' + r.status + ')');
      say(statusId, okMsg || '保存しました', 'ok');
      return r.body;
    }).catch(function (e) { say(statusId, e.message || 'エラーが発生しました', 'err'); throw e; });
  }

  // ---------- タブ ----------
  Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (t) {
    t.addEventListener('click', function () {
      Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (x) { x.classList.toggle('on', x === t); });
      ['hitokoto', 'rules', 'site', 'pages', 'passkey'].forEach(function (n) { $('tab-' + n).hidden = n !== t.dataset.tab; });
    });
  });

  // =====================================================
  // 一言
  // =====================================================
  var hk = { text: '', updatedAt: null, history: [] };
  var MAX_HISTORY = 10;
  $('hk-text').addEventListener('input', function () { $('hk-count').textContent = $('hk-text').value.length + ' / 120'; });

  function renderHk() {
    $('hk-current').textContent = hk.updatedAt ? '最終更新: ' + fmt(hk.updatedAt) : '';
    var pv = $('hk-preview');
    pv.textContent = hk.text || '（まだ一言がありません）';
    if (hk.updatedAt) pv.appendChild(el('small', '', '更新: ' + fmt(hk.updatedAt)));
    var ul = $('hk-history');
    ul.textContent = '';
    if (!hk.history.length) ul.appendChild(el('li', '', 'まだありません'));
    hk.history.forEach(function (h, i) {
      var li = el('li');
      var box = el('div', '', h.text);
      box.appendChild(el('small', '', fmt(h.at)));
      li.appendChild(box);
      li.appendChild(btn('削除', 'ghost', function () {
        if (!confirm('この履歴を削除しますか？')) return;
        runHk(function () { hk.history.splice(i, 1); });
      }));
      ul.appendChild(li);
    });
  }
  function loadHk() {
    return getJson('/').then(function (j) {
      hk = { text: j.text || '', updatedAt: j.updatedAt || null, history: Array.isArray(j.history) ? j.history : [] };
      $('hk-text').value = hk.text;
      $('hk-count').textContent = hk.text.length + ' / 120';
    }).catch(function () { say('hk-status', '現在の一言を読み込めませんでした（新規として扱います）', 'info'); }).then(renderHk);
  }
  function runHk(mutate) {
    var backup = JSON.stringify(hk);
    $('hk-save').disabled = true;
    mutate();
    saveTo('/', hk, 'hk-status', '更新しました。サイトに反映されています。')
      .then(renderHk)
      .catch(function () { hk = JSON.parse(backup); renderHk(); })
      .then(function () { $('hk-save').disabled = false; });
  }
  $('hk-save').addEventListener('click', function () {
    var text = $('hk-text').value.trim();
    if (!text) return say('hk-status', '一言を入力してください', 'err');
    if (text === hk.text) return say('hk-status', 'いまの一言と同じです', 'err');
    runHk(function () {
      if (hk.text) hk.history.unshift({ text: hk.text, at: hk.updatedAt || new Date().toISOString() });
      hk.history = hk.history.slice(0, MAX_HISTORY);
      hk.text = text;
      hk.updatedAt = new Date().toISOString();
    });
  });

  // =====================================================
  // リンク編集（ルール・SNS 共通）
  // =====================================================
  // SVGアイコンの確認（サーバー側でも同じ確認をする）
  var SVG_OK = /^(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i;
  var SVG_BAD = /<script|<foreignObject|<iframe|<embed|<object|\son[a-z]+\s*=|javascript:/i;
  function svgUri(t) { return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(t); }

  function iconRow(l, redraw, statusId) {
    var r = el('div', 'iconrow');
    if (l.icon) {
      var im = el('img', 'ico-prev' + (l.iconWhite ? ' white' : ''));
      im.alt = ''; im.src = svgUri(l.icon);
      r.appendChild(im);
    }
    var lab = el('label', 'filebtn', l.icon ? 'SVGを変える' : 'SVGアイコンを選ぶ');
    var f = el('input');
    f.type = 'file'; f.accept = '.svg,image/svg+xml'; f.hidden = true;
    f.addEventListener('change', function () {
      var file = f.files && f.files[0];
      if (!file) return;
      if (file.size > 30000) return say(statusId, 'SVGは30KB以下のファイルにしてください', 'err');
      var rd = new FileReader();
      rd.onload = function () {
        var t = String(rd.result).trim();
        if (!SVG_OK.test(t) || !/<\/svg>\s*$/i.test(t) || SVG_BAD.test(t)) return say(statusId, 'このファイルはSVGアイコンとして使えません', 'err');
        l.icon = t;
        say(statusId, '', '');
        redraw();
      };
      rd.readAsText(file);
    });
    lab.appendChild(f);
    r.appendChild(lab);
    if (l.icon) {
      var cl = el('label', 'chk');
      var cb = el('input');
      cb.type = 'checkbox'; cb.checked = !!l.iconWhite;
      cb.addEventListener('change', function () { l.iconWhite = cb.checked; redraw(); });
      cl.appendChild(cb);
      cl.appendChild(document.createTextNode('白くする'));
      r.appendChild(cl);
      r.appendChild(btn('アイコンを消す', 'ghost', function () { l.icon = ''; l.iconWhite = false; redraw(); }));
    }
    return r;
  }

  function renderLinks(box, list, labelPh, withIcon, statusId) {
    box.textContent = '';
    list.forEach(function (l, i) {
      var redraw = function () { renderLinks(box, list, labelPh, withIcon, statusId); };
      var block = el('div', 'linkblock');
      var row = el('div', 'linkrow');
      row.appendChild(input('lbl', l.label, labelPh, 30, function (v) { l.label = v; }));
      row.appendChild(input('', l.url, 'https://…', 300, function (v) { l.url = v; }));
      row.appendChild(btn('削除', 'ghost', function () { list.splice(i, 1); redraw(); }));
      block.appendChild(row);
      if (withIcon) block.appendChild(iconRow(l, redraw, statusId));
      box.appendChild(block);
    });
  }

  // =====================================================
  // ルール
  // =====================================================
  var rules = { title: 'ルール', intro: '', categories: [], links: [] };

  function renderCats() {
    var box = $('r-cats');
    box.textContent = '';
    if (!rules.categories.length) box.appendChild(el('p', 'note', 'まだ種目がありません。下のボタンで追加してください。'));
    rules.categories.forEach(function (c, i) {
      var wrap = el('div', 'cat');
      var head = el('div', 'cat-head');
      head.appendChild(input('emoji', c.emoji, '🎵', 8, function (v) { c.emoji = v; }));
      head.appendChild(input('', c.name, '種目の名前（例: TikTok）', 30, function (v) { c.name = v; }));
      wrap.appendChild(head);
      var ta = el('textarea', 'short');
      ta.placeholder = 'ルールを1行に1つずつ書く';
      ta.value = (c.items || []).join('\n');
      ta.addEventListener('input', function () { c.items = ta.value.split('\n'); });
      wrap.appendChild(ta);
      var tools = el('div', 'cat-tools');
      tools.appendChild(btn('↑', 'ghost', function () { if (i > 0) { rules.categories.splice(i - 1, 0, rules.categories.splice(i, 1)[0]); renderCats(); } }));
      tools.appendChild(btn('↓', 'ghost', function () { if (i < rules.categories.length - 1) { rules.categories.splice(i + 1, 0, rules.categories.splice(i, 1)[0]); renderCats(); } }));
      tools.appendChild(btn('この種目を削除', 'ghost', function () {
        if (!confirm('この種目とルールを削除しますか？（保存するまでは元に戻せます）')) return;
        rules.categories.splice(i, 1); renderCats();
      }));
      wrap.appendChild(tools);
      box.appendChild(wrap);
    });
  }
  function renderRules() {
    $('r-title').value = rules.title || '';
    $('r-intro').value = rules.intro || '';
    renderCats();
    renderLinks($('r-links'), rules.links, 'ボタンの名前');
  }
  $('r-title').addEventListener('input', function () { rules.title = $('r-title').value; });
  $('r-intro').addEventListener('input', function () { rules.intro = $('r-intro').value; });
  $('r-addcat').addEventListener('click', function () {
    if (rules.categories.length >= 12) return say('r-status', '種目は12個までです', 'err');
    rules.categories.push({ name: '', emoji: '', items: [] }); renderCats();
  });
  $('r-addlink').addEventListener('click', function () {
    if (rules.links.length >= 8) return say('r-status', 'ボタンは8個までです', 'err');
    rules.links.push({ label: '', url: '' }); renderLinks($('r-links'), rules.links, 'ボタンの名前');
  });
  $('r-save').addEventListener('click', function () {
    var body = {
      title: rules.title, intro: rules.intro,
      categories: rules.categories.map(function (c) {
        return { name: c.name, emoji: c.emoji, items: (c.items || []).map(function (t) { return t.trim(); }).filter(Boolean) };
      }).filter(function (c) { return c.name.trim(); }),
      links: rules.links.filter(function (l) { return l.label.trim() && l.url.trim(); })
    };
    if (!body.title.trim()) return say('r-status', 'タイトルを入力してください', 'err');
    $('r-save').disabled = true;
    saveTo('/content/rules', body, 'r-status', 'ルールを保存しました。ルールページに反映されています。')
      .then(function () { rules.categories = body.categories; rules.links = body.links; renderRules(); })
      .catch(function () {})
      .then(function () { $('r-save').disabled = false; });
  });
  function loadRules() {
    return getJson('/content/rules').then(function (j) {
      if (j && typeof j === 'object' && (j.title || (j.categories || []).length)) {
        rules = { title: j.title || 'ルール', intro: j.intro || '', categories: j.categories || [], links: j.links || [] };
      }
    }).catch(function () {}).then(renderRules);
  }

  // =====================================================
  // サイト設定
  // =====================================================
  var site = {
    profile: { name: '天舞宙', kana: 'そらぴよ', birthday: '3月23日', age: '10億歳', oshi: '山田ハジメ' },
    sns: [{ label: 'TikTok', url: 'https://www.tiktok.com/@sorapiyo_zeta' }, { label: 'X (Twitter)', url: 'https://x.com/sorapiyochan' }],
    likes: ['山田ハジメ'],
    dislikes: ['フォロワー限定のポイピク', 'ア⭕️ムクリニックの広告'],
    ruleUrl: 'https://sorapiyo.f5.si/rule/'
  };
  function renderSite() {
    var p = site.profile || {};
    $('s-name').value = p.name || ''; $('s-kana').value = p.kana || '';
    $('s-bday').value = p.birthday || ''; $('s-age').value = p.age || ''; $('s-oshi').value = p.oshi || '';
    $('s-ruleurl').value = site.ruleUrl || '';
    $('s-likes').value = (site.likes || []).join('\n');
    $('s-dislikes').value = (site.dislikes || []).join('\n');
    renderLinks($('s-sns'), site.sns, 'SNSの名前', true, 's-status');
  }
  $('s-addsns').addEventListener('click', function () {
    if (site.sns.length >= 10) return say('s-status', 'SNSは10個までです', 'err');
    site.sns.push({ label: '', url: '', icon: '', iconWhite: false }); renderLinks($('s-sns'), site.sns, 'SNSの名前', true, 's-status');
  });
  var lines = function (v) { return v.split('\n').map(function (t) { return t.trim(); }).filter(Boolean); };
  $('s-save').addEventListener('click', function () {
    var body = {
      profile: { name: $('s-name').value, kana: $('s-kana').value, birthday: $('s-bday').value, age: $('s-age').value, oshi: $('s-oshi').value },
      sns: site.sns.filter(function (l) { return l.label.trim() && l.url.trim(); }),
      likes: lines($('s-likes').value), dislikes: lines($('s-dislikes').value),
      ruleUrl: $('s-ruleurl').value.trim()
    };
    $('s-save').disabled = true;
    saveTo('/content/site', body, 's-status', 'サイト設定を保存しました。プロフィールページに反映されています。')
      .then(function () { site = body; renderSite(); })
      .catch(function () {})
      .then(function () { $('s-save').disabled = false; });
  });
  function loadSite() {
    return getJson('/content/site').then(function (j) {
      if (j && j.profile) site = { profile: j.profile, sns: j.sns || [], likes: j.likes || [], dislikes: j.dislikes || [], ruleUrl: j.ruleUrl || '' };
    }).catch(function () {}).then(renderSite);
  }

  // =====================================================
  // ページ作成（AIで作ったHTMLを公開）
  // =====================================================
  var PROMPT = [
    'HTMLファイル1つだけで動くWebページを作ってください。',
    '',
    '【作りたいもの】（ここを書き換える。例：自己紹介ページ、かんたんなゲーム、お知らせページ）',
    '',
    '【条件】',
    '- HTML・CSS・JavaScriptを、全部1つのファイルに入れる（コードブロック1つだけを出力する）',
    '- スマホでも見やすいデザインにする',
    '- 外部サーバーへの通信（fetch・APIなど）は使わない',
    '- ログインフォームやパスワード入力欄は作らない',
    '- 画像は https:// のURL、SVG、絵文字のどれかで表す',
    '- 使ってよい外部ライブラリは、Tailwind CSS(CDN)とGoogle Fontsだけ'
  ].join('\n');
  var siteUrl = ((typeof SITE_CONFIG !== 'undefined' && SITE_CONFIG.siteUrl) || '').replace(/\/+$/, '');
  var NAME_RE = /^[a-z0-9][a-z0-9-]{1,29}$/;
  $('pg-prompt').value = PROMPT;

  $('pg-copyprompt').addEventListener('click', function () {
    function ok() { say('pg-copymsg', 'コピーしました！ Geminiに貼り付けてね', 'ok'); }
    function fallback() {
      $('pg-prompt').focus(); $('pg-prompt').select();
      try { document.execCommand('copy') ? ok() : say('pg-copymsg', '文章を選択したので、コピーしてください', 'info'); }
      catch (e) { say('pg-copymsg', '文章を選択したので、コピーしてください', 'info'); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(PROMPT).then(ok, fallback);
    else fallback();
  });

  function pageUrl(n) { return (siteUrl || '') + '/' + n; }
  function updateUrl() {
    var n = $('pg-name').value.trim();
    $('pg-base').textContent = (siteUrl.replace(/^https?:\/\//, '') || '（公開サイト）') + '/';
    $('pg-url').textContent = pageUrl(n || '名前');
  }
  $('pg-name').addEventListener('input', function () {
    var v = $('pg-name').value.toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (v !== $('pg-name').value) $('pg-name').value = v;
    updateUrl();
  });
  $('pg-html').addEventListener('input', function () { $('pg-size').textContent = $('pg-html').value.length.toLocaleString() + ' 文字'; });
  updateUrl();

  function clearPageForm() {
    $('pg-name').value = ''; $('pg-title').value = ''; $('pg-html').value = '';
    $('pg-size').textContent = ''; $('pg-open').hidden = true;
    $('pg-formtitle').textContent = '新しいページを公開';
    say('pg-status', '', '');
    updateUrl();
  }
  $('pg-new').addEventListener('click', clearPageForm);

  $('pg-save').addEventListener('click', function () {
    var name = $('pg-name').value.trim().toLowerCase();
    var html = $('pg-html').value;
    if (!NAME_RE.test(name)) return say('pg-status', 'URLの名前は、英小文字・数字・ハイフンで2〜30文字にしてください', 'err');
    if (!html.trim()) return say('pg-status', 'HTMLコードを貼り付けてください', 'err');
    $('pg-save').disabled = true;
    saveTo('/pages/save', { name: name, title: $('pg-title').value, html: html }, 'pg-status', '公開しました！ 反映まで最大1分ほどかかることがあります。')
      .then(function () {
        $('pg-open').href = pageUrl(name);
        $('pg-open').hidden = false;
        $('pg-formtitle').textContent = 'ページを編集中: ' + name;
        return loadPages();
      })
      .catch(function (e) {
        // サーバーからの理由（名前が使えない等）を表示する
      })
      .then(function () { $('pg-save').disabled = false; });
  });

  function loadPages() {
    return api('/pages/list').then(function (r) {
      var ul = $('pg-list');
      ul.textContent = '';
      var pages = (r.body && r.body.pages) || [];
      if (!pages.length) ul.appendChild(el('li', '', 'まだ公開しているページはありません'));
      pages.forEach(function (p) {
        var li = el('li');
        var box = el('div', '', (p.title || p.name));
        box.appendChild(el('small', '', pageUrl(p.name) + (p.updatedAt ? '　更新: ' + fmt(p.updatedAt) : '')));
        li.appendChild(box);
        var tools = el('div', 'cat-tools');
        var open = el('a', 'btn small', '開く');
        open.href = pageUrl(p.name); open.target = '_blank'; open.rel = 'noopener noreferrer';
        tools.appendChild(open);
        tools.appendChild(btn('編集', 'ghost', function () {
          api('/pages/get', { name: p.name }).then(function (g) {
            if (g.status !== 200) return say('pg-status', '読み込めませんでした', 'err');
            $('pg-name').value = g.body.name; $('pg-title').value = g.body.title || '';
            $('pg-html').value = g.body.html;
            $('pg-size').textContent = g.body.html.length.toLocaleString() + ' 文字';
            $('pg-formtitle').textContent = 'ページを編集中: ' + g.body.name;
            $('pg-open').href = pageUrl(g.body.name); $('pg-open').hidden = false;
            updateUrl();
            say('pg-status', '読み込みました。直して「公開する」を押すと上書きされます。', 'info');
            $('pg-name').scrollIntoView({ behavior: 'smooth', block: 'center' });
          });
        }));
        tools.appendChild(btn('削除', 'ghost', function () {
          if (!confirm('「' + p.name + '」を削除しますか？ 公開が止まります。')) return;
          api('/pages/delete', { name: p.name }).then(loadPages);
        }));
        li.appendChild(tools);
        ul.appendChild(li);
      });
    });
  }

  // =====================================================
  // パスキー
  // =====================================================
  function loadPasskeys() {
    return api('/auth/pk/list').then(function (r) {
      var ul = $('pkList');
      ul.textContent = '';
      var keys = (r.body && r.body.keys) || [];
      if (!keys.length) ul.appendChild(el('li', '', 'まだ登録されていません（Googleログインだけで入れる状態です）'));
      keys.forEach(function (k) {
        var li = el('li');
        var box = el('div', '', 'パスキー');
        box.appendChild(el('small', '', '登録: ' + fmt(k.created)));
        li.appendChild(box);
        li.appendChild(btn('削除', 'ghost', function () {
          if (!confirm('このパスキーを削除しますか？')) return;
          api('/auth/pk/delete', { id: k.id }).then(loadPasskeys);
        }));
        ul.appendChild(li);
      });
    });
  }
  $('pkAdd').addEventListener('click', function () {
    if (!window.PublicKeyCredential) return say('pkMsg', 'このブラウザはパスキーに対応していません', 'err');
    say('pkMsg', 'デバイスの指示に従ってください…', 'info');
    api('/auth/pk/reg-options').then(function (r) {
      if (r.status !== 200) throw new Error('準備に失敗しました');
      var o = r.body;
      o.challenge = b64uToBuf(o.challenge);
      o.user.id = b64uToBuf(o.user.id);
      (o.excludeCredentials || []).forEach(function (c) { c.id = b64uToBuf(c.id); });
      return navigator.credentials.create({ publicKey: o });
    }).then(function (cred) {
      return api('/auth/pk/reg-verify', { credential: { clientDataJSON: bufToB64u(cred.response.clientDataJSON), attestationObject: bufToB64u(cred.response.attestationObject) } });
    }).then(function (r) {
      if (r.status !== 200) throw new Error((r.body && r.body.error) || '登録に失敗しました');
      say('pkMsg', 'パスキーを登録しました。次回からパスキー認証が必要になります。', 'ok');
      return loadPasskeys();
    }).catch(function (e) {
      say('pkMsg', e && e.name === 'NotAllowedError' ? 'キャンセルされました' : (e.message || '登録に失敗しました'), 'err');
    });
  });

  function authWithPasskey(pre) {
    say('pkStatus', 'デバイスの指示に従ってください…', 'info');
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
        id: cred.id,
        authenticatorData: bufToB64u(cred.response.authenticatorData),
        clientDataJSON: bufToB64u(cred.response.clientDataJSON),
        signature: bufToB64u(cred.response.signature)
      } });
    }).then(function (r) {
      if (r.status !== 200 || !r.body.token) throw new Error('パスキー認証に失敗しました');
      TOKEN = r.body.token;
      try { sessionStorage.setItem('adm', TOKEN); } catch (e) {}
      enterEditor();
    }).catch(function (e) {
      say('pkStatus', e && e.name === 'NotAllowedError' ? 'キャンセルされました' : (e.message || '認証に失敗しました'), 'err');
    });
  }

  // ---------- ユーザー名・パスワードログイン ----------
  $('passwordLoginForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var button = $('passwordLoginButton');
    var username = $('adminUsername').value;
    var password = $('adminPassword').value;
    if (!username || !password) return;
    button.disabled = true;
    button.classList.add('loading');
    say('loginStatus', '認証しています…', 'info');
    fetch(API + '/auth/password-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username, password: password })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (body) { return { status: r.status, body: body }; });
    }).then(function (r) {
      if (r.status !== 200 || !r.body.token) {
        var message = r.status === 429 ? '試行回数が多すぎます。しばらく待ってください。' : 'ユーザー名またはパスワードが違います。';
        throw new Error(message);
      }
      TOKEN = r.body.token;
      try { sessionStorage.setItem('adm', TOKEN); } catch (e) {}
      $('adminPassword').value = '';
      enterEditor();
    }).catch(function (e) {
      say('loginStatus', e.message || 'ログインに失敗しました。', 'err');
    }).finally(function () {
      button.disabled = false;
      button.classList.remove('loading');
    });
  });

  $('logout').addEventListener('click', function () {
    api('/auth/logout').then(function () {}, function () {}).then(function () { dropSession(); show('login'); });
  });

  function enterEditor() {
    show('editor');
    loadHk(); loadRules(); loadSite(); loadPages(); loadPasskeys();
  }

  // ---------- 起動 ----------
  (function start() {
    if (!API) {
      show('login');
      $('gbtn').hidden = true;
      $('apiWarn').textContent = 'config.js の api に、WorkerのURLを入れてください。';
      return;
    }
    var h = new URLSearchParams(location.hash.replace(/^#/, ''));
    var s = h.get('s'), p = h.get('p'), err = h.get('error');
    if (location.hash) history.replaceState(null, '', location.pathname);   // URLからトークンを消す
    $('gbtn').href = API + '/auth/start';

    if (s) { TOKEN = s; try { sessionStorage.setItem('adm', s); } catch (e) {} return enterEditor(); }
    if (p) { show('pk'); $('pkBtn').addEventListener('click', function () { authWithPasskey(p); }); return; }
    if (TOKEN) {
      return api('/auth/pk/list').then(function (r) {
        if (r.status === 200) return enterEditor();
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
      say('loginStatus', msgs[err] || 'ログインに失敗しました', 'err');
    }
  })();
})();
