export const methods = ['or','and','count','avg','sum','min','max','median','first','concat']
export const outputDomains = {
  boolean:['input_boolean','switch','light'],
  number:['input_number','number'],
  text:['input_text','input_select','select'],
}
export const resultType = method => ['and','or'].includes(method) ? 'boolean' :
  ['first','concat'].includes(method) ? 'text' : 'number'
export const initialConfig = {statuses:[],widgetsAdminOnly:false}
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const entityId = value => typeof value === 'string' && /^[a-z0-9_]+\.[a-z0-9_]+$/.test(value)
const identifier = value => typeof value === 'string' && /^[a-z0-9_-]{1,60}$/.test(value)
const optionalBool = value => value === undefined || typeof value === 'boolean'
const integer = (value,min,max) => Number.isInteger(value) && value>=min && value<=max

export function validateConfig(value) {
  if (!object(value) || !Array.isArray(value.statuses) || value.statuses.length>250 || !optionalBool(value.widgetsAdminOnly)) {
    throw new Error('Invalid configuration.')
  }
  const ids = new Set(), owners = new Map()
  const statuses = value.statuses.map(status=>{
    if (!object(status) || !identifier(status.id) || ids.has(status.id) || typeof status.name !== 'string' ||
      !status.name.trim() || status.name.length>150 || (status.zone!==undefined && (typeof status.zone!=='string' || status.zone.length>120)) || !methods.includes(status.method) ||
      !['strict','ignore'].includes(status.missing ?? 'strict') || !optionalBool(status.invert) ||
      !integer(status.precision ?? 2,0,8) || !integer(status.delay ?? 0,0,86400) ||
      !Array.isArray(status.inputs) || !status.inputs.length || status.inputs.length>100) throw new Error('Invalid status definition.')
    const {id,method} = status
    ids.add(id)
    const inputs = status.inputs.map(input=>{
      if (!object(input) || !['entity','status'].includes(input.kind) ||
          !(input.kind==='entity' ? entityId(input.source) : identifier(input.source)) ||
          (input.attribute && (input.kind!=='entity' || !/^[a-zA-Z0-9_]{1,100}$/.test(input.attribute))) ||
          !optionalBool(input.invert)) throw new Error('Invalid input in '+status.name)
      return {kind:input.kind,source:input.source,attribute:input.attribute || '',invert:input.invert===true}
    })
    const output = status.output || ''
    if (output && (!entityId(output) || !outputDomains[resultType(method)].includes(output.split('.')[0]) || owners.has(output))) {
      throw new Error('Invalid or already assigned output: '+output)
    }
    if (output) owners.set(output,id)
    return {id,name:status.name.trim(),zone:status.zone?.trim() ?? '',method,inputs,output,missing:status.missing ?? 'strict',
      invert:status.invert===true,precision:status.precision ?? 2,delay:status.delay ?? 0}
  })
  const byId = new Map(statuses.map(status=>[status.id,status]))
  const order = [], visiting = new Set(), processed = new Set(), dependencies = new Map()
  function visit(id) {
    if (visiting.has(id)) throw new Error('Circular status dependency: '+id)
    if (processed.has(id)) return
    const status = byId.get(id)
    if (!status) throw new Error('Unknown virtual status: '+id)
    visiting.add(id)
    const required = new Set()
    for (const input of status.inputs) {
      if (input.kind==='entity') required.add(input.source)
      const upstream = input.kind==='status' ? input.source : owners.get(input.source)
      if (upstream) {
        visit(upstream)
        for (const item of dependencies.get(upstream)) required.add(item)
      }
    }
    visiting.delete(id)
    processed.add(id)
    dependencies.set(id,required)
    order.push(status)
  }
  for (const status of statuses) visit(status.id)
  return {config:{statuses,widgetsAdminOnly:value.widgetsAdminOnly===true},order,dependencies}
}

function logical(value) {
  if (typeof value==='boolean') return value
  if (typeof value==='number') return Number.isFinite(value) ? value!==0 : null
  if (typeof value!=='string') return null
  const state=value.trim().toLowerCase()
  if (['on','true','home','open','active','yes'].includes(state)) return true
  if (['off','false','not_home','closed','inactive','no'].includes(state)) return false
  return state && Number.isFinite(Number(state)) ? Number(state)!==0 : null
}
const scalar = value => ['string','number','boolean'].includes(typeof value) &&
  !(typeof value==='number' && !Number.isFinite(value)) &&
  !(typeof value==='string' && (!value.trim() || ['unknown','unavailable'].includes(value.trim().toLowerCase()))) ? value : null
function convert(value,type) {
  if (value===null) return null
  if (type==='boolean') return logical(value)
  if (type==='text') return String(value)
  if (typeof value==='boolean') return Number(value)
  const number=Number(value)
  return Number.isFinite(number) ? number : null
}

export function readInput(input,states,values) {
  const state=states.get(input.source)
  const raw=scalar(input.kind==='status' ? values.get(input.source) :
    ['unknown','unavailable'].includes(state?.state) ? null :
      input.attribute ? state?.attributes?.[input.attribute] : state?.state)
  if (!input.invert || raw===null) return raw
  const bool=logical(raw)
  return bool===null ? null : !bool
}
export function calculate(status,raw) {
  const type=['and','or','count'].includes(status.method) ? 'boolean' : resultType(status.method)
  const inputs=raw.map(value=>convert(value,type))
  const valid=inputs.filter(value=>value!==null)
  if (!valid.length || (status.missing==='strict' && inputs.length!==valid.length)) return null
  const sum=()=>valid.reduce((total,value)=>total+value,0)
  let result
  switch (status.method) {
    case 'and': result=valid.every(Boolean);break
    case 'or': result=valid.some(Boolean);break
    case 'count': result=valid.filter(Boolean).length;break
    case 'sum': result=sum();break
    case 'avg': result=sum()/valid.length;break
    case 'min': result=Math.min(...valid);break
    case 'max': result=Math.max(...valid);break
    case 'median': {
      valid.sort((a,b)=>a-b)
      const middle=Math.floor(valid.length/2)
      result=valid.length%2 ? valid[middle] : (valid[middle-1]+valid[middle])/2
      break
    }
    case 'first': result=valid[0];break
    case 'concat': result=valid.join(', ');break
  }
  if (typeof result==='number') return Number.isFinite(result) ? Number(result.toFixed(status.precision)) : null
  return typeof result==='boolean' && status.invert ? !result : result
}

export function outputAction(id,value,state) {
  if (!state || scalar(state.state)===null) return {state:'unavailable'}
  const domain=id.split('.')[0], attributes=state.attributes ?? {}
  let service, data, equal
  if (typeof value==='boolean') {
    service=value?'turn_on':'turn_off'
    equal=state.state===(value?'on':'off')
  } else if (typeof value==='number') {
    const {min,max,step}=attributes
    if ((Number.isFinite(min) && value<min) || (Number.isFinite(max) && value>max)) return {state:'invalid'}
    const normalized=Number.isFinite(step) && step>0 && Number.isFinite(min) ?
      Number((min+Math.round((value-min)/step)*step).toPrecision(14)) : value
    if ((Number.isFinite(max) && normalized>max) || (Number.isFinite(min) && normalized<min)) return {state:'invalid'}
    service='set_value'
    data={value:normalized}
    equal=Number(state.state)===normalized
  } else if (['select','input_select'].includes(domain)) {
    if (!attributes.options?.includes(value)) return {state:'invalid'}
    service='select_option'
    data={option:value}
    equal=state.state===value
  } else {
    if (value.length>(attributes.max ?? 255) || value.length<(attributes.min ?? 0)) return {state:'invalid'}
    service='set_value'
    data={value}
    equal=state.state===value
  }
  return equal ? {state:'synced'} : {state:'pending',request:{domain,service,target:{entity_id:id},...(data?{service_data:data}:{})}}
}

export function helperRequest(name,type,options={}) {
  if (typeof name!=='string' || !name.trim() || name.length>150) throw new Error('Enter a helper name.')
  const base={name:name.trim()}
  if (type==='boolean') return ['input_boolean',base]
  if (type==='text') return ['input_text',{...base,min:0,max:255}]
  if (type!=='number') throw new Error('Invalid helper type.')
  const {min,max,step}=options
  if (![min,max,step].every(Number.isFinite) || min>=max || step<0.001 || step>max-min) throw new Error('Invalid helper range or step.')
  return ['input_number',{...base,min,max,step,mode:'box'}]
}
