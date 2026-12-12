/* =========================================================
   NEXTGEN MIX · modules/mobile.js (v2 · Akıllı 2 Sayfalı Telefon DSP)
   - Ekran boyutu <= 540px yükseklik veya <= 940px genişlik -> otomatik #app.is-phone
   - Setup -> SYSTEM SETUP'tan manuel OTO / TABLET / TELEFON seçilebilir
   - Tablet (1280x800) tasarımına TEK PİKSEL dokunmaz!
   - Telefonda:
     1) Tam Boy Fader <-> Tam Boy DSP geçişi (#phonePaneBtn)
     2) Katlanabilir Sağ 2 Sütunlu MIX Çekmecesi (#phoneMixBtn)
     3) Yalnızca telefonda aktif 2 Sayfalı Akıllı DSP Ok Geçişi (#phonePageBtn)
        + Hızlı PEQ / GATE / COMP IN-OFF tuşu (#phoneDspInBtn)
   ========================================================= */
(() => {
'use strict';
const NG = (window.NG = window.NG || {});
const $ = (id) => document.getElementById(id);

let phonePane = 'faders'; // 'faders' | 'dsp'
let phonePage = 1;        // 1 | 2 (yalnızca #app.is-phone DSP ekranında)
let mixDrawerOpen = false;
let lastDspView = '';

// Her DSP ekranının telefonda 1. ve 2. sayfa isimleri
const PAGE_META = {
  preamp:   { p1: 'GAIN · HPF',  p2: 'İSİM · DLY' },
  peq:      { p1: 'EĞRİ · RTA',  p2: 'BANT · Q' },
  gate:     { p1: 'EĞRİ · AYAR', p2: 'MOD · KEY' },
  comp:     { p1: 'EĞRİ · AYAR', p2: 'MOD · KEY' },
  ducker:   { p1: 'EĞRİ · TETİK', p2: 'DEPTH · HIZ' },
  sends:    { p1: 'BUS 1–6',     p2: 'FX · PAN' }
};

function getLayoutPref() {
  const sys = NG.S && NG.S.settings && NG.S.settings.system;
  return (sys && sys.layoutMode) || 'auto';
}

function computeIsPhone() {
  const pref = getLayoutPref();
  if (pref === 'phone') return true;
  if (pref === 'tablet') return false;
  return window.innerHeight <= 540 || window.innerWidth <= 940;
}

function getMixBtnMeta() {
  const mt = (NG.G && NG.G.mTarget) || 'main';
  if (mt === 'main') return { txt: 'LR ▾', cls: 'main' };
  if (mt.startsWith('bus')) {
    const bIdx = +mt.slice(3);
    const lbl = (typeof NG.getBusCode === 'function') ? NG.getBusCode(bIdx) : `BUS ${bIdx + 1}`;
    return { txt: `${lbl} ▾`, cls: 'bus' };
  }
  if (mt.startsWith('fxret')) return { txt: `FX${+mt.slice(5) + 1}R ▾`, cls: 'fxret' };
  if (mt.startsWith('fx')) return { txt: `FX${+mt.slice(2) + 1}S ▾`, cls: 'fx' };
  return { txt: 'MIX ▾', cls: 'main' };
}

function getActiveDspToggleInfo() {
  const v = NG.S && NG.S.view;
  if (v === 'peq')  return { path: 'eq.on',   lblOn: 'PEQ · IN',  lblOff: 'PEQ · OFF',  cls: 'cy' };
  if (v === 'gate') return { path: 'gate.on', lblOn: 'GATE · IN', lblOff: 'GATE · OFF', cls: 'ok' };
  if (v === 'comp') return { path: 'comp.on', lblOn: 'COMP · IN', lblOff: 'COMP · OFF', cls: 'am' };
  return null;
}

function ensurePhoneControls() {
  const nav = $('topnav');
  const app = $('app');
  if (!nav || !app) return;

  if (!$('phonePaneBtn')) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'phonePaneBtn';
    btn.className = 'ph-btn ph-pane-btn';
    btn.title = 'Tam Boy Fader ve DSP ekranı arasında geçiş yap';
    btn.addEventListener('click', () => {
      NG.Mobile.setPane(phonePane === 'dsp' ? 'faders' : 'dsp');
    });
    nav.appendChild(btn);
  }

  if (!$('phoneMixBtn')) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'phoneMixBtn';
    btn.className = 'ph-btn ph-mix-btn';
    btn.title = 'LR / BUS 1-6 / FX çekmecesini aç';
    btn.addEventListener('click', () => {
      NG.Mobile.toggleMixDrawer();
    });
    nav.appendChild(btn);
  }

  if (!$('phoneMixBackdrop')) {
    const bd = document.createElement('div');
    bd.id = 'phoneMixBackdrop';
    bd.className = 'ph-mix-backdrop hidden';
    bd.addEventListener('click', () => NG.Mobile.closeMixDrawer());
    app.appendChild(bd);
  }

  // Kanal başlık çubuğuna (#chBar) telefon hızlı IN/OFF ve ◀ 1/2 ▸ sayfa geçiş okunu ekle
  const chBar = $('chBar');
  if (chBar && !$('phoneDspInBtn')) {
    const inBtn = document.createElement('button');
    inBtn.type = 'button';
    inBtn.id = 'phoneDspInBtn';
    inBtn.className = 'ph-dspin-btn hidden';
    inBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const info = getActiveDspToggleInfo();
      if (!info || typeof NG.getP !== 'function' || typeof NG.setP !== 'function') return;
      const nv = !NG.getP(info.path);
      NG.setP(info.path, nv);
      const tgt = (NG.S && NG.S.selTarget) || { kind: 'ch', idx: (NG.S && NG.S.sel) || 0 };
      if (NG.MixerBridge) NG.MixerBridge.syncControlPath(tgt.idx, info.path, nv, tgt.kind);
      if (typeof NG.renderAll === 'function') NG.renderAll();
      syncPhonePageControls();
    });
    chBar.appendChild(inBtn);
  }

  if (chBar && !$('phonePageBtn')) {
    const pgBtn = document.createElement('button');
    pgBtn.type = 'button';
    pgBtn.id = 'phonePageBtn';
    pgBtn.className = 'ph-page-btn hidden';
    pgBtn.title = 'Telefon DSP 1. ve 2. sayfa arasında geç';
    pgBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      NG.Mobile.setPage(phonePage === 1 ? 2 : 1);
    });
    chBar.appendChild(pgBtn);
  }
}

function syncPhonePageControls() {
  const app = $('app');
  if (!app) return;
  const isPhone = app.classList.contains('is-phone');
  const v = (NG.S && NG.S.view) || 'overview';

  if (v !== lastDspView) {
    lastDspView = v;
    phonePage = 1;
  }

  if (!isPhone || phonePane !== 'dsp') {
    app.removeAttribute('data-phone-page');
    const pgBtn = $('phonePageBtn');
    const inBtn = $('phoneDspInBtn');
    if (pgBtn) pgBtn.classList.add('hidden');
    if (inBtn) inBtn.classList.add('hidden');
    return;
  }

  const meta = PAGE_META[v] || null;
  if (!meta) phonePage = 1;
  app.dataset.phonePage = String(phonePage);

  // Hızlı PEQ / GATE / COMP IN-OFF butonu
  const inBtn = $('phoneDspInBtn');
  if (inBtn) {
    const info = getActiveDspToggleInfo();
    if (info && typeof NG.getP === 'function') {
      const isOn = Boolean(NG.getP(info.path));
      inBtn.className = `ph-dspin-btn ${info.cls}${isOn ? ' on' : ''}`;
      inBtn.textContent = isOn ? info.lblOn : info.lblOff;
    } else {
      inBtn.classList.add('hidden');
    }
  }

  // Akıllı Sayfa Ok Butonu (ne açılacağını doğrudan üzerinde yazar!)
  const pgBtn = $('phonePageBtn');
  if (pgBtn) {
    if (meta) {
      pgBtn.classList.remove('hidden');
      pgBtn.classList.toggle('p2', phonePage === 2);
      if (phonePage === 1) {
        pgBtn.innerHTML = `<span class="ph-pg-dots"><i class="on"></i><i></i></span><b>${meta.p2} ▸</b>`;
      } else {
        pgBtn.innerHTML = `<b>◀ ${meta.p1}</b><span class="ph-pg-dots"><i></i><i class="on"></i></span>`;
      }
    } else {
      pgBtn.classList.add('hidden');
    }
  }
}

function syncPhoneUi() {
  const app = $('app');
  if (!app) return;
  const wasPhone = app.classList.contains('is-phone');
  const isPhone = computeIsPhone();
  app.classList.toggle('is-phone', isPhone);
  if (wasPhone !== isPhone && typeof NG.buildStrips === 'function') {
    NG.buildStrips();
  }

  if (!isPhone) {
    app.removeAttribute('data-phone-pane');
    app.removeAttribute('data-phone-page');
    app.classList.remove('ph-mix-open');
    const bd = $('phoneMixBackdrop');
    if (bd) bd.classList.add('hidden');
    syncPhonePageControls();
    return;
  }

  ensurePhoneControls();

  const canDsp = !NG.Access || NG.Access.canDsp();
  const activePane = canDsp ? phonePane : 'faders';
  app.dataset.phonePane = activePane;

  const paneBtn = $('phonePaneBtn');
  if (paneBtn) {
    const showPaneBtn = (NG.S && NG.S.screen === 'processing') && canDsp;
    paneBtn.classList.toggle('hidden', !showPaneBtn);
    paneBtn.classList.toggle('in-dsp', activePane === 'dsp');
    paneBtn.innerHTML = activePane === 'dsp' ? '🎚 <span>FADER</span>' : '🎛 <span>DSP</span>';
  }

  const mixBtn = $('phoneMixBtn');
  if (mixBtn) {
    const canRail = !NG.Access || NG.Access.canMixRail();
    mixBtn.classList.toggle('hidden', !canRail);
    const m = getMixBtnMeta();
    mixBtn.textContent = m.txt;
    mixBtn.dataset.mcls = m.cls;
    mixBtn.classList.toggle('open', mixDrawerOpen);
  }

  app.classList.toggle('ph-mix-open', mixDrawerOpen);
  const bd = $('phoneMixBackdrop');
  if (bd) bd.classList.toggle('hidden', !mixDrawerOpen);

  syncPhonePageControls();
}

NG.Mobile = {
  isPhone: computeIsPhone,
  getPane: () => phonePane,
  getPage: () => phonePage,
  setPane(next) {
    phonePane = next === 'dsp' ? 'dsp' : 'faders';
    if (phonePane === 'dsp') {
      phonePage = 1;
      if (NG.S && (NG.S.view === 'mixer' || NG.S.view === 'overview' || NG.S.view === 'fader') && typeof NG.setView === 'function') {
        NG.setView('preamp');
      }
    }
    syncPhoneUi();
    if (phonePane === 'dsp') {
      requestAnimationFrame(() => {
        window.dispatchEvent(new Event('resize'));
        if (typeof NG.renderAll === 'function') NG.renderAll();
        syncPhonePageControls();
      });
    }
  },
  setPage(pg) {
    phonePage = pg === 2 ? 2 : 1;
    syncPhonePageControls();
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
      if (typeof NG.renderAll === 'function') NG.renderAll();
    });
  },
  toggleMixDrawer() {
    mixDrawerOpen = !mixDrawerOpen;
    syncPhoneUi();
  },
  closeMixDrawer() {
    if (!mixDrawerOpen) return;
    mixDrawerOpen = false;
    syncPhoneUi();
  },
  sync: syncPhoneUi
};

function initMobile() {
  ensurePhoneControls();

  // #mixRail içinden hedef seçilince çekmeceyi otomatik kapat
  const mixRail = $('mixRail');
  if (mixRail) {
    mixRail.addEventListener('click', (e) => {
      if (e.target.closest('.mr-btn') && computeIsPhone()) {
        mixDrawerOpen = false;
        setTimeout(syncPhoneUi, 20);
      }
    });
  }

  // Telefonda fader şeridindeki kanal adına (.sname) dokunup DSP açma
  document.addEventListener('click', (e) => {
    if (!computeIsPhone()) return;
    if (NG.S && NG.S.screen !== 'processing') return;
    if (NG.Access && !NG.Access.canDsp()) return;
    const sname = e.target.closest('#strips .strip .sname');
    if (sname && phonePane === 'faders') {
      const strip = sname.closest('.strip');
      if (strip && strip.dataset.fid && !strip.dataset.fid.startsWith('fxsend') && !strip.dataset.fid.startsWith('dca')) {
        setTimeout(() => { NG.Mobile.setPane('dsp'); }, 30);
      }
    }
  });

  // Ekran değişimlerini izle (ph-mix-open döngüsüne girmez!)
  const app = $('app');
  if (app) {
    let lastScreen = app.dataset.screen;
    const obs = new MutationObserver(() => {
      if (app.dataset.screen !== lastScreen) {
        lastScreen = app.dataset.screen;
        mixDrawerOpen = false;
        syncPhoneUi();
      }
    });
    obs.observe(app, { attributes: true, attributeFilter: ['data-screen'] });
  }

  window.addEventListener('resize', syncPhoneUi);
  window.addEventListener('orientationchange', () => setTimeout(syncPhoneUi, 120));

  // renderAll sonrası MIX butonunu ve DSP sayfa/IN-OFF kontrollerini canlı tut
  const origRenderAll = NG.renderAll;
  if (typeof origRenderAll === 'function') {
    NG.renderAll = function () {
      const res = origRenderAll.apply(this, arguments);
      if (computeIsPhone()) {
        const mixBtn = $('phoneMixBtn');
        if (mixBtn) {
          const m = getMixBtnMeta();
          if (mixBtn.textContent !== m.txt) mixBtn.textContent = m.txt;
          mixBtn.dataset.mcls = m.cls;
        }
        syncPhonePageControls();
      }
      return res;
    };
  }

  syncPhoneUi();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initMobile);
} else {
  initMobile();
}
})();
