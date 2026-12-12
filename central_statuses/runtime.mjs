import {mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs'
import {dirname} from 'node:path'
import {calculate,validateConfig,initialConfig,readInput,outputAction,helperRequest} from './rules.mjs'

const RETRY = 10000

export function createRuntime({ha,file,now=Date.now,autoTick=true,onError=console.error}) {
  mkdirSync(dirname(file),{recursive:true})
  let model=validateConfig(initialConfig)
  try {model=validateConfig(JSON.parse(readFileSync(file,'utf8')))}
  catch (error) {if (error.code!=='ENOENT') throw error}
  let states=new Map(), readings=new Map(), live=false, timer, stopped=false, queue=Promise.resolve()
  const tracked=new Set(), candidates=new Map(), writes=new Map()
  function rebuildTracked() {
    tracked.clear()
    for (const status of model.order) {
      if (status.output) tracked.add(status.output)
      for (const input of status.inputs) if (input.kind==='entity') tracked.add(input.source)
    }
  }
  rebuildTracked()

  function enqueue(task) {
    const next=queue.then(task)
    queue=next.catch(error=>onError(error.message))
    return next
  }

  async function synchronize(status,value) {
    if (!status.output) return 'virtual'
    if (value===null || !live) return 'waiting'
    const plan=outputAction(status.output,value,states.get(status.output))
    if (!plan.request) {
      writes.delete(status.id)
      return plan.state
    }
    const signature=JSON.stringify(plan.request)
    const previous=writes.get(status.id)
    if (previous?.signature===signature && previous.until>now()) return previous.state
    const attempt={signature,until:now()+RETRY,state:'pending'}
    writes.set(status.id,attempt)
    try {await ha.call('call_service',plan.request)}
    catch {attempt.state='error'}
    return attempt.state
  }

  async function evaluate() {
    const values=new Map(), next=new Map()
    const time=now()
    const work=[]
    for (const status of model.order) {
      const inputs=status.inputs.map(input=>live ? readInput(input,states,values) : null)
      const calculated=calculate(status,inputs)
      const previous=readings.get(status.id)?.value ?? null
      let value=calculated
      if (calculated===null || calculated===previous || !status.delay) candidates.delete(status.id)
      else {
        const candidate=candidates.get(status.id)
        if (!candidate || candidate.value!==calculated) candidates.set(status.id,{value:calculated,since:time})
        if (time-candidates.get(status.id).since<status.delay*1000) value=previous
      }
      values.set(status.id,value)
      const reading={value,inputs,pending:candidates.has(status.id) && value!==calculated,sync:status.output?'waiting':'virtual'}
      next.set(status.id,reading)
      work.push(synchronize(status,value).then(sync=>{reading.sync=sync}))
    }
    readings=next
    await Promise.all(work)
  }

  const disconnect=ha.connect({
    snapshot(items) {
      void enqueue(()=>{
        states=new Map(items.map(item=>[item.entity_id,item]))
        live=true
        candidates.clear()
        writes.clear()
        return evaluate()
      })
    },
    connection(active) {
      // Prevent new writes while waiting for the queued connection update.
      if (!active) live=false
      void enqueue(()=>{
        live=active
        candidates.clear()
        writes.clear()
        return evaluate()
      })
    },
    event(event) {
      const {entity_id,new_state}=event.data ?? {}
      if (!entity_id) return
      const update=()=>{
        if (new_state) states.set(entity_id,new_state)
        else states.delete(entity_id)
      }
      if (!tracked.has(entity_id)) {update();return}
      void enqueue(()=>{
        update()
        return evaluate()
      })
    },
  })

  function tick() {
    if (stopped) return
    timer=setTimeout(()=>{void enqueue(evaluate).finally(tick).catch(()=>{})},1000)
    timer.unref()
  }
  if (autoTick) tick()

  const cards=()=>model.config.statuses.map(status=>({id:status.id,name:status.name,zone:status.zone,value:readings.get(status.id)?.value ?? null}))
  return {
    panel:()=>({connected:live,config:model.config,readings:Object.fromEntries(readings),
      catalog:[...states.values()].map(item=>({id:item.entity_id,name:item.attributes?.friendly_name ?? item.entity_id,
        attributes:Object.keys(item.attributes ?? {})})).sort((a,b)=>a.id.localeCompare(b.id))}),
    widgetView:()=>({connected:live,widgetsAdminOnly:model.config.widgetsAdminOnly,
      statuses:cards().map(status=>({...status,entities:[...(model.dependencies.get(status.id) ?? [])]}))}),
    configure(value) {
      const next=validateConfig(value)
      return enqueue(async ()=>{
        writeFileSync(file+'.tmp',JSON.stringify(next.config),{mode:0o600})
        renameSync(file+'.tmp',file)
        const previous=new Map(model.order.map(status=>[status.id,JSON.stringify(status)]))
        for (const status of next.order) if (previous.get(status.id)!==JSON.stringify(status)) {
          candidates.delete(status.id)
          writes.delete(status.id)
          readings.delete(status.id)
        }
        model=next
        rebuildTracked()
        await evaluate()
      })
    },
    async createHelper({name,type,min,max,step}={}) {
      const [domain,args]=helperRequest(name,type,{min,max,step})
      if (!live) throw new Error('Home Assistant is disconnected.')
      const result=await ha.call(domain+'/create',args)
      if (typeof result?.id!=='string' || !/^[a-z0-9_]+$/.test(result.id)) {
        throw new Error('Home Assistant did not return a helper ID. Check Helpers before retrying.')
      }
      const registry=await Promise.resolve().then(()=>ha.call('config/entity_registry/list',{})).catch(()=>[])
      const registered=Array.isArray(registry) && registry.find(item=>item.platform===domain && item.unique_id===result.id)
      return {id:registered?.entity_id ?? domain+'.'+result.id}
    },
    evaluate:()=>enqueue(evaluate),
    async stop() {stopped=true;clearTimeout(timer);disconnect();await queue},
  }
}
