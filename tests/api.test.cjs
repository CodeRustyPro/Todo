const {test}=require('node:test');
const assert=require('node:assert/strict');
const handler=require('../api/organize.js');
function response(){return {headers:{},setHeader(k,v){this.headers[k]=v},status(v){this.code=v;return this},json(v){this.body=v;return this},end(){return this}}}
function setup(){process.env.PUBLIC_AI_ENABLED='true';process.env.GEMINI_API_KEY='test-placeholder';process.env.ALLOWED_ORIGINS='https://test.github.io';delete process.env.APP_ACCESS_TOKEN}
function request(body={mode:'note',text:'Robotics tomorrow',timezone:'America/Chicago'}){return {method:'POST',headers:{origin:'https://test.github.io','content-type':'application/json'},body}}
test('public API rejects missing or foreign origins, bad content types, oversized notes, malformed PDFs and disabled AI',async()=>{
 setup();const original=global.fetch;global.fetch=()=>{throw new Error('Must not call upstream')};
 try{
  for(const origin of [undefined,'https://evil.example']){const req=request();req.headers.origin=origin;const res=response();await handler(req,res);assert.equal(res.code,403)}
  let req=request();delete req.headers['content-type'];let res=response();await handler(req,res);assert.equal(res.code,415);
  for(const body of [{mode:'note',text:'a'.repeat(4001)},{mode:'pdf',pdf:'dGVzdA=='},{mode:'other'}]){res=response();await handler(request(body),res);assert.equal(res.code,400)}
  res=response();req=request();req.method='OPTIONS';await handler(req,res);assert.equal(res.code,204);assert.equal(res.headers['Access-Control-Allow-Origin'],'https://test.github.io');
  process.env.PUBLIC_AI_ENABLED='false';res=response();await handler(request(),res);assert.equal(res.code,503);
 }finally{global.fetch=original}
});
test('no passphrase needed; bounded structured extraction rejects truncation and invalid results',async()=>{
 setup();const original=global.fetch;let sent;
 try{
  global.fetch=async(url,options)=>{sent={url,body:JSON.parse(options.body)};return {ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[{text:'{"tasks":[]}'}]}}]})}};
  let res=response();await handler(request(),res);assert.equal(res.code,200);assert.equal(sent.body.generationConfig.maxOutputTokens,2048);assert.ok(sent.body.generationConfig.responseJsonSchema);assert.equal(sent.body.generationConfig.responseJsonSchema.properties.tasks.maxItems,undefined);
  global.fetch=async()=>({ok:true,json:async()=>({candidates:[{finishReason:'MAX_TOKENS'}]})});res=response();await handler(request(),res);assert.equal(res.code,502);
  global.fetch=async()=>({ok:false,status:429});res=response();await handler(request(),res);assert.equal(res.code,429);assert.equal(res.headers['Retry-After'],'60');assert.match(res.body.error,/saved/);
 }finally{global.fetch=original}
});
