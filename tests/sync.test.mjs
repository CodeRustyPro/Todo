import {test} from 'node:test';
import assert from 'node:assert/strict';
import {syncPrairie,syncCanvas,readPage,mergeSnapshots,syncDue,appURL} from '../extension/sync.mjs';
import {prairieDate,courseName} from '../extension/parsers.mjs';
const origin='https://us.prairielearn.com';
const reply=(url,text,link='')=>({ok:true,status:200,url,text:async()=>text,headers:{get:k=>k==='link'?link:null}});
test('PrairieLearn discovers courses and fetches every assessment page without visiting each course',async()=>{
  const urls=[], courses=[{id:'1',url:origin+'/pl/course_instance/1/assessments'},{id:'2',url:origin+'/pl/course_instance/2/assessments'}];
  const parse=async input=>input.kind==='courses'?courses:[{id:input.course.id,source:'PrairieLearn'}];
  const result=await syncPrairie(origin,parse,async(url,options)=>{urls.push(url);assert.equal(options.credentials,'include');return reply(url,'html');});
  assert.equal(result.state,'ok');assert.equal(result.tasks.length,2);assert.equal(urls.length,3);assert.equal(urls[0],origin+'/pl/');
});
test('one failed PrairieLearn course preserves other courses and reports partial sync',async()=>{
  const courses=[{id:'1',url:origin+'/pl/course_instance/1/assessments'},{id:'2',url:origin+'/pl/course_instance/2/assessments'}];
  const result=await syncPrairie(origin,async input=>input.kind==='courses'?courses:[{source:'PrairieLearn',id:'new'}],async url=>{if(url.includes('/2/'))throw new Error('offline');return reply(url,'html');});
  assert.equal(result.state,'partial');assert.equal(result.failedCourses,1);assert.equal(result.tasks.length,1);
  assert.equal(mergeSnapshots([{source:'PrairieLearn',id:'saved'}],result.tasks).length,2);
});
test('signed-out and empty successful responses remain distinct',async()=>{
  await assert.rejects(()=>readPage(origin+'/pl/',origin,async()=>({status:401})),e=>e.code==='needs_login');
  await assert.rejects(()=>readPage(origin+'/pl/',origin,async()=>reply('https://login.illinois.edu/','login')),e=>e.code==='needs_login');
  const empty=await syncPrairie(origin,async()=>[],async url=>reply(url,'No courses found'));
  assert.equal(empty.state,'ok');assert.equal(empty.tasks.length,0);
});
test('Canvas paginates and rejects pagination to another origin',async()=>{
  const canvas='https://canvas.illinois.edu';let calls=0;
  const item={plannable_type:'assignment',plannable_id:1,course_id:4,plannable:{title:'Homework',due_at:'2026-10-01T12:00:00Z'},html_url:'/courses/4/assignments/1'};
  const result=await syncCanvas(canvas,async url=>{calls++;return reply(url,JSON.stringify([{...item,plannable_id:calls}]),calls===1?`<${canvas}/api/v1/planner/items?page=2>; rel="next"`:'');});
  assert.equal(result.tasks.length,2);assert.equal(calls,2);
  await assert.rejects(()=>syncCanvas(canvas,async url=>reply(url,'[]','<https://example.com/api/v1/planner/items>; rel="next"')),e=>e.code==='parse_error');
});
test('automatic refreshes are debounced; login failures retry sooner',()=>{
  assert.equal(syncDue(1000,'ok',2000),false);assert.equal(syncDue(1000,'ok',302000),true);
  assert.equal(syncDue(1000,'needs_login',12000),true);assert.equal(syncDue(1000,'ok',2000,true),false);
  assert.equal(appURL('https://coderustypro.github.io/Todo/'),true);assert.equal(appURL('https://someone.github.io/Todo/'),false);
});
test('course labels and full-credit dates remain conservative',()=>{
  assert.equal(courseName('CS_225: Data Structures, Fall 2026'),'CS 225');
  assert.equal(prairieDate('2026-10-01 23:59:00 (CDT)'),'2026-10-02T04:59:00.000Z');
  assert.equal(prairieDate('2026-11-10 23:59:00 (CST)'),'2026-11-11T05:59:00.000Z');
  assert.equal(prairieDate('2026-02-30 23:59:00 (CDT)'),null);
  assert.equal(prairieDate('Sep 30 at 11pm'),null);
});
