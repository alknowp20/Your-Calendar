const STORAGE_KEY = 'ongeul-calendar-v1';
const baseCategories = [
  { id: 'official', name: '공식 일정', color: '#285b78', builtIn: true },
  { id: 'personal', name: '개인 일정', color: '#6a5e9c', builtIn: true }
];

const typeLabels = {
  deadline: '마감 일정', period: '기간 일정', someday: '언젠가는 해야 할 일', approximate: '대략 일정', recurring: '주기적 체크'
};

const pad = value => String(value).padStart(2, '0');
const dateKey = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const parseDate = value => { const [y, m, d] = value.split('-').map(Number); return new Date(y, m - 1, d); };
const shiftDate = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return dateKey(d); };
const uid = () => `${Date.now()}-${Math.random().toString(16).slice(2)}`;

function starterState() {
  const today = new Date();
  return {
    events: [
      { id: uid(), title: '프로젝트 주제 후보 정리', category: 'official', type: 'deadline', dueDate: shiftDate(2), description: '후보별 문제와 사용자를 한 줄로 정리하기', status: 'active', createdAt: new Date().toISOString(), subscription: false },
      { id: uid(), title: '블로그 초안 다듬기', category: 'public', type: 'approximate', targetDate: shiftDate(5), description: '이번 주 안에 사진과 문장 정리', status: 'active', createdAt: new Date().toISOString(), subscription: false },
      { id: uid(), title: '취소표 확인하기', category: 'personal', type: 'someday', description: '시간이 남을 때 예매 사이트 확인', status: 'active', createdAt: new Date().toISOString(), subscription: false },
      { id: uid(), title: '음악 스트리밍 구독', category: 'personal', type: 'recurring', baseDate: dateKey(new Date(today.getFullYear(), today.getMonth(), 15)), recurrence: 'monthly', description: '매달 결제일', status: 'active', createdAt: new Date().toISOString(), subscription: true, monthlyCost: 10900 }
    ],
    customCategories: [],
    settings: { font: 'sans', accent: '#d65c3a' }
  };
}

function loadState() {
  try { return { ...starterState(), ...JSON.parse(localStorage.getItem(STORAGE_KEY)) }; }
  catch { return starterState(); }
}

let state = loadState();
state.groups ??= [];
state.templates ??= [];
state.checks ??= [];
let visibleMonth = new Date();
visibleMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1);
let selectedDate = new Date();
let scrollAnchor=null;
let selectedCategories = new Set();
let toastTimer;

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const allCategories = () => [...baseCategories.filter(c=>!(state.settings.removedCategories || []).includes(c.id)), ...state.customCategories];
const categoryById = id => allCategories().find(c => c.id === id) || {name:'미분류',color:'#777777'};
const filteredEvents = () => state.events.filter(event => !selectedCategories.has(event.category));

function saveState() {
  if (window.saveAccountCalendar) window.saveAccountCalendar(state);
  else localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
}

function applySettings() {
  const fonts = {
    sans: '"Pretendard", "Noto Sans KR", "Malgun Gothic", sans-serif',
    serif: '"Nanum Myeongjo", "Batang", Georgia, serif',
    rounded: '"Arial Rounded MT Bold", "Noto Sans KR", sans-serif'
  };
  document.documentElement.style.setProperty('--font', fonts[state.settings.font] || fonts.sans);
  document.documentElement.style.setProperty('--accent', state.settings.accent || '#d65c3a');
  document.documentElement.style.setProperty('--accent-soft', `${state.settings.accent || '#d65c3a'}20`);
  $('#font-setting').value = state.settings.font;
  $('#color-setting').value = state.settings.accent;syncSwatches($('#color-setting').parentElement);
}

function eventOccursOn(event, day) {
  const key = dateKey(day);
  const start = dateKey(new Date(event.createdAt));
  if (event.type === 'deadline') return key === event.dueDate || (key >= (event.startDate || start) && key <= event.dueDate);
  if (event.type === 'approximate') return event.targetDate === key;
  if (event.type === 'period') return key >= event.startDate && key <= event.endDate;
  if (event.type === 'someday') return key >= (event.baseDate || start) && (!event.completedAt || key<=dateKey(new Date(event.completedAt)));
  if (event.type === 'recurring') {
    const base = parseDate(event.baseDate);
    if (day < new Date(base.getFullYear(), base.getMonth(), base.getDate())) return false;
    if ((event.repeatUntil && key > event.repeatUntil) || (event.completedAt && key>dateKey(new Date(event.completedAt)))) return false;
    if(event.recurrence==='daily')return true;
    if (event.recurrence === 'weekly') return day.getDay() === base.getDay();
    return day.getDate() === base.getDate();
  }
  return false;
}

function eventsForDay(day) {
  return filteredEvents().filter(event => eventOccursOn(event, day));
}

function plusDays(day,n){return new Date(day.getFullYear(),day.getMonth(),day.getDate()+n);}
function rangeEnd(){
  const last=new Date(visibleMonth.getFullYear(),visibleMonth.getMonth()+2,0).getDate();
  return new Date(visibleMonth.getFullYear(),visibleMonth.getMonth()+1,Math.min(last,visibleMonth.getDate()));
}
function eventsInMonth() {
  const end=rangeEnd();
  return filteredEvents().filter(event=>{
    for(let d=new Date(visibleMonth);d<end;d=plusDays(d,1))if(eventOccursOn(event,d))return true;
    return false;
  });
}

function renderCategories() {
  const categories = allCategories();
  $('#category-filters').innerHTML = categories.map(category => {
    const count = state.events.filter(e => e.category === category.id && e.status === 'active').length;
    const active = !selectedCategories.has(category.id);
    return `<div class="category-switch"><button class="category-filter ${active ? 'active' : ''}" data-category="${category.id}" style="--category-color:${category.color}" type="button">${icon({category:category.id})}<span>${escaped(category.name)}</span><em>${count}</em></button><input type="checkbox" data-visible="${category.id}" aria-label="${escaped(category.name)} 달력 표시" ${active?'checked':''}></div>`;
  }).join('');

  $('#event-category').innerHTML = (categories.length?'':'<option value="">미분류</option>')+categories.map(c => `<option value="${c.id}">${escaped(c.name)}</option>`).join('');
  $('#custom-category-list').innerHTML = categories.length
    ? categories.map(c => `<div class="custom-category" style="--category-color:${c.color}"><span>${escaped(c.name)}</span><button type="button" class="delete-category" data-id="${c.id}">삭제</button></div>`).join('')
    : '<p>추가한 분류가 아직 없습니다.</p>';
}

function renderSummary() {
  const monthly = eventsInMonth();
  $('#monthly-count').textContent = monthly.length;


  const cost = filteredEvents().filter(e => e.type==='recurring' && e.subscription && e.status === 'active').reduce((sum, e) => sum + Number(e.monthlyCost || 0), 0);
  $('#monthly-cost').textContent = `${cost.toLocaleString('ko-KR')}원`;
}

function backlog(e){return e.type==='someday' || e.type==='recurring';}
function boardItems(type,day){
  const key=dateKey(day);
  if(key>dateKey(new Date()))return [];
  return filteredEvents().filter(e=>e.type===type && (completionDay(e)===key || eventOccursOn(e,day)));
}
function completionDay(event){return event.completedAt?dateKey(new Date(event.completedAt)):'';}
function boardLabel(event,day){return (completionDay(event)===dateKey(day)?'✓ ':'')+event.title;}
function renderCalendar() {
  const year = visibleMonth.getFullYear();
  const month = visibleMonth.getMonth();
  $('#month-title').textContent = `${year}년 ${month + 1}월`;
  const first=new Date(visibleMonth), end=rangeEnd();
  if(first.getDate()!==1)$('#month-title').textContent=formatDateKorean(dateKey(first))+' – '+formatDateKorean(dateKey(plusDays(end,-1)));
  const gridStart=plusDays(first,-first.getDay());
  const count=Math.ceil(Math.round((end-gridStart)/86400000)/7)*7;
  const cells = [];
  for (let i = 0; i < count; i++) {
    const day = new Date(gridStart); day.setDate(gridStart.getDate() + i);
    if(day<first || day>=end){cells.push('<span class="calendar-day blank"></span>');continue;}
    const events = eventsForDay(day);
    const today = dateKey(day) === dateKey(new Date());
    const selected = dateKey(day) === dateKey(selectedDate);
    const ongoing=selected && dateKey(day)<=dateKey(new Date()) ? events.filter(e=>backlog(e) && completionDay(e)!==dateKey(day)).length : 0;
    cells.push(`<button class="calendar-day ${day.getMonth() !== month ? 'outside' : ''} ${today ? 'today' : ''} ${selected ? 'selected' : ''}" data-date="${dateKey(day)}" type="button" aria-label="${day.getMonth()+1}월 ${day.getDate()}일, 일정 ${events.length}개">
      <span class="day-number">${day.getDate()}</span>${ongoing?`<span class="backlog-count" aria-label="확인할 일 ${ongoing}개">진행 중 (${ongoing})</span>`:''}
    </button>`);
  }
  const weeks=[];
  for(let offset=0;offset<count;offset+=7){
    const days=Array.from({length:7},(_,i)=>plusDays(gridStart,offset+i));
    const bars=[], lines=[];
    for(const item of state.checks){
      days.forEach((day,index)=>{
        if(day<first || day>=end || dateKey(day)<(item.start || dateKey(new Date())))return;
        lines.push('<button class="week-bar repeat-line" data-check="'+item.id+'" style="grid-column:'+(index+1)+';--line-color:'+(item.color || '#666')+'">'+escaped(item.title)+'</button>');
      });
    }
    for(const event of filteredEvents().filter(e=>!backlog(e))){
      const columns=days.map(day=>day>=first && day<end && eventOccursOn(event,day));
      let start=columns.indexOf(true);
      while(start>=0){
        let last=start;
        while(columns[last+1]) last++;
        const gradient=days.slice(start,last+1).map(day=>barColor(event,day));
        const color=gradient.length===1?gradient[0]:'linear-gradient(to right,'+gradient.join(',')+')';
        const recurring=event.tracked || event.type==='recurring';
        (recurring?lines:bars).push(`<button class="week-bar ${recurring?'repeat-line':''} ${event.status==='completed'?'finished':''}" data-detail="${event.id}" style="grid-column:${start+1}/${last+2};background:${recurring?'white':color};--line-color:${event.color || categoryById(event.category).color};color:${event.ink || (event.type==='period'?'white':'black')}">${icon(event)}${event.status==='completed'?'✓ ':''}${escaped(event.title)}${event.type==='deadline' && event.dueDate===dateKey(days[last])?'<span class="deadline-end">종료</span>':''}</button>`);
        start=columns.indexOf(true,last+1);
      }
    }
    const dense=days.some(day=>eventsForDay(day).length+state.checks.length>=4);
    weeks.push('<div class="week '+(dense?'dense':'')+'">'+'<div class="week-top">'+cells.slice(offset,offset+7).join('')+bars.join('')+'</div><div class="week-bottom">'+lines.join('')+'</div></div>');
  }
  $('#calendar-grid').innerHTML = weeks.join('');
}

function formatDateKorean(value) {
  if (!value) return '';
  return new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' }).format(parseDate(value));
}

function eventTiming(event) {
  if (event.type === 'deadline') return `${formatDateKorean(event.startDate || dateKey(new Date(event.createdAt)))} 시작 ~ ${formatDateKorean(event.dueDate)} 마감`;
  if (event.type === 'approximate') return `${formatDateKorean(event.targetDate)} 전후 목표`;
  if (event.type === 'period') return `${formatDateKorean(event.startDate)} – ${formatDateKorean(event.endDate)}`;
  if (event.type === 'recurring') return `${event.recurrence==='daily'?'매일':event.recurrence === 'weekly' ? '매주' : '매월'} 반복 · ${formatDateKorean(event.baseDate)} 시작 · ${event.completedAt?formatDateKorean(dateKey(new Date(event.completedAt)))+' 완료':event.baseDate>dateKey(new Date())?'예정':'진행 중'}`;
  return formatDateKorean(event.baseDate)+' 시작';
}

let nudgeEventId;
function renderDayPanel() {
  const events = eventsForDay(selectedDate).filter(e=>!backlog(e));
  const isToday = dateKey(selectedDate) === dateKey(new Date());
  $('#selected-day-title').textContent = (isToday?'오늘 · ':'')+formatDateKorean(dateKey(selectedDate));
  $('#selected-day-count').textContent = events.length;
  $('#day-events').innerHTML = events.length ? events.map(event => {
    const cat = categoryById(event.category);
    return `<article class="day-event" style="--category-color:${cat.color}">
      <div class="event-meta"><span class="mini-tag">${icon(event)}${escaped(cat.name)}</span><span class="type-tag">${typeLabels[event.type]}</span></div>
      <h4><button class="small-action" data-detail="${event.id}">${escaped(event.title)}</button></h4><p>${escaped(event.description || eventTiming(event))}</p>
      <div class="event-actions">
        ${event.status === 'active' ? `<button class="small-action complete" data-complete="${event.id}" type="button">완료</button>` : '<span class="small-action">완료됨</span>'}
        <button class="small-action" data-delete="${event.id}" type="button">기록 삭제</button>
      </div>
    </article>`;
  }).join('') : '<div class="empty-state"><span>○</span>이날은 여백이 있어요.<br>새 일정을 기록해 보세요.</div>';

  const candidates = state.events.filter(event => backlog(event) && event.status === "active");
  const suggestion = candidates.find(event => event.id === nudgeEventId)
    || candidates[Math.floor(Math.random() * candidates.length)];
  nudgeEventId = suggestion?.id;
  $("#daily-nudge").hidden = !suggestion || !isToday;
  if (suggestion) $("#nudge-text").textContent = "“" + suggestion.title + "” " +
    (suggestion.type === "recurring" ? "확인해 볼까요?" : "조금 진행해 볼까요?");
}

function renderArchive() {
  const completed = filteredEvents().filter(e => e.status === 'completed').sort((a,b) => new Date(b.completedAt) - new Date(a.completedAt));
  const days=new Map();
  for(const event of completed){
    const key=dateKey(new Date(event.completedAt));
    if(!days.has(key))days.set(key,[]);
    days.get(key).push(event);
  }
  $('#archive-list').innerHTML=[...days].map(([day,events])=>{
    const cards=events.map(event=>{
      const color=event.color || categoryById(event.category).color;
      const from=event.startDate || event.baseDate || dateKey(new Date(event.createdAt));
      const until=event.type==='period'?event.endDate:day;
      const period=(from===until?from:from+' ~ '+until)+(event.type==='deadline'?' · 마감 '+event.dueDate:'');
      return '<article class="archive-item" style="--category-color:'+color+'"><div class="archive-check">'+(icon(event)||'✓')+'</div><div><h4><button data-detail="'+event.id+'">'+escaped(event.title)+'</button></h4><p>'+period+'</p><p>'+escaped([event.feedback?.rating,event.feedback?.note].filter(Boolean).join(' · '))+'</p></div></article>';
    }).join('');
    return '<section class="archive-day"><h3><time datetime="'+day+'">'+formatDateKorean(day)+'</time></h3>'+cards+'</section>';
  }).join('') || '<p class="empty-state">아직 완료한 일정이 없습니다.</p>';
}

function render() {
  let migrated=false;
  for(const item of [...state.events,...state.templates]){
    if(item.type==='approximate'){item.type='deadline';item.dueDate=item.targetDate;delete item.targetDate;migrated=true;}
    if(item.type==='someday' && !item.baseDate){item.baseDate=dateKey(new Date(item.createdAt));migrated=true;}
    if(item.type==='deadline' && !item.startDate){item.startDate=[dateKey(new Date(item.createdAt)),item.dueDate].sort()[0];migrated=true;}
    if(item.category==='public'){item.category=allCategories().some(c=>c.id==='personal')?'personal':'';migrated=true;}
  }
  if(migrated)saveState();
  if(state.checks.length){
    for(const item of state.checks)if(!state.events.some(e=>e.id===item.id))state.events.push({...item,type:'recurring',tracked:true,recurrence:'daily',baseDate:item.start || dateKey(new Date()),createdAt:item.start || new Date().toISOString(),status:'active',category:'personal'});
    state.checks=[];saveState();
  }
  renderBoards();
  const reminders = $('#reminders');
  reminders.replaceChildren();
  for (const event of filteredEvents().filter(e => e.type === 'deadline' && e.status === 'active').sort((a,b) => a.dueDate.localeCompare(b.dueDate))) {
    const days=Math.round((parseDate(event.dueDate)-parseDate(dateKey(new Date())))/86400000);
    const left=days<0 ? Math.abs(days)+'일 지났습니다.' : days+'일 남았습니다.';
    const button=listButton(event.title+'의 완료 시간까지 '+left+' ~ '+event.dueDate,event,()=>details(event));
    reminders.append(button);
  }
  renderCategories(); renderSummary(); renderCalendar(); renderDayPanel(); renderArchive();

}

function renderDateFields() {
  const type = $('#event-type').value;
  const today = type==='period' || type==='deadline'?dateKey(selectedDate):dateKey(new Date());
  const fields = {
    deadline: `<label class="field">시작일<input type="date" name="startDate" value="${today}" required></label><label class="field">마감일<input type="date" name="dueDate" value="${today}" required></label>`,
    period: `<label class="field">시작일<input type="date" name="startDate" value="${today}" required></label><label class="field">종료일<input type="date" name="endDate" value="${today}" required></label>`,
    someday: `<label class="field">시작일<input type="date" name="baseDate" value="${today}" required></label>`,
    approximate: `<label class="field full-field">대략적인 목표일<input type="date" name="targetDate" value="${today}" required></label>`,
    recurring: `<label class="field">첫 날짜<input type="date" name="baseDate" value="${today}" required></label><label class="field">반복 종료일 (선택)<input type="date" name="repeatUntil"></label><label class="field">반복 주기<select name="recurrence"><option value="daily">매일</option><option value="weekly">매주</option><option value="monthly">매월</option></select></label>`
  };
  $('#date-fields').innerHTML = fields[type];
  for(const b of $$('#type-tabs button'))b.setAttribute('aria-pressed',b.dataset.type===type);
  $('#is-subscription').closest('label').hidden=type!=='recurring';
  $('#cost-field').hidden=type!=='recurring' || !$('#is-subscription').checked;
  const start=$('#date-fields [name=startDate]'),end=$('#date-fields [name=endDate],#date-fields [name=dueDate]');
  if(start)start.oninput=()=>{if(start.value>end.value)end.value=start.value;end.min=start.value;};
}

function openModal(id) { $(id).hidden = false; document.body.style.overflow = 'hidden'; }
function closeModal(id) { $(id).hidden = true; document.body.style.overflow = ''; }

let editingId=null;
function openEventModal(day = selectedDate) {
  editingId=null;$('#event-modal-title').textContent='새 일정 기록';$('#template').parentElement.hidden=false;
  $('#edit-review').hidden=true;
  document.body.classList.remove('menu-open');
  $('#template').replaceChildren(new Option('직접 작성',''), ...state.templates.map(t=>new Option(t.templateName || t.title,t.id)));
  $('#creation-options').replaceChildren(eventOptions());
  $('#event-form').reset();

  $('#event-type').value = 'deadline';
  renderDateFields();
  const dateInput = $('#date-fields input[type="date"]');
  if (dateInput) dateInput.value = dateKey(day);
  $('#cost-field').hidden = true;
  $('#form-error').textContent = '';
  refreshCategoryPicker();
  openModal('#event-modal');
  setTimeout(() => $('#event-title').focus(), 50);
}

function completeEvent(id) {
  const event = state.events.find(e => e.id === id);
  if (!event) return;
  const input=$('#completion-date');input.disabled=!backlog(event);input.parentElement.hidden=input.disabled;
  input.min=event.baseDate || '';input.max=dateKey(new Date());input.value=input.max;
  if(!input.disabled && input.min>input.max){showToast('시작일 이후에 완료할 수 있습니다.');return;}
  $('#feedback-event-id').value = id;
  $('#feedback-note').value = event.feedback?.note || '';
  openModal('#feedback-modal');
  $('#feedback-title').textContent='일정 완료 기록';
}

function deleteEvent(id) {
  if (!confirm('이 기록을 완전히 삭제할까요? 완료 처리하면 기록 보관함에 남길 수 있습니다.')) return;
  state.events = state.events.filter(e => e.id !== id);
  for(const g of state.groups)if(g.memberOrder)g.memberOrder=g.memberOrder.filter(key=>key!==id);
  saveState(); render(); showToast('일정 기록을 삭제했습니다.');return true;
}

function switchView(view) {
  const archive = view === 'archive';
  $('#calendar-view').hidden = archive;
  $('#archive-view').hidden = !archive;
  $('#month-controls').hidden = archive;

  $$('.nav-item').forEach(item => item.classList.toggle('active', item.dataset.view === view));
  document.body.classList.remove('menu-open');
}

async function saveMonthImage() {
  const grid=$('#calendar-grid').cloneNode(true);grid.classList.add('export-grid');
  grid.removeAttribute('id');
  Object.assign(grid.style,{position:'absolute',left:'-10000px',top:'0',width:'980px',display:'block'});
  document.body.append(grid);
  try {
    const origin=grid.getBoundingClientRect(), monthly=eventsInMonth();
    const agenda=eventsForDay(new Date()).filter(e=>e.status==='active');
    const deadlines=filteredEvents().filter(e=>e.type==='deadline' && e.status==='active').sort((a,b)=>a.dueDate.localeCompare(b.dueDate));
    const today=dateKey(new Date());
    const above=[
      ['오늘 · 진행 중',agenda.map(e=>[e.title,e.color || categoryById(e.category).color])],
      ['주기적으로 확인',boardItems('recurring',selectedDate).map(e=>[boardLabel(e,selectedDate),e.color])],
      ['언젠가는 해야 할 일',boardItems('someday',selectedDate).map(e=>[boardLabel(e,selectedDate),e.color])],
      ['마감 알림',deadlines.map((e,i)=>[$('#reminders').children[i].textContent,e.color || categoryById(e.category).color])]
    ];
    const side=['completed','active'].map((status,i)=>[i?'남은 일정':'완료된 일정',monthly.filter(e=>e.status===status).map(e=>[e.title,e.color || categoryById(e.category).color])]);
    const blockHeight=blocks=>blocks.reduce((h,[,rows])=>h+48+Math.max(1,rows.length)*27,0);
    const top=108+blockHeight(above);
    const canvas=document.createElement('canvas');canvas.width=1400;
    canvas.height=Math.ceil(Math.max(top+origin.height+40,100+blockHeight(side)));
    const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
    function label(str,x,y,size=16,width=940,bold=false){
      ctx.font=(bold?'bold ':'')+size+'px sans-serif';ctx.fillText(str,x,y,width);
    }
    function lists(blocks,x,y,width){
      for(const [heading,rows] of blocks){
        ctx.fillStyle='#111';label(heading,x,y,20,width,true);y+=28;
        for(const [title,color] of rows.length?rows:[['없음','#ddd']]){
          ctx.fillStyle=color || '#777';ctx.fillRect(x,y-14,5,17);
          ctx.fillStyle='#222';label(title,x+15,y,16,width-20);y+=27;
        }
        y+=20;
      }
    }
    ctx.fillStyle='#111';label('your calendar   /   '+$('#month-title').textContent,28,45,30,1200,true);
    lists(above,28,86,975);lists(side,1040,86,330);
    '일월화수목금토'.split('').forEach((v,i)=>label(v,88+i*140,top-10));
    for(const row of grid.children){
      const bounds=row.getBoundingClientRect();ctx.fillStyle='#ddd';ctx.fillRect(28,top+bounds.top-origin.top,980,1);
      for(const el of row.querySelectorAll('button')){
        const b=el.getBoundingClientRect(),x=28+b.left-origin.left,y=top+b.top-origin.top;
        const css=getComputedStyle(el);ctx.save();ctx.beginPath();ctx.rect(x,y,b.width,b.height);ctx.clip();
        ctx.globalAlpha=Number(css.opacity);
        if(el.classList.contains('calendar-day')){
          ctx.fillStyle='#111';label(el.querySelector('.day-number').textContent,x+58,y+22);
          const badge=el.querySelector('.backlog-count');
          if(badge){ctx.fillStyle='#d85500';ctx.fillRect(x+76,y,61,18);ctx.fillStyle='white';label(badge.textContent,x+79,y+13,11,56);}
        }else{
          const e=state.events.find(v=>v.id===el.dataset.detail);
          if(el.classList.contains('repeat-line')){
            ctx.fillStyle=css.getPropertyValue('--line-color');ctx.fillRect(x,y+b.height-2,b.width,2);
          }else{
            const days=[...row.querySelectorAll('.calendar-day')];
            const [first,last]=el.style.gridColumn.split('/').map(Number);
            const gradient=ctx.createLinearGradient(x,0,x+b.width,0);
            days.slice(first-1,last-1).forEach((d,i)=>gradient.addColorStop(i/Math.max(1,last-first-1),barColor(e,parseDate(d.dataset.date))));
            ctx.fillStyle=gradient;ctx.fillRect(x,y,b.width,b.height);
          }
          ctx.fillStyle=css.color;label(e?.title || el.textContent.trim(),x+4,y+b.height-6,13,Math.max(1,b.width-(el.querySelector('.deadline-end')?41:8)));if(el.querySelector('.deadline-end')){ctx.fillStyle='#111';ctx.fillRect(x+b.width-33,y,33,b.height);ctx.fillStyle='white';label('종료',x+b.width-30,y+b.height-6,12,27);}
        }
        ctx.restore();
      }
    }
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error();
    const link=document.createElement('a');link.download='your calendar_'+dateKey(visibleMonth).slice(0,7)+'.png';link.href=URL.createObjectURL(blob);link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    showToast('월간 달력 이미지를 저장했습니다.');
  }catch{showToast('이미지를 만들 수 없습니다. 일정 영역을 줄여 다시 시도해 주세요.');}
  finally{grid.remove();}
}

$('#open-add').addEventListener('click', () => openEventModal());
$('#type-tabs').onclick=e=>{const b=e.target.closest('[data-type]');if(b){$('#event-type').value=b.dataset.type;renderDateFields();}};
$('#new-later').onclick=()=>{openEventModal();$('#event-type').value='someday';renderDateFields();};
$('#event-type').addEventListener('change', renderDateFields);
$('#is-subscription').addEventListener('change', e => $('#cost-field').hidden = !e.target.checked);
$$('.close-modal').forEach(button => button.addEventListener('click', () => closeModal('#event-modal')));
$$('.close-feedback').forEach(button => button.addEventListener('click', () => closeModal('#feedback-modal')));
$$('.close-settings').forEach(button => button.addEventListener('click', () => closeModal('#settings-modal')));
$('#open-settings').addEventListener('click', () => openModal('#settings-modal'));
$('#save-image').addEventListener('click', saveMonthImage);
function toggleSidebar(){
  if(matchMedia('(max-width:760px)').matches) document.body.classList.toggle('menu-open');
  else {document.body.classList.toggle('sidebar-folded');localStorage.setItem('calendar-folded',document.body.classList.contains('sidebar-folded'));}
}
document.body.classList.toggle('sidebar-folded',localStorage.getItem('calendar-folded')==='true');
$('#mobile-menu').onclick=toggleSidebar;


$('#event-form').addEventListener('submit', e => {
  e.preventDefault();
  const form = new FormData(e.currentTarget);
  const type = form.get('type');
  if(type==='deadline' && form.get('dueDate')<form.get('startDate')){ $('#form-error').textContent='마감일은 시작일 이후여야 합니다.';return;}
  if (type === 'period' && form.get('endDate') < form.get('startDate')) { $('#form-error').textContent = '종료일은 시작일보다 빠를 수 없습니다.'; return; }
  if (type === 'recurring' && form.get('repeatUntil') && form.get('repeatUntil') < form.get('baseDate')) { $('#form-error').textContent = '반복 종료일을 첫 날짜 이후로 지정해 주세요.'; return; }
  const event = { id: uid(), title: form.get('title').trim(), category: form.get('category'), type, description: form.get('description').trim(), status: 'active', createdAt: new Date().toISOString(), subscription: type==='recurring' && $('#is-subscription').checked, monthlyCost: type==='recurring' && $('#is-subscription').checked ? Number($('#monthly-cost-input').value || 0) : 0 };
  ['dueDate','startDate','endDate','targetDate','baseDate','recurrence','repeatUntil'].forEach(key => { if (form.get(key)) event[key] = form.get(key); });
  event.tracked=type==='recurring';
  if(!event.title){$('#form-error').textContent='일정 이름을 입력해 주세요.';return;}
  Object.assign(event,readOptions($('#creation-options')));
  const old=state.events.find(v=>v.id===editingId);
  if(old){
    Object.assign(event,{id:old.id,status:old.status,createdAt:old.createdAt});
    if(old.completedAt)event.completedAt=old.completedAt;
    if(old.feedback || old.status==='completed')event.feedback={rating:$('#edit-rating').value,note:$('#edit-note').value};
    state.events[state.events.indexOf(old)]=event;
  }else state.events.push(event);
  saveState();closeModal('#event-modal');render();if(old)details(event);else showToast('새 일정을 기록했습니다.');
});

$('#feedback-form').addEventListener('submit', e => {
  e.preventDefault();
  const event = state.events.find(item => item.id === $('#feedback-event-id').value);
  if(!event)return;
  const completed=new Date();
  if(backlog(event)){
    const key=$('#completion-date').value;
    if(key<event.baseDate || key>dateKey(completed))return;
    const day=parseDate(key);completed.setFullYear(day.getFullYear(),day.getMonth(),day.getDate());
  }
  event.completedAt=completed.toISOString();event.status='completed';
  event.feedback = { rating: new FormData(e.currentTarget).get('rating'), note: $('#feedback-note').value.trim() };
  saveState(); closeModal('#feedback-modal'); render(); showToast(backlog(event)?elapsed(event):'완료 기록을 저장했습니다.');
});

$('#calendar-grid').addEventListener('click', e => {
  const check=e.target.closest('[data-check]');if(check){legacyCheck(state.checks.find(item=>item.id===check.dataset.check));return;}
  const item = e.target.closest('[data-detail]');
  if (item) { details(state.events.find(event => event.id === item.dataset.detail)); return; }
  const button = e.target.closest('.calendar-day[data-date]'); if (!button) return;
  selectedDate = parseDate(button.dataset.date);

  render();
});

$('#day-events').addEventListener('click', e => {
  const item = e.target.closest('[data-detail]');
  if (item) details(state.events.find(event => event.id === item.dataset.detail));
  const complete = e.target.closest('[data-complete]'); const remove = e.target.closest('[data-delete]');
  if (complete) completeEvent(complete.dataset.complete);
  if (remove) deleteEvent(remove.dataset.delete);
});

$('#category-filters').addEventListener('click', e => {
  const toggle=e.target.closest('[data-visible]');
  if(toggle){const id=toggle.dataset.visible;if(toggle.checked)selectedCategories.delete(id);else selectedCategories.add(id);render();return;}
  const button=e.target.closest('[data-category]');if(!button)return;
  const id=button.dataset.category,dialog=document.createElement('dialog');dialog.className='modal';
  const title=document.createElement('h2');title.textContent=categoryById(id).name;dialog.append(title);
  const items=state.events.filter(item=>item.category===id);
  if(!items.length)dialog.append('등록한 일정이 없습니다.');
  for(const item of items)dialog.append(listButton((item.status==='completed'?'✓ ':'')+item.title,item,()=>{dialog.close();details(item);}));
  dialog.append(actionButton('닫기',()=>dialog.close()));dialog.onclose=()=>dialog.remove();document.body.append(dialog);showDialog(dialog);
});

$('#prev-month').addEventListener('click', () => { scrollAnchor=null;visibleMonth=new Date(visibleMonth.getFullYear(),visibleMonth.getMonth()-1,1); selectedDate = new Date(visibleMonth); render(); });
$('#next-month').addEventListener('click', () => { scrollAnchor=null;visibleMonth=new Date(visibleMonth.getFullYear(),visibleMonth.getMonth()+1,1); selectedDate = new Date(visibleMonth); render(); });
$('#go-today').addEventListener('click', () => { scrollAnchor=null;visibleMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1); selectedDate = new Date(); render(); });
$$('.nav-item').forEach(button => button.addEventListener('click', () => switchView(button.dataset.view)));

$('#font-setting').addEventListener('change', e => { state.settings.font = e.target.value; saveState(); applySettings(); });
$('#color-setting').addEventListener('input', e => { state.settings.accent = e.target.value; saveState(); applySettings(); });
$('#add-category').addEventListener('click', () => {
  const name = $('#new-category-name').value.trim(); if (!name) return showToast('분류 이름을 입력해 주세요.');
  state.customCategories.push({ id: `custom-${uid()}`, name, color: $('#new-category-color').value, builtIn: false });
  $('#new-category-name').value = ''; saveState(); render(); showToast('새 일정 영역을 추가했습니다.');
});
$('#custom-category-list').addEventListener('click', e => {
  const button = e.target.closest('[data-id]'); if (!button) return;
  if(!confirm('이 영역을 삭제할까요? 소속 일정은 미분류로 보관됩니다.'))return;
  (state.settings.removedCategories ??= []).push(button.dataset.id);
  for(const item of [...state.events,...state.templates])if(item.category===button.dataset.id)item.category='';
  state.customCategories = state.customCategories.filter(c => c.id !== button.dataset.id); saveState(); render();
});

$$('.modal-backdrop').forEach(backdrop => backdrop.addEventListener('click', e => {
  if (e.target === backdrop) { backdrop.hidden = true; document.body.style.overflow = ''; }
}));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) $$('.modal-backdrop:not([hidden])').forEach(m => closeModal('#'+m.id)); });

function escaped(value) {
  const node = document.createElement('span');
  node.textContent = value;
  return node.innerHTML.replaceAll('"','&quot;');
}
function barColor(event, day) {
  const start = parseDate(event.startDate || dateKey(new Date(event.createdAt)));
  const end = event.type === 'deadline' ? parseDate(event.dueDate) : day;
  const progress = Math.max(0, Math.min(1, (day-start)/Math.max(1,end-start)));
  const strong = event.type === 'period' || event.dueDate === dateKey(day);
  const tint = event.type === 'deadline' ? 15 + Math.round(48 * progress) : 18;
  const strength = strong || event.type!=='deadline' ? 100 : tint;
  const color = event.color || categoryById(event.category).color;
  return `color-mix(in srgb,${color} ${strength}%,white)`;
}
function elapsed(event) {
  const days=Math.round((parseDate(completionDay(event))-parseDate(event.baseDate))/86400000);
  return days===0?'“'+event.title+'”을 시작한 당일에 완료했습니다.':'“'+event.title+'”을 시작일로부터 '+days+'일 만에 완료했습니다.';
}
function editEvent(event){
  openEventModal();editingId=event.id;$('#event-modal-title').textContent='일정 수정';$('#template').parentElement.hidden=true;
  $('#event-title').value=event.title;$('#event-category').value=event.category;
  $('#event-type').value=event.type;renderDateFields();
  for(const field of $('#date-fields').querySelectorAll('[name]'))field.value=event[field.name] || '';
  $('#event-description').value=event.description || '';$('#creation-options').replaceChildren(eventOptions(event));refreshCategoryPicker();
  $('#is-subscription').checked=!!event.subscription;$('#cost-field').hidden=event.type!=='recurring'||!event.subscription;$('#monthly-cost-input').value=event.monthlyCost || 0;
  $('#edit-review').hidden=!(event.feedback || event.status==='completed');$('#edit-note').value=event.feedback?.note || '';$('#edit-rating').value=event.feedback?.rating || '괜찮았어요';
}
function details(event,parent){
  const group=state.groups.find(g=>g.id===event.group);
  if(group && !parent)return groupDetails(group,event.id);
  const dialog=document.createElement('dialog');dialog.className='modal event-detail';
  const title=document.createElement('h2');title.textContent=event.title;title.insertAdjacentHTML('afterbegin',icon(event));dialog.style.setProperty('--group-tint',event.color || categoryById(event.category).color);dialog.append(title);
  const info=document.createElement('dl');dialog.append(info);
  function field(label,value){const key=document.createElement('dt'),text=document.createElement('dd');key.textContent=label;text.textContent=value;info.append(key,text);return text;}
  field('기간',eventTiming(event)+(event.repeatUntil?' ~ '+formatDateKorean(event.repeatUntil):''));
  field('성격',typeLabels[event.type]+' · '+categoryById(event.category).name);
  if(event.description)field('메모',event.description);
  function leave(){dialog.close();if(parent?.open)parent.close();}
  dialog.append(actionButton('수정',()=>{leave();editEvent(event);}),actionButton('삭제',()=>{if(deleteEvent(event.id))leave();}),
    actionButton(event.status==='completed'?'완료 취소':'일정 완료',()=>{
      leave();if(event.status!=='completed')return completeEvent(event.id);
      event.status='active';delete event.completedAt;saveState();render();details(event);
    }),actionButton('템플릿으로 추가',e=>{state.templates.push({...event,id:uid()});saveState();e.currentTarget.disabled=true;showToast('템플릿으로 저장했습니다.');}));
  dialog.onclose=()=>dialog.remove();document.body.append(dialog);showDialog(dialog);
}
$('#archive-list').addEventListener('click', e => {
  const item = e.target.closest('[data-detail]');
  if (item) details(state.events.find(event => event.id === item.dataset.detail));
});
function actionButton(label, handler) {
  const button=document.createElement('button');
  button.type='button'; button.textContent=label; button.onclick=handler;
  return button;
}
function eventOptions(event={}) {
  const box=document.createElement('div');
  box.className='options';
  box.innerHTML='<label>그룹<select name="group"></select></label><label>막대 색<input type="color" name="color" list="palette"></label><label>글자 색<input type="color" name="ink"></label>';
  const picker=document.createElement('details');picker.className='icon-picker';
  const summary=document.createElement('summary');picker.append(summary);
  const input=document.createElement('input');input.type='hidden';input.name='iconKey';input.value=event.iconKey || '';picker.append(input);
  const names=iconNames;
  const show=()=>{summary.innerHTML=icon({iconKey:input.value})+' 아이콘 선택';};show();
  for(const [key,name] of Object.entries(names)){const btn=actionButton(key?'':'∅',()=>{input.value=key;show();picker.open=false;});btn.title=name;btn.setAttribute('aria-label',name);btn.insertAdjacentHTML('afterbegin',icon({iconKey:key}));picker.append(btn);}
  box.append(picker);
  const group=box.querySelector('select');
  group.add(new Option('그룹 없음',''));
  state.groups.forEach(g=>group.add(new Option(g.name,g.id)));
  group.value=event.group || '';
  box.querySelector('[name=color]').replaceWith(paletteSelect('color',event.color || categoryById(event.category || 'official').color));
  box.querySelector('[name=ink]').replaceWith(paletteSelect('ink',event.ink || '#111111'));
  return box;
}
function readOptions(box) {
  const fields=Object.fromEntries([...box.querySelectorAll('[name]:not([type=radio])')].map(input=>[input.name,input.value]));
  return fields;
}
function groupDetails(group,expandedId) {
  document.body.classList.remove('menu-open');
  const dialog=document.createElement('dialog');
  dialog.className='modal detail-dialog';
  dialog.innerHTML='<h2></h2><div class="members"></div>';
  dialog.querySelector('h2').textContent=group.name;
  const members=state.events.filter(e=>e.group===group.id);
  const list=dialog.querySelector('.members');
  if (!members.length) list.textContent='아직 그룹에 등록한 일정이 없습니다.';
  const color=paletteSelect('groupColor',group.color || '#666666');
  dialog.classList.add('group-dialog');
  const tint=()=>dialog.style.setProperty('--group-tint',color.querySelector('input').value);tint();
  const label=document.createElement('label');label.textContent='그룹 색상';label.append(color);label.className='group-color-setting';
  color.oninput=()=>{group.color=color.querySelector("input").value;tint();saveState();renderBoards();};
  const order=group.memberOrder || [];
  const rank=id=>order.includes(id)?order.indexOf(id):Infinity;
  members.sort((a,b)=>rank(a.id)-rank(b.id));
  let dragged=null;
  for(const event of members){
    const row=document.createElement('details'),heading=document.createElement('summary');
    heading.innerHTML=icon(event)+escaped((event.status==='completed'?'✓ ':'')+event.title);
    row.dataset.member=event.id;
    const brief=document.createElement('small');brief.textContent=categoryById(event.category).name+' · '+eventTiming(event)+(event.description?' · '+event.description:'');
    heading.append(brief);heading.draggable=true;
    heading.ondragstart=e=>{dragged=row;e.dataTransfer.setData('text/plain',event.id);};
    heading.ondragend=()=>{dragged=null;};
    heading.ondragover=e=>{if(dragged)e.preventDefault();};
    heading.ondrop=e=>{e.preventDefault();if(!dragged || dragged===row)return;
      const after=e.clientY>heading.getBoundingClientRect().top+heading.offsetHeight/2;
      row[after?'after':'before'](dragged);group.memberOrder=[...list.children].map(r=>r.dataset.member);saveState();dragged=null;};
    paintRow(heading,event);row.append(heading);list.append(row);
    heading.onclick=e=>{e.preventDefault();details(event,dialog);};
  }
  if(group.name.trim()==='콘서트'){
    dialog.classList.add('concert');
    const frame=document.createElement('div');frame.className='concert-frame';frame.setAttribute('aria-hidden','true');
    const speaker='<rect x="9" y="5" width="22" height="32" rx="2"/><g fill="none" stroke="#000" opacity=".32"><circle cx="20" cy="25" r="7"/><circle cx="20" cy="12" r="3"/></g>';
    const singer='<circle cx="20" cy="8" r="4"/><path d="M16 13h8l5 5 6-4 2 3-9 7-6-5 1 6 5 12h-5l-5-10-4 10H9l6-14-1-6-5 5-3-3z"/><path d="m32 13 6-4 1 2-6 4z"/>';
    const crowd='<circle cx="11" cy="20" r="4"/><circle cx="29" cy="17" r="4"/><path d="m1 13 3-2 6 12h4l6-10 3 2-7 14v9H7v-9zM20 8l3-1 5 14h4l5-13 3 1-5 19v10h-9V27z"/>';
    frame.innerHTML=[speaker,singer,crowd,speaker].map(shape=>'<svg viewBox="0 0 40 40" fill="currentColor">'+shape+'</svg>').join('');
    dialog.prepend(frame);
  }
  dialog.append(actionButton('이 그룹에 새 일정',()=>{dialog.close();openEventModal();$('#creation-options select').value=group.id;}),actionButton('닫기',()=>dialog.close()));
  const font=document.createElement('select');font.setAttribute('aria-label','이 그룹의 글꼴');
  for(const [value,name] of [['inherit','기본 글꼴'],['serif','명조'],['sans-serif','고딕'],['monospace','고정폭']])font.add(new Option(name,value));
  font.value=gFont();function gFont(){return group.font || state.settings.groupFont || 'inherit';}
  dialog.style.fontFamily=gFont();font.onchange=()=>{group.font=font.value;dialog.style.fontFamily=font.value;saveState();renderBoards();};
  dialog.append(actionButton('그룹 수정',()=>{
    dialog.close();editGroup(group);
  }),font,label);
  dialog.onclose=()=>dialog.remove();document.body.append(dialog);showDialog(dialog);
  const selected=members.find(item=>item.id===expandedId);if(selected)details(selected,dialog);
}
function editGroup(group){
  const dialog=document.createElement('dialog');dialog.className='modal';
  dialog.innerHTML='<h2>그룹 수정</h2><label class="field">그룹 이름<input maxlength="60"></label><h3>소속 일정</h3><div class="edit-members"></div>';
  const name=dialog.querySelector('input');name.value=group.name;
  const color=paletteSelect('color',group.color || '#666666');
  const style=document.createElement('label');style.className='field';style.append('그룹 색상',color);
  const font=document.createElement('select');font.setAttribute('aria-label','그룹 글꼴');
  for(const [key,text] of [['inherit','기본 글꼴'],['serif','명조'],['sans-serif','고딕'],['monospace','고정폭']])font.add(new Option(text,key));
  font.value=group.font || 'inherit';name.parentElement.after(style,font);
  for(const event of state.events.filter(e=>e.group===group.id)){
    const row=document.createElement('div');row.textContent=event.title;
    row.append(actionButton('일정 삭제',()=>{if(deleteEvent(event.id))row.remove();}));dialog.querySelector('.edit-members').append(row);
  }
  dialog.append(actionButton('변경 저장',()=>{if(!name.value.trim())return;group.name=name.value.trim();group.font=font.value;group.color=color.querySelector('input').value;saveState();render();dialog.close();groupDetails(group);}),
    actionButton('그룹 삭제',()=>{if(!confirm('그룹을 삭제할까요? 소속 일정은 그대로 남습니다.'))return;
      for(const item of [...state.events,...state.templates])if(item.group===group.id)item.group='';
      state.groups=state.groups.filter(g=>g.id!==group.id);saveState();render();dialog.close();
    }));
  dialog.onclose=()=>dialog.remove();document.body.append(dialog);showDialog(dialog);
}
function renderBoards() {
  const today=dateKey(new Date());
  $('#groups').replaceChildren(...state.groups.map(g=>{
    const card=document.createElement('section');card.className='group-card';card.style.fontFamily=g.font || state.settings.groupFont || 'inherit';
    card.append(listButton(g.name,g,()=>groupDetails(g)));
    const rank=e=>{const i=(g.memberOrder || []).indexOf(e.id);return i<0?Infinity:i;};
    for(const e of state.events.filter(e=>e.group===g.id).sort((a,b)=>rank(a)-rank(b)))card.append(actionButton((e.status==='completed'?'✓ ':'')+e.title,()=>groupDetails(g,e.id)));
    return card;
  }));
  for(const [type,target] of [['someday','#later-list'],['recurring','#checks']]){
    $(target).replaceChildren(...boardItems(type,selectedDate).map(e=>{
      const button=listButton(boardLabel(e,selectedDate),e,()=>details(e));
      button.classList.toggle('board-done',completionDay(e)===dateKey(selectedDate));return button;
    }));
  }
}
$('#new-check').onclick=()=>{openEventModal();$('#event-type').value='recurring';renderDateFields();};
$('#new-group').onclick=()=>{
  const dialog=document.createElement('dialog');dialog.className='modal';
  dialog.innerHTML='<form><h2>새 그룹</h2><label class="field">이름<input name="name" required maxlength="60"></label><label class="field">색상<input type="color" name="color" value="#536c91"></label><div class="modal-actions"><button type="button">취소</button><button class="primary-button">그룹 만들기</button></div></form>';
  dialog.querySelector('[type=button]').onclick=()=>dialog.close();
  dialog.querySelector('[name=color]').replaceWith(paletteSelect('color','#536c91'));
  dialog.querySelector('form').onsubmit=e=>{e.preventDefault();const fields=new FormData(e.target),name=fields.get('name').trim();if(!name)return;
    state.groups.push({id:uid(),name,color:fields.get('color')});saveState();renderBoards();dialog.close();};
  dialog.onclose=()=>dialog.remove();document.body.append(dialog);showDialog(dialog);
};
$('#template').onchange=e=>{
  const t=state.templates.find(item=>item.id===e.target.value);
  if(!t){openEventModal();return;}
  
  $('#event-title').value=t.title;$('#event-type').value=t.type;
  $('#event-category').value=t.category;$('#event-description').value=t.description;
  renderDateFields();
  const anchor=t.startDate || t.baseDate || t.targetDate || t.dueDate;
  for(const input of $$('#date-fields input[type=date]')){
    const old=t[input.name];
    if(old && anchor){const day=new Date(selectedDate);day.setDate(day.getDate()+Math.round((parseDate(old)-parseDate(anchor))/86400000));input.value=dateKey(day);}
  }
  if(t.recurrence) $('#date-fields select').value=t.recurrence;
  $('#is-subscription').checked=!!t.subscription;$('#cost-field').hidden=t.type!=='recurring'||!t.subscription;
  $('#monthly-cost-input').value=t.monthlyCost || 0;
  $('#creation-options').replaceChildren(eventOptions(t));
  refreshCategoryPicker();
};
function paletteSelect(name,value){
  const box=document.createElement('span');box.className='swatches';
  const input=document.createElement('input');input.type='hidden';input.name=name;input.defaultValue=value;box.append(input);
  const expanded=[];
  for(let hue=0;hue<360;hue+=30)for(const [sat,light] of [[.85,.32],[.92,.55],[.55,.78],[.35,.9]]){
    const k=n=>(n+hue/30)%12,channel=n=>Math.round(255*(light-sat*Math.min(light,1-light)*Math.max(-1,Math.min(k(n)-3,9-k(n),1)))).toString(16).padStart(2,'0');
    expanded.push('#'+channel(0)+channel(8)+channel(4));
  }
  for(const hex of new Set([value,...expanded,...[...$('#palette').options].map(o=>o.value),'#ffffff','#111111'])){
    const button=actionButton('',()=>{input.value=hex;syncSwatches(box);input.dispatchEvent(new Event('input',{bubbles:true}));});
    button.style.backgroundColor=hex;button.dataset.hex=hex;button.setAttribute('aria-label',hex+' 선택');button.title=hex;box.append(button);
  }
  syncSwatches(box);
  if(name==='ink' || name==='color'){
    const picker=document.createElement('details');picker.className='palette-picker';
    const summary=document.createElement('summary');summary.textContent='색상 변경';summary.style.borderLeftColor=value;
    box.addEventListener('input',()=>{summary.style.borderLeftColor=input.value;picker.open=false;});
    picker.append(summary,box);return picker;
  }
  return box;
}
function syncSwatches(box){for(const b of box.querySelectorAll('button'))b.setAttribute('aria-pressed',b.dataset.hex===box.querySelector('input').value);}
function showDialog(dialog){
  for(const b of dialog.querySelectorAll('button'))if(['닫기','취소'].includes(b.textContent))b.remove();
  const x=actionButton('×',()=>dialog.close());x.className='window-x';x.setAttribute('aria-label','닫기');dialog.prepend(x);
  dialog.addEventListener('click',e=>{if(e.target!==dialog)return;const r=dialog.getBoundingClientRect();if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom)dialog.close();});
  dialog.showModal();
}
function legacyCheck(item){
  const dialog=document.createElement('dialog');dialog.className='modal compact-modal';
  dialog.innerHTML='<h2></h2><p>주기적으로 확인</p><label class="field">메모<textarea rows="3"></textarea></label>';
  dialog.querySelector('h2').textContent=item.title;
  const note=dialog.querySelector('textarea');note.value=item.description || '';
  note.oninput=()=>{item.description=note.value;saveState();};
  dialog.append(actionButton('닫기',()=>dialog.close()));dialog.onclose=()=>dialog.remove();document.body.append(dialog);showDialog(dialog);
}


$('#templates-library').onclick=()=>{
  const dialog=document.createElement('dialog');dialog.className='modal';
  dialog.innerHTML='<h2>저장한 템플릿</h2><section></section>';
  const list=dialog.querySelector('section');
  function draw(){
    list.replaceChildren();if(!state.templates.length)list.textContent='저장한 템플릿이 없습니다.';
    for(const t of state.templates){
      const row=document.createElement('details');row.innerHTML='<summary></summary><p></p><label class="field">템플릿 이름<input maxlength="60"></label>';
      row.querySelector('summary').textContent=t.templateName || t.title;
      row.querySelector('p').textContent=[t.title,categoryById(t.category).name,eventTiming(t),t.description,t.tracked?'주기적 확인':'',state.groups.find(g=>g.id===t.group)?.name].filter(Boolean).join(' · ');
      const input=row.querySelector('input');input.value=t.templateName || t.title;
      row.append(actionButton('이름 저장',()=>{if(input.value.trim()){t.templateName=input.value.trim();saveState();row.querySelector('summary').textContent=t.templateName;}}),
        actionButton('삭제',()=>{if(confirm('이 템플릿을 삭제할까요?')){state.templates=state.templates.filter(v=>v.id!==t.id);saveState();draw();}}));
      list.append(row);
    }
  }
  draw();dialog.append(actionButton('닫기',()=>dialog.close()));dialog.onclose=()=>dialog.remove();document.body.append(dialog);showDialog(dialog);
};

$('#quick-add').onclick=()=>openEventModal();
const hobbies={music:'음악',game:'게임',film:'영화 및 애니',other:'기타'};
function uidGroup(box){return box.dataset.radioId ||= uid();}
const iconNames={'':'없음',official:'사람',public:'컴퓨터',music:'음표',game:'게임기',film:'필름',other:'톱니바퀴',book:'책',football:'축구공',weight:'아령',won:'원',camera:'사진기'};
function icon(event){
  const shapes={
    book:'<path fill="black" d="M2 4q4-2 7 1v12q-3-3-7-2zm16 0q-4-2-7 1v12q3-3 7-2z"/>',
    football:'<circle cx="10" cy="10" r="8"/><path fill="black" d="m10 6 4 3-2 4H8L6 9z"/><path d="m10 6 1-4m3 7 4 1m-6 3 2 4m-6-4-3 3m1-7-4-1"/>',
    weight:'<path d="M2 8v4m3-7v10m10-10v10m3-7v4M5 10h10" stroke-width="3"/>',
    won:'<path d="m2 4 4 12 4-10 4 10 4-12M2 9h16M2 12h16"/>',
    camera:'<path fill="black" d="M2 6h4l2-3h5l2 3h3v11H2z"/><circle cx="10" cy="11" r="3.5" stroke="#ddd"/>',
    official:'<circle cx="10" cy="6" r="3"/><path d="M3 17q0-8 7-8t7 8Z"/>',
    public:'<rect x="2" y="3" width="16" height="11" rx="1"/><path d="M10 14v3m-4 0h8"/>',
    music:'<path d="M8 14V5l8-2v9M8 8l8-2"/><ellipse cx="5.5" cy="15" rx="2.5" ry="2"/><ellipse cx="13.5" cy="13" rx="2.5" ry="2"/>',
    game:'<path d="M6 6h8q3 0 4 8t-5-1H7q-6 7-5 1t4-8Z"/><path d="M6 8v4m-2-2h4m5-1h1m1 2h1"/>',
    film:'<rect x="2" y="3" width="16" height="14" rx="1"/><path d="M6 3v14m8-14v14M2 7h4m-4 6h4m8-6h4m-4 6h4"/>',
    other:'<path d="m8 2 4 0 .5 2 2 .9 2-.6 2 3-1.5 1.6v2.2l1.5 1.6-2 3-2-.6-2 .9-.5 2H8l-.5-2-2-.9-2 .6-2-3L3 11V9L1.5 7.3l2-3 2 .6 2-.9Z"/><circle cx="10" cy="10" r="3"/>'
  };
  const key=event.iconKey;
  if(!Object.hasOwn(shapes,key))return '';
  return '<svg class="kind-icon" role="img" aria-label="'+iconNames[key]+'" viewBox="0 0 20 20" fill="none" stroke="black" stroke-width="1.6">'+shapes[key]+'</svg>';
}
function paintRow(el,item){el.classList.add('color-row');el.style.setProperty('--row-color',item.color || (item.category?categoryById(item.category).color:'#666666'));}
function listButton(title,item,action){const el=actionButton(title,action);paintRow(el,item);el.insertAdjacentHTML('afterbegin',icon(item));return el;}
const calendarViewport=$('#calendar-grid');
let lastStep=-Infinity,wheelSum=0,previousWheel=0;
function shiftWeek(direction){
  scrollAnchor=plusDays(scrollAnchor || visibleMonth,direction*7);
  const startOfWeek=plusDays(scrollAnchor,-scrollAnchor.getDay());
  const monthStart=new Date(startOfWeek.getFullYear(),startOfWeek.getMonth()+1,1);
  visibleMonth=monthStart<=plusDays(startOfWeek,6)?monthStart:startOfWeek;
  render();

  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
    for(const row of calendarViewport.children)row.animate([{transform:'translateY('+direction*Math.min(110,Math.max(52,row.offsetHeight))+'px)',opacity:.35},{transform:'translateY(0)',opacity:1}],{duration:420,easing:'cubic-bezier(.2,.72,.22,1)'});
  }
}
calendarViewport.addEventListener('wheel',e=>{
  if(e.ctrlKey || !e.deltaY)return;
  if ((e.deltaY>0 && calendarViewport.getBoundingClientRect().bottom>innerHeight+1) ||
      (e.deltaY<0 && calendarViewport.getBoundingClientRect().top<0)) return;
  e.preventDefault();const now=performance.now(),delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?calendarViewport.clientHeight:1);
  if(now-lastStep<260)return;
  if(now-previousWheel>180 || Math.sign(delta)!==Math.sign(wheelSum))wheelSum=0;
  previousWheel=now;wheelSum+=delta;
  if(Math.abs(wheelSum)>=25){shiftWeek(Math.sign(wheelSum));wheelSum=0;lastStep=now;}
},{passive:false});
calendarViewport.onkeydown=e=>{if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();shiftWeek(e.key==='ArrowDown'?1:-1);}};
function refreshCategoryPicker(){
  const category=$('#event-category').value;

  $('#chosen-icon').replaceChildren();
}
$('#creation-options').addEventListener('change',refreshCategoryPicker);
$('#event-category').addEventListener('change',refreshCategoryPicker);
for(const id of ['color-setting','new-category-color']){
  const old=$('#'+id),box=paletteSelect(id,old.value),input=box.querySelector('input');old.replaceWith(box);input.id=id;
  if(id==='color-setting')input.oninput=()=>{state.settings.accent=input.value;saveState();applySettings();};
}
applySettings(); renderDateFields(); render();
