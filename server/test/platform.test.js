import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import bcrypt from 'bcryptjs'
import { openStore, importUsers, bootstrapAdmin } from '../store.js'
import { createApp } from '../app.js'

test('upgrades a legacy supplier and its video records once without replacing the encrypted key', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-migrate-'))
  const old = new DatabaseSync(join(dir,'platform.sqlite'))
  old.exec(`CREATE TABLE provider(id INTEGER PRIMARY KEY CHECK(id=1),base TEXT,cipher TEXT,models TEXT);
    CREATE TABLE videos(provider TEXT,task TEXT,user_id TEXT,PRIMARY KEY(provider,task));`)
  old.prepare('INSERT INTO provider VALUES(1,?,?,?)').run('https://example.test', 'existing-cipher', '{"image":["first"],"chat":[],"video":[]}')
  old.prepare('INSERT INTO videos VALUES(?,?,?)').run('https://example.test','task-1','old-member')
  old.close()
  try {
    for (let i=0;i<2;i++) {
      const store = openStore(dir)
      try {
        const row = store.db.prepare('SELECT * FROM provider').get()
        assert.equal(row.id,1); assert.equal(row.enabled,1); assert.equal(row.cipher,'existing-cipher')
        assert.deepEqual(JSON.parse(row.models).image,['first'])
        assert.equal(store.db.prepare('SELECT provider FROM videos').get().provider,'1|https://example.test')
      } finally { store.db.close() }
    }
  } finally { rmSync(dir,{recursive:true,force:true}) }
})

test('import, sign in, configure, generate, meter and isolate members', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-test-'))
  const store = openStore(dir)
  const db = store.db
  const password = randomBytes(16).toString('hex')
  const providerKey = randomBytes(32).toString('hex')
  await bootstrapAdmin(db, 'manager', password)
  const member = { id:'old-1', username:'Member@Example.com', password:await bcrypt.hash(password,4),
    isActive:true, approvalStatus:'approved', dailyGenerationQuota:4, canUseWorkspace:true }
  const rows = [member, {...member, id:'old-2',username:'other'}, {...member,id:'old-3',username:'pending',approvalStatus:'pending'}]
  assert.equal(importUsers(db,rows),3)
  assert.equal(importUsers(db,rows),3)
  assert.throws(() => importUsers(db,[{...member,username:'manager'}]))
  const calls = []
  const mock = createServer(async (req,res) => {
    let body = ''
    for await (const part of req) body += part
    calls.push([req.url,req.headers,body])
    const path = req.url
    if (path === '/v1/models') {
      if (req.headers.authorization !== 'Bearer '+providerKey) { res.writeHead(401); return res.end() }
      res.setHeader('Content-Type','application/json')
      return res.end(JSON.stringify({data:[{id:'gpt-image-2'},'gpt-image-2',{id:'custom-video',output_modalities:['video']},null]}))
    }
    if (path.endsWith('/content')) { res.writeHead(200,{'Content-Type':'video/mp4'}); return res.end('video') }
    res.setHeader('content-type','application/json')
    if (body.includes('reject-this')) {
      res.statusCode = 400
      return res.end(JSON.stringify({ error: { message: 'Invalid image field (token ' + providerKey + ')' } }))
    }
    res.end(JSON.stringify(path.startsWith('/v1/videos') ? {id:'task-123',status:'completed'} : {data:[{b64_json:'YQ=='}]}))
  })
  mock.listen(0,'127.0.0.1'); await once(mock,'listening')
  const http = createServer()
  http.listen(0,'127.0.0.1'); await once(http,'listening')
  const origin = 'http://127.0.0.1:' + http.address().port
  http.on('request',createApp(store,{publicOrigin:origin,assets:dir}))
  t.after(async () => {
    for (const server of [http,mock]) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)) }
    db.close(); rmSync(dir,{recursive:true,force:true})
  })
  const call = (path,method='GET',data,session={},extra={}) => fetch(origin+'/api/platform/'+path,{
    method,headers:{ Origin:origin,...(data && !(data instanceof FormData) ? {'Content-Type':'application/json'} : {}),
      ...session,...extra },body:data instanceof FormData ? data : data && JSON.stringify(data)
  })
  const login = async username => {
    const res = await call('login','POST',{username,password})
    assert.equal(res.status,200)
    const body = await res.json()
    assert.deepEqual(Object.keys(body).sort(),['id','username','admin','dailyLimit','used','provider'].sort())
    const cookie = res.headers.get('set-cookie')
    assert.match(cookie,/HttpOnly/); assert.match(cookie,/SameSite=Strict/)
    return { Cookie:cookie.split(';')[0], 'X-Studio-Account':body.id }
  }
  assert.equal((await call('session')).status,401)
  assert.equal((await call('login','POST',{username:'pending',password})).status,401)
  const admin = await login('manager')
  const a = await login(member.username)
  const hash = () => db.prepare('SELECT platform_hash FROM users WHERE id=?').get(a['X-Studio-Account']).platform_hash
  const first = hash(); assert.equal(first.length,64)
  await login(member.username); assert.equal(first,hash())
  const b = await login('other')
  assert.equal((await call('session','GET',null,a,{'X-Studio-Account':b['X-Studio-Account']})).status,409)
  assert.equal((await call('admin/provider','GET',null,a)).status,403)
  const base = 'http://127.0.0.1:'+mock.address().port
  const config = {base, key:providerKey,models:{image:['gpt-image-2','gemini-image'],video:['seedance2.5'],chat:['text']}}
  const discover = (data, session=admin) => call('admin/provider/models','POST',data,session)
  const credentials = {base:base+'/v1/', key:providerKey}
  assert.equal((await discover(credentials,a)).status,403)
  assert.equal((await discover({base})).status,400)
  const catalog = await discover(credentials)
  assert.equal(catalog.status,200)
  assert.deepEqual(await catalog.json(), {models:[{id:'gpt-image-2',kind:null},{id:'custom-video',kind:'video'}],skipped:1})
  assert.equal((await (await call('admin/provider','GET',null,admin)).json()).configured,false)
  const saved=await call('admin/provider','PUT',config,admin)
  assert.equal(saved.status,200)
  assert.ok(!(await saved.text()).includes(providerKey))
  assert.ok(!db.prepare('SELECT cipher FROM provider').get().cipher.includes(providerKey))
  assert.equal((await call('admin/provider','PUT',{...config,base:base+'/new',key:''},admin)).status,400)
  assert.equal((await discover({base,key:''})).status,200)
  assert.equal((await discover({base:base+'/other',key:''})).status,400)
  const badKey = await discover({base,key:'invalid'})
  assert.equal(badKey.status,502)
  assert.match((await badKey.json()).error,/401/)
  assert.deepEqual(calls.map(c=>c[0]),['/v1/models','/v1/models','/v1/models'])
  calls.length = 0
  const generate = (session,data,headers) => call('provider/v1/images/generations','POST',{model:'gpt-image-2',prompt:'image',...data},session,headers)
  assert.equal((await generate(a,{}, {Origin:'https://elsewhere.invalid'})).status,403)
  assert.equal((await generate(a,{},{'X-Studio-Account':b['X-Studio-Account']})).status,409)
  assert.equal((await generate(a,{model:'blocked'})).status,403)
  assert.equal((await generate(a,{n:2})).status,400)
  assert.equal(calls.length,0)
  const rejected = await generate(a,{prompt:'reject-this'})
  assert.equal(rejected.status,400)
  assert.equal((await rejected.json()).error,'供应商返回 HTTP 400 · Invalid image field (token [已隐藏])')
  const form = new FormData()
  form.set('model','gpt-image-2'); form.set('prompt','edit'); form.set('image',new Blob(['image']),'ref.png')
  assert.equal((await call('provider/v1/images/edits','POST',form,a)).status,200)
  assert.equal((await call('provider/v1beta/models/gemini-image:generateContent','POST',{contents:[{parts:[{text:'test'}]}]},a)).status,200)
  assert.equal(calls.at(-1)[1]['x-goog-api-key'],providerKey)
  assert.equal((await call('provider/v1/videos','POST',{model:'seedance2.5'},a)).status,200)
  assert.equal((await call('provider/v1/videos/task-123/content','GET',null,b)).status,404)
  assert.equal(await (await call('provider/v1/videos/task-123/content','GET',null,a)).text(),'video')
  const concurrent = await Promise.all([generate(a,{}),generate(a,{})])
  assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,429])
  assert.equal((await (await call('session','GET',null,a)).json()).used,4)
  assert.ok(calls.every(c=>c[1].authorization==='Bearer '+providerKey && !c[1].cookie && !c[1]['x-studio-account']))
  const secondKey = randomBytes(24).toString('hex')
  const draftProvider = {...config,name:'视频供应商',key:secondKey}
  assert.equal((await call('admin/providers','POST',draftProvider,a)).status,403)
  assert.equal((await call('admin/providers/discover','POST',{base,key:''},admin)).status,400)
  const created = await call('admin/providers','POST',draftProvider,admin)
  assert.equal(created.status,201)
  const {id:providerId} = await created.json()
  assert.notEqual(providerId,1)
  let sources = (await (await call('session','GET',null,b)).json()).provider.sources
  assert.deepEqual(sources.map(s=>s.id),[1,providerId])
  assert.ok(sources.every(s=>!('base' in s) && !('cipher' in s)))
  const routed = 'providers/'+providerId
  assert.equal((await call(routed+'/v1/images/generations','POST',{model:'gpt-image-2',prompt:'test'},b)).status,200)
  assert.equal(calls.at(-1)[1].authorization,'Bearer '+secondKey)
  assert.equal((await call(routed+'/v1/videos/task-123','GET',null,a)).status,404)
  assert.equal((await call('admin/providers/'+providerId,'PUT',{...draftProvider,key:'',base:base+'/moved'},admin)).status,400)
  assert.equal((await call('admin/providers/'+providerId,'PATCH',{enabled:false},admin)).status,204)
  assert.equal((await call(routed+'/v1/images/generations','POST',{model:'gpt-image-2'},b)).status,503)
  sources = (await (await call('session','GET',null,b)).json()).provider.sources
  assert.deepEqual(sources.map(s=>s.id),[1])
  assert.equal((await call('admin/providers/'+providerId,'DELETE',null,admin)).status,204)
  assert.equal((await call('admin/providers/'+providerId,'PUT',draftProvider,admin)).status,404)
  const list = await (await call('admin/users','GET',null,admin)).json()
  const memberInfo = list.find(m=>m.id===a['X-Studio-Account'])
  assert.equal(memberInfo.used,4)
  assert.ok(memberInfo.last_login>0 && memberInfo.imported)
  assert.equal((await call('admin/users/'+admin['X-Studio-Account'],'DELETE',null,admin)).status,403)
  assert.equal((await call('admin/users/'+a['X-Studio-Account'],'DELETE',null,b)).status,403)
  assert.equal((await call('admin/users/'+a['X-Studio-Account'],'PATCH',{enabled:false,dailyLimit:5},admin)).status,204)
  assert.equal((await generate(a,{})).status,401)
  const newPassword = randomBytes(16).toString('hex')
  assert.equal((await call('admin/users/'+b['X-Studio-Account']+'/password','POST',{password:newPassword},admin)).status,204)
  assert.equal((await call('session','GET',null,b)).status,401)
  assert.equal((await call('login','POST',{username:'other',password})).status,401)
  const signed = await call('login','POST',{username:'other',password:newPassword})
  assert.equal(signed.status,200)
  b.Cookie = signed.headers.get('set-cookie').split(';')[0]
  assert.equal((await call('admin/users/'+a['X-Studio-Account'],'DELETE',null,admin)).status,204)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM usage WHERE platform_hash=?').get(first).n,0)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM videos WHERE user_id=?').get(a['X-Studio-Account']).n,0)
  assert.equal((await call('login','POST',{username:member.username,password})).status,401)
  assert.equal((await call('logout','POST',{},b)).status,204)
  assert.equal((await call('session','GET',null,b)).status,401)
})
