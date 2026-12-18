'use strict';
if (window.top !== window.self) {
  document.documentElement.textContent='Vui lòng mở LMS trực tiếp trong một tab trình duyệt.';
  throw new Error('Không cho phép nhúng ứng dụng trong iframe.');
}
const allowedPages_ = Object.freeze({
  ADMIN:['dashboard','form','student','rank','week','classSchedule','score','export','admin'],
  SCORER:['dashboard','form','student','rank','week'],
  VIEWER:['dashboard','student','rank','week'],
  GUEST:['dashboard','student','rank','week']
});
const transport_ = (() => {
  let auth=null, generation=0, timer=null;
  function clear() {
    auth=null; generation++; clearTimeout(timer);
    window.currentUserRole=null; window.currentUsername=null; window.currentRankData=null;
    if (typeof clearPasswordDialog_==='function') clearPasswordDialog_();
    document.getElementById('accountPasswordButton').hidden=true;
    document.getElementById('app').replaceChildren();
    document.getElementById('violationList').replaceChildren();
    document.getElementById('auditList').replaceChildren();
    document.getElementById('auditSection').hidden=true;
    document.getElementById('btnDeleteViolation').hidden=true;
    document.getElementById('guestNotice').hidden=true;
    document.getElementById('violationTitle').textContent='Danh sách lỗi';
    if (typeof currentViolationIds!=='undefined') currentViolationIds=[];
    document.getElementById('violationModal').style.display='none';
    document.getElementById('appShell').hidden=true;
    document.getElementById('loginModal').style.display='flex';
    document.querySelector('.sidebar').classList.remove('show');
    document.querySelector('.menu-toggle').setAttribute('aria-expanded','false');
    document.getElementById('sidebarBackdrop').hidden=true;
    document.querySelectorAll('.menu-item').forEach(el=>el.hidden=true);
    document.getElementById('loginPassword').value='';
    document.getElementById('loginError').textContent='';
    document.getElementById('loginError').hidden=true;
    document.getElementById('toast').textContent='';
    document.getElementById('toast').style.display='none';
    document.getElementById('loginUsername').focus({preventScroll:true});
  }
  function endpoint() {
    const url=window.LMS_CONFIG?.apiUrl || '';
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url)) {
      throw new Error('Cần cấu hình URL triển khai Apps Script trong config.js.');
    }
    if (location.protocol!=='https:' && !['localhost','127.0.0.1'].includes(location.hostname)) {
      throw new Error('Vui lòng mở LMS qua HTTPS.');
    }
    return url;
  }
  async function send(payload) {
    const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),90000);
    try {
      const response=await fetch(endpoint(),{method:'POST',mode:'cors',credentials:'omit',
        redirect:'follow',cache:'no-store',referrerPolicy:'no-referrer',signal:controller.signal,
        headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify(payload)});
      if (!response.ok) throw new Error('Máy chủ tạm thời chưa phản hồi. Hãy kiểm tra dữ liệu trước khi thử lại.');
      const body=await response.json();
      if (!body || typeof body.success!=='boolean') throw new Error('Phản hồi máy chủ không hợp lệ.');
      return body;
    } catch (error) {
      if (error.name==='AbortError') throw new Error('Đã quá thời gian chờ. Thao tác có thể đã được lưu; hãy kiểm tra dữ liệu trước khi gửi lại.');
      throw error;
    } finally { clearTimeout(timeout); }
  }
  async function call(method,args) {
    const current=generation;
    const entering=method==='login'||method==='guest';
    if (!entering && (!auth || auth.expiresAt<=Date.now())) { clear(); throw new Error('Vui lòng đăng nhập lại.'); }
    const payload={method,args,requestId:crypto.randomUUID()};
    if (auth && !entering) Object.assign(payload,{token:auth.token,csrf:auth.csrf});
    const body=await send(payload);
    if (current!==generation) throw new Error('Phiên đăng nhập đã thay đổi.');
    if (!body.success) {
      if (body.code==='UNAUTHENTICATED') clear();
      const error=new Error(body.error || 'Không thể hoàn tất thao tác.');
      error.code=body.code;
      throw error;
    }
    if (entering) {
      const result=body.result;
      if (!result?.token || !result.csrf || !allowedPages_[result.role] || result.expiresAt<=Date.now()) throw new Error('Thông tin phiên không hợp lệ.');
      auth={token:result.token,csrf:result.csrf,expiresAt:result.expiresAt};
      generation++; clearTimeout(timer);
      timer=setTimeout(()=>{clear();showToast('Phiên đã hết hạn. Vui lòng đăng nhập lại.','info');},Math.max(0,auth.expiresAt-Date.now()));
      // Keep bearer and CSRF tokens in this closure; UI receives only identity and expiry.
      return {success:true,role:result.role,username:result.username,expiresAt:result.expiresAt};
    }
    return body.result;
  }
  async function logout() {
    const previous=auth; clear();
    if (previous) {
      try { const response=await send({method:'logout',args:[],token:previous.token,csrf:previous.csrf});
        if (!response.success) throw new Error('logout');
      } catch (error) { showToast('Đã xóa phiên trên trình duyệt. Máy chủ chưa xác nhận đăng xuất; phiên cũ tự hết hạn sau tối đa 30 phút.','info'); }
    }
  }
  return Object.freeze({call,logout,clear});
})();
async function logoutLms() { await transport_.logout(); }
function downloadExcel_(result) {
  const mime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (!result || result.mimeType!==mime || typeof result.base64!=='string' ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(result.base64) ||
      typeof result.fileName!=='string' || !/^[^\\/\x00-\x1f]{1,180}\.xlsx$/.test(result.fileName)) {
    throw new Error('File xuất không hợp lệ.');
  }
  const bytes=Uint8Array.from(atob(result.base64),ch=>ch.charCodeAt(0));
  const url=URL.createObjectURL(new Blob([bytes],{type:mime}));
  const link=document.createElement('a');link.href=url;link.download=result.fileName;
  document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function clearLegacyCache_() {
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith('lms_')) window.localStorage.removeItem(key);
    }
  } catch (error) { /* Storage may be disabled by the browser. */ }
}
document.addEventListener('DOMContentLoaded',()=>{clearLegacyCache_();transport_.clear();});


let currentPage = 'dashboard';
let currentBaseScore = 0;
let autoFillActualScore = true;

function showLoading(status){ document.getElementById('loading').style.display = status ? 'flex' : 'none'; }
function showToast(message,type='success'){
  const el=document.getElementById('toast');
  el.className=type; el.textContent=message; el.style.display='block';
  clearTimeout(showToast._t); showToast._t=setTimeout(()=>{el.style.display='none';},3500);
}
function escapeHtml(v){ return String(v ?? '').replace(/[&<>"']/g, m=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m])); }
function fmtNum(v){ const n=Number(v||0); return Number.isInteger(n) ? String(n) : n.toFixed(2); }
function emptyRows(colspan,text='Không có dữ liệu'){ return `<tr><td colspan="${colspan}" class="center empty">${text}</td></tr>`; }
function todayStr(){ const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function setHtml(id, html){ const el = document.getElementById(id); if (el) el.innerHTML = html; return el; }
function setText(id, text){ const el = document.getElementById(id); if (el) el.textContent = text; return el; }
function setVal(id, val){ const el = document.getElementById(id); if (el) el.value = val; return el; }
function gs(method,...args) { return transport_.call(method,args); }
async function safeTask(task){ 
  try{ 
    showLoading(true); 
    await task(); 
  }catch(err){ 
    console.error(err); 
    const msg = String(err && err.message ? err.message : err);
    if (msg.includes("Cannot set properties of null") || msg.includes("Cannot read properties of null") || msg.includes("null is not an object")) {
      console.warn('[safeTask] DOM element unmounted during navigation, safe ignore.');
      return;
    }
    showToast(msg || 'Có lỗi xảy ra','error'); 
  }finally{ 
    showLoading(false); 
  } 
}

function setSidebarOpen(open) {
  const visible=!!open && !!window.currentUserRole && window.innerWidth<=960;
  document.querySelector('.sidebar').classList.toggle('show',visible);
  document.querySelector('.menu-toggle').setAttribute('aria-expanded',String(visible));
  document.getElementById('sidebarBackdrop').hidden=!visible;
}
function toggleSidebar() { setSidebarOpen(!document.querySelector('.sidebar').classList.contains('show')); }
window.addEventListener('resize',()=>{if(window.innerWidth>960)setSidebarOpen(false);});
document.addEventListener('keydown',event=>{if(event.key==='Escape')setSidebarOpen(false);});

async function openPage(page, el){
  setSidebarOpen(false);
  if (!window.currentUserRole) return;
  if (!allowedPages_[window.currentUserRole]?.includes(page)) return showToast('Bạn không có quyền mở trang này','error');
  currentPage = page;
  document.querySelectorAll('.menu-item').forEach(x=>x.classList.remove('active'));
  if(el) el.classList.add('active');
  if(!el){ const target=document.querySelector(`.menu-item[data-page="${page}"]`); if(target) target.classList.add('active'); }
  if(page==='dashboard') return renderDashboardPage();
  if(page==='form') return renderFormPage();
  if(page==='student') return renderStudentPage();
  if(page==='rank') return renderRankPage();
  if(page==='week') return renderWeekPage();
  if(page==='export') return renderExportPage();
  if(page==='admin') return renderAdminPage();
  if(page==='classSchedule') return renderClassSchedulePage();
  if(page==='score') return renderScorePage();
}

async function renderDashboardPage(){
  document.getElementById('app').innerHTML = `
    <div class="card">
      <div class="card-title">🏠 Dashboard tuần</div>
      <div class="grid-2">
        <div>
          <label>Tuần thi đua</label>
          <select id="dashboardWeek" data-event-change="h14"></select>
        </div>
      </div>
      <div class="stats">
        <div class="stat"><div class="label">Tổng lỗi</div><div class="value" id="dashTongLoi">0</div></div>
        <div class="stat"><div class="label">Tổng điểm trừ</div><div class="value" id="dashTongDiem">0</div></div>
        <div class="stat"><div class="label">Học sinh vi phạm</div><div class="value" id="dashSoHS">0</div></div>
        <div class="stat"><div class="label">Lớp vi phạm</div><div class="value" id="dashSoLop">0</div></div>
      </div>
    </div>
    <div class="grid-2">
      <div class="card">
        <div class="sub-title">📌 Thống kê nhóm lỗi</div>
        <div class="table-wrap"><table><thead><tr><th>Nhóm lỗi</th><th>Số lượng</th></tr></thead><tbody id="dashNhomLoi"></tbody></table></div>
      </div>
      <div class="card">
        <div class="sub-title">🏆 Top lớp tuần</div>
        <div class="table-wrap"><table><thead><tr><th>Hạng</th><th>Lớp</th><th>Tổng lỗi</th><th>Kết quả thi đua tự động</th></tr></thead><tbody id="dashTopLop"></tbody></table></div>
      </div>
    </div>`;
  await safeTask(async()=>{
    const weeks = await gs('getDanhSachTuan');
    document.getElementById('dashboardWeek').innerHTML = weeks.map(x=>`<option value="${escapeHtml(x.value)}" ${x.current?'selected':''}>${escapeHtml(x.label)}</option>`).join('');
    await loadDashboardData();
  });
}

async function loadDashboardData(){
  const tuanEl = document.getElementById('dashboardWeek');
  if (!tuanEl) return;
  const tuan = tuanEl.value;
  await safeTask(async()=>{
    let dash,thongKe;
    try {
      const data=await gs('getDashboardDataV123',tuan);dash=data.dash;thongKe=data.thongKe;
    } catch(error) {
      dash=await gs('getDashboardTuan',tuan);thongKe=await gs('getThongKeNhomLoi',tuan);
    }
    const elTongLoi = document.getElementById('dashTongLoi');
    if (elTongLoi) {
      elTongLoi.textContent = fmtNum(dash.TONG_LOI);
      document.getElementById('dashTongDiem').textContent = fmtNum(dash.TONG_DIEM_TRU);
      document.getElementById('dashSoHS').textContent = fmtNum(dash.SO_HOC_SINH);
      document.getElementById('dashSoLop').textContent = fmtNum(dash.SO_LOP);
      const nhomRows = Object.keys(thongKe).length ? Object.keys(thongKe).map(k=>`<tr><td>${escapeHtml(k)}</td><td class="center">${fmtNum(thongKe[k])}</td></tr>`).join('') : emptyRows(2);
      document.getElementById('dashNhomLoi').innerHTML = nhomRows;
      const top = dash.TOP_LOP || [];
      document.getElementById('dashTopLop').innerHTML = top.length ? top.map(x=>`<tr><td class="center">${fmtNum(x.XEP_HANG)}</td><td class="center bold">${escapeHtml(x.LOP)}</td><td class="center">${fmtNum(x.TONG_LOI)}</td><td class="right">${fmtNum(x.DIEM_THI_DUA)}</td></tr>`).join('') : emptyRows(4);
    }
  });
}

// Keep dependencies and pending reads local to the mounted form.
const formStates_ = new WeakMap();
const optionPrompts_ = {khoi:'khối',lop:'lớp',hocSinh:'học sinh',nhomLoi:'nhóm lỗi',maLoi:'lỗi vi phạm'};
function resetOptions_(select, prompt) {
  const state=formStates_.get(select);
  state.revision++;
  state.reload=null;
  state.retry.hidden=true;
  state.message.textContent='';
  select.replaceChildren(new Option(prompt || '-- Chọn '+optionPrompts_[select.id]+' --',''));
  select.disabled=true;
  select.removeAttribute('aria-busy');
}
function configureEntry_(form) {
  // Apps Script serializes requests with a script lock. Avoid competing for it
  // when opening the form; a failed read must not block later reads.
  let pending=Promise.resolve();
  const queue=task=>{pending=pending.then(task,task);return pending;};
  for(const select of form.querySelectorAll('select')){
    const message=document.createElement('div'),retry=document.createElement('button');
    message.className='note';message.setAttribute('role','status');
    retry.className='btn-secondary';retry.type='button';retry.textContent='Thử lại';
    retry.setAttribute('aria-label','Tải lại danh sách '+optionPrompts_[select.id]);
    select.after(message,retry);
    formStates_.set(select,{message,retry,revision:0,queue});
    retry.addEventListener('click',()=>formStates_.get(select).reload?.());
    resetOptions_(select);
  }
}
function loadOptions_(select, fetchList, makeOption=x=>new Option(x,x)) {
  const state=formStates_.get(select),label=optionPrompts_[select.id];
  resetOptions_(select,'Đang tải '+label+'…');
  select.setAttribute('aria-busy','true');
  const rev=state.revision,active=()=>select.isConnected && state.revision===rev;
  return state.queue(async()=>{
    if(!active())return;
    try {
      let list;
      try { list=await fetchList(); }
      catch(error) {
        if(!active() || (error.code!=='BUSY' && !(error instanceof TypeError)))throw error;
        await new Promise(resolve=>setTimeout(resolve,800));
        if(!active())return;
        list=await fetchList();
      }
      if(!active())return;
      if(!Array.isArray(list) || !list.length)throw new Error('Không có '+label+' phù hợp trong danh mục.');
      select.replaceChildren(new Option('-- Chọn '+label+' --',''),...list.map(makeOption));
      select.disabled=false;
    } catch(error) {
      if(!active())return;
      select.replaceChildren(new Option('Chưa tải được '+label,''));
      state.message.textContent=error instanceof TypeError?'Kết nối bị gián đoạn. Vui lòng thử lại.':error.message;
      state.retry.hidden=false;
      state.reload=()=>loadOptions_(select,fetchList,makeOption);
    } finally {
      if(active())select.removeAttribute('aria-busy');
    }
  });
}
async function loadEntryGrades_(select) {
  // Use the complete catalog for the school's standard class codes. Keep
  // class identifiers as strings: 10A01 and 10A1 are separate classes.
  let classes;
  try { classes=await gs('getLop'); }
  catch(error) {
    if(!select.isConnected || ['UNAUTHENTICATED','FORBIDDEN','RATE_LIMIT'].includes(error.code))throw error;
  }
  if(!select.isConnected)return [];
  const state=formStates_.get(select);
  if(Array.isArray(classes) && classes.length && classes.every(name=>/^(10|11|12)[A-Za-z]+[0-9]+$/.test(name))){
    const byGrade=new Map();
    for(const name of new Set(classes)){
      const grade=name.slice(0,2);
      if(!byGrade.has(grade))byGrade.set(grade,[]);
      byGrade.get(grade).push(name);
    }
    for(const list of byGrade.values())list.sort((a,b)=>a.localeCompare(b,'vi',{numeric:true})||a.localeCompare(b,'vi'));
    state.byGrade=byGrade;
    return [...byGrade.keys()].sort();
  }
  // Nonstandard class names need the explicit KHOI field from Sheets.
  state.byGrade=null;
  return gs('getKhoi');
}
async function renderFormPage(){
  document.getElementById('app').innerHTML = `
    <div class="card" id="violationEntry">
      <div class="card-title">📝 Nhập vi phạm</div>
      <div class="grid-2">
        <div><label>Ngày vi phạm</label><input type="date" id="ngayVP"></div>
        <div><label for="khoi">Khối</label><select id="khoi" data-event-change="h15"></select></div>
        <div><label for="lop">Lớp</label><select id="lop" data-event-change="h16"></select></div>
        <div><label for="hocSinh">Học sinh</label><select id="hocSinh"></select></div>
        <div><label for="nhomLoi">Nhóm lỗi</label><select id="nhomLoi" data-event-change="h17"></select></div>
        <div><label for="maLoi">Lỗi vi phạm</label><select id="maLoi" data-event-change="h18"></select></div>
        <div><label>Điểm trừ chuẩn</label><input id="diemGoc" readonly></div>
        <div><label>Số lần / mức độ</label><input id="soLan" type="number" min="1" step="1" value="1" data-event-input="h19"></div>
        <div><label>Điểm trừ thực tế</label><input id="diemTru" type="number" step="0.01" data-event-input="h20"></div>
        <div><label>Gợi ý tính điểm</label><div class="muted-box">Điểm gợi ý theo danh mục và số lần. Người nhập liệu có thể điều chỉnh điểm thực tế theo quy định của trường.</div></div>
      </div>
      <div style="margin-top:14px"><label>Ghi chú</label><textarea id="ghiChu"></textarea></div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn-primary" data-event-click="h21">💾 Lưu vi phạm</button>
        <button class="btn-secondary" data-event-click="h22">↺ Đặt lại</button>
      </div>
    </div>`;
  const form=document.getElementById('violationEntry');
  configureEntry_(form);
  currentBaseScore=0;autoFillActualScore=true;
  document.getElementById('ngayVP').value=todayStr();
  const grades=form.querySelector('#khoi'),groups=form.querySelector('#nhomLoi');
  const gradeRead=loadOptions_(grades,()=>loadEntryGrades_(grades));
  const groupRead=loadOptions_(groups,()=>gs('getNhomLoi'));
  await Promise.allSettled([gradeRead,groupRead]);
}
function resetFormViPham(){
  if(currentPage!=='form'||!document.getElementById('ngayVP'))return;
  autoFillActualScore=true;currentBaseScore=0;
  document.getElementById('ngayVP').value=todayStr();
  for(const id of ['khoi','nhomLoi','diemGoc','diemTru','ghiChu'])document.getElementById(id).value='';
  for(const id of ['lop','hocSinh','maLoi'])resetOptions_(document.getElementById(id));
  document.getElementById('soLan').value='1';
}
async function changeKhoi(){
  const grades=document.getElementById('khoi'),grade=grades.value;
  const classes=document.getElementById('lop');
  resetOptions_(document.getElementById('hocSinh'));
  if(!grade)return resetOptions_(classes);
  const catalog=formStates_.get(grades).byGrade;
  if(catalog?.has(grade)){
    resetOptions_(classes);
    for(const name of catalog.get(grade))classes.add(new Option(name,name));
    classes.disabled=false;
    return;
  }
  return loadOptions_(classes,()=>gs('getLopTheoKhoi',grade));
}
async function changeLop(){
  const name=document.getElementById('lop').value,students=document.getElementById('hocSinh');
  if(!name)return resetOptions_(students);
  return loadOptions_(students,()=>gs('getHocSinhTheoLop',name),row=>new Option(row.HO_TEN,row.ID_HS));
}
async function changeNhomLoi(){
  const group=document.getElementById('nhomLoi').value,rules=document.getElementById('maLoi');
  currentBaseScore=0;
  document.getElementById('diemGoc').value='';
  document.getElementById('diemTru').value='';
  if(!group)return resetOptions_(rules);
  return loadOptions_(rules,()=>gs('getLoiTheoNhom',group),row=>{
    const option=new Option(row.tenLoi,row.maLoi);
    option.dataset.diem=String(row.diemTru ?? row.diem ?? 0);
    return option;
  });
}
function changeLoi(){
  const rule=document.getElementById('maLoi').selectedOptions[0];
  currentBaseScore=Number(rule?.dataset.diem || 0);
  document.getElementById('diemGoc').value=rule?.value?fmtNum(currentBaseScore):'';
  document.getElementById('diemTru').value='';
  autoFillActualScore=true;
  if(rule?.value)recalcActualScore();
}
function recalcActualScore(){
  const soLan = Math.max(1, Number(document.getElementById('soLan').value || 1));
  const autoValue = currentBaseScore * soLan;
  if(autoFillActualScore || !document.getElementById('diemTru').value){
    document.getElementById('diemTru').value = autoValue ? String(autoValue) : '';
  }
}
let violationSaving_=false;
async function saveFormViPham(){
  if(violationSaving_)return showToast('Đang lưu vi phạm, vui lòng chờ.','info');
  if(!['ADMIN','SCORER'].includes(window.currentUserRole))return showToast('Bạn không có quyền nhập vi phạm.','error');
  for(const id of Object.keys(optionPrompts_)){
    const select=document.getElementById(id);
    if(!select || select.disabled || !select.value)return showToast('Vui lòng chọn '+optionPrompts_[id]+' trước khi lưu.','error');
  }
  violationSaving_=true;
  const saveButton=document.querySelector('[data-event-click=h21]');
  if(saveButton){saveButton.disabled=true;saveButton.textContent='Đang lưu…';}
  try {
  const hs = document.getElementById('hocSinh');
  const payload = {
    ngay: document.getElementById('ngayVP').value,
    idHs: hs.value,
    hoTen: hs.selectedIndex >= 0 ? hs.options[hs.selectedIndex].text : '',
    khoi: document.getElementById('khoi').value,
    lop: document.getElementById('lop').value,
    maLoi: document.getElementById('maLoi').value,
    soLan: document.getElementById('soLan').value,
    diemTruGv: document.getElementById('diemTru').value,
    ghiChu: document.getElementById('ghiChu').value
  };
  await safeTask(async()=>{
    const res = await gs('saveViPham', payload);
    showToast(res.message || 'Đã lưu vi phạm');
    resetFormViPham();
  });
  } finally {
    violationSaving_=false;
    if(saveButton){saveButton.disabled=false;saveButton.textContent='💾 Lưu vi phạm';}
  }
}

async function renderStudentPage(){
  document.getElementById('app').innerHTML = `
    <div class="card">
      <div class="section-head"><div class="card-title" style="margin:0">👨‍🎓 Tổng hợp học sinh</div><div style="min-width:320px"><label>Tuần</label><select id="studentWeek" data-event-change="h23"></select></div></div>
      <div class="table-wrap"><table><thead><tr><th>Khối</th><th>Lớp</th><th>Học sinh</th><th>Chuyên cần</th><th>Trang phục</th><th>Giao thông</th><th>CSVC</th><th>SHTT</th><th>VP khác</th><th>Tổng lỗi</th><th>Tổng điểm trừ</th><th>Thao tác</th></tr></thead><tbody id="studentTable"></tbody></table></div>
    </div>`;
  await safeTask(async()=>{
    const weeks = await gs('getDanhSachTuan');
    document.getElementById('studentWeek').innerHTML = weeks.map(x=>`<option value="${escapeHtml(x.value)}" ${x.current?'selected':''}>${escapeHtml(x.label)}</option>`).join('');
    await loadStudentData();
  });
}
async function loadStudentData(){
  const weekEl = document.getElementById('studentWeek');
  if (!weekEl) return;
  const tuan = weekEl.value;
  await safeTask(async()=>{
    const data = await gs('getTongHopHocSinh', tuan);
    const tableEl = document.getElementById('studentTable');
    if (tableEl) {
      tableEl.innerHTML = data.length ? data.map(x=>`<tr><td class="center">${escapeHtml(x.KHOI)}</td><td class="center bold">${escapeHtml(x.LOP)}</td><td>${escapeHtml(x.HO_TEN)}</td><td class="center">${fmtNum(x.CHUYEN_CAN)}</td><td class="center">${fmtNum(x.TRANG_PHUC)}</td><td class="center">${fmtNum(x.GIAO_THONG)}</td><td class="center">${fmtNum(x.CSVC)}</td><td class="center">${fmtNum(x.SINH_HOAT_TAP_THE)}</td><td class="center">${fmtNum(x.VI_PHAM_KHAC)}</td><td class="center">${fmtNum(x.TONG_LOI)}</td><td class="right">${fmtNum(x.TONG_DIEM_TRU)}</td><td class="center"><button class="btn-secondary" data-action="student" data-id="${escapeHtml(x.ID_HS)}" data-name="${escapeHtml(x.HO_TEN)}">Xem lỗi</button></td></tr>`).join('') : emptyRows(12);
    }
  });
}

async function renderRankPage(){
  document.getElementById('app').innerHTML = `
    <div class="card">
      <div class="section-head" style="flex-direction:column; align-items:flex-start; gap:12px;">
        <div class="card-title" style="margin:0">🏫 Xếp hạng lớp</div>
        <div style="display:flex; gap:12px; flex-wrap:wrap; width:100%; align-items:flex-end;">
          <div style="flex:1; min-width:150px;"><label>Tuần</label><select id="rankWeek" data-event-change="h24"></select></div>
          <div style="flex:1; min-width:150px;"><label>Ca học</label><select id="rankCa" data-event-change="h24"><option value="">Tất cả các ca</option><option value="SANG">Ca Sáng</option><option value="CHIEU">Ca Chiều</option></select></div>
          <div ${window.currentUserRole==='ADMIN'?'':'hidden'}><button class="btn-primary" style="padding:8px 16px; min-height:38px; display:flex; align-items:center; gap:6px;" data-event-click="h25">📥 Xuất Excel bảng này</button></div>
        </div>
      </div>
      <div class="table-wrap"><table><thead><tr><th>Hạng</th><th>Khối</th><th>Lớp</th><th>Số HS vi phạm</th><th>Tổng lỗi</th><th>Tổng điểm trừ</th><th>Điểm nề nếp</th><th>SHTT</th><th>ĐHT</th><th>Kết quả thi đua</th></tr></thead><tbody id="rankTable"></tbody></table></div>
    </div>`;
  await safeTask(async()=>{
    const weeks = await gs('getDanhSachTuan');
    const rankWeekEl = document.getElementById('rankWeek');
    if (rankWeekEl) {
      rankWeekEl.innerHTML = weeks.map(x=>`<option value="${escapeHtml(x.value)}" ${x.current?'selected':''}>${escapeHtml(x.label)}</option>`).join('');
      await loadRankData();
    }
  });
}

async function exportCurrentRankExcel() {
  if(window.currentUserRole!=='ADMIN')return showToast('Chỉ quản trị viên được xuất file.','error');
  const tuan = document.getElementById('rankWeek').value;
  const ca = document.getElementById('rankCa').value;
  await safeTask(async () => {
    const result = await gs('exportXepHangLopExcel', tuan, ca);
    const byteChars = atob(result.base64);
    const byteNums = new Uint8Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) {
      byteNums[i] = byteChars.charCodeAt(i);
    }
    const blob = new Blob([byteNums], { type: result.mimeType });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = result.fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(link.href);
    showToast('Đã tải file Excel xếp hạng thành công');
  });
}

async function loadRankData(){
  const tuan = document.getElementById('rankWeek').value;
  const ca = document.getElementById('rankCa').value;
  
  await safeTask(async()=>{
    let data = await gs('getXepHangLopAPI', tuan);
    
    if (ca) {
      const lopsCa = await gs('getLopTheoCa', ca);
      data = data.filter(x => lopsCa.includes(x.LOP));
    }
    
    data = data.sort((a,b) => {
      if (b.DIEM_THI_DUA !== a.DIEM_THI_DUA) return b.DIEM_THI_DUA - a.DIEM_THI_DUA;
      return a.TONG_LOI - b.TONG_LOI;
    }).map((x,i) => ({...x, XEP_HANG: i+1}));

    const rankTbl = document.getElementById('rankTable');
    if (rankTbl) rankTbl.innerHTML = data.length ? data.map(x=>`<tr><td class="center bold">${fmtNum(x.XEP_HANG)}</td><td class="center">${escapeHtml(x.KHOI)}</td><td class="center bold">${escapeHtml(x.LOP)}</td><td class="center">${fmtNum(x.SO_HOC_SINH_VI_PHAM)}</td><td class="center">${fmtNum(x.TONG_LOI)}</td><td class="center">${fmtNum(x.TONG_DIEM_TRU)}</td><td class="center">${fmtNum(x.NN)}</td><td class="center">${fmtNum(x.SHTT)}</td><td class="center">${fmtNum(x.DHT)}</td><td class="center bold">${fmtNum(x.DIEM_THI_DUA)}</td></tr>`).join('') : emptyRows(10);
  });
}

async function renderWeekPage(){
  document.getElementById('app').innerHTML = `
    <div class="card">
      <div class="section-head"><div class="card-title" style="margin:0">📊 Báo cáo tuần</div><div style="min-width:320px"><label>Tuần</label><select id="reportWeek" data-event-change="h26"></select></div></div>
      <div class="table-wrap"><table><thead><tr><th>Ngày</th><th>Khối</th><th>Lớp</th><th>Học sinh</th><th>Nhóm lỗi</th><th>Lỗi</th><th>Số lần</th><th>Điểm trừ</th><th>Ghi chú</th></tr></thead><tbody id="reportTable"></tbody></table></div>
    </div>`;
  await safeTask(async()=>{
    const weeks = await gs('getDanhSachTuan');
    document.getElementById('reportWeek').innerHTML = weeks.map(x=>`<option value="${escapeHtml(x.value)}" ${x.current?'selected':''}>${escapeHtml(x.label)}</option>`).join('');
    await loadWeekReportData();
  });
}
async function loadWeekReportData(){
  const tuan = document.getElementById('reportWeek').value;
  await safeTask(async()=>{
    const data = await gs('getDanhSachViPhamTheoTuan', tuan);
    document.getElementById('reportTable').innerHTML = data.length ? data.map(x=>`<tr><td class="center">${escapeHtml(x.NGAY_VP)}</td><td class="center">${escapeHtml(x.KHOI)}</td><td class="center bold">${escapeHtml(x.LOP)}</td><td>${escapeHtml(x.HO_TEN)}</td><td class="center">${escapeHtml(x.NHOM_LOI)}</td><td>${escapeHtml(x.TEN_LOI || x.tenLoi || '')}</td><td class="center">${fmtNum(x.SO_LAN || 1)}</td><td class="right">${fmtNum(x.DIEM_TRU || x.diemTru || 0)}</td><td>${escapeHtml(x.GHI_CHU || '')}</td></tr>`).join('') : emptyRows(9);
  });
}

async function renderExportPage(){
  document.getElementById('app').innerHTML = `
    <div class="card">
      <div class="card-title">📥 Xuất Báo Cáo Excel</div>
      <div class="grid-2"><div><label>Chọn tuần</label><select id="exportWeek"></select></div></div>
      <div class="note" style="margin-top:12px; line-height: 1.6;">
        <b>Báo cáo tổng hợp tuần</b> sẽ bao gồm <b>5 sheet riêng biệt</b>:
        <br>1️⃣ <code>01_DANH_SACH_VI_PHAM</code>: Chi tiết tất cả học sinh & lỗi vi phạm trong tuần
        <br>2️⃣ <code>02_TONG_LOI_TUAN</code>: Thống kê tổng số lỗi vi phạm theo từng học sinh
        <br>3️⃣ <code>03_XEP_HANG_TOAN_TRUONG</code>: Bảng xếp hạng nề nếp & thi đua toàn trường (10 cột chuẩn)
        <br>4️⃣ <code>04_XEP_HANG_CA_SANG</code>: Bảng xếp hạng thi đua phân loại riêng Ca Sáng
        <br>5️⃣ <code>05_XEP_HANG_CA_CHIEU</code>: Bảng xếp hạng thi đua phân loại riêng Ca Chiều
      </div>
      <div class="btn-row" style="margin-top:16px; display:flex; gap:12px; flex-wrap:wrap;">
        <button id="btnExportFull" class="btn-primary" data-event-click="h27">📊 Tải Báo cáo tổng hợp tuần (5 Sheet)</button>
        <button id="btnExportRankOnly" class="btn-secondary" style="background:#059669; color:#fff;" data-event-click="h28">🏆 Tải riêng Sheet Xếp Hạng Lớp (.xlsx)</button>
      </div>
      <div id="exportResult" style="margin-top:16px"></div>
    </div>`;
  await safeTask(async()=>{
    const weeks = await gs('getDanhSachTuan');
    const exportWeekEl = document.getElementById('exportWeek');
    if (exportWeekEl) {
      exportWeekEl.innerHTML = weeks.map(x=>`<option value="${escapeHtml(x.value)}" ${x.current?'selected':''}>${escapeHtml(x.label)}</option>`).join('');
    }
  });
}

let _isExporting = false;

async function exportExcelTuan(){
  if (_isExporting) {
    showToast('Đang tạo file Excel, vui lòng đợi trong giây lát...', 'warning');
    return;
  }
  const tuanEl = document.getElementById('exportWeek');
  if (!tuanEl) return;
  const tuan = tuanEl.value;
  const btn = document.getElementById('btnExportFull');
  const origText = btn ? btn.innerHTML : '';
  
  _isExporting = true;
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '⏳ Đang tạo file 5 sheet (khoảng 10-15s)...';
  }

  try {
    await safeTask(async()=>{
      const result = await gs('exportBaoCaoTuan', tuan);
      
      downloadExcel_(result);
      
      const exportResultEl = document.getElementById('exportResult');
      if (exportResultEl) {
        exportResultEl.innerHTML = `<div class="muted-box"><b>✅ Xuất thành công!</b> File <b>${escapeHtml(result.fileName)}</b> đã được tải về máy của bạn.</div>`;
      }
      showToast('Đã tải file Excel tổng hợp 5 sheet thành công');
    });
  } finally {
    _isExporting = false;
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origText;
    }
  }
}

async function exportExcelOnlyRank(){
  if (_isExporting) {
    showToast('Đang tạo file Excel, vui lòng đợi trong giây lát...', 'warning');
    return;
  }
  const tuanEl = document.getElementById('exportWeek');
  if (!tuanEl) return;
  const tuan = tuanEl.value;
  const btn = document.getElementById('btnExportRankOnly');
  const origText = btn ? btn.innerHTML : '';

  _isExporting = true;
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '⏳ Đang tạo file xếp hạng...';
  }

  try {
    await safeTask(async()=>{
      const result = await gs('exportXepHangLopExcel', tuan, '');
      
      downloadExcel_(result);
      
      const exportResultEl = document.getElementById('exportResult');
      if (exportResultEl) {
        exportResultEl.innerHTML = `<div class="muted-box"><b>✅ Xuất thành công!</b> File bảng xếp hạng lớp <b>${escapeHtml(result.fileName)}</b> đã được tải về máy của bạn.</div>`;
      }
      showToast('Đã tải file Excel xếp hạng lớp thành công');
    });
  } finally {
    _isExporting = false;
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origText;
    }
  }
}

async function renderAdminPage(){
  document.getElementById('app').innerHTML = `
    <div class="card">
      <div class="card-title">⚙️ Quản trị danh mục</div>
      <div class="admin-grid">
          <div class="card" style="margin:0">
            <div class="sub-title">🔑 Quản lý Tài khoản</div>
            <label for="adminUser">Tài khoản</label><input id="adminUser" autocomplete="off" maxlength="64">
            <label for="adminPass" style="margin-top:10px">Mật khẩu</label><input id="adminPass" type="password" autocomplete="new-password" minlength="15" maxlength="72">
            <p class="note">Mật khẩu ít nhất 15 ký tự. Để đổi mật khẩu tài khoản đã có, chọn nút bên cạnh tài khoản trong danh sách.</p>
            <label style="margin-top:10px">Quyền</label>
            <select id="adminRole">
              <option value="SCORER">Giám thị / Cờ đỏ (Chỉ nhập vi phạm)</option>
              <option value="ADMIN">Admin (Toàn quyền)</option>
            </select>
            <div class="btn-row" style="margin-top:14px">
              <button id="adminCreateAccount" class="btn-primary" data-event-click="h29">Tạo tài khoản</button>
            </div>
            <div style="margin-top:20px;max-height:200px;overflow-y:auto;">
              <table style="font-size:13px;"><tbody id="adminAccountsTable"></tbody></table>
            </div>
          </div>

        <div class="card" style="margin:0">
          <div class="sub-title">➕ Thêm lớp mới</div>
          <label>Khối</label><input id="adminKhoiLop" placeholder="Ví dụ: 10">
          <label style="margin-top:10px">Tên lớp</label><input id="adminTenLop" placeholder="Ví dụ: 10A12">
          <div class="btn-row" style="margin-top:14px"><button class="btn-primary" data-event-click="h30">Lưu lớp</button></div>
        </div>
        <div class="card" style="margin:0">
          <div class="sub-title">➕ Thêm học sinh mới</div>
          <label>Mã học sinh</label><input id="adminMaHS" placeholder="Có thể để trống">
          <label style="margin-top:10px">Khối</label><input id="adminKhoiHS" placeholder="Ví dụ: 10">
          <label style="margin-top:10px">Lớp</label><input id="adminLopHS" placeholder="Ví dụ: 10A12">
          <label style="margin-top:10px">Họ tên</label><input id="adminHoTenHS">
          <label style="margin-top:10px">Ngày sinh</label><input id="adminNgaySinhHS" placeholder="dd/MM/yyyy hoặc để trống">
          <label style="margin-top:10px">Giới tính</label><select id="adminGioiTinhHS"><option value="">-- Chọn --</option><option>Nam</option><option>Nữ</option></select>
          <div class="btn-row" style="margin-top:14px"><button class="btn-primary" data-event-click="h31">Lưu học sinh</button></div>
        </div>
        <div class="card" style="margin:0">
          <div class="sub-title">➕ Thêm lỗi vi phạm mới</div>
          <label>Mã lỗi</label><input id="adminMaLoi">
          <label style="margin-top:10px">Nhóm lỗi</label><input id="adminNhomLoi" placeholder="Ví dụ: GIAO_THONG">
          <label style="margin-top:10px">Tên lỗi</label><input id="adminTenLoi">
          <label style="margin-top:10px">Điểm trừ chuẩn</label><input id="adminDiemTru" type="number" step="0.01">
          <label style="margin-top:10px">Đơn vị</label><input id="adminDonVi" value="Lần">
          <label style="margin-top:10px">Mô tả</label><textarea id="adminMoTa"></textarea>
          <div class="btn-row" style="margin-top:14px"><button class="btn-primary" data-event-click="h32">Lưu lỗi</button></div>
        </div>
      </div>
      <div class="note">Sau khi thêm mới, dữ liệu sẽ tự xuất hiện ở các menu chọn tương ứng.</div>
    </div>`;
  await safeTask(loadAdminAccounts);
}
async function saveAdminClass(){
  const payload = { KHOI: document.getElementById('adminKhoiLop').value, TEN_LOP: document.getElementById('adminTenLop').value };
  await safeTask(async()=>{ const res = await gs('themLop', payload); showToast(res.message || 'Đã thêm lớp'); document.getElementById('adminKhoiLop').value=''; document.getElementById('adminTenLop').value=''; });
}
async function saveAdminStudent(){
  const payload = { MA_HS: document.getElementById('adminMaHS').value, KHOI: document.getElementById('adminKhoiHS').value, LOP: document.getElementById('adminLopHS').value, HO_TEN: document.getElementById('adminHoTenHS').value, NGAY_SINH: document.getElementById('adminNgaySinhHS').value, GIOI_TINH: document.getElementById('adminGioiTinhHS').value };
  await safeTask(async()=>{ const res = await gs('themHocSinh', payload); showToast(res.message || 'Đã thêm học sinh'); ['adminMaHS','adminKhoiHS','adminLopHS','adminHoTenHS','adminNgaySinhHS'].forEach(id=>document.getElementById(id).value=''); document.getElementById('adminGioiTinhHS').value=''; });
}
async function saveAdminError(){
  const payload = { MA_LOI: document.getElementById('adminMaLoi').value, NHOM_LOI: document.getElementById('adminNhomLoi').value, TEN_LOI: document.getElementById('adminTenLoi').value, DIEM_TRU: document.getElementById('adminDiemTru').value, DON_VI: document.getElementById('adminDonVi').value, MO_TA: document.getElementById('adminMoTa').value };
  await safeTask(async()=>{ const res = await gs('themLoiViPham', payload); showToast(res.message || 'Đã thêm lỗi'); ['adminMaLoi','adminNhomLoi','adminTenLoi','adminDiemTru','adminMoTa'].forEach(id=>document.getElementById(id).value=''); document.getElementById('adminDonVi').value='Lần'; });
}


async function renderScorePage(){
  document.getElementById('app').innerHTML=`
  <div class="card">
    <div class="card-title">📚 Quản lý điểm - Nhập điểm tiêu chí tuần</div>
    <div class="grid-2">
      <select id="sTuan" data-event-change="live0"><option value="">-- Chọn tuần --</option></select>
      <select id="sCa" data-event-change="live1"><option value="">-- Chọn ca --</option><option value="SANG">Ca Sáng</option><option value="CHIEU">Ca Chiều</option></select>
    </div>
    
    <div style="margin-top:12px;">
      <select id="sLop" style="width:100%;padding:8px;border-radius:8px;border:1px solid #cbd5e1" data-event-change="live2"><option value="">-- Chọn lớp --</option></select>
    </div>
    
    <div id="diemNgayWrap" style="margin-top:16px; display:none; padding:12px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px;">
      <div class="sub-title" style="margin-bottom:12px;">📝 Nhập điểm tiêu chí tuần</div>
      <div class="grid-2">
        <div><label>Ngày học tốt (Max 5)</label><input type="number" id="sHocTot" max="5" placeholder="Nhập điểm số" data-event-input="live3"></div>
        <div><label>Ngày chuyên cần (Max 5)</label><input type="number" id="sChuyenCan" max="5" placeholder="Nhập điểm số" data-event-input="live3"></div>
        <div><label>Điểm tốt (Max 20)</label><input type="number" id="sDiemTot" max="20" placeholder="Nhập điểm số" data-event-input="live3"></div>
        <div><label>Điểm xấu</label><input type="number" id="sDiemXau" placeholder="Nhập điểm số" data-event-input="live3"></div>
        <div><label>Điểm trung bình</label><input type="number" id="sDiemTB" placeholder="Nhập điểm số" data-event-input="live3"></div>
      </div>
      <div id="dhtPreviewBox" style="margin-top:12px;padding:12px 14px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;font-size:14px;color:#065f46;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
        <div>
          <strong>💡 Dự tính Điểm Học Tập (ĐHT):</strong> 
          <span id="previewDHTVal" style="font-size:18px;font-weight:800;color:#047857;margin-left:6px;">0.00</span>
          <span style="font-size:13px;color:#059669;"> / 10.0</span>
        </div>
        <div id="previewDHTFormula" style="font-size:12px;color:#047857;font-style:italic;">
          Công thức: (TB×7.5 + ĐTX + NHT + NCC×0.5) / 10
        </div>
      </div>
      <div style="margin-top:12px;">
        <label>Ghi chú lỗi của tuần (tùy chọn)</label>
        <textarea id="sGhiChu" rows="2" placeholder="Nhập ghi chú..."></textarea>
      </div>
      <button class="btn-primary" id="btnSaveTieuChi" style="margin-top:14px" data-event-click="live4">Lưu điểm tiêu chí & Cập nhật xếp hạng</button>
      
      <div style="margin-top:20px;">
        <h4 style="margin-bottom:8px;">📊 Dữ liệu điểm tiêu chí các tuần</h4>
        <div id="tableDiemNgay"></div>
      </div>
    </div>
  </div>

  <div class="card">
    <div class="card-title" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
      <span>Kết quả xếp hạng tuần</span>
      <div style="display:flex;gap:8px">
        <button class="btn-primary" style="padding:6px 16px;min-height:36px" data-event-click="live5">Xuất Excel</button>
      </div>
    </div>
    <div id="scoreRank"></div>
  </div>`;
  loadScoreDropdownV1258();
}


async function loadRankingTable(tuan) {
  if (!tuan) {
    const scoreRankEl = document.getElementById('scoreRank');
    if (scoreRankEl) scoreRankEl.innerHTML = '';
    return;
  }
  showLoading(true);
  try {
    window.currentRankData = await gs('getRankThiDuaV123', Number(tuan));
    renderRankTable();
  } catch(e) {
    console.error(e);
  } finally {
    showLoading(false);
  }
}



function renderRankTable() {
  if (!window.currentRankData) return;
  const caFilterEl = document.getElementById('sCa');
  const caFilter = caFilterEl ? caFilterEl.value : '';
  let d = window.currentRankData;
  if (caFilter) {
    d = d.filter(x => String(x.CA).toUpperCase() === String(caFilter).toUpperCase());
  }
  d = d.sort((a,b) => {
    if (b.DIEM_THI_DUA !== a.DIEM_THI_DUA) return b.DIEM_THI_DUA - a.DIEM_THI_DUA;
    return a.TONG_LOI - b.TONG_LOI;
  }).map((x,i) => ({...x, HANG: i+1}));

  const scoreRankEl = document.getElementById('scoreRank');
  if (scoreRankEl) {
    scoreRankEl.innerHTML='<div class="table-wrap"><table><thead><tr><th>Hạng</th><th>Lớp</th><th>ĐHT</th><th>NN</th><th>SHTT</th><th>TĐT</th></tr></thead><tbody>'+
    d.map(x=>`<tr><td class="center">${escapeHtml(x.HANG)}</td><td class="center bold">${escapeHtml(x.LOP)}</td><td class="center">${escapeHtml(x.DHT)}</td><td class="center">${escapeHtml(x.NN)}</td><td class="center">${escapeHtml(x.SHTT)}</td><td class="center bold">${escapeHtml(x.DIEM_THI_DUA)}</td></tr>`).join('')+'</tbody></table></div>';
  }
}



async function exportRankExcel() { await safeTask(async()=>downloadExcel_(await gs('exportXepHangLopExcel',document.getElementById('sTuan').value,document.getElementById('sCa')?.value||''))); }

async function previewNNSHTT() {
  const pNN = document.getElementById('previewNN');
  const pSHTT = document.getElementById('previewSHTT');
  if (!pNN || !pSHTT) return;
  const sTuanEl = document.getElementById('sTuan');
  const sLopEl = document.getElementById('sLop');
  const tuan = sTuanEl ? sTuanEl.value : '';
  const lop = sLopEl ? sLopEl.value : '';
  if (!tuan || !lop) {
    pNN.value = "";
    pSHTT.value = "";
    return;
  }
  pNN.value = "Đang tính toán...";
  pSHTT.value = "Đang tính toán...";
  try {
    showLoading(true);
    const res = await gs('getPreviewDiemNNSHTT', tuan, lop);
    pNN.value = "Điểm Nền nếp: " + res.NN;
    pSHTT.value = "Điểm SHTT: " + res.SHTT;
  } catch(err) {
    pNN.value = "Lỗi!";
    pSHTT.value = "Lỗi!";
  } finally {
    showLoading(false);
  }
}


async function deleteScoreV123() {
  const tuan = document.getElementById('sTuan').value;
  const lop = document.getElementById('sLop').value;
  if (!tuan || !lop) { showToast('Vui lòng chọn Tuần và Lớp để xóa điểm','error'); return; }
  if (!confirm(`Xác nhận xóa điểm học tập của lớp ${lop} trong Tuần ${tuan}?`)) return;
  showLoading(true);
  try {
    const res = await gs('deleteDiemHocTapV123', tuan, lop);
    if (res && res.success === false) {
      showToast(res.message, 'error');
      return;
    }
    showToast('Đã xóa điểm học tập');
    document.getElementById('sTB').value='';
    document.getElementById('sDTX').value='';
    document.getElementById('sNHT').value='';
    document.getElementById('sNCC').value='';
    await loadRankingTable(tuan);
  } catch(err) {
    showToast(err.message || String(err), 'error');
  } finally {
    showLoading(false);
  }
}


async function loadScoreDropdownV1258(){
  await safeTask(async()=>{
   const weeks=await gs('getDanhSachTuan')||[];
   const sTuanEl = document.getElementById('sTuan');
   if (sTuanEl) {
     sTuanEl.innerHTML='<option value="">-- Chọn tuần --</option>'+
     weeks.map(x=>`<option value="${escapeHtml(x.value||x.TUAN)}">${escapeHtml(x.label||x.value||x.TUAN)}</option>`).join('');
   }
   const lops=await gs('getLop')||[];
   const sLopEl = document.getElementById('sLop');
   if (sLopEl) {
     sLopEl.innerHTML='<option value="">-- Chọn lớp --</option>'+
     lops.map(x=>`<option>${escapeHtml(x)}</option>`).join('');
   }
  });
}



async function saveScoreV123(){
 if(!sTuan.value || !sLop.value) {
   showToast('Vui lòng chọn Tuần và Lớp trước khi tính điểm', 'error');
   return;
 }
 showLoading(true);
 try {
   await gs('saveDiemHocTapV123',{
   TUAN:sTuan.value,
   LOP:sLop.value,
   TB_TUAN:sTB.value,
   DTX:sDTX.value,
   NHT:sNHT.value,
   NCC:sNCC.value
   });
   showToast('Đã lưu điểm thi đua');
 } catch(err) {
   showToast(err.message || String(err), 'error');
 } finally {
   await loadRankingTable(sTuan.value);
 }
}


let currentViolationIds=[];

async function openStudentViolation(idHs,name){
  const canManage=window.currentUserRole==='ADMIN';
  document.getElementById('btnDeleteViolation').hidden=!canManage;
  document.getElementById('auditSection').hidden=!canManage;
  document.getElementById('auditList').replaceChildren();
  document.getElementById('violationList').textContent='Đang tải chi tiết…';
  document.getElementById('violationModal').style.display='block';
  document.getElementById('violationTitle').innerText='Danh sách lỗi: '+name;
  const tuan=(document.getElementById('studentWeek')||document.getElementById('weekSelect')||{}).value||'';
  const data=await gs('getChiTietLoiHocSinh',idHs,tuan);
  document.getElementById('violationList').innerHTML=data.length?data.map(x=>`
  <div class="muted-box">
  ${canManage?`<input type="checkbox" class="vpCheck" value="${escapeHtml(x.ID_VP)}">`:''}
  ${escapeHtml(x.NGAY_VP)} | ${escapeHtml(x.TEN_LOI)} | -${escapeHtml(x.DIEM_TRU)} điểm
  </div>`).join(''):'Không có lỗi';
  if(canManage)await loadAuditLog();
}

function closeViolationModal(){
 document.getElementById('violationModal').style.display='none';
}

async function deleteSelectedViolation(){
 if(window.currentUserRole!=='ADMIN')return showToast('Chỉ quản trị viên được xóa vi phạm.','error');
 const ids=[...document.querySelectorAll('.vpCheck:checked')].map(x=>x.value);
 if(!ids.length){showToast('Chưa chọn lỗi cần xóa','error');return;}
 if(!confirm('Xác nhận xóa '+ids.length+' lỗi?')) return;
 const res=await gs('deleteMultiViPham',ids);
 showToast(res.message);
 closeViolationModal();
 loadStudentData();
}

async function loadAuditLog(){
 if(window.currentUserRole!=='ADMIN')return;
 const data=await gs('getAuditLog');
 document.getElementById('auditList').innerHTML=data.slice(0,20).map(x=>
 `<div>${escapeHtml(x.THOI_GIAN)} | ${escapeHtml(x.ACTION)} | ${escapeHtml(x.ID_VP)}</div>`
 ).join('');
}

window.onerror = function(message){ showToast('Lỗi giao diện: ' + message, 'error'); };


  let accountCreateInProgress_=false;
  async function saveAdminAccount(){
    if(accountCreateInProgress_)return;
    const user = document.getElementById('adminUser').value;
    const pass = document.getElementById('adminPass').value;
    const role = document.getElementById('adminRole').value;
    if(!user || !pass) return showToast('Vui lòng nhập đủ thông tin', 'error');
    if([...pass].length<15||new TextEncoder().encode(pass).length>72)return showToast('Mật khẩu cần ít nhất 15 ký tự và tối đa 72 byte UTF-8.','error');
    const button=document.getElementById('adminCreateAccount'),passwordInput=document.getElementById('adminPass');
    accountCreateInProgress_=true;button.disabled=true;
    try { await safeTask(async()=>{
      const res = await gs('taoTaiKhoan', user, pass, role); 
      showToast(res.message || 'Đã tạo tài khoản');
      if(document.getElementById('adminUser'))document.getElementById('adminUser').value='';
      if(document.getElementById('adminAccountsTable'))await loadAdminAccounts();
    }); } finally { accountCreateInProgress_=false;button.disabled=false;passwordInput.value=''; }
  }
  async function loadAdminAccounts(){
    const data = await gs('getDanhSachTaiKhoan');
    document.getElementById('adminAccountsTable').innerHTML = data.map(x=>`<tr><td><b>${escapeHtml(x.USERNAME)}</b><br><span style="font-size:11px;color:#666">${escapeHtml(x.ROLE)}</span></td><td style="text-align:right"><button class="btn-secondary" style="padding:4px 8px;font-size:12px;margin-bottom:6px" data-action="password-reset" data-user="${escapeHtml(x.USERNAME)}">${x.USERNAME===window.currentUsername?'Đổi mật khẩu của tôi':'Đặt lại mật khẩu'}</button><button class="btn-secondary" style="padding:4px 8px;font-size:12px;background:#fef2f2;color:#dc2626;border:none" data-action="delete-account" data-user="${escapeHtml(x.USERNAME)}" ${x.USERNAME===window.currentUsername?'disabled':''}>Vô hiệu hóa</button></td></tr>`).join('');
  }
  async function deleteAdminAccount(username){
    if(!confirm(`Vô hiệu hóa tài khoản ${username}?`)) return;
    await safeTask(async()=>{
      await gs('xoaTaiKhoan', username);
      showToast('Đã vô hiệu hóa tài khoản');
      await loadAdminAccounts();
    });
  }

let passwordDialogTarget_=null, passwordInProgress_=false, passwordDialogFocus_=null;
function clearPasswordDialog_() {
  passwordDialogTarget_=null;passwordInProgress_=false;
  const modal=document.getElementById('passwordModal');modal.hidden=true;
  document.getElementById('passwordForm').reset();
  document.getElementById('passwordForm').removeAttribute('aria-busy');
  document.getElementById('passwordTarget').textContent='';
  document.getElementById('passwordError').textContent='';
  document.getElementById('passwordError').hidden=true;
  document.getElementById('passwordSubmit').disabled=false;
  document.getElementById('passwordCancel').disabled=false;
}
function closePasswordDialog_() {
  if(passwordInProgress_)return;
  clearPasswordDialog_();
  if(passwordDialogFocus_?.isConnected)passwordDialogFocus_.focus({preventScroll:true});
  passwordDialogFocus_=null;
}
function openPasswordDialog_(target) {
  if(passwordInProgress_ || !window.currentUsername || !['ADMIN','SCORER','VIEWER'].includes(window.currentUserRole))return;
  if(target!==window.currentUsername && window.currentUserRole!=='ADMIN')return;
  clearPasswordDialog_();passwordDialogTarget_=String(target);passwordDialogFocus_=document.activeElement;
  const own=target===window.currentUsername;
  document.getElementById('passwordTitle').textContent=own?'Đổi mật khẩu của tôi':'Đặt lại mật khẩu';
  document.getElementById('passwordTarget').textContent=passwordDialogTarget_;
  document.getElementById('passwordCurrentRow').hidden=!own;
  document.getElementById('passwordCurrent').required=own;
  document.getElementById('passwordHelp').textContent='Mật khẩu cần ít nhất 15 ký tự, tối đa 72 byte UTF-8. '+(own?'Sau khi lưu, bạn cần đăng nhập lại bằng mật khẩu mới.':'Sau khi lưu, các phiên cũ của tài khoản này sẽ bị thu hồi.');
  document.getElementById('passwordModal').hidden=false;
  document.getElementById(own?'passwordCurrent':'passwordNew').focus();
}
async function submitPassword_() {
  if(passwordInProgress_ || !passwordDialogTarget_)return;
  const target=passwordDialogTarget_,own=target===window.currentUsername;
  const current=document.getElementById('passwordCurrent').value;
  const next=document.getElementById('passwordNew').value;
  const errorBox=document.getElementById('passwordError');
  errorBox.hidden=true;errorBox.textContent='';
  const invalid=next!==document.getElementById('passwordConfirm').value?'Mật khẩu nhập lại chưa khớp.':
    [...next].length<15 || new TextEncoder().encode(next).length>72?'Mật khẩu cần ít nhất 15 ký tự và tối đa 72 byte UTF-8.':
    own&&!current?'Vui lòng nhập mật khẩu hiện tại.':'';
  if(invalid){errorBox.textContent=invalid;errorBox.hidden=false;return;}
  passwordInProgress_=true;
  document.getElementById('passwordSubmit').disabled=true;
  document.getElementById('passwordCancel').disabled=true;
  document.getElementById('passwordForm').setAttribute('aria-busy','true');
  try {
    const result=own?await gs('doiMatKhau',current,next):await gs('datLaiMatKhau',target,next);
    clearPasswordDialog_();
    if(own)transport_.clear();
    showToast(result.message || 'Đã lưu mật khẩu.');
  } catch(error) {
    if(passwordDialogTarget_===target){errorBox.textContent=error.message || 'Không thể lưu mật khẩu.';errorBox.hidden=false;}
  } finally {
    passwordInProgress_=false;document.getElementById('passwordCurrent').value='';
    document.getElementById('passwordSubmit').disabled=false;
    document.getElementById('passwordCancel').disabled=false;
    document.getElementById('passwordForm').removeAttribute('aria-busy');
  }
}
document.addEventListener('keydown',event=>{
  const modal=document.getElementById('passwordModal');if(modal.hidden)return;
  if(event.key==='Escape'){event.preventDefault();closePasswordDialog_();}
  if(event.key==='Tab'){
    const controls=[...modal.querySelectorAll('input,button')].filter(el=>!el.disabled&&!el.closest('[hidden]'));
    if(!controls.length){event.preventDefault();return;}
    const first=controls[0],last=controls[controls.length-1];
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
    else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
  }
});

  window.currentUserRole = null;
  
let loginInProgress=false;
async function doLogin() { return beginLogin_(false); }
async function doGuestLogin() { return beginLogin_(true); }
async function beginLogin_(guest) {
  if(loginInProgress)return;
  const errorBox=document.getElementById('loginError');
  errorBox.hidden=true;errorBox.textContent='';
  const user = document.getElementById('loginUsername').value.trim();
  const pass = document.getElementById('loginPassword').value;
  const submit=document.getElementById('loginSubmit');
  const guestButton=document.getElementById('guestLogin');
  if (!guest && (!user || !pass)) {
    errorBox.textContent='Vui lòng nhập tài khoản và mật khẩu.';errorBox.hidden=false;return;
  }
  loginInProgress=true;submit.disabled=true;guestButton.disabled=true;
  (guest?guestButton:submit).textContent=guest?'Đang mở chế độ xem…':'Đang đăng nhập…';
  document.getElementById('loginForm').setAttribute('aria-busy','true');
  showLoading(true);
  try {
    const res = guest?await gs('guest'):await gs('login', user, pass);
    if (res && res.success) {
      await finishLogin(res.role, res.username);
    } else {
      throw new Error(res?.message || 'Không thể đăng nhập.');
    }
  } catch(error) {
    errorBox.textContent=error.message || 'Không thể đăng nhập. Vui lòng thử lại.';errorBox.hidden=false;
  } finally {
    loginInProgress=false;submit.disabled=false;submit.textContent='Đăng nhập';
    guestButton.disabled=false;guestButton.textContent='Truy cập Chế độ xem';
    document.getElementById('loginForm').removeAttribute('aria-busy');
    showLoading(false);
  }
}

function finishLogin(role, username) {
    window.currentUserRole = role;
    window.currentUsername=String(username);
    document.getElementById('accountPasswordButton').hidden=role==='GUEST';
    document.getElementById('loginPassword').value='';
    document.getElementById('loginModal').style.display = 'none';
    document.getElementById('appShell').hidden=false;
    document.getElementById('guestNotice').hidden=role!=='GUEST';
    document.getElementById('logoutButton').textContent=role==='GUEST'?'Đăng nhập':'Đăng xuất';
    const roleLabel={ADMIN:'Quản trị',SCORER:'Giám thị/Cờ đỏ — nhập điểm',VIEWER:'Chỉ xem'}[role];
    showToast(role==='GUEST'?'Đã mở chế độ xem.':`Đăng nhập thành công — ${roleLabel}`);
    
    // Setup Sidebar based on role

    
    document.querySelectorAll('.menu-item').forEach(el => el.hidden = !allowedPages_[role]?.includes(el.dataset.page));
    return openPage('dashboard', document.querySelector('.menu-item[data-page="dashboard"]'));
  }

const uiHandlers_ = {
  selfPassword: function(event) { openPasswordDialog_(window.currentUsername); },
  passwordClose: function(event) { closePasswordDialog_(); },
  passwordSubmit: function(event) { event.preventDefault();submitPassword_(); },
  guestLogin: function(event) { doGuestLogin() },
  h0: function(event) { if(event.key==='Enter') doLogin() },
  h1: function(event) { event.preventDefault();doLogin() },
  h2: function(event) { logoutLms() },
  h3: function(event) { toggleSidebar() },
  h4: function(event) { openPage('dashboard',this) },
  h5: function(event) { openPage('form',this) },
  h6: function(event) { openPage('student',this) },
  h7: function(event) { openPage('rank',this) },
  h8: function(event) { openPage('week',this) },
  h9: function(event) { openPage('score',this) },
  h10: function(event) { openPage('export',this) },
  h11: function(event) { openPage('admin',this) },
  h12: function(event) { deleteSelectedViolation() },
  h13: function(event) { closeViolationModal() },
  h14: function(event) { loadDashboardData() },
  h15: function(event) { changeKhoi() },
  h16: function(event) { changeLop() },
  h17: function(event) { changeNhomLoi() },
  h18: function(event) { changeLoi() },
  h19: function(event) { recalcActualScore() },
  h20: function(event) { autoFillActualScore=false },
  h21: function(event) { saveFormViPham() },
  h22: function(event) { resetFormViPham() },
  h23: function(event) { loadStudentData() },
  h24: function(event) { loadRankData() },
  h25: function(event) { exportCurrentRankExcel() },
  h26: function(event) { loadWeekReportData() },
  h27: function(event) { exportExcelTuan() },
  h28: function(event) { exportExcelOnlyRank() },
  h29: function(event) { saveAdminAccount() },
  h30: function(event) { saveAdminClass() },
  h31: function(event) { saveAdminStudent() },
  h32: function(event) { saveAdminError() },
  h33: function(event) { previewNNSHTT(); loadRankingTable(this.value) },
  h34: function(event) { previewNNSHTT() },
  h35: function(event) { saveScoreV123() },
  h36: function(event) { deleteScoreV123() },
  h37: function(event) { renderRankTable() },
  h38: function(event) { exportRankExcel() }
};

for (const eventName of ['click','change','keydown','input','submit']) {
  document.addEventListener(eventName, event => {
    const element=event.target.closest('[data-event-'+eventName+']');
    if (element) uiHandlers_[element.dataset['event'+eventName[0].toUpperCase()+eventName.slice(1)]]?.call(element,event);
  });
}
document.addEventListener('click', event => {
  const el=event.target.closest('[data-action]'); if (!el) return;
  if (el.dataset.action==='student') safeTask(()=>openStudentViolation(el.dataset.id,el.dataset.name));
  if (el.dataset.action==='delete-account') deleteAdminAccount(el.dataset.user);
  if (el.dataset.action==='password-reset') openPasswordDialog_(el.dataset.user);
});

async function renderClassSchedulePage() {
  document.getElementById('app').innerHTML = `
  <div class="card">
    <div class="card-title">📋 Sắp xếp lớp theo ca</div>
    <p>Gán các lớp vào ca Sáng hoặc Chiều để dễ dàng quản lý nhập điểm.</p>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Lớp</th>
            <th>Ca hiện tại</th>
            <th>Thao tác</th>
          </tr>
        </thead>
        <tbody id="classScheduleTable"></tbody>
      </table>
    </div>
  </div>`;
  loadClassSchedule();
}

async function loadClassSchedule() {
  await safeTask(async () => {
    const list = await gs('getDanhSachSapXep');
    const classScheduleTableEl = document.getElementById('classScheduleTable');
    if (classScheduleTableEl) {
      classScheduleTableEl.innerHTML = list.map(x => `
      <tr>
        <td class="bold center">${escapeHtml(x.LOP)}</td>
        <td class="center">
          <span style="display:inline-block;padding:4px 8px;border-radius:4px;font-weight:bold;font-size:12px;background:${x.CA==='SANG'?'#dbeafe':(x.CA==='CHIEU'?'#fee2e2':'#f1f5f9')};color:${x.CA==='SANG'?'#1e40af':(x.CA==='CHIEU'?'#991b1b':'#475569')}">
            ${x.CA === 'SANG' ? 'Sáng' : (x.CA === 'CHIEU' ? 'Chiều' : 'Chưa xếp')}
          </span>
        </td>
        <td class="center">
          <button class="btn-primary" style="padding:4px 10px;font-size:12px;margin-right:4px;" data-action="class-schedule" data-class="${escapeHtml(x.LOP)}" data-shift="SANG">Gán Sáng</button>
          <button class="btn-danger" style="padding:4px 10px;font-size:12px;background:#f97316;margin-right:4px;" data-action="class-schedule" data-class="${escapeHtml(x.LOP)}" data-shift="CHIEU">Gán Chiều</button>
          ${x.CA ? `<button style="padding:4px 10px;font-size:12px;background:#94a3b8;color:white;border:none;border-radius:4px;cursor:pointer;" data-action="class-schedule" data-class="${escapeHtml(x.LOP)}" data-shift="">Hủy ca</button>` : ''}
        </td>
      </tr>
    `).join('');
    }
  });
}

async function saveClassSchedule(lop, ca) {
  await safeTask(async () => {
    const res = await gs('saveSapXepLop', lop, ca);
    showToast(res.message);
    await loadClassSchedule();
  });
}

async function loadLopTheoCaUI() {
  const sCaEl = document.getElementById('sCa');
  if (!sCaEl) return;
  const ca = sCaEl.value;
  const wrap = document.getElementById('diemNgayWrap');
  if (!ca) {
    setHtml('sLop', '<option value="">-- Chọn lớp --</option>');
    if (wrap) wrap.style.display = 'none';
    return;
  }
  await safeTask(async () => {
    const lops = await gs('getLopTheoCa', ca);
    setHtml('sLop', '<option value="">-- Chọn lớp --</option>' + 
      lops.map(x => `<option>${escapeHtml(x)}</option>`).join(''));
    const w = document.getElementById('diemNgayWrap');
    if (w) w.style.display = 'block';
  });
}

async function saveDiemTieuChiFE() {
  const lop = document.getElementById('sLop').value;
  const tuan = document.getElementById('sTuan').value;
  if (!tuan) return showToast('Vui lòng chọn tuần', 'error');
  if (!lop) return showToast('Vui lòng chọn lớp', 'error');

  const hocTot = Number(document.getElementById('sHocTot').value || 0);
  const chuyenCan = Number(document.getElementById('sChuyenCan').value || 0);
  const diemTot = Number(document.getElementById('sDiemTot').value || 0);

  if (hocTot > 5) return showToast('Ngày học tốt tối đa là 5', 'error');
  if (chuyenCan > 5) return showToast('Ngày chuyên cần tối đa là 5', 'error');
  if (diemTot > 20) return showToast('Điểm tốt tối đa là 20', 'error');

  const data = {
    LOP: lop,
    TUAN: tuan,
    HOC_TOT: hocTot,
    CHUYEN_CAN: chuyenCan,
    DIEM_TOT: diemTot,
    DIEM_XAU: document.getElementById('sDiemXau').value || 0,
    DIEM_TB: document.getElementById('sDiemTB').value || 0,
    GHI_CHU: document.getElementById('sGhiChu').value || ''
  };

  await safeTask(async () => {
    const res = await gs('saveDiemTieuChiTuan', data);
    showToast(res.message);
    await loadDiemTieuChiTable();
    loadRankingTable(tuan);
  });
}

function calcDHTFromObj(x) {
  const dtb = Number(x.DIEM_TB || 0);
  const dTot = Number(x.DIEM_TOT || 0);
  const dXau = Number(x.DIEM_XAU || 0);
  const ht = Number(x.HOC_TOT || 0);
  const cc = Number(x.CHUYEN_CAN || 0);

  const ktm = Math.max(-20, Math.min(20, dTot - dXau));
  const dtx = (ktm / 20) * 10;
  const nhtDays = Math.max(0, Math.min(5, ht));
  const nht = (nhtDays / 5) * 10;
  const nccDays = Math.max(0, Math.min(5, cc));
  const ncc = (nccDays / 5) * 10;

  const sum100 = (dtb * 7.5) + dtx + nht + (ncc * 0.5);
  return Math.round((Math.min(10, Math.max(0, sum100 / 10)) + Number.EPSILON) * 100) / 100;
}

function calcPreviewDHT() {
  const dtb = parseFloat(document.getElementById('sDiemTB')?.value || 0) || 0;
  const dTot = parseFloat(document.getElementById('sDiemTot')?.value || 0) || 0;
  const dXau = parseFloat(document.getElementById('sDiemXau')?.value || 0) || 0;
  const ht = parseFloat(document.getElementById('sHocTot')?.value || 0) || 0;
  const cc = parseFloat(document.getElementById('sChuyenCan')?.value || 0) || 0;

  const ktm = Math.max(-20, Math.min(20, dTot - dXau));
  const dtx = (ktm / 20) * 10;
  const nhtDays = Math.max(0, Math.min(5, ht));
  const nht = (nhtDays / 5) * 10;
  const nccDays = Math.max(0, Math.min(5, cc));
  const ncc = (nccDays / 5) * 10;

  const sum100 = (dtb * 7.5) + dtx + nht + (ncc * 0.5);
  const dht = Math.round((Math.min(10, Math.max(0, sum100 / 10)) + Number.EPSILON) * 100) / 100;

  const previewVal = document.getElementById('previewDHTVal');
  const previewFormula = document.getElementById('previewDHTFormula');
  if (previewVal) previewVal.textContent = dht.toFixed(2);
  if (previewFormula) {
    const dtxSign = dtx >= 0 ? '+' : '';
    previewFormula.textContent = `Chi tiết: (${dtb}×7.5 + ĐTX ${dtxSign}${dtx.toFixed(1)} + NHT ${nht.toFixed(1)} + NCC×0.5 ${(ncc*0.5).toFixed(1)}) / 10 = ${dht.toFixed(2)}`;
  }
}

function fillFormDiemTieuChi(r) {
  if (document.getElementById('sHocTot')) document.getElementById('sHocTot').value = r.HOC_TOT ?? '';
  if (document.getElementById('sChuyenCan')) document.getElementById('sChuyenCan').value = r.CHUYEN_CAN ?? '';
  if (document.getElementById('sDiemTot')) document.getElementById('sDiemTot').value = r.DIEM_TOT ?? '';
  if (document.getElementById('sDiemXau')) document.getElementById('sDiemXau').value = r.DIEM_XAU ?? '';
  if (document.getElementById('sDiemTB')) document.getElementById('sDiemTB').value = r.DIEM_TB ?? '';
  if (document.getElementById('sGhiChu')) document.getElementById('sGhiChu').value = r.GHI_CHU ?? '';
  
  const btn = document.getElementById('btnSaveTieuChi');
  if (btn) btn.textContent = '💾 Cập nhật điểm tiêu chí tuần ' + r.TUAN;
  calcPreviewDHT();
}

function clearFormDiemTieuChi() {
  if (document.getElementById('sHocTot')) document.getElementById('sHocTot').value = '';
  if (document.getElementById('sChuyenCan')) document.getElementById('sChuyenCan').value = '';
  if (document.getElementById('sDiemTot')) document.getElementById('sDiemTot').value = '';
  if (document.getElementById('sDiemXau')) document.getElementById('sDiemXau').value = '';
  if (document.getElementById('sDiemTB')) document.getElementById('sDiemTB').value = '';
  if (document.getElementById('sGhiChu')) document.getElementById('sGhiChu').value = '';
  
  const btn = document.getElementById('btnSaveTieuChi');
  if (btn) btn.textContent = '💾 Lưu điểm tiêu chí & Cập nhật xếp hạng';
  calcPreviewDHT();
}

function selectWeekForEdit(tuan) {
  const sTuan = document.getElementById('sTuan');
  if (sTuan) {
    sTuan.value = tuan;
    loadRankingTable(tuan);
    loadDiemTieuChiTable();
  }
}

async function loadDiemTieuChiTable() {
  const sLopEl = document.getElementById('sLop');
  const sTuanEl = document.getElementById('sTuan');
  if (!sLopEl) return;
  const lop = sLopEl.value;
  const tuan = sTuanEl ? sTuanEl.value : '';
  
  const wrap = document.getElementById('diemNgayWrap');
  const tableEl = document.getElementById('tableDiemNgay');
  if (!tableEl) return;

  if (!lop) {
    if (wrap) wrap.style.display = 'none';
    tableEl.innerHTML = '<div style="color:#64748b">Vui lòng chọn lớp.</div>';
    clearFormDiemTieuChi();
    return;
  }

  // Tự động hiển thị khung nhập tiêu chí khi đã chọn lớp
  if (wrap) wrap.style.display = 'block';

  await safeTask(async () => {
    const diemList = await gs('getDiemTieuChiTuan', lop);
    if (!diemList || diemList.length === 0) {
      tableEl.innerHTML = '<div style="color:#64748b">Chưa có dữ liệu điểm tiêu chí nào cho lớp này.</div>';
      clearFormDiemTieuChi();
      return;
    }

    // Tự động nạp điểm của tuần đang chọn vào các ô input (nếu đã có điểm tuần đó)
    const currentWeekRecord = diemList.find(x => String(x.TUAN).trim() === String(tuan).trim());
    if (currentWeekRecord) {
      fillFormDiemTieuChi(currentWeekRecord);
    } else {
      clearFormDiemTieuChi();
    }

    // Sắp xếp các tuần giảm dần và hiển thị lịch sử
    diemList.sort((a,b) => {
      const tA = parseInt(String(a.TUAN).replace(/\D/g,'')) || 0;
      const tB = parseInt(String(b.TUAN).replace(/\D/g,'')) || 0;
      return tB - tA;
    });

    tableEl.innerHTML = renderDiemTieuChiHTML(diemList, tuan);
  });
}

function renderDiemTieuChiHTML(diemList, currentTuan) {
  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Tuần</th>
            <th>Điểm TB</th>
            <th>Học tốt</th>
            <th>Chuyên cần</th>
            <th>Điểm tốt</th>
            <th>Điểm xấu</th>
            <th>ĐHT</th>
            <th>Ghi chú</th>
            <th>Thao tác</th>
          </tr>
        </thead>
        <tbody>
          ${diemList.map(x => {
            const isSelected = String(x.TUAN).trim() === String(currentTuan).trim();
            const dht = x.DHT !== undefined ? Number(x.DHT) : calcDHTFromObj(x);
            return `
            <tr style="${isSelected ? 'background-color:#ecfdf5;font-weight:600;' : ''}">
              <td class="center bold">${escapeHtml(x.TUAN)}${isSelected ? ' <span style="color:#059669;font-size:12px;">(Đang chọn)</span>' : ''}</td>
              <td class="right">${fmtNum(x.DIEM_TB || 0)}</td>
              <td class="right">${fmtNum(x.HOC_TOT)}</td>
              <td class="right">${fmtNum(x.CHUYEN_CAN)}</td>
              <td class="right">${fmtNum(x.DIEM_TOT)}</td>
              <td class="right">${fmtNum(x.DIEM_XAU)}</td>
              <td class="right bold" style="color:#047857;">${fmtNum(dht)}</td>
              <td>${escapeHtml(x.GHI_CHU || '')}</td>
              <td class="center">
                <button type="button" class="btn-secondary" style="padding:3px 8px;font-size:12px;cursor:pointer;" data-action="criteria-week" data-week="${escapeHtml(x.TUAN)}">Xem / Sửa</button>
              </td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}


Object.assign(uiHandlers_,{
live0:function(event){previewNNSHTT(); loadRankingTable(this.value); loadDiemTieuChiTable()},
live1:function(event){loadLopTheoCaUI(); renderRankTable()},
live2:function(event){previewNNSHTT();loadDiemTieuChiTable()},
live3:function(event){calcPreviewDHT()},
live4:function(event){saveDiemTieuChiFE()},
live5:function(event){exportRankExcel()}
});

document.addEventListener('click',event=>{
  const el=event.target.closest('[data-action]');if(!el)return;
  if(el.dataset.action==='class-schedule')saveClassSchedule(el.dataset.class,el.dataset.shift);
  if(el.dataset.action==='criteria-week')selectWeekForEdit(el.dataset.week);
});
uiHandlers_.liveSchedule=function(){openPage('classSchedule',this)};
