/* =========================================================
   NEXTGEN MIX · modules/mobile.js
   Cep Telefonu Yatay Modu (Responsive Layout Controller)
   - Ekran boyutu <= 540px yükseklik veya <= 940px genişlik -> otomatik #app.is-phone
   - Setup -> SYSTEM SETUP'tan manuel OTO / TABLET / TELEFON seçilebilir
   - Tablet (1280x800) tasarımına tek piksel dokunmaz!
   - Telefonda: Tam Boy Fader <-> Tam Boy DSP geçişi + Katlanabilir MIX Çekmecesi
   ========================================================= */
(() => {
'use strict';
const NG = (window.NG = window.NG || {});
const $ = (id) => document.getElementById(id);

let phonePane = 'faders'; // 'faders' | 'dsp'
let mixDrawerOpen = false;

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
  if (mt.startsWith('bus')) return { txt: `BUS ${+mt.slice(3) + 1} ▾`, cls: 'bus' };
  if (mt.startsWith('fxret')) return { txt: `FX${+mt.slice(5) + 1}R ▾`, cls: 'fxret' };
  if (mt.startsWith('fx')) return { txt: `FX${+mt.slice(2) + 1}S ▾`, cls: 'fx' };
  return { txt: 'MIX ▾', cls: 'main' };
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
}

function syncPhoneUi() {
  const app = $('app');
  if (!app) return;
  const isPhone = computeIsPhone();
  app.classList.toggle('is-phone', isPhone);

  if (!isPhone) {
    app.removeAttribute('data-phone-pane');
    app.classList.remove('ph-mix-open');
    const bd = $('phoneMixBackdrop');
    if (bd) bd.classList.add('hidden');
    return;
  }

  ensurePhoneControls();

  // Kiosk DSP kapalıysa her zaman faders (kiosk compact bar + fader)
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
}

NG.Mobile = {
  isPhone: computeIsPhone,
  getPane: () => phonePane,
  setPane(next) {
    phonePane = next === 'dsp' ? 'dsp' : 'faders';
    syncPhoneUi();
    // PEQ / Gate / Comp SVG yeniden ölçülmesi için resize tetikle
    if (phonePane === 'dsp') {
      requestAnimationFrame(() => {
        window.dispatchEvent(new Event('resize'));
        if (typeof NG.renderAll === 'function') NG.renderAll();
      });
    }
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

  // #mixRail içinden bir hedef seçilince telefon çekmecesini otomatik kapat
  const mixRail = $('mixRail');
  if (mixRail) {
    mixRail.addEventListener('click', (e) => {
      if (e.target.closest('.mr-btn') && computeIsPhone()) {
        mixDrawerOpen = false;
        setTimeout(syncPhoneUi, 20);
      }
    });
  }

  // Telefonda fader şeridindeki kanal adına (.sname) dokunup DSP açma kısayolu
  document.addEventListener('click', (e) => {
    if (!computeIsPhone()) return;
    if (NG.S && NG.S.screen !== 'processing') return;
    if (NG.Access && !NG.Access.canDsp()) return;
    const sname = e.target.closest('#strips .strip .sname');
    if (sname && phonePane === 'faders') {
      const strip = sname.closest('.strip');
      if (strip && strip.dataset.fid && !strip.dataset.fid.startsWith('fxsend') && !strip.dataset.fid.startsWith('dca')) {
        // Önce kanal seçilsin, sonra DSP tam ekran açılsın
        setTimeout(() => {
          NG.Mobile.setPane('dsp');
        }, 30);
      }
    }
  });

  // Ekran değişimlerini ve Kiosk sınıf değişikliklerini izle (ph-mix-open döngüsüne girme!)
  const app = $('app');
  if (app) {
    let lastScreen = app.dataset.screen;
    const obs = new MutationObserver((muts) => {
      const screenChanged = app.dataset.screen !== lastScreen;
      if (screenChanged) {
        lastScreen = app.dataset.screen;
        mixDrawerOpen = false;
        syncPhoneUi();
        return;
      }
      // Sadece kiosk sınıfları değiştiğinde güncelle (ph-mix-open/is-phone döngüsü yok)
      const hasNonDrawer = muts.some((m) => m.attributeName === 'data-screen');
      if (hasNonDrawer) syncPhoneUi();
    });
    obs.observe(app, { attributes: true, attributeFilter: ['data-screen'] });
  }

  window.addEventListener('resize', syncPhoneUi);
  window.addEventListener('orientationchange', () => setTimeout(syncPhoneUi, 120));

  // Master hedefi değişince MIX buton etiketini tazele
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
