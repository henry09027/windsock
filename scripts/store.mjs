// Fills in the draft App Store page from store/: words, pictures, category, review notes and the newest build.
// It never submits for review, sets a price, or answers the privacy and age questions. Those are the owner's.
import { createHash, createPrivateKey, sign } from 'node:crypto'; import { readFileSync, readdirSync, statSync } from 'node:fs';
const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 } = process.env, BUNDLE = 'com.henry09027.windsock', T = JSON.parse(readFileSync('store/listing.json'));
const body = ASC_KEY_P8.replace(/\\n/g, ' ').replace(/-+(BEGIN|END)[A-Z ]*-+/g, '').replace(/[\s"]/g, ''), key = createPrivateKey({ key: Buffer.from(body, 'base64'), format: 'der', type: 'pkcs8' });
const b = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function token() { const now = Math.floor(Date.now() / 1000), s = `${b({ alg: 'ES256', kid: ASC_KEY_ID.trim(), typ: 'JWT' })}.${b({ iss: ASC_ISSUER_ID.trim(), iat: now, exp: now + 900, aud: 'appstoreconnect-v1' })}`; return `${s}.${sign('sha256', Buffer.from(s), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`; }
async function api(method, path, data) {
  const r = await fetch('https://api.appstoreconnect.apple.com/v1/' + path, { method, headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: data && JSON.stringify({ data }) });
  if (r.status === 204) return null; const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${method} ${path.split('?')[0]}: ${(j.errors || []).map(e => `${e.title} ${e.detail}`).join('; ') || r.status}`); return j.data;
}
const get = p => api('GET', p), patch = (type, id, attributes, relationships) => api('PATCH', `${type}/${id}`, { type, id, ...(attributes && { attributes }), ...(relationships && { relationships }) }), post = (type, attributes, relationships) => api('POST', type, { type, attributes, relationships }), link = (type, id) => ({ data: { type, id } });
const problems = [], step = async (name, fn) => { try { const r = await fn(); console.log('DONE', name, typeof r === 'string' ? r : ''); return r; } catch (e) { problems.push(name); console.log('FAIL', name, '-', e.message); } };

const app = (await get(`apps?filter[bundleId]=${BUNDLE}`))[0]; if (!app) throw new Error('No app with that bundle ID in App Store Connect.'); console.log('APP', app.attributes.name, app.attributes.primaryLocale);
const open = ['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY'];
let version = (await get(`apps/${app.id}/appStoreVersions?filter[platform]=IOS&limit=10`)).find(v => open.includes(v.attributes.appStoreState)); version ||= await post('appStoreVersions', { platform: 'IOS', versionString: '1.0' }, { app: link('apps', app.id) }); console.log('VERSION', version.attributes.versionString, version.attributes.appStoreState);

const pick = L => L.find(x => x.attributes.locale === T.locale) || L.find(x => x.attributes.locale === app.attributes.primaryLocale) || L[0];
const words = pick(await get(`appStoreVersions/${version.id}/appStoreVersionLocalizations`));
await step('description and keywords', () => patch('appStoreVersionLocalizations', words.id, { description: T.description, keywords: T.keywords, promotionalText: T.promotionalText, supportUrl: T.supportUrl, marketingUrl: T.marketingUrl }).then(() => words.attributes.locale));
const info = (await get(`apps/${app.id}/appInfos`)).find(i => open.includes(i.attributes.appStoreState ?? i.attributes.state)) || (await get(`apps/${app.id}/appInfos`))[0];
await step('subtitle and privacy policy', async () => { const l = pick(await get(`appInfos/${info.id}/appInfoLocalizations`)); await patch('appInfoLocalizations', l.id, { subtitle: T.subtitle, privacyPolicyUrl: T.privacyPolicyUrl }); });
await step('category', () => patch('appInfos', info.id, null, { primaryCategory: link('appCategories', T.primaryCategory) }).then(() => T.primaryCategory));
await step('review notes', async () => { const a = { notes: T.reviewNotes, demoAccountRequired: false }, old = await get(`appStoreVersions/${version.id}/appStoreReviewDetail`).catch(() => null); if (old) await patch('appStoreReviewDetails', old.id, a); else await post('appStoreReviewDetails', a, { appStoreVersion: link('appStoreVersions', version.id) }); });
for (const [tag, kind] of [['large', 'APP_IPHONE_67'], ['medium', 'APP_IPHONE_61']]) await step(`${tag} pictures`, async () => {
  const sets = await get(`appStoreVersionLocalizations/${words.id}/appScreenshotSets`); const set = sets.find(s => s.attributes.screenshotDisplayType === kind) || await post('appScreenshotSets', { screenshotDisplayType: kind }, { appStoreVersionLocalization: link('appStoreVersionLocalizations', words.id) });
  for (const s of await get(`appScreenshotSets/${set.id}/appScreenshots`)) if (/^(large|medium)-\d-/.test(s.attributes.fileName)) await api('DELETE', `appScreenshots/${s.id}`); // only ones this script made
  const ids = []; for (const f of readdirSync('store/shots').filter(n => n.startsWith(tag + '-')).sort()) {
    const path = 'store/shots/' + f, data = readFileSync(path), shot = await post('appScreenshots', { fileName: f, fileSize: statSync(path).size }, { appScreenshotSet: link('appScreenshotSets', set.id) });
    for (const o of shot.attributes.uploadOperations) { const r = await fetch(o.url, { method: o.method, headers: Object.fromEntries(o.requestHeaders.map(h => [h.name, h.value])), body: data.subarray(o.offset, o.offset + o.length) }); if (!r.ok) throw new Error(`upload ${f}: ${r.status}`); }
    await patch('appScreenshots', shot.id, { uploaded: true, sourceFileChecksum: createHash('md5').update(data).digest('hex') }); ids.push(shot.id);
  }
  for (let n = 0; n < 20; n++) { const st = (await get(`appScreenshotSets/${set.id}/appScreenshots`)).filter(s => ids.includes(s.id)).map(s => s.attributes.assetDeliveryState?.state); if (st.includes('FAILED')) throw new Error('Apple rejected a picture'); if (st.every(s => s === 'COMPLETE')) return `${ids.length} accepted`; await new Promise(r => setTimeout(r, 6000)); } return `${ids.length} sent, still processing`;
});
await step('build', async () => {
  const want = process.env.WANT_BUILD || ''; for (let n = 0; n < 60; n++) { const L = await get(`builds?filter[app]=${app.id}&sort=-uploadedDate&limit=5`), x = L.find(y => !want || y.attributes.version === want);
    if (x?.attributes.processingState === 'VALID') { await api('PATCH', `appStoreVersions/${version.id}/relationships/build`, { type: 'builds', id: x.id }); return `number ${x.attributes.version}`; } if (/FAILED|INVALID/.test(x?.attributes.processingState)) throw new Error('Apple could not process it'); if (n % 5 === 0) console.log('WAIT Apple is processing the build'); await new Promise(r => setTimeout(r, 20000)); } throw new Error('still processing, run this again later');
});
console.log(problems.length ? 'UNFINISHED ' + problems.join(', ') : 'READY The page is filled in. Nothing has been submitted.'); process.exitCode = problems.length ? 1 : 0;
