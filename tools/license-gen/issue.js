/* =========================================================
   NextGen Mix · Yerel Lisans Kodu Üretici (ECDSA P-256)
   Kullanım (CLI):
     node tools/license-gen/issue.js NGM-7A4F-9C21 --days 90 --tier PRO --name "Universite Kafe"
     node tools/license-gen/issue.js NGM-7A4F-9C21 --lifetime --tier XR18 --name "Sahne Tablet"
   Parametresiz çalıştırılırsa etkileşimli soru-cevap modunda açılır.
   ========================================================= */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');

const dir = __dirname;
const privPath = path.join(dir, 'private.pem');
const logPath = path.join(dir, 'issued-licenses.json');

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function addDaysIso(days) {
  const d = new Date(Date.now() + days * 86400000);
  return d.toISOString().slice(0, 10);
}

function signLicense({ deviceCode, tier, expiry, name }) {
  if (!fs.existsSync(privPath)) {
    throw new Error('private.pem bulunamadı! Önce "node tools/license-gen/keygen.js" çalıştırın.');
  }
  const cleanDev = String(deviceCode || '').trim().toUpperCase();
  if (!/^NGM-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(cleanDev) && cleanDev !== '*') {
    throw new Error('Geçersiz Cihaz Kodu formatı! Örnek: NGM-7A4F-9C21 (veya * tüm cihazlar için)');
  }
  const id = 'L' + crypto.randomBytes(4).toString('hex').toUpperCase();
  const payloadObj = {
    id,
    d: cleanDev,
    t: String(tier || 'PRO').toUpperCase(),
    e: expiry || 'LIFETIME',
    n: String(name || 'NextGen Kullanicisi').slice(0, 32)
  };
  const payloadB64 = b64url(Buffer.from(JSON.stringify(payloadObj), 'utf8'));
  const privPem = fs.readFileSync(privPath, 'utf8');
  const sig = crypto.sign('sha256', Buffer.from(payloadB64, 'utf8'), {
    key: privPem,
    dsaEncoding: 'ieee-p1363'
  });
  const token = `NGM1-${payloadB64}.${b64url(sig)}`;

  // Yerel kayıt defterine işle (.gitignore'da, sadece sizde kalır)
  let list = [];
  try {
    if (fs.existsSync(logPath)) list = JSON.parse(fs.readFileSync(logPath, 'utf8'));
  } catch (_) {}
  list.unshift({ issuedAt: new Date().toISOString(), ...payloadObj, token });
  fs.writeFileSync(logPath, JSON.stringify(list, null, 2));

  return { payloadObj, token };
}

async function interactive() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q) => new Promise((r) => rl.question(q, (a) => r(a.trim())));

  console.log('\n=================================================');
  console.log('   NEXTGEN MIX · LİSANS KODU ÜRETİCİ (ECDSA)');
  console.log('=================================================\n');

  const deviceCode = await ask('1) Tablet Cihaz Kodu (örn. NGM-7A4F-9C21): ');
  const name = (await ask('2) Kullanıcı / Mekan Adı (örn. Universite Kafe): ')) || 'NextGen Kullanicisi';
  const tierAns = (await ask('3) Paket [PRO / XR18] (Enter = PRO): ')).toUpperCase();
  const tier = tierAns === 'XR18' ? 'XR18' : 'PRO';
  const durAns = await ask('4) Süre gün sayısı (örn. 30, 90, 365 veya S = Süresiz): ');
  let expiry = 'LIFETIME';
  if (durAns && !/^s/i.test(durAns) && Number(durAns) > 0) {
    expiry = addDaysIso(Number(durAns));
  }
  rl.close();

  const { payloadObj, token } = signLicense({ deviceCode, tier, expiry, name });
  console.log('\n✓ LİSANS KODU ÜRETİLDİ:');
  console.log('-------------------------------------------------');
  console.log('  Lisans ID :', payloadObj.id);
  console.log('  Cihaz Kodu:', payloadObj.d);
  console.log('  Kullanıcı :', payloadObj.n);
  console.log('  Paket     :', payloadObj.t);
  console.log('  Bitiş     :', payloadObj.e);
  console.log('-------------------------------------------------');
  console.log('\nKOPYALANACAK LİSANS KODU:\n');
  console.log(token);
  console.log('\n(Bu kod yerel issued-licenses.json defterine kaydedildi.)\n');
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    interactive().catch((err) => { console.error('\nHATA:', err.message); process.exit(1); });
  } else {
    const deviceCode = args[0];
    let tier = 'PRO';
    let expiry = 'LIFETIME';
    let name = 'NextGen Kullanicisi';
    for (let i = 1; i < args.length; i++) {
      if (args[i] === '--days' && args[i + 1]) { expiry = addDaysIso(Number(args[++i]) || 30); }
      else if (args[i] === '--until' && args[i + 1]) { expiry = args[++i]; }
      else if (args[i] === '--lifetime') { expiry = 'LIFETIME'; }
      else if (args[i] === '--tier' && args[i + 1]) { tier = args[++i].toUpperCase(); }
      else if (args[i] === '--name' && args[i + 1]) { name = args[++i]; }
    }
    try {
      const { payloadObj, token } = signLicense({ deviceCode, tier, expiry, name });
      console.log(JSON.stringify({ ok: true, ...payloadObj, token }, null, 2));
    } catch (err) {
      console.error('HATA:', err.message);
      process.exit(1);
    }
  }
}

module.exports = { signLicense };
