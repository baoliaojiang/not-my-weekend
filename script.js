/* 官网脚本：弹窗、灯箱、实机切换、动态公告模块、FAQ 联动、滚动入场与视差动效、公开部署开关 */
(function () {
  'use strict';

  /* 公开部署开关：公开上线前设为 true（用户协议第五条禁公开分享测试截图） */
  var SITE_CONFIG = { publicMode: false };
  window.SITE_CONFIG = SITE_CONFIG;

  if (SITE_CONFIG.publicMode) {
    var screens = document.getElementById('screens');
    if (screens) screens.hidden = true;
    document.querySelectorAll('[data-nav="screens"]').forEach(function (a) { a.hidden = true; });
  }

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var dlDlg = document.getElementById('downloadDialog');
  var docDlg = document.getElementById('docDialog');
  var newsDlg = document.getElementById('newsDialog');
  var lbDlg = document.getElementById('lightboxDialog');
  var docTitle = document.getElementById('docTitle');
  var docDate = document.getElementById('docDate');
  var docBody = document.getElementById('docBody');
  var lbImg = document.getElementById('lbImg');
  var lbCap = document.getElementById('lbCap');

  function openDlg(dlg) {
    if (!dlg) return;
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
  }
  function closeDlg(dlg) {
    if (!dlg) return;
    if (typeof dlg.close === 'function') dlg.close();
    else dlg.removeAttribute('open');
  }

  document.querySelectorAll('[data-open-download]').forEach(function (b) {
    b.addEventListener('click', function () { openDlg(dlDlg); });
  });
  document.querySelectorAll('[data-goto-download]').forEach(function (b) {
    b.addEventListener('click', function () {
      var s = document.getElementById('download');
      if (s) s.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
    });
  });
  document.querySelectorAll('[data-close-dialog]').forEach(function (b) {
    b.addEventListener('click', function () { closeDlg(b.closest('dialog')); });
  });
  [dlDlg, docDlg, newsDlg].forEach(function (dlg) {
    if (!dlg) return;
    dlg.addEventListener('click', function (e) {
      var r = dlg.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeDlg(dlg);
    });
  });
  if (lbDlg) {
    lbDlg.addEventListener('click', function (e) {
      if (e.target.closest('.lb-close')) return;
      var r = lbImg.getBoundingClientRect();
      var inImg = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inImg) closeDlg(lbDlg);
    });
  }

  /* 灯箱 */
  document.querySelectorAll('[data-lightbox]').forEach(function (b) {
    b.addEventListener('click', function () {
      lbImg.src = b.getAttribute('data-lightbox');
      lbImg.alt = b.getAttribute('data-caption') || '';
      lbCap.textContent = b.getAttribute('data-caption') || '';
      openDlg(lbDlg);
    });
  });

  /* 实机画面 Tab 切换（带交叉淡入） */
  var shotMain = document.getElementById('shotMain');
  var shotCap = document.getElementById('shotCap');
  var switchingTimer = null;
  document.querySelectorAll('[data-shot]').forEach(function (tab) {
    tab.addEventListener('click', function () {
      if (tab.classList.contains('is-on')) return;
      document.querySelectorAll('[data-shot]').forEach(function (t) {
        var on = t === tab;
        t.classList.toggle('is-on', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      var key = tab.getAttribute('data-shot');
      var cap = tab.getAttribute('data-cap') || '';
      var apply = function () {
        if (shotMain) { shotMain.src = 'assets/shots/' + key + '.png'; shotMain.alt = (tab.textContent || '') + '实机画面'; }
        if (shotCap) shotCap.textContent = cap;
      };
      if (shotMain && !reduceMotion) {
        shotMain.classList.add('switching');
        clearTimeout(switchingTimer);
        switchingTimer = setTimeout(function () {
          apply();
          requestAnimationFrame(function () { requestAnimationFrame(function () { shotMain.classList.remove('switching'); }); });
        }, 220);
      } else {
        apply();
      }
    });
  });
  if (shotMain) {
    shotMain.addEventListener('click', function () {
      lbImg.src = shotMain.getAttribute('src');
      lbImg.alt = shotMain.alt;
      lbCap.textContent = (shotCap && shotCap.textContent) || '';
      openDlg(lbDlg);
    });
  }

  /* Markdown 简易渲染（先转义再白名单替换，安全） */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function inlineMd(s) { return esc(s).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>'); }
  function mdToHtml(md) {
    var lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
    var out = [], i = 0;
    while (i < lines.length) {
      var line = lines[i].trim();
      if (!line) { i++; continue; }
      if (line.indexOf('## ') === 0) { out.push('<h4>' + inlineMd(line.slice(3)) + '</h4>'); i++; continue; }
      if (line.indexOf('- ') === 0) {
        var items = [];
        while (i < lines.length && lines[i].trim().indexOf('- ') === 0) { items.push('<li>' + inlineMd(lines[i].trim().slice(2)) + '</li>'); i++; }
        out.push('<ul>' + items.join('') + '</ul>'); continue;
      }
      if (/^《不属于我的周末》/.test(line)) { i++; continue; }
      out.push('<p>' + inlineMd(line) + '</p>'); i++;
    }
    return out.join('');
  }

  /* 文档与适龄弹窗 */
  function openDoc(id) {
    var docs = (window.SITE_DOCS && window.SITE_DOCS.agreements) || [];
    var doc = null;
    for (var k = 0; k < docs.length; k++) if (docs[k].id === id) doc = docs[k];
    if (!doc) return;
    docTitle.textContent = doc.title;
    docDate.textContent = doc.date || '';
    docBody.innerHTML = mdToHtml(doc.md);
    openDlg(docDlg);
  }
  document.querySelectorAll('[data-doc]').forEach(function (b) {
    b.addEventListener('click', function () { openDoc(b.getAttribute('data-doc')); });
  });
  document.querySelectorAll('[data-open-age]').forEach(function (b) {
    b.addEventListener('click', function () {
      docTitle.textContent = '游戏适龄提示';
      docDate.textContent = '';
      docBody.innerHTML = (window.SITE_DOCS && window.SITE_DOCS.ageHtml) || '';
      openDlg(docDlg);
    });
  });

  /* ========== 最新动态 / 公告模块（数据来自 news-data.js 的 window.SITE_NEWS） ========== */
  var NEWS_PAGE_SIZE = 6;
  var newsListEl = document.getElementById('newsList');
  var newsTabsEl = document.getElementById('newsTabs');
  var newsEmptyEl = document.getElementById('newsEmpty');
  var newsMoreBtn = document.getElementById('newsMore');
  var newsKindEl = document.getElementById('newsDlgKind');
  var newsDateEl = document.getElementById('newsDlgDate');
  var newsTitleEl = document.getElementById('newsDlgTitle');
  var newsBodyEl = document.getElementById('newsDlgBody');
  var newsUrlEl = document.getElementById('newsDlgUrl');

  var newsAll = Array.isArray(window.SITE_NEWS) ? window.SITE_NEWS.slice() : [];
  function newsDateNum(d) {
    var m = /(\d{4})[年\-\/](\d{1,2})[月\-\/](\d{1,2})/.exec(String(d || ''));
    return m ? Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]) : 0;
  }
  newsAll = newsAll.map(function (n, i) { n._i = i; return n; }).sort(function (a, b) {
    return ((b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)) || (newsDateNum(b.date) - newsDateNum(a.date)) || (a._i - b._i);
  });
  var newsActiveKind = 'all';
  var newsExpanded = false;

  function openNewsById(id) {
    var item = null;
    for (var i = 0; i < newsAll.length; i++) if (String(newsAll[i].id) === String(id)) item = newsAll[i];
    if (!item || !newsDlg) return;
    if (newsKindEl) { newsKindEl.textContent = item.kind || '公告'; newsKindEl.hidden = false; }
    if (newsDateEl) newsDateEl.textContent = item.date || '';
    if (newsTitleEl) newsTitleEl.textContent = item.title || '';
    if (newsBodyEl) { newsBodyEl.innerHTML = mdToHtml(item.md); newsBodyEl.scrollTop = 0; }
    if (newsUrlEl) {
      if (item.url) {
        newsUrlEl.href = item.url;
        newsUrlEl.textContent = item.urlLabel || '查看相关链接';
        newsUrlEl.hidden = false;
      } else {
        newsUrlEl.hidden = true;
      }
    }
    openDlg(newsDlg);
  }

  function renderNewsList() {
    if (!newsListEl) return;
    var filtered = newsActiveKind === 'all'
      ? newsAll
      : newsAll.filter(function (n) { return (n.kind || '公告') === newsActiveKind; });
    var shown = newsExpanded ? filtered : filtered.slice(0, NEWS_PAGE_SIZE);

    newsListEl.innerHTML = shown.map(function (n, idx) {
      var kind = esc(n.kind || '公告');
      var pin = n.pinned ? '<em class="news-pin">置顶</em>' : '';
      var delay = reduceMotion ? 0 : Math.min(idx, 6) * 45;
      return '<li class="news-item" style="--d:' + delay + 'ms">' +
        '<button class="news-row" type="button" data-news-id="' + esc(n.id) + '" aria-label="阅读公告：' + esc(n.title) + '">' +
          '<span class="news-tag">' + kind + '</span>' +
          '<span class="news-main"><b>' + pin + esc(n.title) + '</b><small>' + esc(n.summary || '') + '</small></span>' +
          '<span class="news-side"><time>' + esc(n.date || '') + '</time>' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>' +
          '</span>' +
        '</button></li>';
    }).join('');

    if (newsEmptyEl) newsEmptyEl.hidden = filtered.length > 0;
    if (newsMoreBtn) newsMoreBtn.hidden = newsExpanded || filtered.length <= NEWS_PAGE_SIZE;
  }

  function renderNewsTabs() {
    if (!newsTabsEl) return;
    var kinds = [];
    newsAll.forEach(function (n) {
      var k = n.kind || '公告';
      if (kinds.indexOf(k) === -1) kinds.push(k);
    });
    /* 只有 0 或 1 个分类时不显示分类 Tab，后续新增分类自动出现 */
    if (kinds.length <= 1) { newsTabsEl.hidden = true; newsTabsEl.innerHTML = ''; return; }
    newsTabsEl.hidden = false;
    var allTabs = [{ k: 'all', label: '全部' }].concat(kinds.map(function (k) { return { k: k, label: k }; }));
    newsTabsEl.innerHTML = allTabs.map(function (t) {
      var on = newsActiveKind === t.k;
      return '<button type="button" role="tab" aria-selected="' + (on ? 'true' : 'false') + '" class="seg-btn' + (on ? ' is-on' : '') + '" data-news-kind="' + esc(t.k) + '">' + esc(t.label) + '</button>';
    }).join('');
  }

  if (newsTabsEl) {
    newsTabsEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-news-kind]');
      if (!b) return;
      newsActiveKind = b.getAttribute('data-news-kind') || 'all';
      newsExpanded = false;
      renderNewsTabs();
      renderNewsList();
    });
  }
  if (newsMoreBtn) {
    newsMoreBtn.addEventListener('click', function () { newsExpanded = true; renderNewsList(); });
  }
  if (newsListEl) {
    newsListEl.addEventListener('click', function (e) {
      var row = e.target.closest('[data-news-id]');
      if (row) openNewsById(row.getAttribute('data-news-id'));
    });
  }
  renderNewsTabs();
  renderNewsList();

  /* 返回顶部 */
  var backTop = document.getElementById('backTop');
  if (backTop) {
    backTop.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
    });
  }

  /* 滚动入场动画：IntersectionObserver + 只触发一次的 .is-in */
  var revealEls = document.querySelectorAll('.reveal');
  if (reduceMotion || !('IntersectionObserver' in window)) {
    revealEls.forEach(function (el) { el.classList.add('is-in'); });
  } else {
    var revIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('is-in'); revIO.unobserve(en.target); }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    revealEls.forEach(function (el) { revIO.observe(el); });
  }

  /* 轻量视差（纯 transform，rAF 合并帧）+ 顶栏进度条 + 返回顶部显隐 */
  var heroBg = document.getElementById('heroBg');
  var heroChar = document.getElementById('heroChar');
  var topbar = document.getElementById('topbar');
  var scrollProg = document.getElementById('scrollProg');
  var pImg = document.querySelector('.parallax-img');
  var parallaxBox = pImg ? pImg.closest('.wide-media') : null;
  var ticking = false;

  function paintParallax() {
    ticking = false;
    var y = window.scrollY || window.pageYOffset || 0;
    var vh = window.innerHeight || 800;
    if (backTop) {
      var on = y > 640;
      backTop.classList.toggle('is-on', on);
      backTop.setAttribute('aria-hidden', on ? 'false' : 'true');
      backTop.tabIndex = on ? 0 : -1;
    }
    if (topbar) topbar.classList.toggle('is-scrolled', y > 12);
    if (scrollProg) {
      var maxS = Math.max(1, document.documentElement.scrollHeight - vh);
      var ratio = Math.min(1, Math.max(0, y / maxS));
      scrollProg.style.transform = 'scaleX(' + ratio.toFixed(4) + ')';
    }
    if (reduceMotion) return;
    if (heroBg && heroChar) {
      if (y < vh && y > 4) {
        heroBg.style.animation = 'none';
        heroBg.style.transform = 'scale(1.08) translate3d(0,' + (y * 0.24).toFixed(1) + 'px,0)';
        heroChar.style.animation = 'none';
        heroChar.style.opacity = '1';
        heroChar.style.transform = 'translate3d(0,' + (y * 0.14).toFixed(1) + 'px,0)';
      } else if (y <= 4) {
        heroBg.style.animation = '';
        heroBg.style.transform = '';
        heroChar.style.animation = '';
        heroChar.style.opacity = '';
        heroChar.style.transform = '';
      }
    }
    if (parallaxBox && pImg) {
      var r = parallaxBox.getBoundingClientRect();
      if (r.bottom > 0 && r.top < vh) {
        var prog = (vh - r.top) / (vh + r.height);
        var shift = (prog - 0.5) * -52;
        pImg.style.transform = 'scale(1.12) translate3d(0,' + shift.toFixed(1) + 'px,0)';
      }
    }
  }
  function onScrollFrame() {
    if (!ticking) { ticking = true; requestAnimationFrame(paintParallax); }
  }
  window.addEventListener('scroll', onScrollFrame, { passive: true });
  window.addEventListener('resize', onScrollFrame, { passive: true });
  paintParallax();

  /* 顶栏锚点高亮 */
  var links = Array.prototype.slice.call(document.querySelectorAll('.nav-links a[data-nav]'));
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var id = en.target.id;
        links.forEach(function (a) {
          var on = a.getAttribute('data-nav') === id;
          a.classList.toggle('is-on', on);
          if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
        });
      });
    }, { rootMargin: '-30% 0px -60% 0px' });
    document.querySelectorAll('main section[id]').forEach(function (s) { io.observe(s); });
  }
})();
