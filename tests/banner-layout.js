/* Real Chromium layout of the shared application. All remote endpoints and native bridges are isolated fixtures. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '../shared');
const origin = 'https://radio-fixture.invalid';
const languages = { pl:'Zobacz', en:'Open', de:'Ansehen', fr:'Voir', es:'Ver', it:'Vedi', pt:'Ver', nl:'Bekijken', cs:'Zobrazit', sk:'Zobraziť', uk:'Переглянути', ru:'Открыть', tr:'Gör', zh:'查看' };
const stations = Array.from({length: 24}, (_, i) => ({
  stationuuid: 'test-' + i, name: 'Test station ' + i,
  url_resolved: 'https://stream.invalid/' + i, countrycode: 'PL',
  tags: 'pop', bitrate: 128, lastcheckok: 1
}));
const titles = Object.fromEntries(Object.keys(languages).map(l => [l, 'Office ' + l]));
const feed = {banners:[
  {id:'radio', titles:{en:'Self advertisement'}, text:{en:'Self'}, platforms:['web','android','windows','linux']},
  {id:'office', titles, text:titles, platforms:['web','android','windows','linux']}
]};
const types = {'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml'};
async function fixture(browser, platform, offline) {
  const agent = platform === 'android' ? 'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UP1A; wv) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36 RadioByPaker'
    : platform === 'desktop' ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Electron/32.0.0' : undefined;
  const context = await browser.newContext({viewport:{width:720,height:360}, userAgent:agent, hasTouch:platform==='android', locale:'pl-PL'});
  await context.addInitScript(({platform}) => {
    localStorage.setItem('paker-lang','pl');
    localStorage.setItem('paker-radio-welcomed','true');
    localStorage.setItem('paker-radio-updAt',JSON.stringify(Date.now()));
    if (platform === 'android') {
      window.PakerAndroid = {
        version:()=> '1.9.11', setLang(){}, setHttpAllowed(){},
        current:()=>JSON.stringify({station:{id:'test-0',name:'Test station 0',url:'https://stream.invalid/0',logo:'',tags:['pop'],cc:'PL',br:128},playing:true}),
        openUrl:u=>{window.openedBanner=u;}
      };
    } else if (platform === 'desktop') {
      window.paker = {version:()=> '1.9.11',platform:()=> 'win32',openUrl:u=>{window.openedBanner=u;}};
    }
  },{platform});
  await context.route('**/*',async r=>{
    const url=new URL(r.request().url());
    if (url.origin===origin) {
      const file=path.resolve(root,'.'+decodeURIComponent(url.pathname==='/' ? '/index.html' : url.pathname));
      if (!file.startsWith(root+path.sep)) return r.abort();
      try { return await r.fulfill({status:200,contentType:types[path.extname(file)]||'application/octet-stream',body:await fs.readFile(file)}); }
      catch { return r.fulfill({status:404,body:''}); }
    }
    const cors={'access-control-allow-origin':'*'};
    if (url.href==='https://pakersoft.com/banners.json' && !offline) return r.fulfill({status:200,headers:cors,json:feed});
    if (url.hostname.endsWith('radio-browser.info')) return r.fulfill({status:200,headers:cors,json:stations});
    return r.abort();
  });
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/');
  await page.locator('#grid .st').first().waitFor();
  await page.locator('#paker-ad').waitFor({state:'visible'});
  if (!offline) await page.waitForFunction(()=>document.querySelector('#paker-ad b')?.textContent==='Office pl');
  return {context,page,errors};
}
async function verify(page,width,height,active) {
  await page.setViewportSize({width,height});
  // własne powtarzanie zamiast waitForFunction: przy ponownej próbie Playwright używa eval, którego strona (CSP) nie dopuszcza
  const ready=({height, active})=>{
    const ad=document.querySelector('#paker-ad'), grid=document.querySelector('#grid'), player=document.querySelector('#player');
    const ar=ad.getBoundingClientRect(), gr=grid.getBoundingClientRect(), pr=player.getBoundingClientRect();
    const st=Array.from(grid.querySelectorAll('.st'));
    const control=player.querySelector('#pl');
    const cr=control?.getBoundingClientRect();
    return Math.abs(ar.height-(height<=420?36:48))<1 && ar.bottom<=innerHeight+1
      && pr.height>0 && pr.bottom<=ar.top+1 && gr.bottom<=pr.top+1
      && st.length>0 && st.every(e=>e.getBoundingClientRect().bottom<=gr.bottom+1)
      && (!active || (cr && cr.height>=44 && cr.bottom<=ar.top+1));
  };
  const until=Date.now()+10000;
  while (!await page.evaluate(ready,{height,active})) { assert.ok(Date.now()<until,'layout '+width+'×'+height); await page.waitForTimeout(100); }
  console.log('Verified layout',width,height,await page.locator('#paker-ad').getAttribute('href'));
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,headless:true});
  try {
    for(const platform of ['android','desktop','web']){
      const {context,page,errors}=await fixture(browser,platform,false);
      try {
        for(const [w,h] of [[720,360],[640,296],[960,400],[390,800],[1280,720],[640,296],[720,360]]) await verify(page,w,h,platform==='android');
        if (platform==='android') {
          const first=await page.locator('#grid .st').first().getAttribute('data-id');
          await page.locator('#pnx').click();
          assert.notEqual(await page.locator('#grid .st').first().getAttribute('data-id'),first);
          for (const [lang,label] of Object.entries(languages)){
            await page.evaluate(l=>document.documentElement.lang=l,lang);
            await page.waitForFunction(t=>{const x=document.querySelector('#paker-ad em')?.textContent||'';return x===t||x.includes('PakerSoft.com')},label);
            assert.equal(await page.locator('#paker-ad b').textContent(),titles[lang]);
          }
          for (const theme of ['light','dark']){
            await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
            await page.waitForFunction(()=>getComputedStyle(document.querySelector('#paker-ad')).backgroundColor===getComputedStyle(document.body).backgroundColor);
          }
          await page.locator('#paker-ad').click();
          assert.equal(await page.evaluate(()=>window.openedBanner),'https://pakersoft.com/?app=office');
        }
        assert.equal(new URL(await page.locator('#paker-ad').getAttribute('href')).searchParams.get('app'),'office');
        assert.deepEqual(errors,[]);
      } finally {await context.close();}
    }
    const {context,page,errors}=await fixture(browser,'android',true);
    try {
      await verify(page,720,360,true);
      await verify(page,640,296,true);
      assert.notEqual(new URL(await page.locator('#paker-ad').getAttribute('href')).searchParams.get('app'),'radio');
      assert.ok(await page.locator('#paker-ad b').textContent());
      assert.deepEqual(errors,[]);
    } finally {await context.close();}
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
