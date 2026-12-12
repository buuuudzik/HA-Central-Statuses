import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createRuntime} from '../runtime.mjs'
import {calculate,validateConfig,outputAction} from '../rules.mjs'

const input=(source,attribute='')=>({kind:'entity',source,attribute})
const ref=source=>({kind:'status',source})
const rule=(id,method,inputs,extra={})=>({id,name:id,method,inputs,...extra})

function fixture(t) {
  const temp=mkdtempSync(join(tmpdir(),'cs-'))
  let handlers,time=0
  const calls=[]
  const ha={
    connect(events){handlers=events;return ()=>{}},
    async call(type,data) {
      calls.push({type,data})
      if (type==='input_number/create') return {id:'average_blinds'}
      if (type==='config/entity_registry/list') return [{platform:'input_number',unique_id:'average_blinds',entity_id:'input_number.average_blinds_2'}]
    },
  }
  const runtime=createRuntime({ha,file:join(temp,'app.json'),now:()=>time,autoTick:false})
  t.after(async()=>{await runtime.stop();rmSync(temp,{recursive:true,force:true})})
  const entity=(id,state,attributes={})=>({entity_id:id,state,attributes})
  return {runtime,calls,entity,snapshot:states=>handlers.snapshot(states),
    emit:item=>handlers.event({data:{entity_id:item.entity_id,new_state:item}}),
    offline:()=>handlers.connection(false),advance:value=>{time+=value}}
}

test('computes cover attributes, chains virtual values and synchronizes a compatible helper',async t=>{
  const {runtime,calls,entity,snapshot,emit,offline}=fixture(t)
  await runtime.configure({statuses:[
    rule('total','sum',[ref('average'),input('sensor.extra')]),
    rule('average','avg',[input('cover.one','current_position'),input('cover.two','current_position')],{output:'input_number.blinds',precision:1,zone:'Kitchen'}),
  ]})
  snapshot([entity('cover.one','open',{current_position:25}),entity('cover.two','open',{current_position:50}),
    entity('sensor.extra','5'),entity('input_number.blinds','0',{min:0,max:100,step:.1})])
  await runtime.evaluate()
  assert.equal(runtime.panel().readings.average.value,37.5)
  assert.equal(runtime.panel().readings.total.value,42.5)
  assert.deepEqual(calls,[{type:'call_service',data:{domain:'input_number',service:'set_value',target:{entity_id:'input_number.blinds'},service_data:{value:37.5}}}])
  emit(entity('input_number.blinds','37.5',{min:0,max:100,step:.1}))
  await runtime.evaluate()
  assert.equal(runtime.panel().readings.average.sync,'synced')
  assert.deepEqual(runtime.widgetView().statuses[0].entities,['cover.one','cover.two','sensor.extra'])
  offline()
  await runtime.evaluate()
  assert.equal(runtime.panel().readings.total.value,null)
  assert.equal(calls.length,1)
})

test('applies configurable delays and missing-input policies',async t=>{
  const {runtime,entity,snapshot,emit,advance}=fixture(t)
  await runtime.configure({statuses:[
    rule('active','or',[input('binary_sensor.one'),input('binary_sensor.two')],{delay:2,missing:'ignore'}),
    rule('all','and',[input('binary_sensor.one'),input('binary_sensor.two')]),
  ]})
  snapshot([entity('binary_sensor.one','on'),entity('binary_sensor.two','unavailable')])
  await runtime.evaluate()
  assert.equal(runtime.panel().readings.active.pending,true)
  advance(1500)
  emit(entity('binary_sensor.one','off'))
  await runtime.evaluate()
  advance(1500)
  await runtime.evaluate()
  assert.equal(runtime.panel().readings.active.value,null)
  advance(500)
  await runtime.evaluate()
  assert.equal(runtime.panel().readings.active.value,false)
  assert.equal(runtime.panel().readings.all.value,null)
})

test('rejects virtual and real feedback loops and matches output types and ranges',()=>{
  assert.throws(()=>validateConfig({statuses:[rule('a','sum',[ref('b')]),rule('b','sum',[ref('a')])]}),/Circular/)
  assert.throws(()=>validateConfig({statuses:[rule('a','avg',[input('input_number.a')],{output:'input_number.a'})]}),/Circular/)
  assert.throws(()=>validateConfig({statuses:[rule('a','avg',[input('sensor.a')],{output:'input_boolean.a'})]}),/Invalid/)
  assert.deepEqual(outputAction('input_number.a',15,{state:'1',attributes:{max:10}}),{state:'invalid'})
  assert.equal(calculate({method:'median',precision:2},[1,8,2,7]),4.5)
  assert.equal(calculate({method:'count',precision:0},['on','off','home']),2)
})

test('creates a helper and returns the registered entity ID',async t=>{
  const {runtime,calls,snapshot}=fixture(t)
  snapshot([])
  await runtime.evaluate()
  assert.deepEqual(await runtime.createHelper({name:'Average blinds',type:'number',min:0,max:100,step:.1}),
    {id:'input_number.average_blinds_2'})
  assert.deepEqual(calls[0],{type:'input_number/create',data:{name:'Average blinds',min:0,max:100,step:.1,mode:'box'}})
  await assert.rejects(runtime.createHelper({name:'Bad',type:'number',min:100,max:0,step:1}),/Invalid helper/)
})
