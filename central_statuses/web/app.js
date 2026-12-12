import {languages,resolveLanguage,t,format} from './locale.js'
import {readCardStatus} from './widget.js'

const $=selector=>document.querySelector(selector)
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char])
const homeAssistant=()=>{try{return window.parent.document.querySelector('home-assistant')?.hass}catch{}}
let preference='auto'
try {preference=localStorage.getItem('central-statuses-language')??'auto'} catch {}
const language=()=>resolveLanguage(preference==='auto' ? homeAssistant()?.locale?.language ?? homeAssistant()?.language : preference)
const label=key=>escape(t(language(),key))
const methods=['or','and','count','avg','sum','min','max','median','first','concat']
const type=method=>['or','and'].includes(method)?'boolean':['first','concat'].includes(method)?'text':'number'
const domains={boolean:['input_boolean','switch','light'],number:['input_number','number'],text:['input_text','select','input_select']}
const unique=()=>Array.from(crypto.getRandomValues(new Uint8Array(8)),byte=>byte.toString(16).padStart(2,'0')).join('')
let data,draft,tab='overview',filter='',changed=false,busy=false,setup,widgetResult='',cardZone='',revision=0
const view=$('#view')

const button=(action,key,extra='')=>`<button type="button" data-action="${action}" ${extra}>${label(key)}</button>`
const panel=(key,contents)=>`<section class="panel"><h2>${label(key)}</h2>${contents}</section>`
const field=(path,key,value,extra='')=>`<label class="field">${label(key)}<input data-path="${path}" value="${escape(value)}" ${extra}></label>`
const number=(path,key,value,extra='')=>field(path,key,value,'type="number" '+extra)
const check=(path,key,value)=>`<label class="check"><input data-path="${path}" type="checkbox" ${value?'checked':''}>${label(key)}</label>`
const select=(path,key,value,options)=>`<label class="field">${label(key)}<select data-path="${path}">${options.map(([id,text])=>
  `<option value="${escape(id)}" ${id===value?'selected':''}>${escape(text)}</option>`).join('')}</select></label>`
const options=names=>names.map(name=>[name,t(language(),name)])
const remove=path=>button('remove','remove',`data-remove="${path}"`)

async function api(path,method='GET',payload) {
  const request=await fetch('./api/'+path,{method,cache:'no-store',...(payload!==undefined ?
    {headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)} : {})})
  const result=await request.json()
  if (!request.ok) throw new Error(result.error??'HTTP '+request.status)
  return result
}
function note(message='',error=false) {
  const notice=$('#notice')
  notice.textContent=message
  notice.hidden=!message
  notice.classList.toggle('error',error)
}
function matches(status) {
  const text=[status.name,status.zone,status.output,...status.inputs.map(input=>input.source)].join(' ').toLocaleLowerCase(language())
  return filter.toLocaleLowerCase(language()).trim().split(/\s+/).every(word=>text.includes(word))
}
function statuses() {
  const list=data.config.statuses.filter(matches)
  return list.map(status=>{
    const reading=data.readings[status.id]
    return `<article class="panel"><div class="status-head"><div><h2>${escape(status.name)}</h2>
      <p class="muted">${[status.zone,t(language(),status.method)].filter(Boolean).map(escape).join(' · ')}</p></div>
      <span class="value">${escape(format(language(),reading?.value))}</span></div>
      <p class="spaced"><strong>${label('output')}</strong> · ${status.output?`<code>${escape(status.output)}</code>`:label('virtual')}
      ${status.output?`<span class="pill">${label(reading?.sync??'waiting')}</span>`:''}
      ${reading?.pending?`<span class="pill">${label('settling')}</span>`:''}</p>
      <ul class="clean">${status.inputs.map((input,index)=>`<li class="source-row"><code>${escape(
        input.kind==='entity' ? input.source : data.config.statuses.find(item=>item.id===input.source)?.name ?? input.source)}
      ${input.attribute?` · ${escape(input.attribute)}`:''}</code><output>${escape(format(language(),reading?.inputs[index]))}</output></li>`).join('')}</ul></article>`
  }).join('') || `<p class="panel">${label('empty')}</p>`
}
function overview() {
  return `<div class="status-tools"><label><input id="filter" type="search" value="${escape(filter)}" placeholder="${label('filter')}" aria-label="${label('filter')}"></label>
    ${button('open-editor','edit')}</div><div id="statuses" class="grid">${statuses()}</div>`
}
function edit() {
  return `<div class="toolbar">${button('add','add','class="primary"')}${button('save','save')}</div>
    ${draft.statuses.map((status,index)=>{
      const base='statuses.'+index
      const helpers=status.helper ?? {}
      const allowed=domains[type(status.method)]
      const outputs=data.catalog.filter(item=>allowed.includes(item.id.split('.')[0]))
      return `<details class="panel editor" data-editor="${escape(status.id)}" open><summary>${escape(status.name||t(language(),'status'))}</summary>
       <div class="fields">
        ${field(base+'.name','name',status.name)}${field(base+'.zone','zone',status.zone)}
        ${select(base+'.method','method',status.method,options(methods))}
        ${select(base+'.missing','missing',status.missing,options(['strict','ignore']))}
        ${number(base+'.delay','delay',status.delay,'min="0" max="86400" step="1"')}
        ${type(status.method)==='number'?number(base+'.precision','precision',status.precision,'min="0" max="8" step="1"'):''}
        ${type(status.method)==='boolean'?check(base+'.invert','invert',status.invert):''}
       </div>
       <h3 class="spaced">${label('inputs')}</h3><div class="stack">
       ${status.inputs.map((input,idx)=>{
         const path=base+'.inputs.'+idx
         const states=input.kind==='status'?draft.statuses.filter(item=>item.id!==status.id).map(item=>[item.id,item.name||item.id]):[]
         const attrs=data.catalog.find(item=>item.id===input.source)?.attributes ?? []
         const attrId='attrs-'+index+'-'+idx
         return `<div class="item fields">${select(path+'.kind','kind',input.kind,options(['entity','status']))}
          ${input.kind==='entity'?field(path+'.source','entity',input.source,'list="entities"'):
            select(path+'.source','status',input.source,[['','—'],...states])}
          ${input.kind==='entity'?`${field(path+'.attribute','attribute',input.attribute,`list="${attrId}"`)}
            <datalist id="${attrId}">${attrs.map(attr=>`<option value="${escape(attr)}"></option>`).join('')}</datalist>`:''}
          <div>${check(path+'.invert','invert',input.invert)}${remove(path)}</div></div>`
       }).join('')}</div>
       <div class="actionbar">${button('input','addInput',`data-index="${index}"`)}</div>
       <h3 class="spaced">${label('output')}</h3>
       <div class="fields">${field(base+'.output','target',status.output,`list="outputs-${index}" placeholder="${label('virtual')}"`)}
       <datalist id="outputs-${index}">${outputs.map(item=>`<option value="${escape(item.id)}">${escape(item.name)}</option>`).join('')}</datalist></div>
       <details class="item spaced" data-helper="${index}" ${status.helper?'open':''}><summary>${label('helper')}</summary><div class="fields spaced">
        ${field(base+'.helper.name','name',helpers.name??status.name)}
        ${type(status.method)==='number'?[
          number(base+'.helper.min','min',helpers.min??0,'step="any"'),number(base+'.helper.max','max',helpers.max??100,'step="any"'),
          number(base+'.helper.step','step',helpers.step??0.1,'min="0.001" step="any"'),
        ].join(''):''}</div><div class="actionbar">${button('helper','helper',`data-index="${index}" ${data.connected?'':'disabled'}`)}</div></details>
       <div class="actionbar">${remove(base)}</div></details>`
    }).join('')}
    <datalist id="entities">${data.catalog.map(item=>`<option value="${escape(item.id)}">${escape(item.name)}</option>`).join('')}</datalist>`
}
function settings() {
  const zones=[...new Set(data.config.statuses.map(item=>item.zone).filter(Boolean))]
  const zone=zones.includes(cardZone)?cardZone:zones[0]??'Living room'
  return panel('settings',`<div class="fields"><label class="field">${label('language')}<select id="language">${[['auto',t(language(),'automatic')],...Object.entries(languages)].map(([key,text])=>
    `<option value="${key}" ${key===preference?'selected':''}>${escape(text)}</option>`).join('')}</select></label>
    ${check('widgetsAdminOnly','adminOnly',draft.widgetsAdminOnly)}</div><div class="actionbar">${button('save','save')}</div>`) +
    panel('backup',`<div class="row">${button('download','download')}<label id="drop" class="drop field">${label('drop')}<input id="backup" type="file" accept=".json,application/json"></label></div>`) +
    panel('cards',`<p>${label('widgetRestart')}</p><p class="spaced">${label('resource')}</p><pre>${escape(setup?.resource??'/local/central_statuses/central-statuses.js')}</pre>
    ${setup ? `<p>${label('cards')}: ${label(setup.cardsCurrent?'current':'outdated')} · Core files: ${label(setup.integrationCurrent?'current':'outdated')} · ${escape(setup.version)}</p>`:''}
    <div class="actionbar">${button('install','install',setup?.editable?'':'disabled')}${button('verify','verify')}</div>
    ${widgetResult?`<p class="spaced">${escape(widgetResult)}</p>`:''}
    <pre>type: custom:central-statuses</pre>
    ${zones.length?`<label class="field">${label('zone')}<select id="card-zone">${zones.map(item=>`<option ${item===zone?'selected':''}>${escape(item)}</option>`).join('')}</select></label>`:''}
    <pre>type: custom:central-statuses-zone
zone: ${escape(JSON.stringify(zone))}</pre><div class="grid spaced"><central-statuses id="demo"></central-statuses><central-statuses-zone id="demo-zone"></central-statuses-zone></div>`) +
    `<footer class="support-links"><a class="coffee" href="https://buymeacoffee.com/buuuudzik" target="_blank" rel="noopener noreferrer">Buy me a coffee</a></footer>`
}
function toolbar() {for (const save of view.querySelectorAll('[data-action="save"]')) save.disabled=busy||!changed}
function render() {
  document.documentElement.lang=language()
  $('#tabs').innerHTML=['overview','edit','settings'].map((name,index)=>`<button data-tab="${name}" ${tab===name?'aria-current="page"':''}>
    <span aria-hidden="true">${['◈','✎','⚙'][index]}</span> ${label(name)}</button>`).join('')
  $('#connection').textContent=t(language(),!data?'loading':data.connected?'connected':'disconnected')
  if (!data) {view.textContent=t(language(),'loading');return}
  const collapsed=new Set([...view.querySelectorAll('[data-editor]:not([open])')].map(item=>item.dataset.editor))
  view.innerHTML=tab==='overview'?overview():tab==='edit'?edit():settings()
  for (const item of view.querySelectorAll('[data-editor]')) if (collapsed.has(item.dataset.editor)) item.open=false
  if (tab==='settings') {
    const demo={connected:true,statuses:[{id:'one',name:t(language(),'avg'),zone:'Demo',value:42.5},{id:'two',name:t(language(),'or'),zone:'Demo',value:true}]}
    $('#demo').showDemo(demo,language())
    $('#demo-zone').setConfig({zone:'Demo'})
    $('#demo-zone').showDemo(demo,language())
  }
  toolbar()
}
async function refresh() {
  const started=revision
  try {
    const next=await api('status')
    if (busy || started!==revision) return
    const first=!data
    data=next
    draft??=structuredClone(data.config)
    $('#connection').textContent=t(language(),data.connected?'connected':'disconnected')
    if (first) render()
    else if (tab==='overview') $('#statuses').innerHTML=statuses()
    else if (tab==='edit') for (const button of view.querySelectorAll('[data-action="helper"]')) button.disabled=!data.connected
  } catch (error) {if (!busy) note(error.message,true)}
}
function locate(path) {
  const keys=path.split('.'),key=keys.pop()
  return [keys.reduce((item,part)=>item[part]??={},draft),key]
}
function clean() {
  return {...draft,statuses:draft.statuses.map(({helper,...status})=>status)}
}
function mark() {changed=true;toolbar()}
async function mutate(task) {
  if (busy) return
  busy=true
  revision++
  toolbar()
  note()
  try {await task()} catch(error) {note(error.message,true)}
  finally {busy=false;render()}
}
async function save(value) {
  await mutate(async()=>{
    data=await api('config','PUT',value)
    draft=structuredClone(data.config)
    changed=false
    note(t(language(),'synced'))
  })
}
async function restore(file) {
  if (!file || busy || !confirm(t(language(),'restore'))) return
  try {
    if (file.size>2_000_000) throw new Error('Configuration exceeds 2 MB.')
    await save(JSON.parse(await file.text()))
  } catch(error) {note(error.message,true)}
}
$('#tabs').addEventListener('click',async event=>{
  const next=event.target.closest('[data-tab]')?.dataset.tab
  if (!next || busy) return
  tab=next
  render()
  if (tab==='settings' && !setup) {
    try {setup=await api('widgets');if(tab==='settings')render()} catch(error) {note(error.message,true)}
  }
})
view.addEventListener('input',event=>{
  const input=event.target
  if (busy) return
  if (input.id==='filter') {filter=input.value;$('#statuses').innerHTML=statuses();return}
  if (input.id==='language') {
    preference=input.value
    try {localStorage.setItem('central-statuses-language',preference)} catch {}
    render()
  }
  if (input.id==='card-zone') {cardZone=input.value;render()}
  if (!input.dataset.path) return
  const [parent,key]=locate(input.dataset.path)
  parent[key]=input.type==='checkbox'?input.checked:input.type==='number'?(input.valueAsNumber||0):input.value
  mark()
  if (key==='method' || key==='kind') {
    if (key==='kind') Object.assign(parent,{source:'',attribute:''})
    render()
  }
})
view.addEventListener('change',event=>{
  if (event.target.id==='backup') void restore(event.target.files[0])
  if (event.target.dataset.path?.endsWith('.source') && event.target.tagName==='INPUT') {
    const attribute=view.querySelector(`[data-path="${event.target.dataset.path.replace(/\.source$/,'.attribute')}"]`)
    const list=attribute?.list
    if (list) list.innerHTML=(data.catalog.find(item=>item.id===event.target.value)?.attributes??[]).map(attr=>
      `<option value="${escape(attr)}"></option>`).join('')
  }
})
view.addEventListener('click',async event=>{
  const control=event.target.closest('[data-action]')
  if (!control || busy) return
  const {action,index}=control.dataset
  if (action==='open-editor') {tab='edit';render();return}
  if (action==='add') {
    draft.statuses.push({id:unique(),name:'',zone:'',method:'avg',missing:'strict',precision:2,delay:0,output:'',
      inputs:[{kind:'entity',source:'',attribute:'',invert:false}]})
    mark();render()
    view.querySelector('[data-path="statuses.'+(draft.statuses.length-1)+'.name"]')?.focus()
  } else if (action==='input') {
    draft.statuses[index].inputs.push({kind:'entity',source:'',attribute:'',invert:false})
    mark();render()
  } else if (action==='remove') {
    const [parent,key]=locate(control.dataset.remove)
    parent.splice(Number(key),1)
    mark();render()
  } else if (action==='save') await save(clean())
  else if (action==='helper') {
    const status=draft.statuses[index]
    const {name=status.name,min=0,max=100,step=0.1}=status.helper??{}
    await mutate(async()=>{
      const helper=await api('helper','POST',{name,type:type(status.method),min,max,step})
      status.output=helper.id
      mark()
      note(t(language(),'helperExists'))
    })
  } else if (action==='install') await mutate(async()=>{setup=await api('widgets','POST',{})})
  else if (action==='verify') await mutate(async()=>{
    try {
      const result=await readCardStatus(homeAssistant())
      widgetResult=t(language(),result.accessDenied?'accessDenied':result.connected?'coreReady':'disconnected')
    } catch (error) {widgetResult=t(language(),error.code==='unknown_command'?'widgetRestart':'widgetError')+' · '+error.message}
  })
  else if (action==='download') {
    const url=URL.createObjectURL(new Blob([JSON.stringify(data.config,null,2)],{type:'application/json'}))
    const link=document.createElement('a')
    link.href=url
    link.download='central-statuses-backup.json'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
})
for (const name of ['dragover','dragleave','drop']) view.addEventListener(name,event=>{
  const drop=event.target.closest('#drop')
  if (!drop) return
  event.preventDefault()
  drop.classList.toggle('over',name==='dragover')
  if (name==='drop') void restore(event.dataTransfer.files[0])
})
render()
void refresh()
setInterval(refresh,3000)
