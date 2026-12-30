(() => {
  'use strict';

  const POPULAR_BOOKS = [
    'Harry Potter',
    'Atomic Habits',
    'The Little Prince',
    'The Alchemist',
    '1984',
    'The Great Gatsby',
    'Deep Work',
    'Sapiens',
    'Animal Farm',
    'Pride and Prejudice',
  ];
  const LEVEL_TITLES = [
    'افسانه‌ای',
    'استاد واژگان',
    'پیشرفته',
    'حرفه‌ای',
    'پیشگام',
    'کتاب‌دوست',
    'مبتدی',
  ];
  const RING_COLORS = [
    '#e5b869',
    '#cbd2d9',
    '#c87d4b',
    '#b8956a',
    '#69d696',
    '#6ca8f5',
    '#d58ce8',
    '#f07b9a',
  ];
  const ICON_CROWN =
    '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#e5b869" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"/><path d="M5 21h14"/></svg>';
  const ICON_ZAP =
    '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-2px"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></svg>';
  const ICON_BOOK =
    '<svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px"><path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/></svg>';
  const PERIOD_TABS = [
    { id: 'today', label: 'امروز' },
    { id: 'weekly', label: 'هفته' },
    { id: 'monthly', label: 'ماه' },
    { id: 'yearly', label: 'سال' },
    { id: 'all', label: 'همیشه' },
  ];

  const toFa = (v) => String(v).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  const fmtFa = (n) => toFa(Math.round(Number(n) || 0).toLocaleString('en-US'));
  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  let state = {
    config: {
      version: '1.0',
      settings: {
        defaultPeriod: 'weekly',
        totalUsers: 1240,
        podiumOrder: 'standard',
        showBooksBadge: true,
        showBooksList: true,
        showUsernames: false,
        maxRows: 12,
        autoSyncJson: true,
      },
      entries: [],
    },
    settings: { studioDir: '' },
    studioStatus: { valid: false },
  };

  let dragSrcIdx = null;
  let avatarTargetIdx = null;
  let urlTargetIdx = null;
  let cropState = { img: null, zoom: 1, offX: 0, offY: 0, dragging: false, lastX: 0, lastY: 0 };
  let toastTimer = null;

  const $ = (id) => document.getElementById(id);

  function showToast(msg, kind = 'ok', ms = 3200) {
    const el = $('toast');
    el.textContent = msg;
    el.className = 'toast ' + kind;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.className = 'toast hidden';
    }, ms);
  }

  async function api(url, opts = {}) {
    const res = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...opts });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(data.error || `خطای سرور (${res.status})`);
    return data;
  }

  function updateStudioStatusUI() {
    const dot = $('studio-status-dot');
    const txt = $('studio-status-text');
    const st = state.studioStatus || {};
    if (st.hasMockData) {
      dot.className = 'status-dot online';
      txt.textContent = 'متصل به video-studio';
      txt.title = st.studioDir || '';
    } else {
      dot.className = 'status-dot offline';
      txt.textContent = 'حالت مستقل (مسیر تنظیم نشده)';
    }
    const infoBox = $('studio-modal-info');
    if (infoBox) {
      infoBox.innerHTML = st.hasMockData
        ? `✅ مسیر معتبر: <code>${esc(st.studioDir)}</code><br>• mock-data.mjs: پیدا شد<br>• project.config.mjs: ${st.hasProjectConfig ? 'پیدا شد (پشتیبانی کامل از عکس پروفایل و کتاب‌ها)' : 'یافت نشد'}<br>• پشتیبان (.lb-bak): ${st.hasBackup ? 'موجود است' : 'هنگام اولین اعمال ساخته می‌شود'}`
        : `⚠️ هنوز به <code>video-studio</code> متصل نیست.<br>${esc(st.reason || 'مسیر پوشه video-studio یا ریشه‌ی پروژه بوکزی را وارد کن.')}`;
    }
  }

  function syncToolbarInputs() {
    const s = state.config.settings;
    $('set-period').value = s.defaultPeriod || 'weekly';
    $('set-total-users').value = s.totalUsers || 1240;
    $('set-podium-order').value = s.podiumOrder || 'standard';
    if ($('set-show-books')) $('set-show-books').checked = false;
    $('set-show-usernames').checked = Boolean(s.showUsernames);
    $('entries-count-badge').textContent = `${toFa(state.config.entries.length)} نفر`;
  }

  function renderAvatarHtml(u, cls) {
    const ringStyle = `border: 2.5px solid ${esc(u.ringColor || '#b8956a')};`;
    return u.avatarImage
      ? `<div class="${cls}" style="${ringStyle}"><img src="${esc(u.avatarImage)}" alt="" /></div>`
      : `<div class="${cls}" style="${ringStyle}">${esc(u.avatar || Array.from(u.name || 'ک')[0] || 'ک')}</div>`;
  }

  function renderPreview() {
    const s = state.config.settings;
    const entries = state.config.entries;
    const showBooks = s.showBooksBadge !== false;
    const showUsernames = Boolean(s.showUsernames);

    $('preview-tabs').innerHTML = PERIOD_TABS.map(
      (t) =>
        `<div class="bz-tab ${t.id === s.defaultPeriod ? 'active' : ''}" data-tab="${t.id}">${esc(t.label)}</div>`,
    ).join('');
    $('preview-tabs')
      .querySelectorAll('.bz-tab')
      .forEach((el) => {
        el.addEventListener('click', () => {
          state.config.settings.defaultPeriod = el.dataset.tab;
          syncToolbarInputs();
          renderPreview();
        });
      });

    const meIdx = Math.max(
      0,
      entries.findIndex((u) => u.isCurrentUser),
    );
    const me = entries[meIdx];
    const meRank = me ? meIdx + 1 : 1;
    if (me) {
      const chg = Number(me.rankChange || 0);
      const chgCls = chg > 0 ? 'up' : chg < 0 ? 'down' : 'flat';
      const chgTxt =
        chg > 0 ? `↑ +${toFa(chg)} صعود` : chg < 0 ? `↓ ${toFa(chg)} افت` : 'بدون تغییر';
      $('preview-me-banner').innerHTML = `
        <div class="bz-me-right">
          <div class="bz-me-rank">#${toFa(meRank)}</div>
          ${renderAvatarHtml(me, 'bz-row-av')}
          <div class="bz-me-meta"><strong>${esc(me.name)}</strong>رتبه‌ی ${toFa(meRank)} از ${fmtFa(s.totalUsers)} <span class="bz-chg ${chgCls}">${chgTxt}</span></div>
        </div>
        <div class="bz-me-left">${ICON_ZAP} ${fmtFa(me.xpGained)} XP<small>${fmtFa(me.pagesRead)} صفحه${showBooks ? ` · ${toFa(me.booksRead)} کتاب` : ''}</small></div>`;
    } else {
      $('preview-me-banner').innerHTML = '';
    }

    const podiumCols =
      s.podiumOrder === 'reversed'
        ? [
            { rank: 3, u: entries[2] },
            { rank: 1, u: entries[0] },
            { rank: 2, u: entries[1] },
          ]
        : [
            { rank: 2, u: entries[1] },
            { rank: 1, u: entries[0] },
            { rank: 3, u: entries[2] },
          ];

    $('preview-podium').innerHTML = podiumCols
      .filter((c) => c.u)
      .map(
        ({ rank, u }) => `
      <div class="pod-col r${rank} ${u.isCurrentUser ? 'is-me' : ''}">
        ${rank === 1 ? `<div class="pod-crown">${ICON_CROWN}</div>` : '<div style="height:22px;"></div>'}
        ${renderAvatarHtml(u, 'pod-avatar')}
        <div class="pod-name">${esc(u.name)}${u.isCurrentUser ? ' <span class="bz-me-tag">شما</span>' : ''}</div>
        ${showUsernames ? `<div class="pod-user">@${esc(u.username)}</div>` : ''}
        <div class="pod-xp">${ICON_ZAP} ${fmtFa(u.xpGained)}</div>
        ${showBooks ? `<div class="pod-books">${ICON_BOOK} ${toFa(u.booksRead)} کتاب</div>` : ''}
        <div class="pod-pillar">${toFa(rank)}</div>
      </div>`,
      )
      .join('');

    $('preview-rows').innerHTML = entries
      .slice(3)
      .map((u, idx) => {
        const rank = idx + 4;
        const booksTip =
          Array.isArray(u.booksList) && u.booksList.length ? esc(u.booksList.join('، ')) : '';
        return `
        <div class="bz-row ${u.isCurrentUser ? 'is-me' : ''}" title="${booksTip}">
          <div class="bz-row-rank">#${toFa(rank)}</div>
          ${renderAvatarHtml(u, 'bz-row-av')}
          <div class="bz-row-info">
            <div class="bz-row-name"><span>${esc(u.name)}</span>${u.isCurrentUser ? '<span class="bz-me-tag">شما</span>' : ''}${showUsernames ? `<span class="pod-user">@${esc(u.username)}</span>` : ''}</div>
            <div class="bz-row-sub"><span>سطح ${toFa(u.level)} · ${esc(u.levelTitle || '')}</span>${showBooks ? `<span class="bz-row-books-pill">${ICON_BOOK} ${toFa(u.booksRead)} کتاب</span>` : ''}</div>
          </div>
          <div class="bz-row-stats"><div class="bz-row-xp">${ICON_ZAP} ${fmtFa(u.xpGained)}</div><div class="bz-row-pages">${fmtFa(u.pagesRead)} صفحه</div></div>
        </div>`;
      })
      .join('');
  }

  function renderEntries() {
    syncToolbarInputs();
    const list = $('entries-list');
    list.innerHTML = '';

    state.config.entries.forEach((u, idx) => {
      const rank = idx + 1;
      const rankCls = rank <= 3 ? `r${rank}` : '';
      const card = document.createElement('article');
      card.className = `entry-card ${u.isCurrentUser ? 'is-me' : ''}`;
      card.draggable = true;
      card.dataset.idx = String(idx);

      const ringButtons = RING_COLORS.map(
        (col) =>
          `<button class="ring-swatch ${(u.ringColor || '').toLowerCase() === col ? 'active' : ''}" type="button" data-act="ring" data-val="${col}" style="background:${col};" title="رنگ حاشیه"></button>`,
      ).join('');
      const bookChips = (u.booksList || [])
        .map(
          (bk, bi) =>
            `<span class="book-chip">${esc(bk)}<button type="button" data-act="rm-book" data-bi="${bi}" title="حذف کتاب">×</button></span>`,
        )
        .join('');
      const presetHtml = POPULAR_BOOKS.filter((b) => !(u.booksList || []).includes(b))
        .slice(0, 6)
        .map(
          (bk) =>
            `<button class="preset-chip" type="button" data-act="add-preset-book" data-val="${esc(bk)}">＋ ${esc(bk)}</button>`,
        )
        .join('');

      card.innerHTML = `
        <div class="entry-top">
          <div class="rank-ctrl"><span class="drag-handle" title="بکش و جابه‌جا کن">⋮⋮</span><span class="rank-badge ${rankCls}">#${toFa(rank)}</span></div>
          <div class="avatar-editor">
            <div class="avatar-circle" data-act="upload-photo" style="border-color:${esc(u.ringColor || '#b8956a')};" title="کلیک برای آپلود و برش عکس">
              ${u.avatarImage ? `<img src="${esc(u.avatarImage)}" alt="" />` : `<span>${esc(u.avatar || 'ک')}</span>`}
              <div class="avatar-overlay">${u.avatarImage ? 'تغییر' : 'آپلود'}</div>
            </div>
            <div class="avatar-mini-actions">
              <button class="mini-pill" type="button" data-act="url-photo">لینک</button>
              ${u.avatarImage ? `<button class="mini-pill del" type="button" data-act="remove-photo">حذف</button>` : ''}
            </div>
          </div>
          <div class="entry-identity">
            <div class="id-row">
              <div class="field"><label>نام نمایشی</label><input type="text" data-field="name" value="${esc(u.name)}" /></div>
              <div class="field"><label>یوزرنیم</label><input type="text" dir="ltr" data-field="username" value="${esc(u.username)}" /></div>
              <div class="field"><label>حرف اول آواتار</label><input type="text" data-field="avatar" maxlength="2" value="${esc(u.avatar)}" style="text-align:center;" /></div>
            </div>
            <div class="card-tools">
              <label class="toggle-chip me-toggle-chip ${u.isCurrentUser ? 'active' : ''}" title="مشخص کردن کاربر فعلی (شما)">
                <input type="checkbox" data-act="set-me" ${u.isCurrentUser ? 'checked' : ''} />
                <span>${u.isCurrentUser ? '★ کاربر فعلی (شما)' : 'کاربر فعلی (شما)'}</span>
              </label>
              <span style="width:1px;height:16px;background:rgba(212,179,137,0.18);"></span>${ringButtons}
            </div>
          </div>
          <div class="entry-actions-col">
            <div class="entry-actions-row">
              <button class="icon-btn" type="button" data-act="move-up" title="بالا" ${idx === 0 ? 'disabled' : ''}>↑</button>
              <button class="icon-btn" type="button" data-act="move-down" title="پایین" ${idx === state.config.entries.length - 1 ? 'disabled' : ''}>↓</button>
            </div>
            <div class="entry-actions-row">
              <button class="icon-btn" type="button" data-act="move-top" title="رتبه ۱">#۱</button>
              <button class="icon-btn" type="button" data-act="dup" title="کپی">⧉</button>
            </div>
            <div class="entry-actions-row"><button class="icon-btn danger" type="button" data-act="delete" title="حذف" style="width:100%;">حذف</button></div>
          </div>
        </div>
        <div class="stats-grid">
          <div class="field"><label>XP دوره</label><input type="number" min="0" data-field="xpGained" value="${u.xpGained}" /></div>
          <div class="field"><label>XP کل</label><input type="number" min="0" data-field="totalXP" value="${u.totalXP}" /></div>
          <div class="field"><label>صفحات خوانده</label><input type="number" min="0" data-field="pagesRead" value="${u.pagesRead}" /></div>
          <div class="field"><label>تعداد کتاب</label><input type="number" min="0" data-field="booksRead" value="${u.booksRead}" /></div>
          <div class="field"><label>سطح (۱-۹۹)</label><input type="number" min="1" max="999" data-field="level" value="${u.level}" /></div>
          <div class="field"><label>عنوان / تغییر رتبه</label><div style="display:flex;gap:4px;">
            <select data-field="levelTitle" style="flex:1.5;padding:7px 4px;font-size:11px;">
              ${LEVEL_TITLES.map((lt) => `<option value="${esc(lt)}" ${u.levelTitle === lt ? 'selected' : ''}>${esc(lt)}</option>`).join('')}
              ${!LEVEL_TITLES.includes(u.levelTitle) ? `<option value="${esc(u.levelTitle)}" selected>${esc(u.levelTitle)}</option>` : ''}
            </select>
            <input type="number" min="-99" max="99" data-field="rankChange" value="${u.rankChange}" style="width:46px;padding:7px 4px;text-align:center;" />
          </div></div>
        </div>
        <div class="books-editor">
          <div class="books-head"><span>کتاب‌های خوانده‌شده (عنوان را بنویس و Enter بزن)</span><span>${toFa((u.booksList || []).length)} عنوان ثبت‌شده</span></div>
          <div class="books-chips">${bookChips}<input class="book-add-input" type="text" data-act="new-book" placeholder="+ نام کتاب و Enter..." /></div>
          <div class="book-presets">${presetHtml}</div>
        </div>`;

      card.addEventListener('dragstart', (ev) => {
        dragSrcIdx = idx;
        card.classList.add('dragging');
        ev.dataTransfer.effectAllowed = 'move';
        ev.dataTransfer.setData('text/plain', String(idx));
      });
      card.addEventListener('dragend', () => {
        dragSrcIdx = null;
        document
          .querySelectorAll('.entry-card')
          .forEach((c) => c.classList.remove('dragging', 'drag-over'));
      });
      card.addEventListener('dragover', (ev) => {
        ev.preventDefault();
        if (dragSrcIdx !== null && dragSrcIdx !== idx) card.classList.add('drag-over');
      });
      card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
      card.addEventListener('drop', (ev) => {
        ev.preventDefault();
        card.classList.remove('drag-over');
        if (dragSrcIdx === null || dragSrcIdx === idx) return;
        const [moved] = state.config.entries.splice(dragSrcIdx, 1);
        state.config.entries.splice(idx, 0, moved);
        renderEntries();
        renderPreview();
      });

      card.querySelectorAll('[data-field]').forEach((inp) => {
        const field = inp.dataset.field;
        inp.addEventListener(inp.tagName === 'SELECT' ? 'change' : 'input', () => {
          u[field] = [
            'xpGained',
            'totalXP',
            'pagesRead',
            'booksRead',
            'level',
            'rankChange',
          ].includes(field)
            ? Number(inp.value) || 0
            : inp.value;
          renderPreview();
        });
      });

      const newBookInp = card.querySelector('[data-act="new-book"]');
      if (newBookInp) {
        newBookInp.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            const title = newBookInp.value.trim();
            if (!title) return;
            u.booksList = u.booksList || [];
            if (!u.booksList.includes(title)) {
              u.booksList.push(title);
              if (u.booksRead < u.booksList.length) u.booksRead = u.booksList.length;
            }
            renderEntries();
            renderPreview();
          }
        });
      }

      const meCheck = card.querySelector('input[data-act="set-me"]');
      if (meCheck) {
        meCheck.addEventListener('change', () => {
          if (meCheck.checked) {
            state.config.entries.forEach((x, i) => {
              x.isCurrentUser = i === idx;
            });
          } else {
            // Keep at least one current user selected
            const nextIdx = idx === 0 ? (state.config.entries.length > 1 ? 1 : 0) : 0;
            state.config.entries.forEach((x, i) => {
              x.isCurrentUser = i === nextIdx;
            });
          }
          renderEntries();
          renderPreview();
        });
      }

      card.addEventListener('click', (ev) => {
        const btn = ev.target.closest('button[data-act], div[data-act]');
        if (!btn) return;
        const act = btn.dataset.act;
        if (act === 'upload-photo') {
          avatarTargetIdx = idx;
          $('hidden-avatar-file').value = '';
          $('hidden-avatar-file').click();
        } else if (act === 'url-photo') {
          urlTargetIdx = idx;
          $('avatar-url-input').value = /^https?:\/\//i.test(u.avatarImage || '')
            ? u.avatarImage
            : '';
          $('url-modal').classList.remove('hidden');
        } else if (act === 'remove-photo') {
          u.avatarImage = '';
          renderEntries();
          renderPreview();
          showToast('عکس پروفایل حذف شد.');
        } else if (act === 'emoji') {
          u.avatar = btn.dataset.val;
          u.avatarImage = '';
          renderEntries();
          renderPreview();
        } else if (act === 'ring') {
          u.ringColor = btn.dataset.val;
          renderEntries();
          renderPreview();
        } else if (act === 'move-up' && idx > 0) {
          const t = state.config.entries[idx - 1];
          state.config.entries[idx - 1] = state.config.entries[idx];
          state.config.entries[idx] = t;
          renderEntries();
          renderPreview();
        } else if (act === 'move-down' && idx < state.config.entries.length - 1) {
          const t = state.config.entries[idx + 1];
          state.config.entries[idx + 1] = state.config.entries[idx];
          state.config.entries[idx] = t;
          renderEntries();
          renderPreview();
        } else if (act === 'move-top' && idx > 0) {
          const [m] = state.config.entries.splice(idx, 1);
          state.config.entries.unshift(m);
          renderEntries();
          renderPreview();
        } else if (act === 'dup') {
          const c = JSON.parse(JSON.stringify(u));
          c.id = 'u_' + Date.now();
          c.name = u.name + ' (کپی)';
          c.isCurrentUser = false;
          state.config.entries.splice(idx + 1, 0, c);
          renderEntries();
          renderPreview();
        } else if (act === 'delete') {
          if (state.config.entries.length <= 1)
            return showToast('حداقل باید یک کاربر در لیست بماند.', 'err');
          state.config.entries.splice(idx, 1);
          if (!state.config.entries.some((x) => x.isCurrentUser))
            state.config.entries[0].isCurrentUser = true;
          renderEntries();
          renderPreview();
        } else if (act === 'rm-book') {
          u.booksList.splice(Number(btn.dataset.bi), 1);
          renderEntries();
          renderPreview();
        } else if (act === 'add-preset-book') {
          const bk = btn.dataset.val;
          u.booksList = u.booksList || [];
          if (!u.booksList.includes(bk)) {
            u.booksList.push(bk);
            if (u.booksRead < u.booksList.length) u.booksRead = u.booksList.length;
          }
          renderEntries();
          renderPreview();
        }
      });

      list.appendChild(card);
    });
  }

  function drawCropCanvas() {
    const cv = $('crop-canvas');
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = '#0e0b09';
    ctx.fillRect(0, 0, cv.width, cv.height);
    if (!cropState.img) return;
    const im = cropState.img;
    const sc = Math.max(256 / im.width, 256 / im.height) * cropState.zoom;
    ctx.drawImage(
      im,
      cv.width / 2 - (im.width * sc) / 2 + cropState.offX,
      cv.height / 2 - (im.height * sc) / 2 + cropState.offY,
      im.width * sc,
      im.height * sc,
    );
  }

  $('hidden-avatar-file').addEventListener('change', (ev) => {
    const file = ev.target.files?.[0];
    if (!file || avatarTargetIdx === null) return;
    const reader = new FileReader();
    reader.onload = () => {
      const im = new Image();
      im.onload = () => {
        cropState = { img: im, zoom: 1, offX: 0, offY: 0, dragging: false, lastX: 0, lastY: 0 };
        $('crop-zoom').value = '1';
        $('crop-zoom-val').textContent = '۱.۰×';
        $('crop-modal').classList.remove('hidden');
        drawCropCanvas();
      };
      im.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  const cropCv = $('crop-canvas');
  cropCv.addEventListener('pointerdown', (ev) => {
    cropState.dragging = true;
    cropState.lastX = ev.clientX;
    cropState.lastY = ev.clientY;
    cropCv.setPointerCapture(ev.pointerId);
  });
  cropCv.addEventListener('pointermove', (ev) => {
    if (!cropState.dragging) return;
    cropState.offX += ev.clientX - cropState.lastX;
    cropState.offY += ev.clientY - cropState.lastY;
    cropState.lastX = ev.clientX;
    cropState.lastY = ev.clientY;
    drawCropCanvas();
  });
  cropCv.addEventListener('pointerup', () => {
    cropState.dragging = false;
  });
  $('crop-zoom').addEventListener('input', (ev) => {
    cropState.zoom = Number(ev.target.value) || 1;
    $('crop-zoom-val').textContent = `${toFa(cropState.zoom.toFixed(1))}×`;
    drawCropCanvas();
  });
  const closeCrop = () => $('crop-modal').classList.add('hidden');
  $('crop-close').addEventListener('click', closeCrop);
  $('crop-cancel').addEventListener('click', closeCrop);
  $('crop-apply').addEventListener('click', () => {
    if (avatarTargetIdx === null || !cropState.img) return closeCrop();
    const out = document.createElement('canvas');
    out.width = 256;
    out.height = 256;
    const octx = out.getContext('2d');
    const im = cropState.img;
    const sc = Math.max(256 / im.width, 256 / im.height) * cropState.zoom;
    octx.fillStyle = '#14110e';
    octx.fillRect(0, 0, 256, 256);
    octx.drawImage(
      im,
      128 - (im.width * sc) / 2 + cropState.offX,
      128 - (im.height * sc) / 2 + cropState.offY,
      im.width * sc,
      im.height * sc,
    );
    state.config.entries[avatarTargetIdx].avatarImage = out.toDataURL('image/jpeg', 0.88);
    closeCrop();
    renderEntries();
    renderPreview();
    showToast('عکس پروفایل برش خورد و ذخیره شد!');
  });

  const closeUrl = () => $('url-modal').classList.add('hidden');
  $('url-close').addEventListener('click', closeUrl);
  $('url-cancel').addEventListener('click', closeUrl);
  $('url-apply').addEventListener('click', () => {
    const val = $('avatar-url-input').value.trim();
    if (urlTargetIdx !== null && (!val || /^https?:\/\//i.test(val))) {
      state.config.entries[urlTargetIdx].avatarImage = val;
      renderEntries();
      renderPreview();
      showToast(val ? 'لینک عکس اعمال شد.' : 'عکس حذف شد.');
    } else {
      showToast('لینک معتبر https:// وارد کن.', 'err');
    }
    closeUrl();
  });

  const openStudioModal = () => {
    $('studio-dir-input').value = state.settings.studioDir || '';
    updateStudioStatusUI();
    $('studio-modal').classList.remove('hidden');
  };
  const closeStudioModal = () => $('studio-modal').classList.add('hidden');
  $('btn-open-studio-modal').addEventListener('click', openStudioModal);
  $('studio-close').addEventListener('click', closeStudioModal);
  $('studio-cancel').addEventListener('click', closeStudioModal);
  $('studio-save').addEventListener('click', async () => {
    try {
      const r = await api('/api/settings', {
        method: 'POST',
        body: JSON.stringify({ studioDir: $('studio-dir-input').value.trim() }),
      });
      state.settings = r.settings;
      state.studioStatus = r.studioStatus;
      updateStudioStatusUI();
      showToast(
        r.studioStatus.hasMockData
          ? 'اتصال به video-studio برقرار شد!'
          : 'mock-data.mjs در این مسیر پیدا نشد.',
        r.studioStatus.hasMockData ? 'ok' : 'err',
      );
    } catch (e) {
      showToast(e.message, 'err');
    }
  });
  $('btn-import-studio').addEventListener('click', async () => {
    try {
      const r = await api('/api/import-from-studio', { method: 'POST', body: '{}' });
      state.config = r.config;
      state.studioStatus = r.studioStatus;
      renderEntries();
      renderPreview();
      updateStudioStatusUI();
      showToast('لیست فعلی از mock-data.mjs ایمپورت شد!');
    } catch (e) {
      showToast(e.message, 'err');
    }
  });
  $('btn-restore-backup').addEventListener('click', async () => {
    if (
      !confirm(
        'فایل‌های mock-data.mjs و project.config.mjs به نسخه پشتیبانی (.lb-bak) برگردانده شوند؟',
      )
    )
      return;
    try {
      const r = await api('/api/restore-backup', { method: 'POST', body: '{}' });
      state.studioStatus = r.studioStatus;
      updateStudioStatusUI();
      showToast(`بازگردانی انجام شد: ${r.restored.join('، ')}`);
    } catch (e) {
      showToast(e.message, 'err');
    }
  });
  $('btn-open-data-folder').addEventListener('click', async () => {
    await api('/api/open-folder', {
      method: 'POST',
      body: JSON.stringify({ which: 'data' }),
    }).catch(() => {});
  });

  const addUser = () => {
    const n = state.config.entries.length + 1;
    const prevXp = state.config.entries[state.config.entries.length - 1]?.xpGained || 4000;
    const newXp = Math.max(200, prevXp - 600);
    state.config.entries.push({
      id: 'u_' + Date.now(),
      name: `کاربر جدید ${toFa(n)}`,
      username: `reader_${n}`,
      avatar: 'ک',
      avatarImage: '',
      ringColor: RING_COLORS[n % RING_COLORS.length],
      xpGained: newXp,
      totalXP: newXp * 8,
      pagesRead: Math.max(20, Math.round(newXp / 18)),
      booksRead: Math.max(2, Math.round(newXp / 380)),
      booksList: ['Harry Potter'],
      level: Math.max(10, Math.min(99, Math.round(newXp / 120))),
      levelTitle: 'کتاب‌دوست',
      rankChange: 0,
      isCurrentUser: false,
    });
    renderEntries();
    renderPreview();
    showToast('کاربر جدید اضافه شد.');
  };
  $('btn-add-user').addEventListener('click', addUser);
  $('btn-add-user-bottom').addEventListener('click', addUser);
  $('btn-sort-xp').addEventListener('click', () => {
    state.config.entries.sort((a, b) => (b.xpGained || 0) - (a.xpGained || 0));
    renderEntries();
    renderPreview();
    showToast('بر اساس XP مرتب شد!');
  });
  $('btn-auto-levels').addEventListener('click', () => {
    state.config.entries.forEach((u, i) => {
      if (i <= 1) {
        u.level = 99;
        u.levelTitle = 'افسانه‌ای';
      } else if (i === 2) {
        u.level = 98;
        u.levelTitle = 'افسانه‌ای';
      } else if (i <= 4) {
        u.level = Math.max(85, 97 - i * 3);
        u.levelTitle = 'پیشرفته';
      } else if (i <= 6) {
        u.level = Math.max(75, 92 - i * 3);
        u.levelTitle = 'حرفه‌ای';
      } else {
        u.level = Math.max(40, 82 - i * 4);
        u.levelTitle = 'پیشگام';
      }
    });
    renderEntries();
    renderPreview();
    showToast('سطح و عنوان همه کاربران تنظیم شد.');
  });

  $('set-period').addEventListener('change', (ev) => {
    state.config.settings.defaultPeriod = ev.target.value;
    renderPreview();
  });
  $('set-total-users').addEventListener('input', (ev) => {
    state.config.settings.totalUsers = Math.max(1, Number(ev.target.value) || 1240);
    renderPreview();
  });
  $('set-podium-order').addEventListener('change', (ev) => {
    state.config.settings.podiumOrder = ev.target.value;
    renderPreview();
  });
  $('set-show-books')?.addEventListener('change', (ev) => {
    state.config.settings.showBooksBadge = ev.target.checked;
    renderPreview();
  });
  $('set-show-usernames').addEventListener('change', (ev) => {
    state.config.settings.showUsernames = ev.target.checked;
    renderPreview();
  });

  $('btn-save').addEventListener('click', async () => {
    try {
      const r = await api('/api/save', {
        method: 'POST',
        body: JSON.stringify({ config: state.config }),
      });
      state.config = r.config;
      state.studioStatus = r.studioStatus;
      updateStudioStatusUI();
      showToast(r.jsonSynced ? 'ذخیره شد و با video-studio همگام گردید!' : 'ذخیره شد!');
    } catch (e) {
      showToast(e.message, 'err');
    }
  });
  $('btn-apply').addEventListener('click', async () => {
    if (!state.studioStatus?.hasMockData) {
      openStudioModal();
      return showToast('اول مسیر پوشه video-studio را وارد کن.', 'err');
    }
    try {
      const r = await api('/api/apply-to-studio', {
        method: 'POST',
        body: JSON.stringify({ config: state.config }),
      });
      state.config = r.config;
      state.studioStatus = r.studioStatus;
      updateStudioStatusUI();
      showToast(`✨ روی video-studio اعمال شد! (${r.applyRes.updated.length} فایل)`, 'ok', 4200);
    } catch (e) {
      showToast(e.message, 'err', 5500);
    }
  });

  $('btn-export-json')?.addEventListener('click', () => {
    window.location.href = '/api/export-json';
  });
  $('btn-export-mjs')?.addEventListener('click', () => {
    window.location.href = '/api/export-mjs';
  });
  $('input-import-json')?.addEventListener('change', (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (Array.isArray(parsed.entries)) state.config = parsed;
        else if (Array.isArray(parsed)) state.config.entries = parsed;
        else throw new Error('ساختار JSON معتبر نیست.');
        renderEntries();
        renderPreview();
        showToast('فایل JSON بارگذاری شد!');
      } catch (err) {
        showToast(err.message, 'err');
      }
    };
    reader.readAsText(file, 'utf-8');
    ev.target.value = '';
  });
  $('btn-reset-default').addEventListener('click', async () => {
    if (!confirm('لیست لیدربرد به حالت پیش‌فرض ۹ نفره برگردد؟')) return;
    try {
      const r = await api('/api/reset-default', { method: 'POST', body: '{}' });
      state.config = r.config;
      renderEntries();
      renderPreview();
      showToast('به پیش‌فرض برگردانده شد.');
    } catch (e) {
      showToast(e.message, 'err');
    }
  });

  $('btn-fullscreen-preview').addEventListener('click', () => {
    const pf = $('preview-frame');
    pf.classList.toggle('fullscreen');
    $('btn-fullscreen-preview').textContent = pf.classList.contains('fullscreen')
      ? '✕ بستن تمام‌صفحه'
      : '⛶ تمام‌صفحه';
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      $('preview-frame').classList.remove('fullscreen');
      $('btn-fullscreen-preview').textContent = '⛶ تمام‌صفحه';
      $('crop-modal').classList.add('hidden');
      $('studio-modal').classList.add('hidden');
      $('url-modal').classList.add('hidden');
    }
  });

  async function loadImg(src) {
    if (!src) return null;
    return new Promise((res) => {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => res(im);
      im.onerror = () => res(null);
      im.src = src;
    });
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  $('btn-download-png')?.addEventListener('click', async () => {
    showToast('در حال تولید تصویر 1920×1080...');
    const W = 1920,
      H = 1080;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.direction = 'rtl';

    const bg = ctx.createRadialGradient(W / 2, 120, 60, W / 2, H / 2, 1100);
    bg.addColorStop(0, '#2a2119');
    bg.addColorStop(0.55, '#16120e');
    bg.addColorStop(1, '#0d0a08');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const fontFam = "'Vazirmatn', 'Segoe UI', Tahoma, sans-serif";
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f4ede3';
    ctx.font = `900 42px ${fontFam}`;
    ctx.fillText('لیدربرد بوکزی', W - 180, 96);
    ctx.fillStyle = '#a99a89';
    ctx.font = `500 20px ${fontFam}`;
    ctx.fillText('رتبه‌بندی برترین خوانندگان بوکزی', W - 180, 132);

    const entries = state.config.entries;
    const s = state.config.settings;
    const showBooks = s.showBooksBadge !== false;
    const meIdx = Math.max(
      0,
      entries.findIndex((u) => u.isCurrentUser),
    );
    const me = entries[meIdx];
    const imgs = await Promise.all(entries.map((u) => loadImg(u.avatarImage)));

    roundRect(ctx, 180, 168, W - 360, H - 220, 28);
    ctx.fillStyle = 'rgba(26, 20, 15, 0.86)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(212, 179, 137, 0.22)';
    ctx.lineWidth = 2;
    ctx.stroke();

    const order =
      s.podiumOrder === 'reversed'
        ? [
            { idx: 2, rank: 3, cx: W / 2 - 310, h: 100 },
            { idx: 0, rank: 1, cx: W / 2, h: 155 },
            { idx: 1, rank: 2, cx: W / 2 + 310, h: 125 },
          ]
        : [
            { idx: 1, rank: 2, cx: W / 2 - 310, h: 125 },
            { idx: 0, rank: 1, cx: W / 2, h: 155 },
            { idx: 2, rank: 3, cx: W / 2 + 310, h: 100 },
          ];

    const baseLine = 540;
    for (const p of order) {
      const u = entries[p.idx];
      if (!u) continue;
      const im = imgs[p.idx];
      const rad = p.rank === 1 ? 60 : 48;
      const pilW = p.rank === 1 ? 250 : 210;
      const py = baseLine - p.h;

      roundRect(ctx, p.cx - pilW / 2, py, pilW, p.h, 18);
      const pg = ctx.createLinearGradient(0, py, 0, baseLine);
      if (p.rank === 1) {
        pg.addColorStop(0, '#f2be49');
        pg.addColorStop(1, '#9b6a14');
      } else if (p.rank === 2) {
        pg.addColorStop(0, '#d2d8df');
        pg.addColorStop(1, '#6d7882');
      } else {
        pg.addColorStop(0, '#e0955a');
        pg.addColorStop(1, '#82441b');
      }
      ctx.fillStyle = pg;
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(20,14,8,0.86)';
      ctx.font = `900 32px ${fontFam}`;
      ctx.fillText(toFa(p.rank), p.cx, py + 48);

      ctx.fillStyle = '#e5c294';
      ctx.font = `800 21px ${fontFam}`;
      ctx.fillText(
        showBooks
          ? `${fmtFa(u.xpGained)} XP  ·  ${toFa(u.booksRead)} کتاب`
          : `${fmtFa(u.xpGained)} XP`,
        p.cx,
        py - 18,
      );

      ctx.fillStyle = '#f4ede3';
      ctx.font = `900 ${p.rank === 1 ? 28 : 24}px ${fontFam}`;
      ctx.fillText(u.name, p.cx, py - 50);

      const avY = py - 90 - rad;
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.cx, avY, rad, 0, Math.PI * 2);
      ctx.closePath();
      ctx.fillStyle = '#2d231a';
      ctx.fill();
      ctx.clip();
      if (im) {
        const sc = Math.max((rad * 2) / im.width, (rad * 2) / im.height);
        ctx.drawImage(
          im,
          p.cx - (im.width * sc) / 2,
          avY - (im.height * sc) / 2,
          im.width * sc,
          im.height * sc,
        );
      } else {
        ctx.fillStyle = '#f4ede3';
        ctx.font = `900 ${Math.round(rad * 0.85)}px ${fontFam}`;
        ctx.textBaseline = 'middle';
        ctx.fillText(u.avatar || Array.from(u.name)[0] || 'ک', p.cx, avY + 2);
      }
      ctx.restore();

      ctx.beginPath();
      ctx.arc(p.cx, avY, rad, 0, Math.PI * 2);
      ctx.lineWidth = 5;
      ctx.strokeStyle = u.ringColor || '#d4b389';
      ctx.stroke();

      if (p.rank === 1) {
        ctx.font = `36px ${fontFam}`;
        ctx.textBaseline = 'alphabetic';
        ctx.fillText('👑', p.cx, avY - rad - 10);
      }
    }

    entries.slice(3, 9).forEach((u, idx) => {
      const y = 576 + idx * 79;
      const rx = 250;
      const rw = W - 500;
      const rowH = 68;
      roundRect(ctx, rx, y, rw, rowH, 16);
      ctx.fillStyle = u.isCurrentUser ? 'rgba(66, 50, 35, 0.88)' : 'rgba(36, 29, 23, 0.84)';
      ctx.fill();
      ctx.strokeStyle = u.isCurrentUser ? 'rgba(212, 179, 137, 0.55)' : 'rgba(212, 179, 137, 0.14)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#b9a690';
      ctx.font = `900 22px ${fontFam}`;
      ctx.fillText(`#${toFa(idx + 4)}`, rx + rw - 42, y + rowH / 2);

      const acx = rx + rw - 104;
      const acy = y + rowH / 2;
      const im = imgs[idx + 3];
      ctx.save();
      ctx.beginPath();
      ctx.arc(acx, acy, 22, 0, Math.PI * 2);
      ctx.closePath();
      ctx.fillStyle = '#2d231a';
      ctx.fill();
      ctx.clip();
      if (im) {
        const sc = Math.max(44 / im.width, 44 / im.height);
        ctx.drawImage(
          im,
          acx - (im.width * sc) / 2,
          acy - (im.height * sc) / 2,
          im.width * sc,
          im.height * sc,
        );
      } else {
        ctx.fillStyle = '#f4ede3';
        ctx.font = `800 18px ${fontFam}`;
        ctx.fillText(u.avatar || Array.from(u.name)[0] || 'ک', acx, acy + 1);
      }
      ctx.restore();
      ctx.beginPath();
      ctx.arc(acx, acy, 22, 0, Math.PI * 2);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = u.ringColor || '#b8956a';
      ctx.stroke();

      ctx.textAlign = 'right';
      ctx.fillStyle = '#f4ede3';
      ctx.font = `800 21px ${fontFam}`;
      ctx.fillText(u.name, rx + rw - 144, y + rowH / 2 - 11);
      ctx.fillStyle = '#a99a89';
      ctx.font = `500 15px ${fontFam}`;
      const sub = `سطح ${toFa(u.level)} · ${u.levelTitle || ''}${showBooks ? `  ·  ${toFa(u.booksRead)} کتاب` : ''}`;
      ctx.fillText(sub, rx + rw - 144, y + rowH / 2 + 15);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#d4b389';
      ctx.font = `800 21px ${fontFam}`;
      ctx.fillText(`${fmtFa(u.xpGained)} XP`, rx + 30, y + rowH / 2 - 10);
      ctx.fillStyle = '#a99a89';
      ctx.font = `500 15px ${fontFam}`;
      ctx.fillText(`${fmtFa(u.pagesRead)} صفحه`, rx + 30, y + rowH / 2 + 15);
    });

    if (me) {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#d4b389';
      ctx.font = `800 22px ${fontFam}`;
      ctx.fillText(`رتبه‌ی شما: #${toFa(meIdx + 1)} از ${fmtFa(s.totalUsers)}`, 190, 108);
    }

    const link = document.createElement('a');
    link.download = 'bookzi-leaderboard-1080p.png';
    link.href = cv.toDataURL('image/png');
    link.click();
    showToast('تصویر 1920×1080 دانلود شد!');
  });

  async function boot() {
    try {
      const data = await api('/api/state');
      state = data;
      updateStudioStatusUI();
      renderEntries();
      renderPreview();
    } catch (e) {
      showToast('خطا در بارگذاری اطلاعات: ' + e.message, 'err', 5000);
    }
  }

  boot();
})();
