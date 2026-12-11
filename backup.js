function readCalendarBackup(text) {
  let file;
  try { file = JSON.parse(text.trim()); }
  catch { throw Error('JSON을 읽을 수 없습니다. 백업 파일이 잘리거나 손상되었는지 확인해 주세요.'); }

  function requireValue(condition, message) {
    if (!condition) throw Error(message);
  }
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const validId = value => typeof value === 'string' && /^[\w-]+$/.test(value);
  const validDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && dateKey(parseDate(value)) === value;
  requireValue(object(file), '캘린더 백업 파일을 선택해 주세요.');
  if ('formatVersion' in file) requireValue(file.formatVersion === 1, '지원하지 않는 백업 버전입니다.');
  const data = 'formatVersion' in file ? file.calendar : file;
  requireValue(object(data) && Array.isArray(data.events), '일정 목록이 없는 파일입니다.');
  data.settings ??= {font:'sans', accent:'#d65c3a'};
  requireValue(object(data.settings) && (!data.settings.removedCategories || Array.isArray(data.settings.removedCategories)), '설정 정보가 올바르지 않습니다.');
  for (const key of ['events','templates','groups','customCategories','checks']) {
    data[key] ??= [];
    requireValue(Array.isArray(data[key]), '목록 형식이 올바르지 않습니다.');
    const ids = new Set();
    for (const item of data[key]) {
      requireValue(object(item) && validId(item.id) && !ids.has(item.id), '항목 ID가 없거나 잘못되었거나 중복되었습니다.');
      ids.add(item.id);
      const name = ['groups','customCategories'].includes(key) ? item.name : item.title;
      requireValue(typeof name === 'string' && name.trim(), '이름이 없는 항목이 있습니다.');
      for (const color of [item.color,item.ink]) {
        requireValue(!color || /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(color), '색상 정보가 올바르지 않습니다.');
      }
      requireValue(!item.memberOrder || Array.isArray(item.memberOrder), '그룹 순서가 올바르지 않습니다.');
      for (const field of ['start','startDate','endDate','baseDate','dueDate','targetDate','repeatUntil']) {
        requireValue(!item[field] || validDay(item[field]), name+'의 날짜가 올바르지 않습니다.');
      }
      if (key !== 'events' && key !== 'templates') continue;
      requireValue(Object.hasOwn(typeLabels,item.type) && ['active','completed'].includes(item.status), name+'의 일정 유형 또는 상태가 올바르지 않습니다.');
      requireValue(Number.isFinite(Date.parse(item.createdAt)), name+'의 생성 날짜가 올바르지 않습니다.');
      if (item.status === 'completed' || item.completedAt) requireValue(Number.isFinite(Date.parse(item.completedAt)), name+'의 완료 날짜가 올바르지 않습니다.');
      const required = {period:['startDate','endDate'],deadline:['dueDate'],recurring:['baseDate'],approximate:['targetDate'],someday:[]};
      requireValue(required[item.type].every(field => validDay(item[field])), name+'에 필수 날짜가 없습니다.');
      requireValue(!(item.endDate < item.startDate || item.dueDate < item.startDate || item.repeatUntil && item.repeatUntil < item.baseDate), name+'의 기간이 올바르지 않습니다.');
    }
  }
  return data;
}

$('#backup-calendar').onclick = () => {
  const payload = JSON.stringify({formatVersion:1, calendar:state}, null, 2);
  const url = URL.createObjectURL(new Blob([payload], {type:'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'your-calendar-'+dateKey(new Date())+'.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
};

$('#restore-calendar').onclick = () => $('#backup-file').click();
$('#backup-file').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const panel = $('.app-shell');
  panel.inert = true;
  try {
    const replacement = readCalendarBackup(await file.text());
    const target = window.restoreAccountCalendar ? '로그인한 Google 계정' : '이 브라우저의 게스트 달력';
    if (!confirm(file.name+' · 일정 '+replacement.events.length+'개\n'+target+'의 기존 일정, 그룹, 템플릿과 설정을 이 백업으로 덮어쓸까요?')) return;
    if (window.restoreAccountCalendar) await window.restoreAccountCalendar(replacement);
    else localStorage.setItem(STORAGE_KEY,JSON.stringify(replacement));
    state = replacement;
    selectedCategories.clear();
    applySettings();
    render();
    showToast('백업을 복원했습니다.');
  } catch (error) {
    alert('복원 오류 · '+error.message);
  } finally {
    panel.inert = false;
  }
};
