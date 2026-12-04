/* =========================================================
   NextGen Mix · ECDSA P-256 Anahtar Üretici (Tek Seferlik)
   - private.pem: SADECE BU BİLGİSAYARDA KALIR (.gitignore'da!)
   - public.pem / SPKI Base64: MainActivity.java ve www/modules/license.js içine gömülür
   ========================================================= */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const dir = __dirname;
const privPath = path.join(dir, 'private.pem');
const pubPath = path.join(dir, 'public.pem');

if (fs.existsSync(privPath)) {
  console.log('private.pem zaten mevcut! Mevcut public key SPKI Base64:');
  const pubPem = fs.readFileSync(pubPath, 'utf8');
  const spki = crypto.createPublicKey(pubPem).export({ type: 'spki', format: 'der' });
  console.log(spki.toString('base64'));
  process.exit(0);
}

const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', {
  namedCurve: 'prime256v1'
});

const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const pubPem = publicKey.export({ type: 'spki', format: 'pem' });
const spkiB64 = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');

fs.writeFileSync(privPath, privPem, { mode: 0o600 });
fs.writeFileSync(pubPath, pubPem);

console.log('✓ ECDSA P-256 anahtar çifti üretildi!');
console.log('  GİZLİ ANAHTAR (SADECE SİZDE, YEDEKLEYİN):', privPath);
console.log('  SPKI PUBLIC KEY BASE64:');
console.log(spkiB64);
