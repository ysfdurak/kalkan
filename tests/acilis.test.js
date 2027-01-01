// Açılış zinciri (1 Ocak 2027): index.html'deki <meta http-equiv="Content-Security-Policy"> Chrome'un önden tarayıcısını
// (preload scanner) kapatır; bu satırdan sonra gelen her engelleyen <script src> bir öncekinin çalışması bitince istenir
// (yavaş 4G'de her biri ~580 ms). ortak-arayuz.js ve ortak-zaman.js engelleyendi; defer app.js bile onları bekliyordu.
// Yerel Lighthouse (gerçek kısıtlama): LCP ~3520 → ~2290 ms, FCP ~2120 → ~1480 ms. Ayrıntı: docs/PROJE.md "Telefonda açılış".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
const bas = html.slice(0, html.indexOf('</head>'));
const betikler = [...bas.matchAll(/<script\b([^>]*)>/g)].map((m) => m[1]);
const kaynak = (a) => /\bsrc="([^"]+)"/.exec(a)?.[1] ?? '(satır içi)';

// İlk boyamadan önce çalışması gerçekten gereken betik buraya nedeniyle yazılır (bugün yok).
const GEREKCELI = new Set();

test('<head>de engelleyen betik yok: hepsi defer (CSP meta satırı önden tarayıcıyı kapatır)', () => {
  assert.ok(bas.includes('http-equiv="Content-Security-Policy"'), 'CSP meta satırı bilerek duruyor; kalktıysa bu testin başını güncelle');
  const engelleyen = betikler.filter((a) => !/\b(defer|async)\b/.test(a) && !/type="module"/.test(a)).map(kaynak)
    .filter((s) => !GEREKCELI.has(s));
  assert.deepEqual(engelleyen, [], 'ilk boyamayı bekleten betik eklenmiş: defer yap (ya da GEREKCELI\'ye nedeniyle yaz)');
});

test('Ortak çatı dosyaları app.js\'ten önce çalışır (defer sırası)', () => {
  const sira = betikler.map(kaynak);
  for (const ad of ['ortak-arayuz.js', 'ortak-zaman.js']) {
    assert.ok(sira.includes(ad), `${ad} <head>'de yok`);
    assert.ok(sira.indexOf(ad) < sira.indexOf('app.js'), `${ad} app.js'ten önce yazılmalı (app.js OrtakArayuz/OrtakZaman kullanır)`);
  }
});
