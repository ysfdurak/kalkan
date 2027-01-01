// Anonim işlem ölçümü (1 Ocak 2027): arayüzün saydığı yollar sunucuda gerçekten var mı, ada içerik karışıyor mu?
// Yol adı değişirse ölçüm sessizce sıfıra düşer; panel bunu "kimse yapmadı" diye gösterirdi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const oku = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const web = oku('web/app.js'), sunucu = oku('server/app.js');
const parca = web.slice(web.indexOf('const OLCUM_ISLEM'), web.indexOf('async function api('));
const kur = (kuyruk) => { const w = kuyruk ? { olcumKuyruk: kuyruk } : {}; const c = vm.createContext({ window: w }); vm.runInContext(`${parca}; globalThis.T = OLCUM_ISLEM; globalThis.f = olcumIslem;`, c); return c; };
const ORNEK = [
  ['bildirim', 'islem:bildirim'], ['bildirimler/B-0001/isle', 'islem:bildirim_isle'], ['riskler/R-01/puan', 'islem:risk_degerlendir'],
  ['riskler/R-01/gozden', 'islem:risk_degerlendir'], ['dof', 'islem:dof_ac'], ['dof/D-001/durum', 'islem:dof_durum'], ['kontroller', 'islem:kontrol'],
];

test('sayılan her yol bir ada karşılık gelir ve sunucuda vardır', () => {
  const k = [], c = kur(k);
  for (const [yol, ad] of ORNEK) c.f(yol);
  assert.deepEqual(JSON.parse(JSON.stringify(k)), ORNEK.map(([, ad]) => ['olay', ad]));
  assert.deepEqual(new Set(ORNEK.map((o) => o[1])), new Set(c.T.map((t) => t[1])), 'tablodaki her adın örneği var');
  const duzenli = [...sunucu.matchAll(/\/(\^\\\/api\\\/[^\n]+?\$)\//g)].map((m) => new RegExp(m[1]));
  const sabit = new Set([...sunucu.matchAll(/path === '(\/api\/[^']+)'/g)].map((m) => m[1]));
  for (const [yol] of ORNEK) assert.ok(sabit.has(`/api/${yol}`) || duzenli.some((d) => d.test(`/api/${yol}`)), `sunucuda yok: ${yol}`);
});
test('ad ölçüm servisinin kabul ettiği biçimde; kimlik ve kod taşımaz', () => {
  for (const [, ad] of kur([]).T) assert.match(ad, /^islem:[a-z_-]{1,40}$/);
});
test('okuma, oturum ve ayar istekleri sayılmaz; kurum kurulumunda hiçbir şey olmaz', () => {
  const k = [], c = kur(k);
  for (const y of ['demo', 'giris', 'rol', 'cikis', 'fotograf', 'ayarlar']) c.f(y);
  assert.equal(k.length, 0);
  assert.doesNotThrow(() => kur(null).f(ORNEK[0][0]));
  assert.match(web, /if \(govde !== undefined.*olcumIslem\(yol\)/);
});
