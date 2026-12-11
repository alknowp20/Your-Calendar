const calendarLists = ['events','groups','templates','checks','customCategories'];
function mergeGuestCalendar(remote, guest) {
  const merged = {...guest, ...remote};
  for (const key of calendarLists) {
    const rows = [...(guest[key] || []), ...(remote?.[key] || [])];
    merged[key] = [...new Map(rows.map(row => [row.id,row])).values()];
  }
  return merged;
}

(async function setupAccount() {
  const action = $('#account-action');
  const status = $('#account-status');
  const report = message => { status.textContent = message; };
  if (!window.calendarFirebaseConfig || location.protocol === 'file:') {
    action.onclick = () => report(!window.calendarFirebaseConfig
      ? '게스트 모드 · Google 연결에 Firebase 프로젝트 설정이 필요합니다.'
      : 'Google 로그인은 등록된 HTTPS 주소 또는 localhost에서 열어 주세요.');
    return;
  }
  const panel = $('.app-shell');
  panel.inert = true;
  try {
    const root = 'https://www.gstatic.com/firebasejs/10.14.1/';
    const [core, identity, db] = await Promise.all(['firebase-app.js','firebase-auth.js','firebase-firestore.js'].map(file => import(root+file)));
    const app = core.initializeApp(window.calendarFirebaseConfig);
    const auth = identity.getAuth(app);
    const store = db.getFirestore(app);
    await identity.setPersistence(auth,identity.browserSessionPersistence);
    await auth.authStateReady();
    let timer, writing = false;
    async function enter(user) {
      panel.inert = true;
      try {
        const ref = db.doc(store,'calendars',user.uid);
        const key = STORAGE_KEY+':pending:'+user.uid;
        const saved = JSON.parse(localStorage.getItem(key) || 'null');
        const guestText = localStorage.getItem(STORAGE_KEY);
        const guest = guestText ? JSON.parse(guestText) : {...starterState(),events:[]};
        const result = await db.runTransaction(store, async tx => {
          const snapshot = await tx.get(ref);
          const existing = snapshot.data();
          if(saved && saved.version !== (existing?.version || 0)) throw Error('다른 기기에서 변경되었습니다. 이 기기의 미전송 기록은 보존됩니다.');
          const data = mergeGuestCalendar(saved?.data || existing?.data,guest);
          const version = (existing?.version || 0)+1;
          tx.set(ref,{data,version});
          return {data,version};
        });
        let version = result.version;
        state = result.data;
        localStorage.removeItem(key);
        if(guestText && localStorage.getItem(STORAGE_KEY)===guestText)
          localStorage.setItem(STORAGE_KEY,JSON.stringify({...starterState(),events:[]}));
        async function flush() {
          if(writing) return;
          const raw = localStorage.getItem(key);
          if(!raw) return;
          writing = true;
          try {
            const pending = JSON.parse(raw);
            await db.runTransaction(store,async tx=>{
              const current = (await tx.get(ref)).data();
              if(current?.version!==version) throw Error('다른 기기와 변경 충돌 · 이 기기에 보관됨');
              tx.set(ref,{data:pending.data,version:version+1});
            });
            version++;
            if(raw===localStorage.getItem(key)) localStorage.removeItem(key);
            else {localStorage.setItem(key,JSON.stringify({version,data:state}));timer=setTimeout(flush,200);}
            report(user.email+' · '+(localStorage.getItem(key)?'저장 중':'계정에 저장됨'));
          } catch(error){report('계정 저장 보류 · '+error.message);}
          finally {writing=false;}
        }
        window.saveAccountCalendar = data=>{
          localStorage.setItem(key,JSON.stringify({data,version}));
          report(user.email+' · 저장 중');clearTimeout(timer);timer=setTimeout(flush,350);
        };
        window.addEventListener('online',flush);
        window.restoreAccountCalendar = async data => {
          if(writing) throw Error('계정에 저장 중입니다. 잠시 후 다시 시도해 주세요.');
          clearTimeout(timer);
          writing=true;
          try {
            await db.runTransaction(store,async tx=>{
              const current=(await tx.get(ref)).data();
              if(current?.version!==version) throw Error('다른 기기에서 변경되었습니다. 다시 로그인한 뒤 복원해 주세요.');
              tx.set(ref,{data,version:version+1});
            });
            version++;
            localStorage.removeItem(key);
            report(user.email+' · 계정에 저장됨');
          } finally {
            writing=false;
            if(localStorage.getItem(key)) timer=setTimeout(flush,350);
          }
        };
        selectedCategories.clear();applySettings();render();
        report(user.email+' · 계정에 저장됨');
        action.textContent='로그아웃';
        action.onclick=async()=>{
          if(writing){report('저장 중입니다. 잠시 후 다시 눌러 주세요.');return;}
          clearTimeout(timer); panel.inert=true;
          try {await identity.signOut(auth);location.reload();}
          catch(error){panel.inert=false;report(error.message);}
        };
      } finally {panel.inert=false;}
    }
    action.onclick=async()=>{
      action.disabled=true;
      try {
        const user=auth.currentUser || (await identity.signInWithPopup(auth,new identity.GoogleAuthProvider())).user;
        await enter(user);
      } catch(error){report('계정 연결 실패 · '+error.message);}
      finally {action.disabled=false;}
    };
    if(auth.currentUser) await enter(auth.currentUser);
  } catch(error){report('계정 연결 실패 · '+error.message);}
  finally {panel.inert=false;}
})();
