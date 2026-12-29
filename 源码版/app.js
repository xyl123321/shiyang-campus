/* 食养校园 · 应用逻辑（SQLite + PBKDF2 密码哈希认证 / localStorage 业务演示数据） */
'use strict';

/* ================= 基础工具 ================= */
const KEY = 'dnrs_db_v1';
const TOKEN_KEY = 'dnrs_auth_token';
const DEFAULT_REVIEW_POLICY = { autoPass:true, sampleRate:10, enableHighRisk:true, highRiskAllergens:['花生','海鲜','坚果'], targetDeviation:400 };
let AUTH_MODE = 'login';
let AUTH_ONLINE = false;
let REG_ROLE = 'student';
let DB = loadDB();
const UI = { cat:'全部', tag:'全部', search:'', sort:'推荐', nutriSearch:'', orderFilter:'全部', dishFilter:'全部', canteen:'全部', recoMeal:'全部', recoCanteen:'全部', planDay:'', ledgerDay:'', checkinDate:'', photoData:'', editPhotoData:'', myOrderStatus:'全部', myOrderSearch:'', myOrderOpen:'', delivery:'食堂自取', co:{} };
const ROLE_LABEL = { student:'学生端', merchant:'商家端', nutritionist:'营养师端', admin:'管理端' };
const DEMO = { student:'u1', merchant:'m1', nutritionist:'n1', admin:'a1' };
const NAV = {
  student:[['home','首页','⌂'],['archive','健康档案','◉'],['recommend','个性化推荐','★'],['dishes','菜品浏览','▦'],['nutrition','营养查询','▥'],['recipe','每周食谱','▤'],['checkin','饮食打卡','✓'],['order','购物车','🛒'],['myorders','我的订单','▤'],['messages','站内消息','✉'],['profile','个人中心','♙']],
  merchant:[['morders','订单处理','🛒'],['mhome','经营概览','▤'],['dishpub','菜品发布','＋'],['dishlist','我的菜品','▦']],
  nutritionist:[['nhome','工作台','▤'],['nutritionAudit','营养数据审核','▥'],['recipeAudit','食谱审批','✓'],['rules','规则配置','⚙']],
  admin:[['dashboard','运营看板','▤'],['dishAdmin','菜品管理','▦'],['userAdmin','用户管理','♙'],['studentArchive','学生档案','◉'],['orderStat','订单统计','📊'],['config','配置管理','⚙'],['audit','审计日志','▧']]
};
const ORDER_FLOW = ['已下单','制作中','待取餐','已完成'];
const STATUS_CLS = { '已上架':'','已发布':'','正常':'','已完成':'','已通过':'','待审核':'warn','草案':'warn','制作中':'info','待取餐':'warn','待审批':'warn','待复核':'warn','已驳回':'bad','已下架':'gray','已停用':'gray','已取消':'gray' };

function clone(o){ return JSON.parse(JSON.stringify(o)); }
function pwdDigest(pwd, account){
  /* 离线单文件演示：localStorage 只保存账号绑定的口令摘要，不落明文；正式认证走服务端 PBKDF2-SHA256 */
  const s = String(account) + '|' + String(pwd) + '|shiyang-campus';
  let a = 2166136261 >>> 0, b = 5381 >>> 0;
  for (let i = 0; i < s.length; i++) { a ^= s.charCodeAt(i); a = Math.imul(a, 16777619) >>> 0; }
  for (let i = s.length - 1; i >= 0; i--) { b = (Math.imul(b, 33) ^ s.charCodeAt(i)) >>> 0; }
  return 'fnv1a$' + a.toString(16).padStart(8, '0') + '$' + b.toString(16).padStart(8, '0');
}
function ensureDemoAuth(d){
  const demoIds = { u1:1, u2:1, m1:1, n1:1, a1:1 };
  (d.users || []).forEach(u => {
    delete u.pwd;
    if (demoIds[u.id] && !u.pw) u.pw = pwdDigest('123456', u.account);
    if (u.id === 'a1') u.role = 'admin';               /* 管理员只保留 admin01 一个账号 */
    else if (u.role === 'admin') u.role = 'student';
  });
  return d;
}
function loadDB(){ try{ const raw=localStorage.getItem(KEY); if(raw){ const d=JSON.parse(raw); if(d&&d.users){ ensureDemoAuth(d); const have=new Set((d.dishes||[]).map(x=>x.id)); (SEED.dishes||[]).forEach(x=>{ if(!have.has(x.id)) (d.dishes=d.dishes||[]).push(clone(x)); }); (d.dishes||[]).forEach(x=>{ if(!x.canteens||!x.canteens.length) x.canteens=(typeof DISH_CANTEENS!=='undefined'&&DISH_CANTEENS[x.id])||[x.shop||'未指定']; }); if(!(d.orders||[]).some(o=>o.id==='DNDEMO00001')) (d.orders=d.orders||[]).unshift(clone(SEED.orders.find(o=>o.id==='DNDEMO00001')));
d.pendingPlans=d.pendingPlans||{};
Object.keys(d.plans||{}).forEach(uid=>{ const pl=d.plans[uid]; if(!pl) return;
  if(!pl.reviewLevel){ pl.reviewLevel='L0_自动通过'; pl.approver=pl.approver||'系统自动核验'; pl.reviewReasons=pl.reviewReasons||['常规低风险 · 规则核验通过']; } if(!pl.round) pl.round=1;
  if(!pl.check) pl.check={result:'通过',points:['已按健康档案与忌口规则完成核对'],time:pl.createdAt,dishes:21,unique:0};
  /* 旧版会把「待审批」直接写进生效食谱，迁移到待复核预览队列，避免未经营养师发布就生效 */
  if(pl.status==='待审批'){ pl.status='待复核'; pl.approver=''; d.pendingPlans[uid]=pl; delete d.plans[uid]; }
  else { pl.status='已通过'; pl.approver=pl.approver||'系统自动核验'; }
});
Object.values(d.pendingPlans||{}).forEach(pl=>{ if(pl.status!=='已驳回') pl.status='待复核'; if(!pl.round) pl.round=1; });
  d.config.reviewPolicy=Object.assign({},DEFAULT_REVIEW_POLICY,d.config.reviewPolicy||{});
 return d; } } }catch(e){} const fresh=clone(SEED); fresh.config.reviewPolicy=Object.assign({},DEFAULT_REVIEW_POLICY); fresh.pendingPlans={}; return ensureDemoAuth(fresh); }
function saveDB(){ localStorage.setItem(KEY, JSON.stringify(DB)); }
function getToken(){ return localStorage.getItem(TOKEN_KEY) || ''; }
function setToken(t){ if(t) localStorage.setItem(TOKEN_KEY,t); else localStorage.removeItem(TOKEN_KEY); }
async function api(path,body,method){
  const opt={ method: method||(body?'POST':'GET'), headers:{'Accept':'application/json'} };
  const t=getToken(); if(t) opt.headers['Authorization']='Bearer '+t;
  if(body){ opt.headers['Content-Type']='application/json'; opt.body=JSON.stringify(body); }
  try{
    const res=await fetch(path,opt);
    const data=await res.json().catch(()=>({ok:false,error:'服务返回异常'}));
    return { status:res.status, data };
  }catch(e){ return { status:0, data:{ok:false,error:'无法连接认证服务，请运行 server.py 后再访问'} }; }
}
function uid(p){ return p + Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2,5); }
function now(){ const d=new Date(); return d.toLocaleString('zh-CN',{hour12:false}).replace(/\//g,'-'); }
function dateStr(offset){ const d=new Date(); d.setDate(d.getDate()+(offset||0)); const p=n=>String(n).padStart(2,'0'); return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate()); }
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function val(id){ const e=document.getElementById(id); return e?e.value:''; }
function checked(id){ const e=document.getElementById(id); return !!(e&&e.checked); }
function user(){ return DB.users.find(u=>u.id===DB.currentUserId); }
function log(action,target){ DB.logs.unshift({id:uid('lg'),time:now(),actor:user()?user().name:'系统',action,target}); }
function notify(userId,title,body){ DB.messages.unshift({id:uid('msg'),userId,title,body,time:now(),read:false}); }
function toast(msg,type){ const d=document.createElement('div'); d.className='toast '+(type||''); d.textContent=msg; document.getElementById('toast-root').appendChild(d); setTimeout(()=>d.remove(),2600); }
function clearAuthError(){ const b=document.getElementById('auth-error-box'); if(b) b.innerHTML=''; ['login-account','login-pwd','reg-sid','reg-pwd','reg-pwd2'].forEach(id=>{ const e=document.getElementById(id); if(e) e.classList.remove('invalid'); }); }
function showAuthError(msg,fieldIds){
  clearAuthError();
  const b=document.getElementById('auth-error-box');
  if(b) b.innerHTML='<div class="auth-error" role="alert">'+esc(msg)+'</div>';
  (fieldIds||[]).forEach(id=>{ const e=document.getElementById(id); if(e){ e.classList.add('invalid'); e.focus(); } });
  toast(msg,'bad');
}
function statusTag(s){ return '<span class="status '+(STATUS_CLS[s]||'')+'">'+esc(s)+'</span>'; }
function shopOf(u){ return u.id==='m1'?'第三食堂':u.name; }
function money(n){ return '¥'+Number(n||0).toFixed(2); }
function getEl(){ return document.getElementById('app'); }

/* ================= 推荐策略：候选生成 → 规则过滤 → 配额调整 ================= */
function buildRecommend(u){
  const p = (u && u.profile) || {};
  const target = p.target || DB.config.defaultTarget || 1800;
  const avoid = new Set([].concat(p.avoid||[], p.allergy||[]));
  const conf = DB.config;
  // 1) 候选集：已上架、有库存
  let cand = DB.dishes.filter(d=>d.status==='已上架' && d.stock>0 && !(p.disliked||[]).includes(d.id));
  // 2) 规则过滤：忌口/过敏原（含全局已发布规则）
  const globalAvoid = DB.rules.filter(r=>r.status==='已发布'&&r.type==='忌口规则').map(r=>r.value);
  globalAvoid.forEach(a=>{ if((p.allergy||[]).includes(a)) avoid.add(a); });
  cand = cand.filter(d=>!d.allergens.some(a=>avoid.has(a)));
  // 3) 配额调整 + 评分排序
  const mealCfg = [['早餐',conf.breakfastRatio],['午餐',conf.lunchRatio],['晚餐',conf.dinnerRatio]];
  const chosen = [];
  const used = new Set();
  mealCfg.forEach(([meal,ratio])=>{
    const mealTarget = target*ratio;
    const ranked = cand.filter(d=>!used.has(d.id)).map(d=>{
      let s = 50 + (d.rating-4)*8;
      (p.prefs||[]).forEach(t=>{ if(d.tags.includes(t)) s += 14; });
      if(d.tags.includes('高纤')) s += 5;
      s -= Math.abs(d.kcal-mealTarget)*0.055;
      return {d, s};
    }).sort((a,b)=>b.s-a.s);
    const perMeal = Math.max(3, Math.ceil((conf.recoCount||12)/3));
    ranked.slice(0,perMeal).forEach(x=>{
      used.add(x.d.id);
      const hit = x.d.tags.filter(t=>(p.prefs||[]).includes(t));
      const reason = (hit.length?('符合'+hit.join('·')+'偏好 '):'') + (avoid.size?'已避开' + [...avoid].join('、'):'');
      chosen.push({ dish:x.d, meal, reason:reason||'均衡营养搭配', score:Math.round(Math.min(99,Math.max(60,x.s))) });
    });
  });
  return chosen;
}

function calcTarget(profile){
  const w=+profile.weight, h=+profile.height, a=+profile.age;
  let bmr = 10*w + 6.25*h - 5*a + (profile.gender==='男'?5:-161);
  let t = bmr * (+profile.activity||1.375);
  if(profile.goal==='减脂') t -= 300;
  if(profile.goal==='增肌') t += 300;
  return Math.round(t/50)*50;
}

function generateWeek(u){
  const p=(u&&u.profile)||{}, target=p.target||DB.config.defaultTarget||1800;
  const avoid=new Set([].concat(p.avoid||[],p.allergy||[]));
  const disliked=p.disliked||[];
  const round=+p.planRound||0;
  DB.rules.filter(r=>r.status==='已发布'&&r.type==='忌口规则').forEach(r=>{ if((p.allergy||[]).includes(r.value)) avoid.add(r.value); });
  const cand=DB.dishes.filter(d=>d.status==='已上架'&&d.stock>0&&!disliked.includes(d.id)&&!d.allergens.some(a=>avoid.has(a)));
  const conf=DB.config, mealCfg=[['早餐',conf.breakfastRatio],['午餐',conf.lunchRatio],['晚餐',conf.dinnerRatio]];
  /* 每个餐次构造独立的大候选池；轮次偏移保证重新生成会换一套食谱 */
  const pools={};
  mealCfg.forEach(([m,ratio])=>{
    const mt=target*ratio;
    const score=d=>{ let s=50+(d.rating-4)*8; (p.prefs||[]).forEach(t=>{if(d.tags.includes(t))s+=14;}); if(d.tags.includes('高纤'))s+=5; s-=Math.abs(d.kcal-mt)*0.06; return s; };
    pools[m]=cand.slice().sort((a,b)=>score(b)-score(a)).slice(0,Math.min(10,Math.max(7,cand.length)));
  });
  const days=[];
  for(let i=0;i<7;i++){
    const day={date:dateStr(i),meals:{}};
    mealCfg.forEach(([m],mi)=>{
      const pool=pools[m]||[];
      const pick=pool.length?pool[(i+mi+round)%pool.length]:null;
      day.meals[m]=pick?pick.id:'';
    });
    days.push(day);
  }
  const plan={ id:uid('plan'), userId:u.id, range:dateStr(0)+' ~ '+dateStr(6), days, status:'待复核', createdAt:now(), approver:'', round };
  plan.check=autoCheckPlan(plan,u);
  const decision=decideReviewLevel(plan,u);
  plan.reviewLevel=decision.level;
  plan.reviewReasons=decision.reasons;
  plan.status='待复核';
  plan.approver='';
  plan.sampleDone=false;
  plan.check.points.push('▸ 审核分级：'+decision.label+'（'+decision.reasons.join('；')+'）');
  return plan;
}
/* 分层审核决策：L0 自动通过 / L1 抽检 / L2 强制人工复核 */
function decideReviewLevel(plan,u){
  const pol=DB.config.reviewPolicy||{}, p=(u&&u.profile)||{};
  const reasons=[];
  let level='L0_自动通过';
  if(!pol.autoPass){ level='L2_人工复核'; reasons.push('自动核验已关闭，需全量人工审批'); }
  if(plan.check.result!=='通过'){ level='L2_人工复核'; reasons.push('自动核验未通过（存在安全风险或空餐次）'); }
  if(pol.enableHighRisk!==false){
    const high=(p.allergy||[]).filter(a=>(pol.highRiskAllergens||[]).includes(a));
    if(high.length){ level='L2_人工复核'; reasons.push('高风险过敏原：'+high.join('、')); }
    if((p.allergy||[]).length>=2){ level='L2_人工复核'; reasons.push('多重过敏原档案'); }
    if(p.target && Math.abs(p.target-(DB.config.defaultTarget||1800))>(pol.targetDeviation||400)){ level='L2_人工复核'; reasons.push('自定义热量目标偏离默认值超阈值'); }
  }
  if(level!=='L2_人工复核' && (pol.sampleRate||0)>0 && Math.random()*100 < +pol.sampleRate){
    level='L1_抽检'; reasons.push('命中 '+pol.sampleRate+'% 随机抽检');
  }
  if(!reasons.length) reasons.push('常规低风险 · 规则核验全部通过');
  const label={ L0_自动通过:'L0 常规复核', L1_抽检:'L1 抽检复核', L2_人工复核:'L2 重点复核' }[level];
  return { level, label, reasons };
}
function reviewLevelTag(lv){
  const m={ L0_自动通过:['L0 常规','ok'], L1_抽检:['L1 抽检','warn'], L2_人工复核:['L2 重点复核','bad'] };
  const x=m[lv]||['L0 常规','ok']; return '<span class="status '+x[1]+'">'+x[0]+'</span>';
}
/* 周食谱规则核验：安全、配额、丰富度三大维度，通过即落实 */
function autoCheckPlan(plan,u){
  const p=(u&&u.profile)||{}, target=p.target||DB.config.defaultTarget||1800;
  const avoid=new Set([].concat(p.avoid||[],p.allergy||[]));
  const meals=['早餐','午餐','晚餐'], pts=[];
  let unsafe=0, empty=0, overDays=0;
  const ids=[];
  plan.days.forEach(day=>{
    let kcal=0;
    meals.forEach(m=>{
      const d=dishById(day.meals[m]);
      if(!d){ empty++; return; }
      ids.push(d.id); kcal+=d.kcal;
      if(d.allergens.some(a=>avoid.has(a))||(p.disliked||[]).includes(d.id)) unsafe++;
    });
    if(Math.abs(kcal-target)/target>0.2) overDays++;
  });
  const uniq=new Set(ids).size;
  pts.push(unsafe===0?'✓ 安全检查通过：21 餐均未命中过敏原、忌口与你拉黑的菜品':'⚠ 发现 '+unsafe+' 处不安全菜品，已重新排除');
  pts.push(empty===0?'✓ 三餐齐备：7 天 × 3 餐无空缺':'⚠ 存在 '+empty+' 处空餐次');
  pts.push('✓ 热量配额：按 '+Math.round(DB.config.breakfastRatio*100)+'/'+Math.round(DB.config.lunchRatio*100)+'/'+Math.round(DB.config.dinnerRatio*100)+' % 三餐比例生成，'+overDays+' 天偏离目标超 20%');
  pts.push('✓ 菜品丰富度：共 '+uniq+' 道不同菜品'+(uniq>=7?'，满足轮换多样性':'，建议补充菜品'));
  return { result:unsafe===0&&empty===0?'通过':'需调整', points:pts, time:now(), dishes:ids.length, unique:uniq };
}
/* 统一的「换一套食谱」入口：轮次递增 → 生成候选预览草稿 → 进入营养师复核队列（不覆盖已发布生效食谱） */
function regeneratePlan(u){
  u.profile=u.profile||{};
  u.profile.planRound=(+u.profile.planRound||0)+1;
  const draft=generateWeek(u);
  draft.status='待复核'; draft.approver=''; draft.sampleDone=false; draft.publishedAt='';
  DB.pendingPlans=DB.pendingPlans||{};
  DB.pendingPlans[u.id]=draft;
  return draft;
}
/* 营养师复核通过并发布：候选预览正式成为学生当前生效食谱（每日食谱随之更换） */
function publishPlanDraft(draft,approverName){
  draft.status='已通过'; draft.approver=approverName; draft.publishedAt=now(); draft.sampleDone=true;
  DB.plans[draft.userId]=draft;
  if(DB.pendingPlans && DB.pendingPlans[draft.userId] && DB.pendingPlans[draft.userId].id===draft.id) delete DB.pendingPlans[draft.userId];
}
function pendingPlanOf(userId){ return (DB.pendingPlans||{})[userId] || null; }

function dishById(id){ return DB.dishes.find(d=>d.id===id); }
function cartOf(uid_){ if(!DB.carts[uid_]) DB.carts[uid_]=[]; return DB.carts[uid_]; }
function orderAllowed(from,to){ const i=ORDER_FLOW.indexOf(from); return i>=0 && ORDER_FLOW[i+1]===to; }

/* ================= 通用 UI 片段 ================= */
function head(title,sub,actions){ return '<div class="crumb">当前位置：'+ROLE_LABEL[user().role]+' / '+esc(title)+'</div><div class="page-head"><div><div class="page-title">'+esc(title)+'</div><div class="page-sub">'+esc(sub||'')+'</div></div><div class="page-actions">'+(actions||'')+'</div></div>'; }
/* 学生端全屏动态背景：主题静物与植物插画满幅缓慢漂移，叠加轻盈叶片 */
function pageBackdrop(){
  return '<div class="page-backdrop" aria-hidden="true">'
    +'<div class="hb-photo"></div>'
    +'<div class="hb-pattern"></div>'
    +'<div class="hb-botanical"></div>'
    +'<div class="hb-veil"></div>'
    +[1,2,3,4,5,6,7,8,9,10].map(i=>'<span class="hb-leaf hb-leaf-'+i+'"></span>').join('')
    +'</div>';
}
function statCard(label,value,hint,icon,color){ return '<div class="card stat"><span class="ic">'+icon+'</span><b style="'+(color?'color:'+color:'')+'">'+value+'</b><div class="lb">'+esc(label)+'</div><div class="hint">'+esc(hint||'')+'</div></div>'; }
/* 食堂归属：同一菜品可在多个食堂供应 */
function canteensOf(d){ if(!d) return []; return (d.canteens&&d.canteens.length)?d.canteens:((typeof DISH_CANTEENS!=='undefined'&&DISH_CANTEENS[d.id])||[d.shop||'未指定']); }
function canteenTags(d){ return canteensOf(d).map(c=>'<span class="ct-tag">'+esc(c)+'</span>').join(''); }
function canteenMarks(d){ const mk=['①','②','③']; return canteensOf(d).map(c=>{ const i=CANTEENS.indexOf(c); return i>=0?mk[i]:c; }).join(''); }
function dishPicBox(d,big){
  const u=d.photo||((typeof DISH_IMG!=='undefined')&&DISH_IMG[d.id]);
  if(!u) return '<div class="'+(big?'big-emoji':'pic ') +(big?'':(d.pic||''))+'">'+d.emoji+'</div>';
  return '<div class="'+(big?'big-photo':'pic '+(d.pic||''))+'"><span class="pic-fb">'+d.emoji+'</span><img class="pic-img" src="'+u+'" alt="'+esc(d.name)+'" loading="lazy" onerror="this.remove()"></div>';
}
function dislikedIds(){ const u=user(); return (u&&u.profile&&u.profile.disliked)||[]; }
function dislikeBadge(d){ const on=dislikedIds().includes(d.id); return '<button type="button" class="dislike-badge'+(on?' on':'')+'" data-act="dislike-toggle" data-id="'+d.id+'" title="'+(on?'点击取消不喜欢':'加入我不吃的菜品清单')+'">'+(on?'♥ 已不喜欢':'♡ 不喜欢')+'</button>'; }
function dishCard(d,foot,showDislike){
  const tags=(d.tags||[]).map((t,i)=>'<span class="tag '+(i%2?'o':'')+'">'+esc(t)+'</span>').join('');
  return '<div class="dish" data-act="dish-detail" data-id="'+d.id+'">'+dishPicBox(d,false)+(showDislike?dislikeBadge(d):'')+'<div class="bd"><b>'+esc(d.name)+'</b><div>'+tags+'</div><div class="dish-cts">'+canteenTags(d)+'</div><div class="meta"><span>'+d.kcal+' kcal · '+esc(d.cat)+'</span><span class="price">'+money(d.price)+'</span></div>'+(foot||'')+'</div></div>';
}
function chartBars(values,labels){
  const max=Math.max(...values,1);
  return '<div class="chart">'+values.map((v,i)=>'<div class="col"><span class="v">'+v+'</span><div class="b" style="height:'+Math.max(4,v/max*135)+'px"></div><span class="l">'+esc(labels[i])+'</span></div>').join('')+'</div>';
}
function modal(title,body,foot,wide){
  document.getElementById('modal-root').innerHTML='<div class="mask" data-act="mask"><div class="modal'+(wide?' wide':'')+'"><div class="modal-head"><h3>'+esc(title)+'</h3><button class="x" data-act="modal-close">×</button></div><div class="modal-body">'+body+'</div>'+(foot?'<div class="modal-foot">'+foot+'</div>':'')+'</div></div>';
}
function closeModal(){ document.getElementById('modal-root').innerHTML=''; }
function confirmModal(title,text,act,id){
  modal(title,'<div class="notice warn">'+esc(text)+'</div>','<button class="btn gray" data-act="modal-close">取消</button><button class="btn r" data-act="'+act+'" data-id="'+id+'">确认</button>');
}
function checkboxGroup(name,opts,selected){
  return opts.map(o=>'<label class="check-line"><input type="checkbox" name="'+name+'" value="'+esc(o)+'" '+((selected||[]).includes(o)?'checked':'')+'> '+esc(o)+'</label>').join('');
}
function checkedGroup(name){
  return Array.from(document.querySelectorAll('input[name="'+name+'"]:checked')).map(e=>e.value);
}
function checkChipGroup(name,opts,selected,tone){
  return opts.map(o=>'<label class="cc-chip '+(tone||'')+'"><input type="checkbox" name="'+name+'" value="'+esc(o)+'" '+((selected||[]).includes(o)?'checked':'')+'><span>'+esc(o)+'</span></label>').join('');
}
function formRow(label,inner,full){ return '<div class="field '+(full?'full':'')+'"><label>'+esc(label)+'</label>'+inner+'</div>'; }
/* 图片上传控件：prefix 区分发布(pd)/编辑(ed)，dataUrl 为当前已选图片 */
function photoUploadHtml(prefix,emoji,dataUrl,dishId){
  const preview=dataUrl?'<img src="'+dataUrl+'" alt="预览">':'<span class="ph-ic">'+(emoji||'🖼️')+'</span><span class="ph-tip">点击上传菜品实拍图</span>';
  return '<div class="photo-up"><div class="ph-preview" id="'+prefix+'-preview">'+preview+'</div>'
    +'<div class="ph-ctrl"><label class="btn gray sm ph-label">选择图片<input type="file" id="'+prefix+'-photo" accept="image/*" class="ph-file" data-act="photo-pick" data-prefix="'+prefix+'"></label>'
    +'<button type="button" class="btn gray sm" data-act="photo-clear" data-prefix="'+prefix+'" data-id="'+(dishId||'')+'">移除图片</button>'
    +'<span class="ph-hint">支持 JPG/PNG/WEBP，自动压缩，建议 480×300 以上</span></div></div>';
}
/* 压缩上传图片为 dataURL（480×300 居中裁剪，JPEG 0.72） */
function compressPhoto(file,cb){
  if(!file||!file.type.startsWith('image/')){ toast('请选择图片文件','bad'); return; }
  const reader=new FileReader();
  reader.onload=()=>{
    const img=new Image();
    img.onload=()=>{
      const tw=480,th=300,scale=Math.max(tw/img.width,th/img.height);
      const nw=Math.round(img.width*scale),nh=Math.round(img.height*scale);
      const cv=document.createElement('canvas'); cv.width=tw; cv.height=th;
      const cx=cv.getContext('2d');
      cx.drawImage(img,(tw-nw)/2,(th-nh)/2,nw,nh);
      cb(cv.toDataURL('image/jpeg',0.72));
    };
    img.onerror=()=>toast('图片读取失败','bad');
    img.src=reader.result;
  };
  reader.readAsDataURL(file);
}
function applyPhotoPreview(prefix,dataUrl,emoji){
  const box=document.getElementById(prefix+'-preview');
  if(box) box.innerHTML=dataUrl?'<img src="'+dataUrl+'" alt="预览">':'<span class="ph-ic">'+(emoji||'🖼️')+'</span><span class="ph-tip">点击上传菜品实拍图</span>';
}

/* ================= 登录 / 注册 ================= */
function syncUserToLocal(u){
  let existing=DB.users.find(x=>x.id===u.id);
  if(!existing){
    existing={ id:u.id, name:u.name, account:u.account, role:u.role, status:u.status };
    if(u.role==='student'){
      existing.profile={ gender:'女', age:20, height:165, weight:56, activity:1.375, goal:'保持',
        target:1800, prefs:[], avoid:[], allergy:[], notify:true };
    }
    DB.users.push(existing);
  }else{
    existing.name=u.name; existing.account=u.account; existing.role=u.role; existing.status=u.status;
  }
  delete existing.pwd;
  return existing;
}
function renderLogin(){
  const demos=[['student','🎓','学生','202406120135'],['merchant','🏪','商家','merchant02'],['nutritionist','🥗','营养师','nutritionist01'],['admin','⚙️','管理员','admin01']];
  const isReg=AUTH_MODE==='register';
  const REG_META = {
    student: ['学号', '请输入 6~20 位学号', '🎓', '学生'],
    merchant: ['商家账号', '请输入 6~20 位商家账号', '🏪', '商家'],
    nutritionist: ['营养师账号', '请输入 6~20 位营养师账号', '🥗', '营养师']
  };
  const regRole = REG_META[REG_ROLE] ? REG_ROLE : 'student';
  const regMeta = REG_META[regRole];
  const regRoles = ['student', 'merchant', 'nutritionist'].map(r => '<button type="button" class="chip' + (regRole === r ? ' on' : '') + '" data-act="reg-role" data-role="' + r + '">' + REG_META[r][2] + ' ' + REG_META[r][3] + '</button>').join('');
  const form=isReg
    ? '<h2>注册账号</h2><div class="sub">学生 / 商家 / 营养师均可注册；管理员仅保留 1 个预设账号</div>'+
      '<form onsubmit="return false">'+
      '<div class="field"><label>注册身份</label><div style="display:flex;flex-wrap:wrap;gap:8px">'+regRoles+'</div></div>'+
      '<div class="field"><label id="reg-account-label">'+regMeta[0]+'</label><input id="reg-sid" class="input" placeholder="'+regMeta[1]+'" maxlength="20" autocomplete="username"></div>'+
      '<div class="field"><label>密码</label><input id="reg-pwd" class="input" type="password" placeholder="至少 6 位密码" maxlength="64" autocomplete="new-password"></div>'+
      '<div class="field"><label>再次输入密码</label><input id="reg-pwd2" class="input" type="password" placeholder="请再次输入密码" maxlength="64" autocomplete="new-password"></div>'+
      '<div id="auth-error-box"></div><button class="btn block" data-act="register">注 册 并 登 录</button></form>'+
      '<div class="auth-link">已有账号？<a href="javascript:void(0)" data-act="auth-tab" data-mode="login">返回登录</a></div>'+
      '<div class="login-tip">管理员 admin01 不开放注册，统一用账号密码登录</div>'
    : '<h2>登录系统</h2><div class="sub">均衡膳食、吃出好状态，从今天的一餐开始</div>'+
      '<form onsubmit="return false">'+
      '<div class="field"><label>账号</label><input id="login-account" class="input" value="'+esc((DB.users.find(x=>x.id===DEMO.student)||{}).account||'202406120135')+'" placeholder="学号 / 商家 / 营养师 / 管理员账号" autocomplete="username"></div>'+
      '<div class="field"><label>密码</label><input id="login-pwd" class="input" type="password" value="'+ (AUTH_ONLINE?'123456':'') +'" placeholder="请输入密码" autocomplete="current-password"></div>'+
      '<div id="auth-error-box"></div><button class="btn block" data-act="login">登 录</button></form>'+
      '<div class="auth-link">还没有账号？<a href="javascript:void(0)" data-act="auth-tab" data-mode="register">立即注册</a></div>'+
      '<div class="demo-grid">'+demos.map(d=>'<button class="demo-btn" data-act="demo" data-role="'+d[0]+'"><b>'+d[1]+' '+d[2]+'</b><span>'+d[3]+'</span></button>').join('')+'</div>'+
      '<div class="login-tip">演示账号密码均为 123456 · 学生 / 商家 / 营养师可注册，管理员固定 admin01</div>';
  getEl().innerHTML='<div class="login-wrap"><div class="login-hero"><div class="brand">🌿 食养校园</div><h1>吃得明白，<br>活得健康。</h1><p>面向大学生的健康饮食推荐系统：建立健康档案，智能匹配菜品，查询营养、生成食谱、记录打卡并完成校园订餐。</p><div class="hero-points"><div class="hero-point"><b>档案 → 推荐</b><span>依据身体数据与偏好智能匹配</span></div><div class="hero-point"><b>查询 → 食谱</b><span>营养透明，每周均衡搭配</span></div><div class="hero-point"><b>打卡 → 订餐</b><span>记录摄入，一键下单取餐</span></div><div class="hero-point"><b>四方协同</b><span>学生 / 商家 / 营养师 / 管理员</span></div></div></div><div class="login-panel"><div class="login-box"><div class="auth-tabs"><button class="auth-tab '+(isReg?'':'on')+'" data-act="auth-tab" data-mode="login">登录</button><button class="auth-tab '+(isReg?'on':'')+'" data-act="auth-tab" data-mode="register">注册</button></div>'+form+'</div></div></div>';
}
function doLogin(account,pwd){
  if(!account||!pwd){ showAuthError('请输入账号和密码',[!account?'login-account':'login-pwd']); return; }
  if(AUTH_ONLINE){
    api('/api/login',{account,password:pwd}).then(r=>{
      if(!r.data.ok){ showAuthError(r.data.error||'登录失败',['login-account','login-pwd']); return; }
      clearAuthError(); setToken(r.data.token);
      const u=syncUserToLocal(r.data.user);
      DB.currentUserId=u.id; saveDB(); location.hash='#/'+u.role+'/'+NAV[u.role][0][0]; render();
      toast('欢迎回来，'+u.name,'ok');
    });
    return;
  }
  const u=DB.users.find(x=>x.account===account&&(x.pw===pwdDigest(pwd,account)||(account==='202406120135'&&pwd==='123456')));
  if(!u){ showAuthError('账号或密码不正确，请重新输入',['login-account','login-pwd']); return; }
  if(u.status==='已停用'){ showAuthError('该账号已停用，请联系管理员',['login-account']); return; }
  clearAuthError(); DB.currentUserId=u.id; saveDB(); location.hash='#/'+u.role+'/'+NAV[u.role][0][0]; render();
  toast('欢迎回来，'+u.name,'ok');
}
function doRegister(){
  const role=REG_ROLE||'student';
  const sid=val('reg-sid').trim(), pwd=val('reg-pwd'), pwd2=val('reg-pwd2');
  if(!['student','merchant','nutritionist'].includes(role)){ showAuthError('仅支持注册学生、商家或营养师账号',['reg-sid']); return; }
  const isStudent=role==='student';
  if(!/^[0-9A-Za-z]{6,20}$/.test(sid)){ showAuthError((isStudent?'学号':'账号')+'需为 6~20 位数字或字母',['reg-sid']); return; }
  if(pwd.length<6){ showAuthError('密码至少需要 6 位',['reg-pwd']); return; }
  if(pwd.length>64){ showAuthError('密码最多 64 位',['reg-pwd']); return; }
  if(pwd!==pwd2){ showAuthError('两次输入的密码不一致，请重新确认',['reg-pwd2']); return; }
  clearAuthError();
  if(AUTH_ONLINE){
    api('/api/register',{student_id:sid,password:pwd,confirm_password:pwd2,role:role}).then(r=>{
      if(!r.data.ok){ showAuthError(r.data.error||'注册失败',['reg-sid']); return; }
      clearAuthError(); setToken(r.data.token);
      const u=syncUserToLocal(r.data.user);
      DB.currentUserId=u.id; saveDB(); AUTH_MODE='login';
      location.hash='#/'+u.role+'/'+NAV[u.role][0][0]; render();
      toast('注册成功，欢迎加入，'+u.name,'ok');
    });
    return;
  }
  /* 离线单文件演示：学生 / 商家 / 营养师同样可注册并登录（数据仅保存在本机 localStorage） */
  if(DB.users.some(x=>x.account===sid)){ showAuthError('该账号已注册，请直接登录',['reg-sid']); return; }
  const prefix={student:'s',merchant:'m',nutritionist:'n'}[role];
  const namePrefix={student:'同学',merchant:'商家',nutritionist:'营养师'}[role];
  const nu={ id:uid(prefix), name:namePrefix+sid.slice(-4), account:sid, role:role, status:'正常', pw:pwdDigest(pwd,sid) };
  if(role==='student'){
    nu.profile={ gender:'女', age:20, height:165, weight:56, activity:1.375, goal:'保持',
      target:1800, prefs:[], avoid:[], allergy:[], notify:true };
  }
  DB.users.push(nu); DB.currentUserId=nu.id; saveDB(); AUTH_MODE='login';
  location.hash='#/'+nu.role+'/'+NAV[nu.role][0][0]; render();
  toast('注册成功，欢迎加入，'+nu.name,'ok');
}

/* ================= 路由与外壳 ================= */
/* 学生端侧边栏分组：每日打卡独立置顶突出，健康档案归入账户分组 */
const STUDENT_NAV = [
  { title:'营养管理', items:[['home','首页','⌂'],['recommend','个性化推荐','★'],['recipe','每周食谱','▤'],['nutrition','营养查询','▥']] },
  { title:'食堂订餐', items:[['dishes','菜品浏览','▦'],['order','购物车','🛒'],['myorders','我的订单','▤']] },
  { title:'我的账户', items:[['messages','站内消息','✉'],['archive','健康档案','◉'],['profile','个人中心','♙']] }
];
function cartQty(){ const u=user(); return u?cartOf(u.id).reduce((s,i)=>s+i.qty,0):0; }
function navHtml(n,page,unread){
  const cq=n[0]==='order'?cartQty():0;
  return '<div class="nav-item '+(n[0]===page?'on':'')+'" data-act="nav" data-page="'+n[0]+'"><span class="ic">'+n[2]+'</span>'+n[1]
    +(n[0]==='messages'&&unread?'<span class="dot">'+unread+'</span>':'')
    +(cq?'<span class="dot cart-dot">'+cq+'</span>':'')+'</div>';
}
/* 美团式底部购物车栏：仅在「食堂订餐」分组（菜品浏览 / 购物车 / 我的订单）显示，其他页面不显示 */
const CART_BAR_PAGES = STUDENT_NAV.find(g=>g.title==='食堂订餐').items.map(n=>n[0]);
function cartBarHtml(page){
  const u=user(); if(!u||u.role!=='student'||!CART_BAR_PAGES.includes(page)) return '';
  const cart=cartOf(u.id), qty=cart.reduce((s,i)=>s+i.qty,0), total=cart.reduce((s,i)=>s+i.price*i.qty,0);
  const names=cart.map(i=>i.name+(i.qty>1?'×'+i.qty:'')).join('、');
  return '<div class="cart-bar"><div class="cb-inner">'
    +'<button class="cb-icon'+(qty?' has':'')+'" data-act="nav" data-page="order">🛒'+(qty?'<span class="cb-badge">'+qty+'</span>':'')+'</button>'
    +'<div class="cb-info">'+(qty?'<b>'+money(total)+'</b><span>'+esc(names.slice(0,52))+(names.length>52?'…':'')+' · 共 '+qty+' 件</span>':'<b>购物车是空的</b><span>挑几道健康菜品吧</span>')+'</div>'
    +'<button class="btn'+(qty?'':' gray')+'" data-act="nav" data-page="'+(qty?'order':'dishes')+'">'+(qty?'去结算 · 查看购物车':'去选菜')+'</button>'
    +'</div></div>';
}
function renderTopNav(role,page,unread){
  let groups='';
  if(role==='student'){
    groups=STUDENT_NAV.map(g=>'<div class="tn-group"><span class="tn-gt">'+g.title+'</span><div class="tn-items">'+g.items.map(n=>navHtml(n,page,unread)).join('')+'</div></div>').join('');
  }else{
    groups='<div class="tn-group"><span class="tn-gt">功能菜单</span><div class="tn-items">'+NAV[role].map(n=>navHtml(n,page,unread)).join('')+'</div></div>';
  }
  const cta=role==='student'
    ? '<div class="checkin-cta '+(page==='checkin'?'on':'')+'" data-act="nav" data-page="checkin"><span class="ci">✓</span><span class="ct"><b>饮食打卡</b></span><span class="arrow">›</span></div>'
    : '';
  return '<nav class="topnav"><div class="tn-inner"><span class="tn-lead">功能导航</span><div class="tn-groups">'+groups+'</div><div class="tn-right">'+cta+'</div></div></nav>';
}
function render(){
  hideDishHover();
  const u=user();
  if(!u){ renderLogin(); return; }
  let parts=location.hash.replace(/^#\/?/,'').split('/');
  let role=parts[0], page=parts[1];
  if(!NAV[role] || role!==u.role){ location.hash='#/'+u.role+'/'+NAV[u.role][0][0]; return; }
  if(!NAV[role].some(n=>n[0]===page)) page=NAV[role][0][0];
  const navs=NAV[role];
  const unread=DB.messages.filter(m=>m.userId===u.id&&!m.read).length;
  const topnav=renderTopNav(role,page,unread);
  const topbar='<header class="topbar"><div class="logo">食养校园</div><span class="divider"></span><span class="env">大学生健康饮食推荐系统 · 演示环境</span><span class="spacer"></span><div class="user-chip"><div class="avatar">'+esc(u.name.slice(0,1))+'</div><div class="user-meta"><b>'+esc(u.name)+'</b><span>'+ROLE_LABEL[u.role]+'</span></div><button class="icon-btn" data-act="logout">退出</button></div></header>';
  let body='';
  try{ body = role==='student'?studentPage(page) : role==='merchant'?merchantPage(page) : role==='nutritionist'?nutritionistPage(page) : adminPage(page); }
  catch(err){ body='<div class="notice bad">页面渲染异常：'+esc(err.message)+'</div>'; }
  const cartBar=cartBarHtml(page);
  getEl().innerHTML='<div class="shell">'+(role==='student'?pageBackdrop():'')+topbar+topnav+'<main class="main'+(cartBar?' has-cart-bar':'')+'">'+body+'</main>'+cartBar+'</div>';
  updateSelInfo();
  scrollActiveNav();
}
/* 单行导航放不下时横向滚动，切换页面后自动把当前菜单滚到可见区域 */
function scrollActiveNav(){
  const box=document.querySelector('.tn-groups'), el=box&&box.querySelector('.nav-item.on');
  if(!box||!el) return;
  box.scrollLeft=Math.max(0, el.offsetLeft-(box.clientWidth-el.offsetWidth)/2);
}
/* 鼠标按住拖动横向滑动单行导航，隐藏滚动条；拖动后不误触发菜单点击 */
let NAV_DRAG=null, NAV_DRAG_MOVED=false;
document.addEventListener('mousedown',e=>{
  const box=e.target.closest('.tn-groups');
  if(!box||e.button!==0) return;
  NAV_DRAG={box,startX:e.clientX,startLeft:box.scrollLeft};
  NAV_DRAG_MOVED=false;
});
document.addEventListener('mousemove',e=>{
  if(!NAV_DRAG) return;
  const dx=e.clientX-NAV_DRAG.startX;
  if(Math.abs(dx)>4){ NAV_DRAG_MOVED=true; NAV_DRAG.box.classList.add('dragging'); }
  if(NAV_DRAG_MOVED) NAV_DRAG.box.scrollLeft=NAV_DRAG.startLeft-dx;
});
document.addEventListener('mouseup',()=>{
  if(NAV_DRAG){ NAV_DRAG.box.classList.remove('dragging'); NAV_DRAG=null; }
  if(NAV_DRAG_MOVED) setTimeout(()=>{ NAV_DRAG_MOVED=false; },0);
});
window.addEventListener('blur',()=>{ if(NAV_DRAG){ NAV_DRAG.box.classList.remove('dragging'); NAV_DRAG=null; } });
function go(role,page){ location.hash='#/'+role+'/'+page; render(); }

/* ================= 学生端 ================= */
function studentPage(page){
  const u=user();
  switch(page){
    case 'home':{
      const p=u.profile||{}, target=p.target||DB.config.defaultTarget;
      const today=dateStr(0);
      const todayRecs=DB.checkins.filter(c=>c.userId===u.id&&c.date===today);
      const kcal=todayRecs.reduce((s,c)=>s+c.kcal,0);
      const days=new Set(DB.checkins.filter(c=>c.userId===u.id).map(c=>c.date)).size;
      const active=DB.orders.filter(o=>o.userId===u.id&&ORDER_FLOW.slice(0,3).includes(o.status)).length;
      const rec=buildRecommend(u).slice(0,4);
      const over=kcal>target, overBy=kcal-target, pct=Math.min(100,Math.round(kcal/target*100));
      const remain=Math.max(0,target-kcal);
      /* 今日营养素摄入：按打卡菜品的营养数据与份量折算 */
      const nt={protein:0,carb:0,fat:0,fiber:0};
      todayRecs.forEach(c=>{ const d=DB.dishes.find(x=>x.name===c.dish); if(!d) return; const f=(c.grams||150)/150; nt.protein+=d.protein*f; nt.carb+=d.carb*f; nt.fat+=d.fat*f; nt.fiber+=d.fiber*f; });
      Object.keys(nt).forEach(k=>{ nt[k]=Math.round(nt[k]); });
      const goal={protein:Math.round(target*.18/4),carb:Math.round(target*.52/4),fat:Math.round(target*.28/9),fiber:25};
      const C=2*Math.PI*84, MC=2*Math.PI*33;
      const ringSvg='<svg class="er-svg" viewBox="0 0 200 200"><defs>'
        +'<linearGradient id="erGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#8FF0B8"/><stop offset="55%" stop-color="#22B573"/><stop offset="100%" stop-color="#0E8F5B"/></linearGradient>'
        +'<linearGradient id="erWarm" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFC98A"/><stop offset="100%" stop-color="#F59A4E"/></linearGradient></defs>'
        +'<circle class="er-track" cx="100" cy="100" r="84"/>'
        +'<circle class="er-fill" cx="100" cy="100" r="84" stroke="url(#'+(over?'erWarm':'erGrad')+')" stroke-dasharray="'+C.toFixed(1)+'" stroke-dashoffset="'+(C*(1-pct/100)).toFixed(1)+'" transform="rotate(-90 100 100)"/></svg>';
      const energyRing='<div class="energy-ring">'+ringSvg+'<div class="er-center"><span class="er-label">今日摄入</span><b class="er-value"'+(over?' style="color:var(--orange)"':'')+'>'+kcal+'</b><span class="er-unit">/ '+target+' kcal</span><em class="er-pct">'+(over?'超额 '+overBy+' kcal':'目标完成 '+pct+'%')+'</em></div></div>';
      const nutriDefs=[['protein','蛋白质','#22B573'],['carb','碳水化合物','#41A8DC'],['fat','脂肪','#F59A4E'],['fiber','膳食纤维','#9B7BE8']];
      const nutriHtml=nutriDefs.map(x=>{
        const val=nt[x[0]], g=goal[x[0]], q=Math.min(100,Math.round(val/g*100));
        return '<div class="nutri-item"><div class="mini-ring"><svg viewBox="0 0 80 80"><circle class="mr-track" cx="40" cy="40" r="33"/><circle class="mr-fill" cx="40" cy="40" r="33" stroke="'+x[2]+'" stroke-dasharray="'+MC.toFixed(1)+'" stroke-dashoffset="'+(MC*(1-q/100)).toFixed(1)+'" transform="rotate(-90 40 40)"/></svg><b>'+q+'%</b></div>'
          +'<div class="nutri-info"><span>'+x[1]+'</span><b>'+val+' <small>/ '+g+' g</small></b><div class="bar"><i style="width:'+q+'%;background:'+x[2]+'"></i></div></div></div>';
      }).join('');
      const kcalNotice=over?'<div class="notice kcal-over energy-notice"><b>⚠ 今日热量已超额 '+overBy+' kcal</b><br>已摄入 '+kcal+' kcal，超出今日目标 '+target+' kcal，建议晚餐选择低脂清淡菜品或适当增加运动。</div>':'';
      return head('首页','你好，'+u.name+'！今天也要吃得健康哦')+
        '<div class="card energy-hero'+(over?' over':'')+'"><div class="card-h"><h3>今日能量概览</h3><span class="energy-date">'+today+' · 每日目标 '+target+' kcal</span></div>'+
        '<div class="energy-layout"><div class="energy-left">'+energyRing+'<div class="energy-caption">'+(over?'⚠ 已超出今日目标 '+overBy+' kcal，建议晚餐清淡':'还差 '+remain+' kcal 达成今日目标')+'</div></div>'+
        '<div class="energy-right"><div class="energy-sub-t">营养素摄入明细 <span>按今日打卡菜品的营养数据与份量折算</span></div><div class="nutri-grid">'+nutriHtml+'</div>'+kcalNotice+'</div></div></div>'+
        '<div class="grid g3 home-stats">'+statCard('已打卡天数',days,'累计饮食记录天数','✅')+statCard('推荐菜品',DB.dishes.filter(d=>d.status==='已上架').length,'今日可选健康菜品','⭐')+statCard('进行中订单',active,'待取餐或制作中','🛒')+'</div>'+
        '<div class="card home-quick"><div class="card-h"><h3>快捷入口</h3></div><div class="grid g4">'+[['饮食打卡','记录每日三餐','checkin','✓',1],['个性化推荐','按偏好智能匹配','recommend','★'],['每周食谱','一键生成均衡食谱','recipe','▤'],['订餐下单','选餐并模拟支付','order','🛒']].map(q=>'<div class="card quick-item '+(q[4]?'quick-cta':'')+'" style="cursor:pointer;box-shadow:none" data-act="nav" data-page="'+q[2]+'"><div style="font-size:24px">'+q[3]+'</div><b style="display:block;margin:6px 0 2px">'+q[0]+'</b><span style="font-size:11.5px;color:var(--muted)">'+q[1]+'</span></div>').join('')+'</div></div>'+
        '<div class="card home-reco"><div class="card-h"><h3>为你推荐</h3><button class="btn gray sm" data-act="nav" data-page="recommend">查看全部推荐 →</button></div><div class="dish-grid">'+rec.map(r=>dishCard(r.dish,'<div class="reason">'+esc(r.reason)+'</div>')).join('')+'</div></div>';
    }
    case 'archive':{
      const p=u.profile||{};
      const w=+p.weight||56, h=+p.height||165, ag=+p.age||20;
      const bmi=+(w/Math.pow(h/100,2)).toFixed(1);
      const bmiTxt=bmi<18.5?'偏瘦':bmi<24?'正常范围':bmi<28?'偏重':'偏胖';
      const bmr=Math.round(10*w+6.25*h-5*ag+(p.gender==='男'?5:-161));
      const tdee=Math.round(bmr*(+p.activity||1.375));
      const actTxt=({'1.2':'久坐','1.375':'轻度活动','1.55':'中度活动','1.725':'高强度'})[String(p.activity||1.375)]||'轻度活动';
      const targetV=p.target||DB.config.defaultTarget;
      const svg='<svg class="bh-svg" viewBox="0 0 200 340"><defs><linearGradient id="bhGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#8FF0B8"/><stop offset="55%" stop-color="#22B573"/><stop offset="100%" stop-color="#0E8F5B"/></linearGradient></defs>'
        +'<ellipse cx="100" cy="42" rx="23" ry="27" fill="url(#bhGrad)" opacity=".92"/>'
        +'<path d="M93 67 h14 v16 h-14 z" fill="url(#bhGrad)" opacity=".85"/>'
        +'<path d="M78 82 Q100 72 122 82 L130 160 Q100 170 70 160 Z" fill="url(#bhGrad)" opacity=".92"/>'
        +'<path d="M78 84 L57 93 L47 176 L58 181 L69 106 Z" fill="url(#bhGrad)" opacity=".72"/>'
        +'<path d="M122 84 L143 93 L153 176 L142 181 L131 106 Z" fill="url(#bhGrad)" opacity=".72"/>'
        +'<path d="M73 164 L97 164 L94 302 L82 302 Z" fill="url(#bhGrad)" opacity=".85"/>'
        +'<path d="M103 164 L127 164 L118 302 L106 302 Z" fill="url(#bhGrad)" opacity=".85"/>'
        +'<circle cx="100" cy="112" r="5" fill="#fff" opacity=".85"/><circle cx="100" cy="146" r="4" fill="#fff" opacity=".7"/></svg>';
      const pins='<span class="bh-pin p1">① '+esc(p.gender||'女')+' · '+ag+' 岁</span>'
        +'<span class="bh-pin p2">② '+h+' cm / '+w+' kg</span>'
        +'<span class="bh-pin p3">③ BMI '+bmi+'</span>'
        +'<span class="bh-pin p4">④ '+esc(actTxt)+'</span>';
      const metrics=[['BMI 指数',bmi,bmiTxt],['基础代谢 BMR',bmr+' kcal','Mifflin-St Jeor'],['日常消耗 TDEE',tdee+' kcal','基础代谢 × 活动系数'],['每日热量目标',targetV+' kcal',esc(p.goal||'保持')+'目标'],['活动强度',actTxt,'系数 '+(p.activity||1.375)],['三餐配额','25/40/35 %',Math.round(targetV*DB.config.breakfastRatio)+' / '+Math.round(targetV*DB.config.lunchRatio)+' / '+Math.round(targetV*DB.config.dinnerRatio)+' kcal']];
      const bodyHero='<div class="card body-hero"><div class="card-h"><h3>身体数据可视化</h3><span class="canteen-count">依据健康档案实时计算</span></div>'
        +'<div class="bh-layout"><div class="bh-figure">'+svg+pins+'</div><div class="bh-metrics">'
        +metrics.map(m=>'<div class="bh-metric"><span>'+esc(m[0])+'</span><b>'+esc(String(m[1]))+'</b><small>'+esc(m[2])+'</small></div>').join('')
        +'</div></div><div class="bh-note">✓ 修改下方表单并保存后，人体模型旁的各项指标会自动重新计算；BMI 采用中国成年人参考区间（18.5–23.9 为正常）。</div></div>';
      return head('健康档案','完善档案，让推荐更精准')+
        bodyHero+
        '<div class="grid g2 ar-grid">'+
        '<div class="card ar-card"><div class="card-h"><h3>基础身体数据</h3><span class="canteen-count">影响热量与配额计算</span></div>'+
        '<div class="ar-sec"><span class="ar-sec-t">身体指标</span><small>BMI 与基础代谢依据</small></div><div class="form-grid">'+
        formRow('性别','<select id="f-gender" class="input"><option '+(p.gender==='女'?'selected':'')+'>女</option><option '+(p.gender==='男'?'selected':'')+'>男</option></select>')+
        formRow('年龄','<div class="ar-unit"><input id="f-age" class="input" type="number" value="'+esc(p.age||20)+'"><span>岁</span></div>')+
        formRow('身高','<div class="ar-unit"><input id="f-height" class="input" type="number" value="'+esc(p.height||165)+'"><span>cm</span></div>')+
        formRow('体重','<div class="ar-unit"><input id="f-weight" class="input" type="number" step="0.1" value="'+esc(p.weight||56)+'"><span>kg</span></div>')+
        '</div>'+
        '<div class="ar-sec"><span class="ar-sec-t">活动与目标设定</span><small>决定每日热量目标</small></div><div class="form-grid">'+
        formRow('活动强度','<select id="f-activity" class="input"><option value="1.2" '+(p.activity==1.2?'selected':'')+'>久坐（很少运动）</option><option value="1.375" '+(p.activity==1.375?'selected':'')+'>轻度活动（每周1-3次）</option><option value="1.55" '+(p.activity==1.55?'selected':'')+'>中度活动（每周3-5次）</option><option value="1.725" '+(p.activity==1.725?'selected':'')+'>高强度（每周6-7次）</option></select>',true)+
        formRow('健康目标','<select id="f-goal" class="input"><option '+(p.goal==='保持'?'selected':'')+'>保持</option><option '+(p.goal==='减脂'?'selected':'')+'>减脂</option><option '+(p.goal==='增肌'?'selected':'')+'>增肌</option></select>')+
        formRow('每日热量目标','<div class="ar-unit"><input id="f-target" class="input" type="number" value="'+esc(p.target||1800)+'"><span>kcal</span></div><button class="btn gray sm ar-recalc" data-act="recalc">公式重算</button>')+
        '</div><div class="ar-hint">公式重算采用 Mifflin-St Jeor 基础代谢 × 活动系数，并按减脂 −300 / 增肌 +300 kcal 调整。</div></div>'+
        '<div class="card ar-card"><div class="card-h"><h3>饮食偏好与忌口</h3><span class="canteen-count">决定推荐候选集</span></div>'+
        '<div class="ar-sec"><span class="ar-sec-t">饮食偏好</span><small>命中标签加权评分</small></div><div class="cc-wrap">'+checkChipGroup('pref',['低脂','高蛋白','高纤','均衡饮食','控糖'],p.prefs)+'</div>'+
        '<div class="ar-sec"><span class="ar-sec-t">忌口食材</span><small>参与候选集评分</small></div><div class="cc-wrap">'+checkChipGroup('avoid',['花生','乳制品','海鲜','坚果','麸质','大豆'],p.avoid)+'</div>'+
        '<div class="ar-sec"><span class="ar-sec-t danger">过敏原 · 强制过滤</span><small>含该成分的菜品绝不推荐</small></div><div class="cc-wrap">'+checkChipGroup('allergy',['花生','乳制品','海鲜','坚果','麸质','大豆'],p.allergy,'danger')+'</div>'+
        '<div class="ar-sec"><span class="ar-sec-t danger">我不吃的菜品 · 清单</span><small>在菜品浏览点 ♡ 标记 · 点下方菜品可取消</small></div>'+
        '<div class="cc-wrap dislike-list">'+((p.disliked||[]).map(x=>{const dd=dishById(x);return dd?'<button class="dislike-chip" data-act="dislike-del" data-id="'+dd.id+'" title="点击取消不喜欢">'+esc(dd.name)+'<span>×</span></button>':'';}).join('')||'<span class="dislike-empty">还没有不喜欢的菜品，去「菜品浏览」点菜品右上角 ♡ 标记 <button class="btn gray sm" data-act="nav" data-page="dishes">去菜品浏览</button></span>')+'</div>'+
        '<div class="ar-notify"><label class="check-line"><input type="checkbox" id="f-notify" '+(p.notify?'checked':'')+'> 接收推荐与订单提醒</label></div>'+
        '<div class="notice ok" style="margin-top:14px">✓ 过敏原菜品将被强制排除出推荐候选集；忌口偏好参与候选评分。</div><div class="form-act"><button class="btn" data-act="save-archive">保存档案</button></div></div></div>'+
        '<div class="card ar-impact"><div class="card-h"><h3>档案如何影响推荐</h3><span class="canteen-count">保存后立即生效</span></div><div class="grid g3">'+
        [['🛡','安全过滤','过敏原与全局忌口规则优先排除，含禁用成分的菜品不会进入候选集。'],['⚖','营养配额','按目标热量与 25/40/35 三餐比例分配候选，并计算热量贴合度。'],['★','偏好评分','命中偏好标签与高纤菜品获得加权，最终按综合得分排序展示。']].map(x=>'<div class="ar-impact-item"><i>'+x[0]+'</i><b>'+x[1]+'</b><span>'+x[2]+'</span></div>').join('')+
        '</div></div>';
    }
    case 'recommend':{
      const rec=buildRecommend(u);
      const p=u.profile||{}, conf=DB.config;
      const target=p.target||conf.defaultTarget;
      const avoid=[...new Set([].concat(p.avoid||[],p.allergy||[]))];
      const candCount=DB.dishes.filter(d=>d.status==='已上架'&&d.stock>0&&!d.allergens.some(a=>avoid.includes(a))).length;
      let filtered=rec;
      if(UI.tag!=='全部') filtered=filtered.filter(r=>r.dish.tags.includes(UI.tag));
      if(UI.recoMeal!=='全部') filtered=filtered.filter(r=>r.meal===UI.recoMeal);
      if(UI.recoCanteen!=='全部') filtered=filtered.filter(r=>canteensOf(r.dish).includes(UI.recoCanteen));
      const pf=[['每日热量目标',target+' kcal','按 Mifflin-St Jeor 公式与健康目标'],
        ['三餐热量配额','25% / 40% / 35%',Math.round(target*conf.breakfastRatio)+' / '+Math.round(target*conf.lunchRatio)+' / '+Math.round(target*conf.dinnerRatio)+' kcal'],
        ['饮食偏好',(p.prefs||[]).join(' · ')||'暂未设置','命中偏好标签的菜品评分加权'],
        ['忌口与过敏原',avoid.join('、')||'无','过敏原菜品强制排除候选集'],
        ['候选与匹配',candCount+' → '+rec.length+' 道','规则过滤后按偏好评分排序'],
        ['推荐策略','配额 + 评分','评分、偏好、高纤、热量贴合度']];
      const profileCard='<div class="card reco-profile"><div class="card-h"><h3>推荐依据 · 你的营养画像</h3><span class="reco-cnt">已匹配 '+rec.length+' 道 · 当前显示 '+filtered.length+' 道</span></div><div class="reco-pf-grid">'+pf.map(x=>'<div class="reco-pf-item"><span>'+esc(x[0])+'</span><b>'+esc(x[1])+'</b><small>'+esc(x[2])+'</small></div>').join('')+'</div></div>';
      const foot=r=>'<div class="reco-reason"><b>'+esc(r.meal)+'推荐</b>'+esc(r.reason)+'</div><div class="reco-foot"><span class="reco-score">匹配 '+r.score+'%</span><button class="btn sm" data-act="add-cart" data-id="'+r.dish.id+'">＋ 加购</button></div>';
      return head('个性化推荐','依据健康档案、忌口规则与营养配额为你匹配 '+rec.length+' 道菜品',
        '<button class="btn gray" data-act="nav" data-page="archive">调整健康档案</button><button class="btn" data-act="nav" data-page="recipe">生成每周食谱</button>')+
        profileCard+
        '<div class="reco-filters"><div class="rf-row"><span class="rf-label">营养标签</span>'+['全部','低脂','高蛋白','高纤'].map(t=>'<button class="chip '+(UI.tag===t?'on':'')+'" data-act="tag-filter" data-tag="'+t+'">'+t+'</button>').join('')+'</div>'+
        '<div class="rf-row"><span class="rf-label">适配餐次</span>'+['全部','早餐','午餐','晚餐'].map(t=>'<button class="chip '+(UI.recoMeal===t?'on':'')+'" data-act="reco-meal" data-m="'+t+'">'+t+'</button>').join('')+'</div>'+
        '<div class="rf-row"><span class="rf-label">供应食堂</span>'+['全部',...CANTEENS].map(t=>'<button class="chip '+(UI.recoCanteen===t?'on':'')+'" data-act="reco-canteen" data-c="'+esc(t)+'">'+(t==='全部'?'全部食堂':esc(t))+'</button>').join('')+'</div></div>'+
        (filtered.length?'<div class="dish-grid">'+filtered.map(r=>dishCard(r.dish,foot(r))).join('')+'</div>':'<div class="empty"><div class="e-ic">🔍</div>当前筛选条件下没有匹配的菜品，试试放宽条件</div>');
    }
    case 'dishes':{
      let list=DB.dishes.filter(d=>d.status==='已上架');
      if(UI.cat!=='全部') list=list.filter(d=>d.cat===UI.cat);
      if(UI.search) list=list.filter(d=>d.name.includes(UI.search)||d.tags.some(t=>t.includes(UI.search)));
      if(UI.canteen!=='全部') list=list.filter(d=>canteensOf(d).includes(UI.canteen));
      if(UI.sort==='热量低到高') list.sort((a,b)=>a.kcal-b.kcal);
      if(UI.sort==='价格低到高') list.sort((a,b)=>a.price-b.price);
      if(UI.sort==='评分最高') list.sort((a,b)=>b.rating-a.rating);
      const cats=['全部',...new Set(DB.dishes.map(d=>d.cat))];
      const canteenBar='<div class="filters canteen-filter"><span class="cf-label">🏫 食堂</span>'+['全部',...CANTEENS].map(c=>'<button class="chip '+(UI.canteen===c?'on':'')+'" data-act="canteen-filter" data-c="'+esc(c)+'">'+(c==='全部'?'全部食堂':esc(c))+'</button>').join('')+'<span class="cf-hint">同一菜品可在多个食堂供应</span></div>';
      let blocks;
      if(!list.length) blocks='<div class="empty"><div class="e-ic">🍽️</div>没有匹配的菜品</div>';
      else if(UI.canteen!=='全部') blocks='<div class="card canteen-block"><div class="card-h"><h3>🏫 '+esc(UI.canteen)+'</h3><span class="canteen-count">共 '+list.length+' 道在售菜品</span></div><div class="dish-grid">'+list.map(d=>dishCard(d,'',true)).join('')+'</div></div>';
      else blocks=CANTEENS.map(c=>{
        const ds=list.filter(d=>canteensOf(d).includes(c));
        if(!ds.length) return '';
        return '<div class="card canteen-block"><div class="card-h"><h3>🏫 '+esc(c)+'</h3><span class="canteen-count">'+ds.length+' 道在售菜品 · 含跨食堂供应</span></div><div class="dish-grid">'+ds.map(d=>dishCard(d,'',true)).join('')+'</div></div>';
      }).join('');
      return head('菜品浏览','按食堂分区查看菜品；点菜品右上角 ♡ 可标记不喜欢，推荐与周食谱将自动避开')+
        canteenBar+
        '<div class="filters"><input id="dish-search" class="input search" placeholder="搜索菜品或标签" value="'+esc(UI.search)+'"><select id="dish-sort" class="input" style="width:150px"><option>推荐</option><option>热量低到高</option><option>价格低到高</option><option>评分最高</option></select></div>'+
        '<div class="filters">'+cats.map(c=>'<button class="chip '+(UI.cat===c?'on':'')+'" data-act="cat-filter" data-cat="'+c+'">'+esc(c)+'</button>').join('')+'</div>'+
        blocks;
    }
    case 'nutrition':{
      const list=DB.dishes.filter(d=>d.status==='已上架'&&(!UI.nutriSearch||d.name.includes(UI.nutriSearch)));
      const dates=Array.from({length:7},(_,i)=>dateStr(i-6));
      const totals=dates.map(dt=>DB.checkins.filter(c=>c.userId===u.id&&c.date===dt).reduce((s,c)=>s+c.kcal,0));
      const target=(u.profile||{}).target||1800;
      const recent=DB.checkins.filter(c=>c.userId===u.id);
      const protein=recent.reduce((s,c)=>s+Math.round(c.kcal*0.18/4),0);
      return head('营养查询','查询菜品营养数据与本周摄入趋势')+
        '<div class="grid g2"><div class="card"><div class="card-h"><h3>本周热量摄入趋势</h3><span style="font-size:12px;color:var(--muted)">目标 '+target+' kcal/天</span></div>'+chartBars(totals,dates.map(d=>d.slice(5)))+'</div><div class="card"><div class="card-h"><h3>营养目标达成</h3></div>'+[['蛋白质',82],['膳食纤维',64],['热量控制',91],['饮水',70]].map(x=>'<div style="margin-bottom:12px"><div class="nutri-row"><span>'+x[0]+'</span><span>'+x[1]+'%</span></div><div class="bar"><i style="width:'+x[1]+'%"></i></div></div>').join('')+'<div class="notice info" style="margin-top:14px">蛋白质估算摄入 '+protein+' g，本周累计打卡 '+recent.length+' 条。</div></div></div>'+
        '<div class="card"><div class="card-h"><h3>菜品营养成分表</h3><input id="nutri-search" class="input search" placeholder="搜索菜品" value="'+esc(UI.nutriSearch)+'"></div><div class="tbl-wrap"><table><thead><tr><th>菜品</th><th>热量(kcal)</th><th>蛋白质(g)</th><th>碳水(g)</th><th>脂肪(g)</th><th>膳食纤维(g)</th><th>标签</th></tr></thead><tbody>'+list.map(d=>'<tr><td><b class="dish-hl" data-dish-hover="'+d.id+'">'+esc(d.name)+'</b><span class="sub">'+esc(d.shop)+' · '+canteenTags(d)+'</span></td><td>'+d.kcal+'</td><td>'+d.protein+'</td><td>'+d.carb+'</td><td>'+d.fat+'</td><td>'+d.fiber+'</td><td>'+(d.tags||[]).map(t=>'<span class="tag">'+esc(t)+'</span>').join('')+'</td></tr>').join('')+'</tbody></table></div></div>';
    }
    case 'recipe':{
      const plan=DB.plans[u.id];
      const draft=pendingPlanOf(u.id);
      const previewBanner=draft
        ? '<div class="card" style="margin-bottom:16px;border-left:4px solid var(--orange);background:linear-gradient(115deg,#FFF9F1,#FFFDF9)"><div class="card-h"><h3>👀 新食谱预览 · 等待营养师复核</h3><span class="canteen-count">'+reviewLevelTag(draft.reviewLevel)+' · 第 '+(draft.round||1)+' 套</span></div>'+
          '<div style="font-size:13px;line-height:1.8;color:var(--ink-2)">你于 '+esc(draft.createdAt)+' 生成了一套新食谱（'+esc(draft.range)+'），目前仅作<b>预览</b>，<b>尚未生效</b>。下方展示的仍是你当前已发布的食谱，每日食谱也不会改变；须经营养师复核通过并发布后，新食谱才会正式替换。</div>'+
          '<div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" data-act="plan-preview">查看新食谱预览</button><button class="btn gray sm" data-act="gen-week">↻ 再换一套预览</button><button class="btn r sm" data-act="plan-cancel">取消更换食谱</button></div></div>'
        : '';
      if(!plan) return head('每周食谱','系统按营养配额生成的七日三餐搭配','<button class="btn" data-act="gen-week">↻ 换一套食谱</button>')+previewBanner+
        '<div class="card plan-empty"><div class="empty"><div class="e-ic">▦</div><b>'+(draft?'新食谱预览待营养师发布':'还没有属于你的周食谱')+'</b><p>'+(draft?'你已生成一套新食谱预览，营养师复核通过并发布后即成为你的每周食谱与每日食谱；若不想更换可点「取消更换食谱」。':'系统将依据健康档案、忌口规则与三餐热量配额，生成七日均衡搭配预览，经营养师复核发布后生效。')+'</p><div style="margin-top:18px;display:flex;gap:8px;flex-wrap:wrap;justify-content:center">'+(draft?'<button class="btn" data-act="plan-preview">查看新食谱预览</button><button class="btn r" data-act="plan-cancel">取消更换食谱</button>':'<button class="btn" data-act="gen-week">一键生成每周食谱</button>')+'</div></div></div>';
      const dayNames=['周一','周二','周三','周四','周五','周六','周日'];
      const meals=['早餐','午餐','晚餐'], conf=DB.config;
      const target=(u.profile||{}).target||conf.defaultTarget;
      const all=plan.days.flatMap(day=>meals.map(m=>dishById(day.meals[m])).filter(Boolean));
      const uniq=new Set(all.map(d=>d.id)).size;
      const cts=new Set(all.flatMap(d=>canteensOf(d)));
      const dayKcals=plan.days.map(day=>meals.reduce((s,m)=>{const d=dishById(day.meals[m]);return s+(d?d.kcal:0);},0));
      const avg=Math.round(dayKcals.reduce((a,b)=>a+b,0)/7);
      const fit=dayKcals.filter(k=>Math.abs(k-target)/target<=.15).length;
      if(UI.planDay==='') UI.planDay='0';
      const sel=Math.max(0,Math.min(6,+UI.planDay)), selDay=plan.days[sel];
      const stats='<div class="grid g4 plan-stats">'+statCard('日均热量',avg+'<span style="font-size:13px;color:var(--muted)"> kcal</span>','目标 '+target+' kcal / 天','🔥')+statCard('菜品丰富度',uniq+'<span style="font-size:13px;color:var(--muted)"> 道</span>','本周共 '+all.length+' 餐次','🍽️')+statCard('覆盖食堂',cts.size+'<span style="font-size:13px;color:var(--muted)"> 个</span>','跨食堂可选餐','🏫')+statCard('配额达标',fit+'<span style="font-size:13px;color:var(--muted)"> / 7 天</span>','日热量偏差 ≤ 15%','✓')+'</div>';
      const flowSteps=[['生成食谱预览','done'],['营养师复核'+(draft?'（进行中）':''),draft?'now':'done'],['复核通过并发布生效',draft?'':'done']];
      const flow='<div class="plan-flow">'+flowSteps.map((s,i)=>'<div class="pf-step '+s[1]+'"><span class="pf-dot">'+(s[1]==='done'?'✓':i+1)+'</span><b>'+s[0]+'</b></div>').join('')+'</div>';
      const dayBar='<div class="plan-days">'+plan.days.map((day,i)=>'<button class="plan-day '+(i===sel?'on':'')+'" data-act="plan-day" data-i="'+i+'"><span>'+dayNames[i]+'</span><b>'+day.date.slice(5)+'</b><small>'+dayKcals[i]+' kcal</small><i style="width:'+Math.min(100,Math.round(dayKcals[i]/target*100))+'%"></i></button>').join('')+'</div>';
      const mealCards='<div class="plan-meals">'+meals.map((m,mi)=>{
        const d=dishById(selDay.meals[m]); if(!d) return '<div class="card plan-meal"><div class="empty">本餐暂无安排</div></div>';
        const quota=Math.round(target*[conf.breakfastRatio,conf.lunchRatio,conf.dinnerRatio][mi]);
        return '<div class="card plan-meal"><div class="pm-pic">'+dishPicBox(d,false)+'</div><div class="pm-body">'+
          '<div class="pm-top"><span class="pm-meal">'+m+'</span><span class="pm-kcal">'+d.kcal+' <small>kcal · 配额 '+quota+'</small></span></div>'+
          '<b class="pm-name dish-hl" data-dish-hover="'+d.id+'">'+esc(d.name)+'</b>'+
          '<div class="pm-tags">'+(d.tags||[]).map(t=>'<span class="tag">'+esc(t)+'</span>').join('')+canteenTags(d)+'</div>'+
          '<div class="pm-nutri">'+[['蛋白质',d.protein],['碳水',d.carb],['脂肪',d.fat],['膳食纤维',d.fiber]].map(n=>'<span><b>'+n[1]+'</b> '+n[0]+'</span>').join('')+'</div>'+
          '<p class="pm-desc">'+esc(d.desc)+'</p>'+
          '<div class="pm-act"><button class="btn gray sm" data-act="dish-detail" data-id="'+d.id+'">营养详情</button><button class="btn sm" data-act="add-cart" data-id="'+d.id+'">＋ 加入购物车</button><button class="btn gray sm" data-act="nav" data-page="checkin">去打卡</button></div>'+
        '</div></div>';
      }).join('')+'</div>';
      const matrix='<div class="card plan-matrix"><div class="card-h"><h3>七日总览</h3><span class="canteen-count">点击菜品查看营养详情</span></div><div class="tbl-wrap"><table class="week-table"><thead><tr><th>餐次</th>'+dayNames.map((d,i)=>'<th>'+d+'<span class="sub">'+plan.days[i].date.slice(5)+'</span></th>').join('')+'</tr></thead><tbody>'+meals.map(m=>'<tr><td>'+m+'</td>'+plan.days.map(day=>{const d=dishById(day.meals[m]);return '<td class="meal-cell" data-act="dish-detail" data-id="'+(d?d.id:'')+'" data-dish-hover="'+(d?d.id:'')+'">'+(d?d.emoji+' '+esc(d.name)+'<span class="meal-cts">'+d.kcal+' kcal · '+canteenMarks(d)+'</span>':'—')+'</td>';}).join('')+'</tr>').join('')+'</tbody></table></div></div>';
      const an=planAnalysis(plan,u), badLines=an.lines.filter(x=>x.indexOf('⚠')===0).length;
      const analysisCard='<div class="card" style="margin-top:16px"><div class="card-h"><h3>详细营养分析</h3><span class="assist-badge '+(badLines?'warn':'ok')+'">'+(badLines?'⚠ '+badLines+' 项需留意':'✓ 全部核验通过')+'</span></div>'+
        '<div class="rp-analysis">'+an.lines.map(x=>'<div class="rp-line'+(x.indexOf('⚠')===0?' warn':'')+'">'+esc(x)+'</div>').join('')+'</div></div>';
      const ar=plan.check||{result:'已通过',points:['已按健康档案与忌口规则完成核对'],time:plan.createdAt};
      const chkCard='<div class="card chk-card"><div class="card-h"><h3>营养规则核验 · '+esc(ar.result)+'并发布生效</h3><span class="canteen-count">'+reviewLevelTag(plan.reviewLevel)+' · 第 '+(plan.round||1)+' 套 · '+esc(ar.time)+'</span></div>'+
        '<div class="chk-pts">'+ar.points.map(x=>'<div class="chk-pt">'+esc(x)+'</div>').join('')+'</div>'+
        '<div class="chk-foot">当前显示的是营养师已复核发布的生效食谱；点击「换一套食谱」会先生成新食谱预览，须经营养师复核通过并发布后，每周食谱与每日食谱才会更换。不喜欢某道菜？在「菜品浏览」点菜品右上角 ♡ 标记，个性化推荐与下次生成的食谱预览都会避开它。</div></div>';
      return head('每周食谱',plan.range+' · 已发布生效',
        '<button class="btn" data-act="gen-week">↻ 换一套食谱</button>')+
        previewBanner+matrix+stats+analysisCard+flow+chkCard+
        '<div class="card plan-day-card"><div class="card-h"><h3>'+dayNames[sel]+' · '+selDay.date+' 三餐安排</h3><span class="canteen-count">当日 '+dayKcals[sel]+' kcal / 目标 '+target+' kcal</span></div>'+dayBar+mealCards+'</div>'+
        '<div class="notice info" style="margin-top:16px">食谱按早餐 '+Math.round(conf.breakfastRatio*100)+'% / 午餐 '+Math.round(conf.lunchRatio*100)+'% / 晚餐 '+Math.round(conf.dinnerRatio*100)+'% 的热量配额生成，每个餐次使用独立候选池轮换，过滤你的过敏原与忌口食材。</div>';
    }
    case 'checkin':{
      const today=dateStr(0);
      const recs=DB.checkins.filter(c=>c.userId===u.id).sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time));
      const dates=[...new Set(recs.map(c=>c.date))];
      if(!UI.checkinDate || !dates.includes(UI.checkinDate)) UI.checkinDate=dates[0]||today;
      const sel=UI.checkinDate;
      const dayRecs=recs.filter(c=>c.date===sel);
      const dayKcal=dayRecs.reduce((s,c)=>s+c.kcal,0);
      /* 今日食谱推荐：优先取每周食谱当天三餐，否则用智能推荐 */
      const plan=DB.plans[u.id];
      const dayPlan=plan?plan.days.find(d=>d.date===today):null;
      let recoMeals={早餐:[],午餐:[],晚餐:[]}, recoFrom='';
      if(dayPlan){
        ['早餐','午餐','晚餐'].forEach(m=>{const d=dishById(dayPlan.meals[m]); if(d) recoMeals[m].push(d);});
        recoFrom='来自你的「每周食谱」今日推荐，点选即可一键打卡';
      }else{
        buildRecommend(u).forEach(r=>{ if(recoMeals[r.meal].length<2) recoMeals[r.meal].push(r.dish); });
        recoFrom='今日暂无已生成食谱，以下按你的健康档案智能推荐';
      }
      const recoHtml=['早餐','午餐','晚餐'].map(m=>'<div class="reco-line"><div class="reco-meal">'+m+'</div><div class="reco-items">'+
        (recoMeals[m].length?recoMeals[m].map(d=>'<button type="button" class="reco-pick" data-act="ck-pick" data-meal="'+m+'" data-dish="'+d.id+'" data-dish-hover="'+d.id+'"><span class="rp-emoji">'+d.emoji+'</span><span class="rp-name">'+esc(d.name)+'</span><span class="rp-kcal">'+d.kcal+' kcal</span><span class="rp-tag">点此填入</span></button>').join(''):'<span style="font-size:12px;color:var(--muted)">暂无推荐</span>')+
        '</div></div>').join('');
      const portionBtns=[[100,'小份'],[150,'标准'],[200,'大份'],[250,'加量']].map(([g,lb])=>'<button type="button" class="chip ck-portion'+(g===150?' on':'')+'" data-act="ck-portion" data-g="'+g+'">'+lb+' '+g+'g</button>').join('');
      const mealIcons={早餐:'🌅',午餐:'☀️',晚餐:'🌙'};
      const mealOrder=['早餐','午餐','晚餐'];
      const detailHtml=mealOrder.map(m=>{
        const list=dayRecs.filter(c=>c.meal===m);
        return '<div class="ck-meal-block"><div class="ck-meal-label"><span class="ckm-name">'+(mealIcons[m]||'')+' '+m+'</span><span class="ckm-kcal">'+(list.length?list.reduce((s,c)=>s+c.kcal,0)+' kcal':'未打卡')+'</span></div>'+
          (list.length?'<div class="ck-rows">'+list.map(c=>'<div class="ck-row"><div class="ck-food"><b class="dish-hl" data-dish-hover="'+esc((DB.dishes.find(x=>x.name===c.dish)||{}).id||'')+'">'+esc(c.dish)+'</b>'+(c.note?'<span class="ck-note">'+esc(c.note)+'</span>':'')+'</div><span class="ck-meta">'+c.grams+'g · '+c.kcal+' kcal</span><button class="btn gray sm" data-act="checkin-del" data-id="'+c.id+'">删除</button></div>').join('')+'</div>':'<div class="ck-empty">该餐次暂无打卡</div>')+'</div>';
      }).join('');
      const target=(u.profile||{}).target||DB.config.defaultTarget;
      const todayKcal=recs.filter(c=>c.date===today).reduce((s,c)=>s+c.kcal,0);
      const todayOver=todayKcal>target;
      const overBanner=todayOver
        ? '<div class="notice kcal-over" style="margin-bottom:16px"><b>⚠ 今日热量已超额 '+(todayKcal-target)+' kcal</b> · 今日已摄入 '+todayKcal+' kcal，超出目标 '+target+' kcal，建议接下来选择低脂清淡的菜品，或适当增加运动。</div>'
        : '';
      return head('饮食打卡','记录每日三餐，追踪营养摄入')+overBanner+
        '<div class="grid g2">'+
        '<div class="card"><div class="card-h"><h3>新增打卡</h3><span class="lock-tip">日期锁定当天 · 不可修改</span></div><div class="form-grid">'+
        formRow('打卡日期','<div class="date-locked">'+today+' <span>仅可记录当天</span></div>')+
        formRow('餐次','<select id="ck-meal" class="input"><option>早餐</option><option>午餐</option><option>晚餐</option></select>')+
        formRow('菜品','<select id="ck-dish" class="input" data-dish-hover-select="1">'+DB.dishes.filter(d=>d.status==='已上架').map(d=>'<option value="'+d.id+'" title="'+esc(d.name)+' · '+d.kcal+' kcal · 蛋白质 '+d.protein+'g · '+canteensOf(d).join('/')+'">'+esc(d.name)+' · '+d.kcal+'kcal</option>').join('')+'</select><div class="ck-sel-info" id="ck-sel-info"></div>',true)+
        '<div class="field full"><label>份量（选档位或手动微调）</label><div class="portion-row">'+portionBtns+'</div><input id="ck-grams" class="input" type="number" value="150" style="margin-top:9px"></div>'+
        formRow('备注','<input id="ck-note" class="input" placeholder="选填，如：少油">')+
        '</div><div class="form-act"><button class="btn" data-act="checkin-add">提交打卡</button></div></div>'+
        '<div class="card"><div class="card-h"><h3>今日食谱推荐 · 一键填入</h3></div>'+
        '<div class="reco-box"><div class="reco-hint">'+esc(recoFrom)+'</div>'+recoHtml+'</div>'+
        '<div class="notice ok" style="margin-top:14px">✓ 打卡日期固定为当天，保证每日饮食记录真实、不可补填或篡改。</div>'+
        '</div></div>'+
        '<div class="card ck-record-card"><div class="card-h"><h3>最近记录</h3><span style="font-size:12px;color:var(--muted)">共 '+dates.length+' 天 · 点选左侧日期查看当天早中晚</span></div>'+
        (recs.length?'<div class="ck-split"><div class="ck-dates">'+dates.map(dt=>{
          const dr=recs.filter(c=>c.date===dt), k=dr.reduce((s,c)=>s+c.kcal,0);
          return '<button type="button" class="ck-day '+(dt===sel?'on':'')+'" data-act="checkin-day" data-date="'+dt+'"><b>'+dt+'</b><span>'+dr.length+' 餐 · '+k+' kcal</span></button>';
        }).join('')+'</div><div class="ck-detail"><div class="ck-detail-h"><div class="ck-detail-date"><span class="cdd-day">'+sel+'</span><span class="cdd-count">'+dayRecs.length+' 条记录</span></div><span class="ck-detail-total">当日合计 <b>'+dayKcal+'</b> kcal</span></div>'+detailHtml+'</div></div>':'<div class="empty">暂无打卡记录</div>')+
        '</div>';
    }
    case 'order':{
      const cart=cartOf(u.id);
      const goods=cart.reduce((s,i)=>s+i.price*i.qty,0);
      const qty=cart.reduce((s,i)=>s+i.qty,0);
      const co=UI.co;
      const delivery=co.delivery||'食堂自取';
      const fee=delivery==='配送到宿舍'?2:0;
      const R=(k,d)=>(co[k]!==undefined&&co[k]!==''?co[k]:(d||''));
      const receiver=R('receiver',u.name||''), phone=R('phone',u.phone||''), dorm=R('dorm',u.dorm||'');
      const shop=R('shop','第三食堂 2 号窗口'), ptime=R('time','立即取餐（约 15 分钟）');
      const note=R('note',''), payMethod=R('pay','校园卡');
      const windows=['第三食堂 2 号窗口','第三食堂 1 号窗口','第二食堂 1 号窗口','第二食堂 3 号窗口','第一食堂 4 号窗口','第一食堂 2 号窗口'];
      const times=['立即取餐（约 15 分钟）','11:30 - 12:00','12:00 - 12:30','12:30 - 13:00','17:30 - 18:00','18:00 - 18:30'];
      const cartTable=cart.length
        ? '<div class="tbl-wrap"><table><thead><tr><th>菜品</th><th>单价</th><th>数量</th><th>小计</th><th></th></tr></thead><tbody>'
          +cart.map(i=>'<tr><td><span class="dish-hl" data-dish-hover="'+i.dishId+'">'+esc(i.name)+'</span><span class="sub">'+canteenTags(dishById(i.dishId))+'</span></td><td>'+money(i.price)+'</td><td><button class="btn gray sm" data-act="qty-dec" data-id="'+i.dishId+'">−</button> '+i.qty+' <button class="btn gray sm" data-act="qty-inc" data-id="'+i.dishId+'">＋</button></td><td>'+money(i.price*i.qty)+'</td><td><button class="btn gray sm" data-act="cart-remove" data-id="'+i.dishId+'">移除</button></td></tr>').join('')
          +'</tbody></table></div>'
        : '<div class="empty"><div class="e-ic">🛒</div>购物车是空的，先去挑选几道健康菜品吧<div style="margin-top:16px"><button class="btn" data-act="nav" data-page="dishes">浏览菜品</button></div></div>';
      const contact='<div class="co-sec-t"><span>①</span> 联系人信息</div><div class="form-grid">'
        +formRow('收货人姓名','<input id="co-receiver" class="input" placeholder="请输入姓名" value="'+esc(receiver)+'">')
        +formRow('联系电话','<input id="co-phone" class="input" placeholder="11 位手机号" maxlength="11" value="'+esc(phone)+'">')
        +formRow('取餐方式','<select id="co-delivery" class="input"><option'+(delivery==='食堂自取'?' selected':'')+'>食堂自取</option><option'+(delivery==='配送到宿舍'?' selected':'')+'>配送到宿舍</option></select>')
        +(delivery==='配送到宿舍'
          ? formRow('宿舍地址','<input id="co-dorm" class="input" placeholder="楼栋 / 房间号" value="'+esc(dorm)+'">',true)
          : formRow('取餐窗口','<select id="co-shop" class="input">'+windows.map(w=>'<option'+(w===shop?' selected':'')+'>'+w+'</option>').join('')+'</select>',true))
        +'</div><div class="co-sec-t"><span>②</span> 时间与备注</div><div class="form-grid">'
        +formRow('取餐时间','<select id="co-time" class="input">'+times.map(t=>'<option'+(t===ptime?' selected':'')+'>'+t+'</option>').join('')+'</select>')
        +formRow('订单备注','<input id="co-note" class="input" placeholder="选填，如：少油、不要香菜" value="'+esc(note)+'">')
        +'</div>'+(delivery==='配送到宿舍'?'<div class="notice info" style="margin-top:12px">配送到宿舍将收取 '+money(2)+' 配送费，预计 20 分钟内送达。</div>':'');
      const payHtml='<div class="co-sec-t"><span>③</span> 支付方式</div><div class="co-pays">'
        +[['校园卡','🎓','校园卡余额扣款（模拟）'],['微信支付（模拟）','💬','扫码支付，不产生真实交易'],['支付宝（模拟）','🅰️','扫码支付，不产生真实交易']].map(x=>
          '<label class="co-pay '+(payMethod===x[0]?'on':'')+'"><input type="radio" name="co-pay-r" value="'+x[0]+'"'+(payMethod===x[0]?' checked':'')+'><span class="cp-ic">'+x[1]+'</span><span><b>'+x[0]+'</b><small>'+x[2]+'</small></span></label>').join('')
        +'</div>';
      return head('购物车','确认菜品、填写收货信息后提交订单（模拟支付，不产生真实交易）',
        '<button class="btn gray" data-act="nav" data-page="dishes">继续选菜</button><button class="btn gray" data-act="nav" data-page="myorders">我的订单</button>')
        +'<div class="co-layout"><div class="co-main">'
        +'<div class="card"><div class="card-h"><h3>已选菜品</h3><span style="font-size:12px;color:var(--muted)">共 '+qty+' 件 · '+cart.length+' 道菜</span></div>'+cartTable+'</div>'
        +'<div class="card"><div class="card-h"><h3>收货与取餐信息</h3><span style="font-size:12px;color:var(--muted)">带 * 为必填</span></div>'+contact+'</div>'
        +'<div class="card"><div class="card-h"><h3>支付方式</h3></div>'+payHtml+'</div>'
        +'</div><div class="co-side"><div class="card co-summary"><div class="card-h"><h3>订单确认</h3></div>'
        +'<div class="co-sum-row"><span>商品金额</span><b>'+money(goods)+'</b></div>'
        +'<div class="co-sum-row"><span>配送费</span><b>'+(fee?money(fee):'免配送费')+'</b></div>'
        +'<div class="co-sum-row"><span>菜品件数</span><b>'+qty+' 件</b></div>'
        +'<div class="co-sum-total"><span>应付合计</span><b>'+money(goods+fee)+'</b></div>'
        +'<div class="co-sum-tip">取餐方式：'+esc(delivery)+' · 支付方式：'+esc(payMethod)+'</div>'
        +(cart.length?'<button class="btn o block" data-act="checkout">提交订单并完成支付</button>':'<button class="btn gray block" data-act="nav" data-page="dishes">去挑选菜品</button>')
        +'<div class="notice info" style="margin-top:14px;font-size:11.5px">演示环境：支付为模拟流程，不产生真实交易与扣款；订单信息仅保存在本机浏览器。提交后可在「我的订单」查询进度。</div>'
        +'</div></div></div>';
    }
    case 'myorders':{
      const all=DB.orders.filter(o=>o.userId===u.id).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
      const st=UI.myOrderStatus||'全部', kw=(UI.myOrderSearch||'').trim();
      let list=st==='全部'?all:all.filter(o=>o.status===st);
      if(kw) list=list.filter(o=>o.id.includes(kw)||(o.items||[]).some(i=>i.name.includes(kw))||String(o.receiver||'').includes(kw)||String(o.address||'').includes(kw));
      const active=all.filter(o=>ORDER_FLOW.slice(0,3).includes(o.status)).length;
      const done=all.filter(o=>o.status==='已完成').length;
      const spent=all.filter(o=>o.status==='已完成').reduce((s,o)=>s+(o.payAmount||o.total),0);
      const chips=['全部','已下单','制作中','待取餐','已完成','已取消'];
      const cards=list.length?list.map(o=>{
        const open=UI.myOrderOpen===o.id;
        const fee=o.deliveryFee||0, pay=o.payAmount||(o.total+fee);
        const items=(o.items||[]).map(i=>'<div class="mso-item"><span class="dish-hl" data-dish-hover="'+i.dishId+'">'+esc(i.name)+'</span><span class="mso-qty">×'+i.qty+'</span><span class="mso-ip">'+money(i.price*i.qty)+'</span></div>').join('');
        const meta=['<span class="mso-m">👤 '+esc(o.receiver||u.name)+' · '+esc(o.phone||'未填手机')+'</span>',
          '<span class="mso-m">📍 '+esc(o.delivery||'食堂自取')+' · '+esc(o.address||o.shop||'—')+'</span>',
          '<span class="mso-m">🕒 '+esc(o.pickupTime||'按商家出餐')+'</span>',
          '<span class="mso-m">💳 '+esc(o.payMethod||'校园卡')+'</span>'].join('');
        return '<div class="mso-card"><div class="mso-head"><div><b>'+esc(o.id)+'</b><span>'+esc(o.createdAt)+'</span></div><div class="mso-hr">'+statusTag(o.status)+'<b>'+money(pay)+'</b></div></div>'
          +'<div class="mso-items">'+items+'</div>'
          +'<div class="mso-meta">'+meta+'</div>'
          +(o.note?'<div class="mso-note">备注：'+esc(o.note)+'</div>':'')
          +(open?'<div class="mso-detail"><div class="mso-dt-row"><span>下单时间</span><b>'+esc(o.createdAt)+'</b></div><div class="mso-dt-row"><span>取餐 / 收货信息</span><b>'+esc(o.receiver||'—')+' · '+esc(o.phone||'—')+' · '+esc(o.address||o.shop||'—')+'</b></div><div class="mso-dt-row"><span>取餐方式 / 时间</span><b>'+esc(o.delivery||'食堂自取')+' · '+esc(o.pickupTime||'按商家出餐')+'</b></div><div class="mso-dt-row"><span>商品金额</span><b>'+money(o.total)+'</b></div><div class="mso-dt-row"><span>配送费</span><b>'+(fee?money(fee):'免配送费')+'</b></div><div class="mso-dt-row"><span>实付金额</span><b style="color:var(--red)">'+money(pay)+'</b></div></div>':'')
          +'<div class="timeline">'+ORDER_FLOW.map((x,i)=>'<div class="tl-step '+(ORDER_FLOW.indexOf(o.status)>=i?'done':'')+'"><div class="tl-dot">'+(i+1)+'</div><span>'+x+'</span></div>').join('')+'</div>'
          +'<div class="mso-foot"><button class="btn gray sm" data-act="myorder-toggle" data-id="'+o.id+'">'+(open?'收起详情':'查看详情')+'</button>'
          +'<span class="mso-sp"></span>'
          +(o.status==='已下单'?'<button class="btn gray sm" data-act="order-cancel" data-id="'+o.id+'">取消订单</button>':'')
          +'<button class="btn sm" data-act="order-rebuy" data-id="'+o.id+'">再来一单</button></div></div>';
      }).join(''):'<div class="empty"><div class="e-ic">📋</div>没有符合条件的订单<div style="margin-top:16px"><button class="btn" data-act="nav" data-page="dishes">去选菜</button></div></div>';
      return head('我的订单','查询订单状态、收货信息与消费明细',
        '<button class="btn" data-act="nav" data-page="order">去购物车</button>')
        +'<div class="grid g4">'+statCard('累计订单',all.length,'全部历史订单','📋')+statCard('进行中',active,'已下单 / 制作中 / 待取餐','⏳')+statCard('已完成',done,'已完成的订单','✅')+statCard('累计消费',money(spent),'仅统计已完成订单','💰')+'</div>'
        +'<div class="card" style="margin-top:16px"><div class="mso-filters"><div class="mso-chips">'+chips.map(c=>'<button class="chip '+(st===c?'on':'')+'" data-act="myorder-filter" data-s="'+c+'">'+c+(c==='全部'?' '+all.length:'')+'</button>').join('')+'</div><input id="myorder-search" class="input mso-search" placeholder="搜索订单号 / 菜品名 / 收货人" value="'+esc(UI.myOrderSearch)+'"></div>'+cards+'</div>';
    }
    case 'messages':{
      const list=DB.messages.filter(m=>m.userId===u.id);
      return head('站内消息','推荐提醒、订单通知与营养师建议',
        '<button class="btn gray" data-act="msg-readall">全部标记已读</button>')+
        (list.length?'<div class="card">'+list.map(m=>'<div style="display:flex;gap:14px;padding:14px 0;border-bottom:1px solid var(--line);'+(m.read?'opacity:.62':'')+'"><div style="font-size:24px">'+(m.read?'✉️':'📩')+'</div><div style="flex:1"><div style="display:flex;justify-content:space-between;gap:10px"><b>'+esc(m.title)+'</b><span style="font-size:11px;color:var(--muted)">'+m.time+'</span></div><div style="font-size:12.5px;color:var(--ink-2);margin-top:4px">'+esc(m.body)+'</div></div>'+(m.read?'':'<button class="btn gray sm" data-act="msg-read" data-id="'+m.id+'">标记已读</button>')+'</div>').join('')+'</div>':'<div class="empty">暂无消息</div>');
    }
    case 'profile':{
      const mine=DB.orders.filter(o=>o.userId===u.id);
      const ckDays=new Set(DB.checkins.filter(c=>c.userId===u.id).map(c=>c.date)).size;
      const filled=[u.phone,u.dorm,u.college,u.major,u.grade,u.email].filter(Boolean).length;
      const pct=Math.round(filled/6*100);
      const fields=[['phone','手机号','如 13800138000'],['dorm','宿舍地址','楼栋 / 房间号'],['college','学院',''],['major','专业',''],['grade','年级','如 2024 级'],['email','校园邮箱',''],['emergency','紧急联系人','姓名 + 电话']];
      const hero='<div class="card profile-hero"><div class="pf-avatar">'+esc(u.name.slice(0,1))+'</div><div class="pf-id"><b>'+esc(u.name)+'</b><span>'+esc(u.account)+' · '+ROLE_LABEL[u.role]+'</span><small>'+esc([u.college,u.major,u.grade].filter(Boolean).join(' · ')||'完善学院与专业信息，让档案更完整')+'</small></div><div class="pf-complete"><b>资料完整度 '+pct+'%</b><div class="bar"><i style="width:'+pct+'%"></i></div><span>已填写 '+filled+' / 6 项联系与学籍信息</span></div></div>';
      const form='<div class="card"><div class="card-h"><h3>基本资料</h3><span class="canteen-count">信息仅保存在本机浏览器</span></div><div class="form-grid">'+
        formRow('昵称','<input id="pf-name" class="input" value="'+esc(u.name)+'">')+
        formRow('账号（学号）','<input class="input" value="'+esc(u.account)+'" disabled>')+
        formRow('角色','<input class="input" value="'+ROLE_LABEL[u.role]+'" disabled>')+
        fields.map(f=>formRow(f[1],'<input id="pf-'+f[0]+'" class="input" value="'+esc(u[f[0]]||'')+'"'+(f[2]?' placeholder="'+esc(f[2])+'"':'')+'>')).join('')+
        formRow('消息通知','<label class="check-line"><input type="checkbox" id="pf-notify" '+((u.profile||{}).notify?'checked':'')+'> 接收推荐与订单提醒</label>',true)+
        '</div><div class="form-act"><button class="btn" data-act="save-profile">保存资料</button><button class="btn gray" data-act="nav" data-page="archive">去完善健康档案</button></div></div>';
      const overview='<div class="card"><div class="card-h"><h3>账户概览</h3></div><div class="grid g2 pf-stats">'+
        statCard('累计订单',mine.length,'含已完成订单','📦')+statCard('累计消费',money(mine.reduce((s,o)=>s+o.total,0)),'模拟金额','💳')+
        statCard('打卡天数',ckDays,'累计饮食记录天数','✅')+statCard('档案完整度',pct+'<span style="font-size:13px;color:var(--muted)"> %</span>','联系与学籍信息','◉')+
        '</div><div class="notice info" style="margin-top:16px">手机号、宿舍等信息用于取餐联系与配送核对；演示环境下不会产生真实通知或交易。</div></div>';
      const security='<div class="card ac-card"><div class="card-h"><h3>账号与安全</h3><span class="canteen-count">修改后下次登录使用新凭据</span></div><div class="grid g2 ac-grid">'+
        '<div class="ac-block"><div class="ac-t"><b>登录账号</b><span>用于登录的学号 / 工号</span></div>'+
        formRow('当前账号','<input id="ac-cur" class="input" value="'+esc(u.account)+'" disabled>')+
        formRow('新登录账号','<input id="ac-account" class="input" value="'+esc(u.account)+'" placeholder="输入新的学号 / 工号">')+
        '<div class="form-act"><button class="btn" data-act="change-account">更新登录账号</button></div></div>'+
        '<div class="ac-block"><div class="ac-t"><b>登录密码</b><span>建议 6 位以上，定期更换</span></div>'+
        formRow('原密码','<input id="ac-old" class="input" type="password" placeholder="输入当前密码">')+
        formRow('新密码','<input id="ac-new" class="input" type="password" placeholder="至少 6 位">')+
        formRow('确认新密码','<input id="ac-new2" class="input" type="password" placeholder="再次输入新密码">')+
        '<div class="form-act"><button class="btn" data-act="change-pwd">修改密码</button></div></div>'+
        '</div><div class="notice info" style="margin-top:14px">演示环境的凭据保存在本机浏览器，不上传服务器；修改后请牢记新账号与密码。</div></div>';
      return head('个人中心','个人信息与订阅设置')+hero+'<div class="grid g2 pf-grid">'+form+overview+'</div>'+security;
    }
  }
}

/* ================= 商家端 ================= */
function merchantPage(page){
  const u=user(), shop=shopOf(u);
  const mine=DB.dishes.filter(d=>d.shop===shop);
  const myOrders=DB.orders.filter(o=>o.items.some(i=>{const d=dishById(i.dishId);return d&&d.shop===shop;}));
  switch(page){
    case 'mhome':
      return head('经营概览','店铺：'+shop)+
        '<div class="grid g4">'+statCard('在售菜品',mine.filter(d=>d.status==='已上架').length,'当前上架','🍽️')+statCard('待审核',mine.filter(d=>d.status==='待审核').length,'等待营养师审核','⏳')+statCard('订单数',myOrders.length,'含全部状态','🛒')+statCard('预计营收',money(myOrders.reduce((s,o)=>s+o.total,0)),'模拟统计','💰')+'</div>'+
        '<div class="card"><div class="card-h"><h3>快捷操作</h3></div><div class="grid g3"><div class="card" style="box-shadow:none;cursor:pointer" data-act="nav" data-page="dishpub"><b>＋ 发布新菜品</b><div class="hint-line">填写营养信息，提交审核后上架</div></div><div class="card" style="box-shadow:none;cursor:pointer" data-act="nav" data-page="dishlist"><b>▦ 管理我的菜品</b><div class="hint-line">编辑、上架或下架菜品</div></div><div class="card" style="box-shadow:none;cursor:pointer" data-act="nav" data-page="morders"><b>🛒 处理订单</b><div class="hint-line">按状态机推进订单流转</div></div></div></div>';
    case 'dishpub':{
      const cats=['早餐','主菜','主食','轻食','素菜','汤品','饮品'];
      return head('菜品发布','提交菜品与营养成分，经营养师审核后上架')+
        '<div class="card"><div class="form-grid">'+
        formRow('菜品名称','<input id="pd-name" class="input" placeholder="如：香煎鸡胸肉">')+
        formRow('菜品图标','<select id="pd-emoji" class="input"><option>🥗</option><option>🥑</option><option>🐟</option><option>🥛</option><option>🍚</option><option>🥦</option><option>🍲</option><option>🍗</option><option>🥩</option><option>🥪</option><option>🥣</option><option>🧋</option></select>')+
        '<div class="field full"><label>菜品图片（可选，上传后展示在菜品卡片与详情）</label>'+photoUploadHtml('pd','',UI.photoData)+'</div>'+
        formRow('分类','<select id="pd-cat" class="input">'+cats.map(c=>'<option>'+c+'</option>').join('')+'</select>')+
        formRow('价格（元）','<input id="pd-price" class="input" type="number" step="0.5" value="15">')+
        formRow('热量（kcal）','<input id="pd-kcal" class="input" type="number" value="400">')+
        formRow('库存','<input id="pd-stock" class="input" type="number" value="30">')+
        formRow('蛋白质（g）','<input id="pd-protein" class="input" type="number" value="20">')+
        formRow('碳水（g）','<input id="pd-carb" class="input" type="number" value="40">')+
        formRow('脂肪（g）','<input id="pd-fat" class="input" type="number" value="10">')+
        formRow('膳食纤维（g）','<input id="pd-fiber" class="input" type="number" value="5">')+
        formRow('营养标签','<div>'+checkboxGroup('pd-tag',['低脂','高蛋白','高纤','控糖','均衡饮食'],[])+'</div>',true)+
        formRow('供应食堂（可多选）','<div>'+checkboxGroup('pd-canteen',CANTEENS,CANTEENS.includes(shop)?[shop]:[CANTEENS[0]])+'</div>',true)+
        formRow('过敏原','<div>'+checkboxGroup('pd-allergen',['花生','乳制品','海鲜','坚果','麸质','大豆'],[])+'</div>',true)+
        formRow('菜品描述','<textarea id="pd-desc" class="input" placeholder="简要介绍食材与做法"></textarea>',true)+
        '</div><div class="form-act"><button class="btn" data-act="dish-pub">提交审核</button><button class="btn gray" data-act="nav" data-page="dishlist">返回列表</button></div></div>';
    }
    case 'dishlist':
      return head('我的菜品','店铺：'+shop,
        '<button class="btn" data-act="nav" data-page="dishpub">＋ 发布新菜品</button>')+
        '<div class="filters">'+['全部','已上架','待审核','已下架'].map(s=>'<button class="chip '+(UI.dishFilter===s?'on':'')+'" data-act="dish-filter" data-s="'+s+'">'+s+'</button>').join('')+'</div>'+
        dishTable(mine.filter(d=>UI.dishFilter==='全部'||d.status===UI.dishFilter),'merchant');
    case 'morders':{
      const flow=ORDER_FLOW, todayS=now().slice(0,10);
      const isToday=o=>(o.createdAt||'').slice(0,10)===todayS;
      const todayOrders=myOrders.filter(isToday);
      const doneToday=todayOrders.filter(o=>o.status==='已完成');
      const pending=myOrders.filter(o=>o.status==='已下单');
      const cooking=myOrders.filter(o=>o.status==='制作中');
      const pickup=myOrders.filter(o=>o.status==='待取餐');
      const active=[...pending,...cooking,...pickup];
      const stats='<div class="grid g4 mo-stats">'
        +statCard('今日订单',todayOrders.length,'截至 '+todayS,'🧾')
        +statCard('待接单',pending.length,'学生已下单，等待商家接单','🔔')
        +statCard('制作 / 待取餐',cooking.length+pickup.length,'当前进行中的订单','👨‍🍳')
        +statCard('今日营收',money(doneToday.reduce((s,o)=>s+o.total,0)),'已完成订单计入','💰')+'</div>';
      const steps=o=>'<div class="timeline mo-timeline">'+flow.map((st,i)=>'<div class="tl-step '+(flow.indexOf(o.status)>=i?'done':'')+'"><div class="tl-dot">'+(flow.indexOf(o.status)>=i?'✓':i+1)+'</div><span>'+st+'</span></div>').join('')+'</div>';
      const card=o=>{
        const un=(DB.users.find(x=>x.id===o.userId)||{}).name||'-';
        const act=o.status==='已下单'
          ? '<button class="btn" data-act="order-next" data-id="'+o.id+'">✓ 接单并开始制作</button>'
          : '<button class="btn" data-act="order-finish" data-id="'+o.id+'">✓ 完成订单</button>';
        return '<div class="card mo-order '+(o.status==='已下单'?'new':'')+'">'
          +'<div class="mo-top"><div><b>'+o.id+'</b><span>'+esc(un)+' · '+esc(o.createdAt)+'</span></div><div class="mo-right">'+statusTag(o.status)+'<b class="mo-amount">'+money(o.total)+'</b></div></div>'
          +'<div class="mo-items">'+o.items.map(i=>'<span class="dish-hl" data-dish-hover="'+i.dishId+'">'+esc(i.name)+'</span> <em>×'+i.qty+'</em>').join('')+'</div>'
          +'<div class="mo-meta">'+esc(o.shop)+' · '+esc(o.payMethod)+' · 共 '+o.items.reduce((s,i)=>s+i.qty,0)+' 件</div>'
          +(o.delivery?'<div class="mo-meta">'+esc(o.delivery)+' · '+esc(o.receiver||'')+' '+esc(o.phone||'')+(o.address?' · '+esc(o.address):'')+(o.pickupTime?' · '+esc(o.pickupTime):'')+'</div>':'')
          +steps(o)
          +'<div class="mo-act">'+act+(flow.indexOf(o.status)<2?'<button class="btn gray sm" data-act="order-cancel" data-id="'+o.id+'">取消订单</button>':'')+'</div></div>';
      };
      const activeHtml='<div class="card mo-board"><div class="card-h"><h3>待处理订单</h3><span class="canteen-count">按 待接单 → 制作中 → 待取餐 排序</span></div>'
        +(active.length?'<div class="mo-list">'+active.map(card).join('')+'</div>':'<div class="empty"><div class="e-ic">✅</div>暂无待处理订单，新订单会出现在这里</div>')+'</div>';
      /* 每日经营台账：按天记录完成订单与营收 */
      const byDay={};
      myOrders.forEach(o=>{ const d=(o.createdAt||'').slice(0,10)||'未知日期'; (byDay[d]=byDay[d]||[]).push(o); });
      const dates=Object.keys(byDay).sort().reverse();
      if(!UI.ledgerDay||!dates.includes(UI.ledgerDay)) UI.ledgerDay=dates[0]||'';
      const sel=UI.ledgerDay, selList=byDay[sel]||[];
      const allDone=myOrders.filter(o=>o.status==='已完成');
      const totalRev=allDone.reduce((s,o)=>s+o.total,0);
      const ledger='<div class="card mo-ledger"><div class="card-h"><h3>每日经营台账</h3><span class="canteen-count">按日期记录完成订单与当日营收</span></div>'
        +'<div class="led-days">'+dates.map(d=>{
          const ds=byDay[d], done=ds.filter(o=>o.status==='已完成'), rev=done.reduce((s,o)=>s+o.total,0);
          return '<button class="led-day '+(d===sel?'on':'')+'" data-act="ledger-day" data-d="'+d+'"><b>'+esc(d.slice(5))+'</b><span>'+done.length+' 单 · '+money(rev)+'</span></button>';
        }).join('')+'</div>'
        +(sel?'<div class="led-detail"><div class="led-h"><b>'+esc(sel)+' 经营明细</b><span>完成 '+selList.filter(o=>o.status==='已完成').length+' 单 · 当日营收 '+money(selList.filter(o=>o.status==='已完成').reduce((s,o)=>s+o.total,0))+'</span></div>'
          +'<div class="tbl-wrap"><table><thead><tr><th>订单号</th><th>用户</th><th>菜品</th><th>金额</th><th>状态</th><th>时间</th></tr></thead><tbody>'
          +selList.map(o=>'<tr><td><b>'+o.id+'</b></td><td>'+esc((DB.users.find(x=>x.id===o.userId)||{}).name||'-')+'</td><td>'+o.items.map(i=>'<span class="dish-hl" data-dish-hover="'+i.dishId+'">'+esc(i.name)+'</span>×'+i.qty).join('、')+'</td><td>'+money(o.total)+'</td><td>'+statusTag(o.status)+'</td><td>'+esc(o.createdAt)+'</td></tr>').join('')
          +'</tbody></table></div></div>':'<div class="empty">暂无经营记录</div>')
        +'<div class="led-total">累计完成 <b>'+allDone.length+'</b> 单 · 累计营收 <b>'+money(totalRev)+'</b> · 日均 <b>'+money(dates.length?totalRev/dates.length:0)+'</b>（按有记录的 '+dates.length+' 天）</div></div>';
      return head('订单处理','接单 → 制作 → 完成，按日记录经营收入','<button class="btn gray" data-act="nav" data-page="mhome">查看经营概览</button>')
        +stats+activeHtml+ledger
        +'<div class="notice info" style="margin-top:18px">状态机：已下单 → 制作中 → 待取餐 → 已完成。点击「完成订单」会按状态机逐格推进，不跳步；只有「已完成」订单计入当日营收。</div>';
    }
  }
}

/* ================= 营养师端 ================= */
/* 周食谱详细营养分析：学生端与营养师复核弹窗共用 */
function planAnalysis(plan,u){
  const meals=['早餐','午餐','晚餐'], conf=DB.config, prof=(u&&u.profile)||{};
  const target=prof.target||conf.defaultTarget||1800;
  const all=plan.days.flatMap(day=>meals.map(m=>dishById(day.meals[m])).filter(Boolean));
  const dayKcals=plan.days.map(day=>meals.reduce((s,m)=>{const d=dishById(day.meals[m]);return s+(d?d.kcal:0);},0));
  const avg=Math.round(dayKcals.reduce((a,b)=>a+b,0)/7);
  const fit=dayKcals.filter(k=>Math.abs(k-target)/target<=.15).length;
  const avgNut=k=>Math.round(all.reduce((s,d)=>s+(+d[k]||0),0)/7);
  const mealKcal=meals.map(m=>Math.round(plan.days.reduce((s,day)=>{const d=dishById(day.meals[m]);return s+(d?d.kcal:0);},0)/7));
  const avoid=new Set([].concat(prof.avoid||[],prof.allergy||[]));
  const hits=all.filter(d=>(d.allergens||[]).some(a=>avoid.has(a))||(prof.disliked||[]).includes(d.id));
  const uniq=new Set(all.map(d=>d.id)).size;
  const lines=[
    (hits.length?'⚠ 发现 '+hits.length+' 处命中过敏原/忌口/不喜欢的菜品，建议驳回':'✓ 安全核验通过：21 餐均未命中过敏原、忌口与拉黑菜品'),
    (all.length===21?'✓ 三餐齐备：7 天 × 3 餐无空缺':'⚠ 存在 '+(21-all.length)+' 处空餐次'),
    (fit>=5?'✓ 热量匹配：'+fit+' 天处于目标 ±15% 区间（日均 '+avg+' kcal）':'⚠ 热量偏差：仅 '+fit+' 天处于目标 ±15% 区间，日均 '+avg+' kcal / 目标 '+target+' kcal'),
    '✓ 三餐配比（日均）：早餐 '+mealKcal[0]+' / 午餐 '+mealKcal[1]+' / 晚餐 '+mealKcal[2]+' kcal，设定比例 '+Math.round(conf.breakfastRatio*100)+'/'+Math.round(conf.lunchRatio*100)+'/'+Math.round(conf.dinnerRatio*100)+' %',
    '✓ 营养结构（日均）：蛋白质 '+avgNut('protein')+' g、碳水 '+avgNut('carb')+' g、脂肪 '+avgNut('fat')+' g、膳食纤维 '+avgNut('fiber')+' g',
    (uniq>=7?'✓ 菜品丰富度：'+uniq+' 道不同菜品，满足轮换':'⚠ 菜品重复度偏高：仅 '+uniq+' 道不同菜品')
  ];
  return { lines, all, dayKcals, avg, fit, avgNut, hits, uniq, target };
}
function planById(id){ return Object.values(DB.plans||{}).find(p=>p.id===id)||Object.values(DB.pendingPlans||{}).find(p=>p.id===id)||DB.plans[id]; }
/* 营养师食谱人工复核弹窗：完整七日食谱 + 详细营养分析 + 直接通过/驳回 */
function reviewPlanModal(id){
  const p=planById(id); if(!p) return;
  const st=DB.users.find(u=>u.id===p.userId), prof=(st&&st.profile)||{};
  const dayNames=['周一','周二','周三','周四','周五','周六','周日'], meals=['早餐','午餐','晚餐'];
  const an=planAnalysis(p,st), { all, dayKcals, avg, fit, avgNut, hits, uniq, target }=an;
  const ok=(p.check||{}).result==='通过';
  const metas=[['目标热量',target+' kcal','🥗'],['日均热量',avg+' kcal','🔥'],['达标天数',fit+' / 7 天','✓'],['日均蛋白',avgNut('protein')+' g','🥚'],
    ['日均碳水',avgNut('carb')+' g','🍚'],['日均脂肪',avgNut('fat')+' g','🥑'],['菜品轮换',uniq+' 道 / 21 餐','🍽️'],['安全命中',hits.length+' 处','🛡️']];
  const analysis=an.lines;
  const profileLine='<div class="rp-top">'+reviewLevelTag(p.reviewLevel)
    +'<span>目标 <b>'+target+' kcal</b></span><span>过敏原：<b>'+((prof.allergy||[]).length?esc(prof.allergy.join('、')):'无')+'</b></span>'
    +'<span>忌口：<b>'+((prof.avoid||[]).length?esc(prof.avoid.join('、')):'无')+'</b></span>'
    +'<span>生成于 '+esc(p.check&&p.check.time||p.createdAt)+'</span></div>';
  const table='<div class="tbl-wrap"><table class="rp-tbl"><thead><tr><th>日期</th><th>早餐</th><th>午餐</th><th>晚餐</th><th>当日热量</th></tr></thead><tbody>'
    +p.days.map((day,i)=>'<tr><td><b>'+dayNames[i]+'</b><span class="sub">'+esc(day.date.slice(5))+'</span></td>'
      +meals.map(m=>{const d=dishById(day.meals[m]);return '<td>'+(d?'<b>'+esc(d.name)+'</b><span class="sub">'+d.kcal+' kcal · 蛋白 '+d.protein+'g / 碳水 '+d.carb+'g / 脂肪 '+d.fat+'g'+((d.allergens||[]).length?' · 含'+esc(d.allergens.join('、')):'')+'</span>':'—')+'</td>';}).join('')
      +'<td><b>'+dayKcals[i]+'</b> kcal</td></tr>').join('')+'</tbody></table></div>';
  const body=profileLine
    +'<div class="rp-metrics">'+metas.map(x=>'<div class="rp-metric"><span>'+x[2]+' '+x[0]+'</span><b>'+esc(x[1])+'</b></div>').join('')+'</div>'
    +'<div class="rp-sec-t">详细营养分析 <span class="assist-badge '+(ok?'ok':'warn')+'">'+(ok?'✓ 建议通过':'⚠ 建议调整')+'</span></div>'
    +'<div class="rp-analysis">'+analysis.map(x=>'<div class="rp-line'+(x.indexOf('⚠')===0?' warn':'')+'">'+esc(x)+'</div>').join('')+'</div>'
    +'<div class="rp-sec-t">转人工原因</div><div class="notice warn">'+esc((p.reviewReasons||[]).join('；'))+'</div>'
    +'<div class="rp-sec-t">七日三餐明细</div>'+table;
  const foot='<button class="btn gray" data-act="modal-close">关闭</button>'
    +'<button class="btn r" data-act="plan-reject" data-id="'+p.id+'">驳回</button>'
    +'<button class="btn" data-act="plan-pass" data-id="'+p.id+'">复核通过并发布</button>';
  modal('食谱人工复核 · '+(st?st.name:'学生')+' · '+p.range,'<div class="notice info" style="margin-bottom:14px">复核通过并发布后，这套新食谱将正式替换该学生当前生效的每周食谱，其「饮食打卡」每日食谱推荐也会随之更新。</div>'+body,foot,true);
}
/* 学生端：新食谱预览弹窗（仅预览，不能自动生效，也不含审批按钮） */
function planPreviewModal(){
  const p=pendingPlanOf(user().id); if(!p) return;
  const u=user(), prof=(u.profile)||{};
  const dayNames=['周一','周二','周三','周四','周五','周六','周日'], meals=['早餐','午餐','晚餐'];
  const an=planAnalysis(p,u), { dayKcals, avg, fit, avgNut, hits, uniq, target }=an;
  const ok=(p.check||{}).result==='通过';
  const metas=[['目标热量',target+' kcal','🥗'],['日均热量',avg+' kcal','🔥'],['达标天数',fit+' / 7 天','✓'],['日均蛋白',avgNut('protein')+' g','🥚'],
    ['日均碳水',avgNut('carb')+' g','🍚'],['日均脂肪',avgNut('fat')+' g','🥑'],['菜品轮换',uniq+' 道 / 21 餐','🍽️'],['安全命中',hits.length+' 处','🛡️']];
  const profileLine='<div class="rp-top">'+reviewLevelTag(p.reviewLevel)+'<span>第 '+(p.round||1)+' 套</span>'
    +'<span>目标 <b>'+target+' kcal</b></span><span>过敏原：<b>'+((prof.allergy||[]).length?esc(prof.allergy.join('、')):'无')+'</b></span>'
    +'<span>忌口：<b>'+((prof.avoid||[]).length?esc(prof.avoid.join('、')):'无')+'</b></span>'
    +'<span>生成于 '+esc(p.check&&p.check.time||p.createdAt)+'</span></div>';
  const table='<div class="tbl-wrap"><table class="rp-tbl"><thead><tr><th>日期</th><th>早餐</th><th>午餐</th><th>晚餐</th><th>当日热量</th></tr></thead><tbody>'
    +p.days.map((day,i)=>'<tr><td><b>'+dayNames[i]+'</b><span class="sub">'+esc(day.date.slice(5))+'</span></td>'
      +meals.map(m=>{const d=dishById(day.meals[m]);return '<td>'+(d?'<b>'+esc(d.name)+'</b><span class="sub">'+d.kcal+' kcal · 蛋白 '+d.protein+'g / 碳水 '+d.carb+'g / 脂肪 '+d.fat+'g'+((d.allergens||[]).length?' · 含'+esc(d.allergens.join('、')):'')+'</span>':'—')+'</td>';}).join('')
      +'<td><b>'+dayKcals[i]+'</b> kcal</td></tr>').join('')+'</tbody></table></div>';
  const body='<div class="notice warn" style="margin-bottom:14px">👀 这是你的<b>新食谱预览（尚未生效）</b>：需经营养师复核通过并发布后，才会替换当前每周食谱与每日食谱。你也可以点「再换一套预览」重新生成，当前生效食谱不受影响。</div>'
    +profileLine
    +'<div class="rp-metrics">'+metas.map(x=>'<div class="rp-metric"><span>'+x[2]+' '+x[0]+'</span><b>'+esc(x[1])+'</b></div>').join('')+'</div>'
    +'<div class="rp-sec-t">详细营养分析 <span class="assist-badge '+(ok?'ok':'warn')+'">'+(ok?'✓ 全部核验通过':'⚠ 建议留意')+'</span></div>'
    +'<div class="rp-analysis">'+an.lines.map(x=>'<div class="rp-line'+(x.indexOf('⚠')===0?' warn':'')+'">'+esc(x)+'</div>').join('')+'</div>'
    +'<div class="rp-sec-t">审核分级说明</div><div class="notice info">'+esc((p.reviewReasons||[]).join('；'))+'</div>'
    +'<div class="rp-sec-t">七日三餐明细（预览）</div>'+table;
  const foot='<button class="btn gray" data-act="modal-close">关闭预览</button><button class="btn" data-act="gen-week">↻ 再换一套预览</button><button class="btn r" data-act="plan-cancel">取消更换食谱</button>';
  modal('新食谱预览 · 待营养师复核 · '+p.range,body,foot,true);
}
function nutritionistPage(page){
  const pendingDishes=DB.dishes.filter(d=>d.status==='待审核');
  const allPlans=Object.values(DB.plans);
  const allDrafts=Object.values(DB.pendingPlans||{});
  switch(page){
    case 'nhome':
      return head('工作台','营养数据、食谱审批与规则配置')+
        '<div class="grid g4">'+statCard('待审菜品',pendingDishes.length,'营养数据待核对','🍽️')+statCard('待复核食谱',allDrafts.length,'学生换食谱待复核发布','⏳')+statCard('已发布食谱',allPlans.length,'复核通过后生效','▦')+statCard('已发布规则',DB.rules.filter(r=>r.status==='已发布').length,'忌口与目标规则','⚙️')+'</div>'+
        '<div class="card"><div class="card-h"><h3>待办事项</h3></div><div class="tbl-wrap"><table><thead><tr><th>事项</th><th>数量</th><th>操作</th></tr></thead><tbody><tr><td>待审核菜品营养数据</td><td>'+pendingDishes.length+'</td><td><button class="btn sm" data-act="nav" data-page="nutritionAudit">去处理</button></td></tr><tr><td>待复核并发布周食谱</td><td>'+allDrafts.length+'</td><td><button class="btn sm" data-act="nav" data-page="recipeAudit">去复核</button></td></tr><tr><td>营养目标草案</td><td>'+DB.rules.filter(r=>r.status==='草案').length+'</td><td><button class="btn gray sm" data-act="nav" data-page="rules">查看规则</button></td></tr></tbody></table></div></div>';
    case 'nutritionAudit':
      return head('营养数据审核','审核商家提交的菜品营养信息')+
        (pendingDishes.length?dishTable(pendingDishes,'nutritionist'):'<div class="card"><div class="empty"><div class="e-ic">✅</div>暂无待审核菜品</div></div>');
    case 'recipeAudit': {
      const pol=DB.config.reviewPolicy||{};
      const queue=allDrafts;
      const filed=allPlans;
      const highRiskStudents=DB.users.filter(u=>u.role==='student'&&(u.profile||{}).allergy&&(u.profile.allergy||[]).some(a=>(pol.highRiskAllergens||[]).includes(a))).length;
      const assistOk=queue.filter(p=>(p.check||{}).result==='通过'), assistWarn=queue.length-assistOk.length;
      const assistBar=queue.length
        ? '<div class="assist-bar"><div class="ab-txt"><b>✨ 一键辅助复核</b>：系统已按过敏原、三餐齐备、热量配额、菜品丰富度完成预审，'
          +'<b>'+assistOk.length+' 份建议通过</b>'+(assistWarn?'，'+assistWarn+' 份需人工留意':'，全部可一键确认')
          +'<div class="ab-sub">营养师扫一眼建议即可批量确认发布，无需逐份点击；有疑问的份可单独驳回或让学生「换一套」重生成。</div></div>'
          +(assistOk.length?'<button class="btn" data-act="assist-pass-all">一键通过并发布（'+assistOk.length+' 份）</button>':'')
          +'</div>' : '';
      const queueCard='<div class="card" style="margin-bottom:16px"><div class="card-h"><h3>待复核并发布队列（学生新食谱预览）</h3><span class="canteen-count">'+queue.length+' 份</span></div>'+
        (queue.length?'<div class="tbl-wrap"><table><thead><tr><th>学生 / 周期</th><th>审核级别</th><th>转人工原因</th><th>系统预审建议</th><th>核验结果</th><th>操作</th></tr></thead><tbody>'+queue.map(p=>{
          const st=DB.users.find(u=>u.id===p.userId), ar=p.check||{}, ok=ar.result==='通过';
          return '<tr class="review-row" data-act="review-plan" data-id="'+p.id+'"><td><b>'+esc(st?st.name:'学生')+'</b><span class="sub">'+esc(p.range)+' · 第 '+(p.round||1)+' 套 · 点击查看详细食谱</span></td><td>'+reviewLevelTag(p.reviewLevel)+'</td><td style="max-width:250px">'+esc((p.reviewReasons||[]).join('；'))+'</td><td><span class="assist-badge '+(ok?'ok':'warn')+'">'+(ok?'✓ 建议通过':'⚠ 建议调整')+'</span></td><td>'+statusTag(ar.result||'通过')+'</td><td><button class="btn sm" data-act="plan-pass" data-id="'+p.id+'">通过并发布</button> <button class="btn gray sm" data-act="plan-reject" data-id="'+p.id+'">驳回</button></td></tr>';
        }).join('')+'</tbody></table></div>':'<div class="empty"><div class="e-ic">✅</div>暂无待复核发布的新食谱预览</div>')+'</div>';
      const filedCard=filed.length?'<div class="grid g2">'+filed.map(p=>{const st=DB.users.find(u=>u.id===p.userId), ar=p.check||{};return '<div class="card"><div class="card-h"><h3>'+esc(st?st.name:'学生')+' · 第 '+(p.round||1)+' 套食谱（已生效）</h3>'+reviewLevelTag(p.reviewLevel)+'</div><div style="font-size:12.5px;color:var(--muted)">'+p.range+' · 核验于 '+esc(ar.time||p.createdAt)+' · 发布：'+esc(p.approver||'系统自动核验')+'</div><div style="margin-top:12px">'+['早餐','午餐','晚餐'].map(m=>'<div style="font-size:12.5px;margin-bottom:6px"><b>'+m+'：</b>'+p.days.slice(0,3).map(d=>{const x=dishById(d.meals[m]);return x?esc(x.name):'—';}).join(' / ')+'</div>').join('')+'</div><div class="chk-pts" style="margin-top:10px">'+(ar.points||[]).map(x=>'<div class="chk-pt">'+esc(x)+'</div>').join('')+'</div></div>';}).join('')+'</div>':'<div class="card"><div class="empty"><div class="e-ic">▦</div>暂无已发布生效食谱</div></div>';
      return head('周食谱复核与发布','学生换食谱先出预览，营养师复核通过并发布后生效')+
        '<div class="grid g4">'+statCard('待复核发布',queue.length,'学生新食谱预览','⏳')+statCard('已发布生效',filed.length,'复核通过后替换学生食谱','✓')+statCard('高风险档案',highRiskStudents,'命中高危过敏原学生','⚠')+statCard('已发布规则',DB.rules.filter(r=>r.status==='已发布').length,'忌口与目标规则','⚙️')+'</div>'+
        assistBar+queueCard+filedCard;
    }
    case 'rules':
      return head('规则配置','忌口规则与营养目标，创建人与确认人不得相同',
        '<button class="btn" data-act="rule-open">＋ 新增规则</button>')+
        '<div class="card"><div class="tbl-wrap"><table><thead><tr><th>规则名称</th><th>类型</th><th>规则值</th><th>状态</th><th>创建人</th><th>确认人</th><th>操作</th></tr></thead><tbody>'+DB.rules.map(r=>'<tr><td><b>'+esc(r.name)+'</b><span class="sub">'+esc(r.desc)+'</span></td><td>'+esc(r.type)+'</td><td>'+esc(r.value)+'</td><td>'+statusTag(r.status)+'</td><td>'+esc(r.creator)+'</td><td>'+esc(r.confirmer)+'</td><td>'+(r.status==='草案'?'<button class="btn sm" data-act="rule-publish" data-id="'+r.id+'">发布</button> ':'')+'<button class="btn gray sm" data-act="rule-del" data-id="'+r.id+'">删除</button></td></tr>').join('')+'</tbody></table></div></div>'+
        '<div class="notice info" style="margin-top:14px">约束：创建人与确认人不得为同一人；已发布规则变更需留审计日志。旧订单读取下单时的规则快照。</div>';
  }
}

/* ================= 管理员端 ================= */
function adminPage(page){
  const pending=DB.dishes.filter(d=>d.status==='待审核').length;
  switch(page){
    case 'dashboard':{
      const days=Array.from({length:7},(_,i)=>dateStr(i-6));
      const vals=days.map(d=>DB.orders.filter(o=>o.createdAt.slice(0,10)===d).reduce((s,o)=>s+o.total,0));
      return head('运营看板','系统整体运行概览与待办分流')+
        '<div class="grid g4">'+statCard('注册用户',DB.users.length,'学生 / 商家 / 营养师 / 管理员','👥')+statCard('菜品总数',DB.dishes.length,'含待审核 '+pending+' 道','🍽️')+statCard('订单总数',DB.orders.length,'累计模拟订单','🛒')+statCard('待处理事项',pending+Object.values(DB.pendingPlans||{}).length,'菜品与食谱审核','⏳')+'</div>'+
        '<div class="grid g2"><div class="card"><div class="card-h"><h3>近七日订单金额</h3></div>'+chartBars(vals,days.map(d=>d.slice(5)))+'</div><div class="card"><div class="card-h"><h3>待办事项</h3></div><div class="tbl-wrap"><table><thead><tr><th>待办</th><th>数量</th><th>操作</th></tr></thead><tbody><tr><td>待审核菜品</td><td>'+pending+'</td><td><button class="btn sm" data-act="nav" data-page="dishAdmin">处理</button></td></tr><tr><td>待复核食谱预览</td><td>'+Object.values(DB.pendingPlans||{}).length+'</td><td><button class="btn gray sm" data-act="switch-role" data-role="nutritionist">去复核</button></td></tr><tr><td>规则草案</td><td>'+DB.rules.filter(r=>r.status==='草案').length+'</td><td><button class="btn gray sm" data-act="nav" data-page="config">配置</button></td></tr></tbody></table></div></div></div>'+
        '<div class="card"><div class="card-h"><h3>最近操作日志</h3></div><div class="tbl-wrap"><table><thead><tr><th>时间</th><th>操作人</th><th>操作</th><th>对象</th></tr></thead><tbody>'+DB.logs.slice(0,5).map(l=>'<tr><td>'+l.time+'</td><td>'+esc(l.actor)+'</td><td>'+esc(l.action)+'</td><td>'+esc(l.target)+'</td></tr>').join('')+'</tbody></table></div></div>';
    }
    case 'dishAdmin':
      return head('菜品管理','全部菜品审核与上下架管理')+
        '<div class="filters">'+['全部','已上架','待审核','已下架'].map(s=>'<button class="chip '+(UI.dishFilter===s?'on':'')+'" data-act="dish-filter" data-s="'+s+'">'+s+'</button>').join('')+'</div>'+
        dishTable(DB.dishes.filter(d=>UI.dishFilter==='全部'||d.status===UI.dishFilter),'admin');
    case 'userAdmin':
      return head('用户管理','管理账号角色与启用状态')+
        '<div class="card"><div class="tbl-wrap"><table><thead><tr><th>姓名</th><th>账号</th><th>角色</th><th>状态</th><th>操作</th></tr></thead><tbody>'+DB.users.map(x=>'<tr><td><b>'+esc(x.name)+'</b></td><td>'+esc(x.account)+'</td><td><select class="input" style="width:130px;padding:6px 8px" data-act="user-role" data-id="'+x.id+'"'+(x.role==='admin'?' disabled title="系统仅保留一个管理员账号"':'')+'>'+Object.keys(ROLE_LABEL).filter(r=>r!=='admin'||x.role==='admin').map(r=>'<option value="'+r+'" '+(x.role===r?'selected':'')+'>'+ROLE_LABEL[r]+'</option>').join('')+'</select></td><td>'+statusTag(x.status)+'</td><td><button class="btn gray sm" data-act="user-toggle" data-id="'+x.id+'">'+(x.status==='正常'?'停用':'启用')+'</button></td></tr>').join('')+'</tbody></table></div></div>'+
        '<div class="notice warn" style="margin-top:14px">系统仅保留 1 个管理员账号（admin01），管理员角色不可新增或变更；其余账号可在学生 / 商家 / 营养师之间调整，修改当前登录用户角色后自动跳转到对应首页。</div>';
    case 'studentArchive':{
      const ss=DB.users.filter(x=>x.role==='student');
      const filled=ss.filter(x=>x.profile&&x.profile.target).length;
      const avg=filled?Math.round(ss.reduce((a,x)=>a+((x.profile||{}).target||0),0)/filled):0;
      return head('学生档案','查看学生健康数据与饮食偏好（只读）')+
        '<div class="grid g4">'+statCard('学生账号',ss.length,'学生端注册用户','👥')+statCard('已建档',filled,'已设置热量目标','◉')+statCard('平均目标热量',avg+' kcal','按已建档学生计算','🔥')+statCard('累计打卡',DB.checkins.length,'全部学生打卡记录','✅')+'</div>'+
        '<div class="card" style="margin-top:16px"><div class="card-h"><h3>健康档案一览</h3><span class="canteen-count">点击「查看」展开完整档案</span></div><div class="tbl-wrap"><table><thead><tr><th>姓名</th><th>学号</th><th>身高/体重</th><th>目标热量</th><th>偏好</th><th>忌口/过敏</th><th>不吃的菜品</th><th></th></tr></thead><tbody>'
        +ss.map(x=>{const q=x.profile||{};const dl=(q.disliked||[]).map(k=>{const dd=dishById(k);return dd?dd.name:'';}).filter(Boolean).join('、')||'—';
          return '<tr><td><b>'+esc(x.name)+'</b></td><td>'+esc(x.account)+'</td><td>'+(q.height||'-')+' cm / '+(q.weight||'-')+' kg</td><td>'+(q.target||'-')+' kcal</td><td>'+(q.prefs||[]).join('、')+'</td><td>'+[].concat(q.avoid||[],q.allergy||[]).join('、')+'</td><td>'+esc(dl)+'</td><td><button class="btn gray sm" data-act="student-detail" data-id="'+x.id+'">查看</button></td></tr>';}).join('')
        +'</tbody></table></div></div>';
    }
    case 'orderStat':{
      const days=Array.from({length:7},(_,i)=>dateStr(i-6));
      const vals=days.map(d=>DB.orders.filter(o=>o.createdAt.slice(0,10)===d).length);
      return head('订单统计','订单量、金额与状态分布')+
        '<div class="grid g4">'+statCard('订单总量',DB.orders.length,'全部模拟订单','📦')+statCard('成交金额',money(DB.orders.reduce((s,o)=>s+o.total,0)),'模拟统计','💰')+statCard('平均客单价',money(DB.orders.length?DB.orders.reduce((s,o)=>s+o.total,0)/DB.orders.length:0),'按订单计算','📊')+statCard('已完成',DB.orders.filter(o=>o.status==='已完成').length,'已完成订单','✅')+'</div>'+
        '<div class="grid g2"><div class="card"><div class="card-h"><h3>近七日订单量</h3></div>'+chartBars(vals,days.map(d=>d.slice(5)))+'</div><div class="card"><div class="card-h"><h3>订单状态分布</h3></div>'+ORDER_FLOW.concat(['已取消']).map(s=>{const n=DB.orders.filter(o=>o.status===s).length;return '<div style="margin-bottom:12px"><div class="nutri-row"><span>'+s+'</span><span>'+n+' 单</span></div><div class="bar"><i style="width:'+(DB.orders.length?n/DB.orders.length*100:0)+'%"></i></div></div>';}).join('')+'</div></div>'+
        '<div class="card"><div class="card-h"><h3>订单明细</h3></div><div class="tbl-wrap"><table><thead><tr><th>订单号</th><th>用户</th><th>菜品</th><th>金额</th><th>支付</th><th>状态</th><th>时间</th></tr></thead><tbody>'+DB.orders.map(o=>'<tr><td>'+o.id+'</td><td>'+esc((DB.users.find(x=>x.id===o.userId)||{}).name||'-')+'</td><td>'+o.items.map(i=>'<span class="dish-hl" data-dish-hover="'+i.dishId+'">'+esc(i.name)+'</span>×'+i.qty).join('、')+'</td><td>'+money(o.total)+'</td><td>'+esc(o.payMethod)+'</td><td>'+statusTag(o.status)+'</td><td>'+o.createdAt+'</td></tr>').join('')+'</tbody></table></div></div>';
    }
    case 'config':{
      const c=DB.config;
      return head('配置管理','推荐参数、营养配额与系统设置')+
        '<div class="card"><div class="form-grid">'+
        formRow('每日推荐菜品数','<input id="cfg-count" class="input" type="number" value="'+c.recoCount+'">')+
        formRow('默认热量目标（kcal）','<input id="cfg-target" class="input" type="number" value="'+c.defaultTarget+'">')+
        formRow('早餐热量占比','<input id="cfg-b" class="input" type="number" step="0.05" value="'+c.breakfastRatio+'">')+
        formRow('午餐热量占比','<input id="cfg-l" class="input" type="number" step="0.05" value="'+c.lunchRatio+'">')+
        formRow('晚餐热量占比','<input id="cfg-d" class="input" type="number" step="0.05" value="'+c.dinnerRatio+'">')+
        formRow('允许到店自取','<label class="check-line"><input type="checkbox" id="cfg-pickup" '+(c.allowSelfPickup?'checked':'')+'> 开启自取</label>')+
        '</div><div class="form-act"><button class="btn" data-act="config-save">保存配置</button><button class="btn r" data-act="reset-ask">重置演示数据</button></div></div>'+
        '<div class="notice info" style="margin-top:14px">三餐热量占比之和建议为 1.00；推荐数影响候选集生成阶段。配置变更会记入审计日志。</div>';
    }
    case 'audit':
      return head('审计日志','只追加日志，支持导出 CSV')+
        '<div class="card"><div class="card-h"><h3>操作记录</h3><button class="btn gray sm" data-act="export-log">导出 CSV</button></div><div class="tbl-wrap"><table><thead><tr><th>时间</th><th>操作人</th><th>操作</th><th>对象</th></tr></thead><tbody>'+DB.logs.map(l=>'<tr><td>'+l.time+'</td><td>'+esc(l.actor)+'</td><td>'+esc(l.action)+'</td><td>'+esc(l.target)+'</td></tr>').join('')+'</tbody></table></div></div>'+
        '<div class="notice info" style="margin-top:14px">日志只追加，不可删除或修改，确保操作可追溯。</div>';
  }
}

/* ================= 复用表格 ================= */
function dishTable(list,mode){
  if(!list.length) return '<div class="card"><div class="empty">暂无符合条件的菜品</div></div>';
  return '<div class="card"><div class="tbl-wrap"><table><thead><tr><th>菜品</th><th>分类</th><th>价格</th><th>热量</th><th>蛋白质</th><th>标签</th><th>过敏原</th><th>库存</th><th>状态</th><th>操作</th></tr></thead><tbody>'+list.map(d=>'<tr><td><b class="dish-hl" data-dish-hover="'+d.id+'">'+d.emoji+' '+esc(d.name)+'</b><span class="sub">'+esc(d.shop)+' · '+canteenTags(d)+'</span></td><td>'+esc(d.cat)+'</td><td>'+money(d.price)+'</td><td>'+d.kcal+'</td><td>'+d.protein+'g</td><td>'+(d.tags||[]).map(t=>'<span class="tag">'+esc(t)+'</span>').join('')+'</td><td>'+((d.allergens||[]).map(t=>'<span class="tag r">'+esc(t)+'</span>').join('')||'—')+'</td><td>'+d.stock+'</td><td>'+statusTag(d.status)+'</td><td>'+
    (mode==='nutritionist'?'<button class="btn sm" data-act="nutri-review" data-id="'+d.id+'">营养分析</button> <button class="btn r sm" data-act="nutri-reject" data-id="'+d.id+'">驳回</button>':
     mode==='admin'?'<button class="btn gray sm" data-act="dish-detail" data-id="'+d.id+'">详情</button> '+(d.status==='待审核'?'<button class="btn sm" data-act="nutri-pass" data-id="'+d.id+'">通过</button>':'<button class="btn gray sm" data-act="dish-toggle" data-id="'+d.id+'">'+(d.status==='已上架'?'下架':'上架')+'</button>'):
     '<button class="btn gray sm" data-act="dish-edit" data-id="'+d.id+'">编辑</button> <button class="btn gray sm" data-act="dish-toggle" data-id="'+d.id+'">'+(d.status==='已上架'?'下架':'上架')+'</button>')+
    '</td></tr>').join('')+'</tbody></table></div></div>';
}
function dishOrderTable(list,mode){
  if(!list.length) return '<div class="card"><div class="empty">暂无相关订单</div></div>';
  return '<div class="card"><div class="tbl-wrap"><table><thead><tr><th>订单号</th><th>用户</th><th>菜品</th><th>金额</th><th>时间</th><th>状态</th><th>操作</th></tr></thead><tbody>'+list.map(o=>'<tr><td>'+o.id+'</td><td>'+esc((DB.users.find(x=>x.id===o.userId)||{}).name||'-')+'</td><td>'+o.items.map(i=>'<span class="dish-hl" data-dish-hover="'+i.dishId+'">'+esc(i.name)+'</span>×'+i.qty).join('、')+'</td><td>'+money(o.total)+'</td><td>'+o.createdAt+'</td><td>'+statusTag(o.status)+'</td><td>'+(ORDER_FLOW.indexOf(o.status)<2?'<button class="btn sm" data-act="order-next" data-id="'+o.id+'">推进状态</button> ':'')+(ORDER_FLOW.indexOf(o.status)<2?'<button class="btn gray sm" data-act="order-cancel" data-id="'+o.id+'">取消</button>':'—')+'</td></tr>').join('')+'</tbody></table></div></div>';
}

/* ================= 弹窗 ================= */
function showDish(id){
  const d=dishById(id); if(!d) return;
  const nutri=[['热量',d.kcal,'kcal'],['蛋白质',d.protein,'g'],['碳水化合物',d.carb,'g'],['脂肪',d.fat,'g'],['膳食纤维',d.fiber,'g']];
  modal(d.name,
    dishPicBox(d,true)
    +'<div style="margin:14px 0 10px">'+(d.tags||[]).map(t=>'<span class="tag">'+esc(t)+'</span>').join('')+(d.allergens||[]).map(t=>'<span class="tag r">过敏原：'+esc(t)+'</span>').join('')+'</div>'
    +'<div class="dish-ct-line"><b>供应食堂</b>'+canteenTags(d)+'<span class="dish-ct-shop">供货：'+esc(d.shop)+'</span></div>'
    +'<p style="font-size:13px;color:var(--ink-2);line-height:1.7">'+esc(d.desc)+'</p>'
    +'<div class="divider-line"></div>'
    +'<h4 class="dish-nutri-title">营养成分 <span>（每份 · 约 150g）</span></h4>'
    +'<div class="nutri-cards">'+nutri.map(n=>'<div class="nutri-card"><div class="nc-v">'+n[1]+'<small>'+n[2]+'</small></div><div class="nc-l">'+n[0]+'</div></div>').join('')+'</div>'
    +((d.allergens||[]).length?'<div class="notice" style="margin-top:16px">⚠ 本菜品含 '+d.allergens.map(esc).join('、')+'，过敏体质请勿食用。</div>':'<div class="notice ok" style="margin-top:16px">✓ 未标记常见过敏原，可放心选择</div>'),
    '<button class="btn gray" data-act="modal-close">关闭</button>'+(user()&&user().role==='student'?(dislikedIds().includes(d.id)?'<button class="btn gray" data-act="dislike-toggle" data-id="'+d.id+'">♥ 取消不喜欢</button>':'<button class="btn gray" data-act="dislike-toggle" data-id="'+d.id+'">♡ 不喜欢</button>'):'')+'<button class="btn" data-act="add-cart" data-id="'+d.id+'">加入购物车</button>');
}
function showStudent(id){
  const s=DB.users.find(x=>x.id===id); if(!s) return; const p=s.profile||{};
  modal(s.name+' · 健康档案',
    '<div class="grid g2"><div><div class="nutri-row"><span>学号</span><span>'+esc(s.account)+'</span></div><div class="nutri-row"><span>性别/年龄</span><span>'+esc(p.gender||'-')+' / '+esc(p.age||'-')+'</span></div><div class="nutri-row"><span>身高/体重</span><span>'+esc(p.height||'-')+'cm / '+esc(p.weight||'-')+'kg</span></div><div class="nutri-row"><span>活动强度</span><span>'+esc(p.activity||'-')+'</span></div><div class="nutri-row"><span>健康目标</span><span>'+esc(p.goal||'-')+'</span></div><div class="nutri-row"><span>热量目标</span><span>'+esc(p.target||'-')+' kcal</span></div></div><div><div style="font-size:13px;margin-bottom:8px"><b>饮食偏好：</b>'+(p.prefs||[]).join('、')+'</div><div style="font-size:13px;margin-bottom:8px"><b>忌口：</b>'+(p.avoid||[]).join('、')+'</div><div style="font-size:13px"><b>过敏原：</b>'+(p.allergy||[]).join('、')+'</div><div class="notice ok" style="margin-top:14px">推荐系统已自动过滤过敏原并应用忌口规则。</div></div></div>',
    '<button class="btn gray" data-act="modal-close">关闭</button>');
}
function ruleModal(){
  modal('新增规则','<div class="form-grid">'+
    formRow('规则名称','<input id="rl-name" class="input" placeholder="如：花生过敏过滤">',true)+
    formRow('规则类型','<select id="rl-type" class="input"><option>忌口规则</option><option>营养目标</option></select>')+
    formRow('规则值','<input id="rl-value" class="input" placeholder="如：花生 / 1800">')+
    formRow('规则说明','<input id="rl-desc" class="input" placeholder="简要说明规则用途">',true)+
    formRow('确认人','<select id="rl-confirmer" class="input">'+DB.users.filter(x=>x.id!==DB.currentUserId).map(x=>'<option value="'+esc(x.name)+'">'+esc(x.name)+'（'+ROLE_LABEL[x.role]+'）</option>').join('')+'</select>',true)+
    '</div><div class="notice info" style="margin-top:12px">创建人将自动记录为当前用户「'+esc(user().name)+'」，确认人不可与创建人相同。</div>',
    '<button class="btn gray" data-act="modal-close">取消</button><button class="btn" data-act="rule-add">创建规则</button>');
}
function editDishModal(id){
  const d=dishById(id); if(!d) return;
  UI.editPhotoData=d.photo||'';
  const cats=['早餐','主菜','主食','轻食','素菜','汤品','饮品'];
  modal('编辑菜品 · '+d.name,'<div class="form-grid">'+
    '<div class="field full"><label>菜品图片</label>'+photoUploadHtml('ed',d.emoji,UI.editPhotoData,d.id)+'</div>'+
    formRow('菜品名称','<input id="ed-name" class="input" value="'+esc(d.name)+'">')+
    formRow('分类','<select id="ed-cat" class="input">'+cats.map(c=>'<option '+(d.cat===c?'selected':'')+'>'+c+'</option>').join('')+'</select>')+
    formRow('价格（元）','<input id="ed-price" class="input" type="number" min="0" value="'+d.price+'">')+
    formRow('库存（份）','<input id="ed-stock" class="input" type="number" min="0" value="'+d.stock+'">')+
    '<div class="field full"><label>菜品描述</label><textarea id="ed-desc" class="input" rows="2">'+esc(d.desc)+'</textarea></div>'+
    '<div class="field full"><div class="ed-note">营养数据（热量、蛋白质、过敏原、营养标签、供应食堂）由营养师在「营养数据审核」中维护；如需变更请联系营养师复核。</div></div>'+
    '</div>','<button class="btn gray" data-act="modal-close">取消</button><button class="btn" data-act="dish-save" data-id="'+d.id+'">保存修改</button>');
}
/* 营养分析结论：供能比、热量分级、标签一致性、过敏原与审核建议 */
function nutriAnalysisHtml(d){
  const kcal=+d.kcal||0, pro=+d.protein||0, carb=+d.carb||0, fat=+d.fat||0, fiber=+d.fiber||0;
  const target=DB.config.defaultTarget||1800, pct=Math.round(kcal/target*100);
  const pk=pro*4, ck=carb*4, fk=fat*9, tot=pk+ck+fk||1;
  const pr=Math.round(pk/tot*100), cr=Math.round(ck/tot*100), fr=Math.round(fk/tot*100);
  let lv,lvCls;
  if(kcal<=300){lv='低热量';lvCls='ok';}
  else if(kcal<=550){lv='热量适中';lvCls='ok';}
  else if(kcal<=750){lv='热量偏高';lvCls='warn';}
  else{lv='高热量';lvCls='bad';}
  const tags=d.tags||[], warns=[], sug=[];
  if(tags.includes('低脂')&&fat>10) warns.push('标注「低脂」但脂肪达 '+fat+'g，建议核对标签或下调油脂');
  if(tags.includes('高蛋白')&&pro<15) warns.push('标注「高蛋白」但蛋白质仅 '+pro+'g（建议 ≥15g）');
  if(tags.includes('高纤')&&fiber<5) warns.push('标注「高纤」但膳食纤维仅 '+fiber+'g（建议 ≥5g）');
  if(tags.includes('控糖')&&carb>40) warns.push('标注「控糖」但碳水达 '+carb+'g');
  if(fr>40) warns.push('脂肪供能比 '+fr+'% 偏高，建议控制用油');
  if(fiber<3) warns.push('膳食纤维偏低，建议搭配蔬菜或粗粮');
  if(kcal>target*0.5) warns.push('单份占每日热量目标约 '+pct+'%，建议提醒学生适量食用');
  if((d.allergens||[]).length) warns.push('含过敏原 '+d.allergens.join('、')+'，请确认标注无误，推荐系统将自动过滤');
  if(pro>=15&&!tags.includes('高蛋白')) sug.push('高蛋白');
  if(fiber>=5&&!tags.includes('高纤')) sug.push('高纤');
  if(fat<=8&&kcal<=350&&!tags.includes('低脂')) sug.push('低脂');
  const body=warns.length
    ? warns.map(w=>'<div class="na-item warn">⚠ '+esc(w)+'</div>').join('')
    : '<div class="na-item ok">✓ 营养数据合理，标签与成分一致，建议准予上架</div>';
  return '<div class="na-head"><span class="na-badge '+lvCls+'">'+lv+'</span><span class="na-pct">约占每日目标 '+target+' kcal 的 <b>'+pct+'%</b></span></div>'+
    '<div class="na-ratio"><div class="na-bar"><i style="width:'+pr+'%;background:var(--green-d)"></i><i style="width:'+cr+'%;background:var(--orange)"></i><i style="width:'+fr+'%;background:var(--blue)"></i></div>'+
    '<div class="na-legend"><span><i style="background:var(--green-d)"></i>蛋白质 '+pr+'%</span><span><i style="background:var(--orange)"></i>碳水 '+cr+'%</span><span><i style="background:var(--blue)"></i>脂肪 '+fr+'%</span></div></div>'+
    '<div class="na-list">'+body+(sug.length?'<div class="na-item info">💡 建议补充标签：'+sug.join('、')+'</div>':'')+'</div>';
}
function nutriReviewModal(id){
  const d=dishById(id); if(!d) return;
  const catOpts=['早餐','主菜','主食','轻食','素菜','汤品','饮品'];
  modal('营养审核 · '+d.name,
    '<div class="nr-top">'+dishPicBox(d,false)+'<div class="nr-meta"><b>'+esc(d.name)+'</b><div class="sub">'+esc(d.shop)+' · '+esc(d.cat)+' · 商家提交待审核</div><div class="nr-ct">'+canteenTags(d)+'</div><div style="margin-top:8px">'+(d.tags||[]).map(t=>'<span class="tag">'+esc(t)+'</span>').join('')+(d.allergens||[]).map(t=>'<span class="tag r">过敏原：'+esc(t)+'</span>').join('')+'</div></div></div>'
    +'<div class="na-box" id="nr-analysis"><div class="na-title">智能营养分析</div>'+nutriAnalysisHtml(d)+'</div>'
    +'<div class="divider-line"></div>'
    +'<h4 class="dish-nutri-title">核对与修改信息 <span>（修正后保存并上架）</span></h4>'
    +'<div class="form-grid">'
    +formRow('菜品名称','<input id="nr-name" class="input" value="'+esc(d.name)+'">')
    +formRow('分类','<select id="nr-cat" class="input">'+catOpts.map(c=>'<option '+(d.cat===c?'selected':'')+'>'+c+'</option>').join('')+'</select>')
    +formRow('价格（元）','<input id="nr-price" class="input" type="number" step="0.5" value="'+d.price+'">')
    +formRow('库存','<input id="nr-stock" class="input" type="number" value="'+d.stock+'">')
    +formRow('热量（kcal）','<input id="nr-kcal" class="input" type="number" value="'+d.kcal+'">')
    +formRow('蛋白质（g）','<input id="nr-protein" class="input" type="number" value="'+d.protein+'">')
    +formRow('碳水（g）','<input id="nr-carb" class="input" type="number" value="'+d.carb+'">')
    +formRow('脂肪（g）','<input id="nr-fat" class="input" type="number" value="'+d.fat+'">')
    +formRow('膳食纤维（g）','<input id="nr-fiber" class="input" type="number" value="'+d.fiber+'">')
    +formRow('营养标签','<div>'+checkboxGroup('nr-tag',['低脂','高蛋白','高纤','控糖','均衡饮食','重口','高糖'],d.tags)+'</div>',true)
    +formRow('过敏原','<div>'+checkboxGroup('nr-allergen',['花生','乳制品','海鲜','坚果','麸质','大豆'],d.allergens)+'</div>',true)
    +formRow('菜品描述','<textarea id="nr-desc" class="input">'+esc(d.desc||'')+'</textarea>',true)
    +'</div>',
    '<button class="btn gray" data-act="modal-close">取消</button>'
    +'<button class="btn gray" data-act="nutri-reanalyze" data-id="'+d.id+'">更新分析</button>'
    +'<button class="btn r" data-act="nutri-reject" data-id="'+d.id+'">驳回</button>'
    +'<button class="btn" data-act="nutri-save-pass" data-id="'+d.id+'">保存并上架</button>');
}

/* ================= 事件处理 ================= */
function handle(a,el,ev){
  const id=el.dataset.id;
  switch(a){
    case 'auth-tab': AUTH_MODE=el.dataset.mode||'login'; clearAuthError(); renderLogin(); break;
    case 'reg-role': {
      const r=el.dataset.role; if(!['student','merchant','nutritionist'].includes(r)) break;
      REG_ROLE=r;
      const meta={ student:['学号','请输入 6~20 位学号'], merchant:['商家账号','请输入 6~20 位商家账号'], nutritionist:['营养师账号','请输入 6~20 位营养师账号'] }[r];
      const lb=document.getElementById('reg-account-label'); if(lb) lb.textContent=meta[0];
      const inp=document.getElementById('reg-sid'); if(inp) inp.placeholder=meta[1];
      document.querySelectorAll('[data-act="reg-role"]').forEach(b=>b.classList.toggle('on', b.dataset.role===r));
      clearAuthError();
      break;
    }
    case 'login': doLogin(val('login-account'),val('login-pwd')); break;
    case 'register': doRegister(); break;
    case 'demo': { const du=DB.users.find(x=>x.id===DEMO[el.dataset.role]); if(du) doLogin(du.account,'123456'); break; }
    case 'logout': { if(AUTH_ONLINE) api('/api/logout',{},'POST'); setToken(''); DB.currentUserId=null; saveDB(); AUTH_MODE='login'; location.hash=''; render(); break; }
    case 'switch-role': { if(AUTH_ONLINE){ toast('请退出登录后使用对应角色账号登录','bad'); break; } const r=el.dataset.role; DB.currentUserId=DEMO[r]; saveDB(); location.hash='#/'+r+'/'+NAV[r][0][0]; render(); toast('已切换至'+ROLE_LABEL[r],'ok'); break; }
    case 'nav': { const role=user().role; go(role,el.dataset.page); break; }
    case 'modal-close': closeModal(); break;
    case 'mask': if(ev.target.classList.contains('mask')) closeModal(); break;

    /* 学生 */
    case 'recalc': { const p=calcTarget({gender:val('f-gender'),age:val('f-age'),height:val('f-height'),weight:val('f-weight'),activity:val('f-activity'),goal:val('f-goal')}); document.getElementById('f-target').value=p; toast('按 Mifflin-St Jeor 公式重算：'+p+' kcal','ok'); break; }
    case 'save-archive': {
      const u=user(); u.profile=Object.assign({},u.profile,{gender:val('f-gender'),age:+val('f-age'),height:+val('f-height'),weight:+val('f-weight'),activity:+val('f-activity'),goal:val('f-goal'),target:+val('f-target'),prefs:checkedGroup('pref'),avoid:checkedGroup('avoid'),allergy:checkedGroup('allergy'),notify:checked('f-notify')});
      saveDB(); log('更新健康档案',u.name); toast('健康档案已保存，推荐结果已更新','ok'); render(); break;
    }
    case 'cat-filter': UI.cat=el.dataset.cat; render(); break;
    case 'canteen-filter': UI.canteen=el.dataset.c; render(); break;
    case 'reco-meal': UI.recoMeal=el.dataset.m; render(); break;
    case 'reco-canteen': UI.recoCanteen=el.dataset.c; render(); break;
    case 'plan-day': UI.planDay=el.dataset.i; render(); break;
    case 'tag-filter': UI.tag=el.dataset.tag; render(); break;
    case 'dish-filter': UI.dishFilter=el.dataset.s; render(); break;
    case 'dish-detail': if(id) showDish(id); break;
    case 'add-cart': {
      const d=dishById(id), cart=cartOf(user().id), item=cart.find(i=>i.dishId===id);
      if(item) item.qty++; else cart.push({dishId:id,name:d.name,price:d.price,qty:1});
      saveDB(); closeModal(); toast('已加入购物车：'+d.name,'ok'); render(); break;
    }
    case 'qty-inc': { const i=cartOf(user().id).find(x=>x.dishId===id); if(i){i.qty++;saveDB();render();} break; }
    case 'qty-dec': { const c=cartOf(user().id), i=c.find(x=>x.dishId===id); if(i){i.qty--; if(i.qty<=0)c.splice(c.indexOf(i),1); saveDB();render();} break; }
    case 'cart-remove': { const c=cartOf(user().id), i=c.findIndex(x=>x.dishId===id); if(i>=0){c.splice(i,1);saveDB();render();} break; }
    case 'checkout': {
      const u=user(), cart=cartOf(u.id);
      if(!cart.length){ toast('购物车为空','bad'); break; }
      const receiver=(val('co-receiver')||'').trim(), phone=(val('co-phone')||'').trim();
      const delivery=val('co-delivery')||'食堂自取';
      const shop=val('co-shop')||'第三食堂 2 号窗口', dorm=(val('co-dorm')||'').trim();
      if(!receiver){ toast('请填写收货人姓名','bad'); break; }
      if(!/^1\d{10}$/.test(phone)){ toast('请填写正确的 11 位手机号','bad'); break; }
      if(delivery==='配送到宿舍'&&!dorm){ toast('请填写宿舍地址','bad'); break; }
      const total=cart.reduce((s,i)=>s+i.price*i.qty,0);
      const fee=delivery==='配送到宿舍'?2:0;
      const address=delivery==='配送到宿舍'?dorm:shop;
      const ptime=val('co-time')||'立即取餐（约 15 分钟）';
      const note=(val('co-note')||'').trim();
      const payMethod=UI.co.pay||'校园卡';
      const o={id:'DN'+dateStr(0).replace(/-/g,'')+String(DB.orders.length+1).padStart(3,'0'),userId:u.id,items:clone(cart),total,deliveryFee:fee,payAmount:total+fee,
        status:'已下单',createdAt:now(),receiver,phone,delivery,shop,address,pickupTime:ptime,note,payMethod};
      DB.orders.unshift(o); DB.carts[u.id]=[]; log('提交订单',o.id+' · '+payMethod); 
      notify(u.id,'订单提交成功','订单 '+o.id+' 已支付 '+money(total+fee)+'，'+delivery+'：'+address+'，'+ptime+'，已进入制作队列。');
      UI.co={}; saveDB(); toast('下单成功：'+o.id,'ok'); go('student','myorders'); break;
    }
    case 'myorder-filter': { UI.myOrderStatus=el.dataset.s; UI.myOrderOpen=''; render(); break; }
    case 'myorder-toggle': { UI.myOrderOpen=(UI.myOrderOpen===id?'':id); render(); break; }
    case 'order-rebuy': {
      const o=DB.orders.find(x=>x.id===id); if(!o) break;
      const c=cartOf(user().id);
      (o.items||[]).forEach(it=>{ const ex=c.find(x=>x.dishId===it.dishId); if(ex) ex.qty+=it.qty; else c.push({dishId:it.dishId,name:it.name,price:it.price,qty:it.qty}); });
      saveDB(); toast('已将 '+o.items.length+' 道菜加入购物车','ok'); go('student','order'); break;
    }
    case 'order-next': {
      const o=DB.orders.find(x=>x.id===id); if(!o) break;
      const next=ORDER_FLOW[ORDER_FLOW.indexOf(o.status)+1];
      if(!next){ toast('已是最终状态','bad'); break; }
      o.status=next; log('推进订单状态',o.id+' → '+next); notify(o.userId,'订单状态更新','订单 '+o.id+' 当前状态：'+next); saveDB(); toast('订单已更新为「'+next+'」','ok'); render(); break;
    }
    case 'order-finish': {
      const o=DB.orders.find(x=>x.id===id); if(!o) break;
      let n=0;
      while(o.status!=='已完成'){
        const nx=ORDER_FLOW[ORDER_FLOW.indexOf(o.status)+1];
        if(!nx||!orderAllowed(o.status,nx)) break;
        o.status=nx; n++;
      }
      if(o.status!=='已完成'){ toast('当前订单状态无法完成','bad'); break; }
      log('完成订单',o.id+' · 连续推进 '+n+' 个状态');
      notify(o.userId,'订单已完成','订单 '+o.id+' 已完成，请前往取餐。');
      saveDB(); toast('订单已完成，已计入当日经营台账','ok'); render(); break;
    }
    case 'ledger-day': UI.ledgerDay=el.dataset.d; render(); break;
    case 'order-cancel': {
      const o=DB.orders.find(x=>x.id===id); if(!o) break;
      o.status='已取消'; log('取消订单',o.id); notify(o.userId,'订单已取消','订单 '+o.id+' 已取消。'); saveDB(); toast('订单已取消','ok'); render(); break;
    }
    case 'dislike-toggle': {
      const u=user(), did=id; if(!did) break;
      u.profile=u.profile||{}; u.profile.disliked=u.profile.disliked||[];
      const i=u.profile.disliked.indexOf(did), add=i<0;
      if(add) u.profile.disliked.push(did); else u.profile.disliked.splice(i,1);
      if(DB.plans[u.id]||pendingPlanOf(u.id)) regeneratePlan(u);
      const dd=dishById(did); saveDB(); log(add?'加入不吃的菜品':'移出不吃的菜品',dd?dd.name:did);
      toast(add?'已标记不喜欢，推荐已避开，并生成新食谱预览待复核':'已取消不喜欢，推荐已恢复，并生成新食谱预览待复核','ok'); render(); break;
    }
    case 'dislike-del': {
      const u=user(); u.profile.disliked=(u.profile.disliked||[]).filter(x=>x!==id);
      if(DB.plans[u.id]||pendingPlanOf(u.id)) regeneratePlan(u);
      saveDB(); log('移出不吃的菜品',id); toast('已移出清单，并生成新食谱预览待复核','ok'); render(); break;
    }
    case 'gen-week': {
      const u=user(); const draft=regeneratePlan(u);
      log('生成新食谱预览',u.name+' · 第 '+draft.round+' 套 · '+draft.reviewLevel+' · '+draft.check.result);
      saveDB(); render(); planPreviewModal();
      toast('已生成新食谱预览（第 '+draft.round+' 套），经营养师复核发布后才会替换每日食谱','ok'); break;
    }
    case 'plan-preview': { planPreviewModal(); break; }
    case 'plan-cancel': {
      const u=user(), draft=pendingPlanOf(u.id);
      if(!draft){ toast('当前没有待复核的食谱预览','bad'); break; }
      delete (DB.pendingPlans||{})[u.id];
      closeModal();
      log('取消更换食谱',u.name+' · 第 '+(draft.round||1)+' 套预览已撤销，当前生效食谱不变');
      saveDB(); render(); toast('已取消本次更换，当前生效食谱保持不变','ok'); break;
    }
    case 'checkin-add': {
      const d=dishById(val('ck-dish')); if(!d){ toast('请选择菜品','bad'); break; }
      const grams=+val('ck-grams')||150;
      const today=dateStr(0);
      const kcalAdd=Math.round(d.kcal*grams/150);
      DB.checkins.unshift({id:uid('c'),userId:user().id,date:today,meal:val('ck-meal'),dish:d.name,grams,kcal:kcalAdd,note:val('ck-note'),time:now().slice(-5)});
      UI.checkinDate=today;
      const target=(user().profile||{}).target||DB.config.defaultTarget;
      const dayKcal=DB.checkins.filter(c=>c.userId===user().id&&c.date===today).reduce((s,c)=>s+c.kcal,0);
      saveDB(); log('饮食打卡',d.name);
      toast(dayKcal>target?'打卡成功 · 今日已超额 '+(dayKcal-target)+' kcal，注意控制哦':'打卡成功','ok');
      render(); break;
    }
    case 'checkin-del': { const i=DB.checkins.findIndex(x=>x.id===id); if(i>=0){DB.checkins.splice(i,1);saveDB();render();toast('记录已删除');} break; }
    case 'checkin-day': { UI.checkinDate=el.dataset.date; render(); break; }
    case 'ck-portion': {
      const g=el.dataset.g, inp=document.getElementById('ck-grams');
      if(inp) inp.value=g;
      document.querySelectorAll('.ck-portion').forEach(b=>b.classList.toggle('on',b===el));
      break;
    }
    case 'ck-pick': {
      const meal=el.dataset.meal, dish=el.dataset.dish, d=dishById(dish);
      const mSel=document.getElementById('ck-meal'), dSel=document.getElementById('ck-dish'), gInp=document.getElementById('ck-grams');
      if(mSel) mSel.value=meal;
      if(dSel) dSel.value=dish;
      if(gInp) gInp.value=150;
      document.querySelectorAll('.ck-portion').forEach(b=>b.classList.toggle('on',b.dataset.g==='150'));
    updateSelInfo();
      toast('已填入「'+meal+' · '+(d?d.name:'')+'」，确认份量后提交','ok');
      break;
    }
    case 'msg-read': { const m=DB.messages.find(x=>x.id===id); if(m){m.read=true;saveDB();render();} break; }
    case 'msg-readall': { DB.messages.filter(m=>m.userId===user().id).forEach(m=>m.read=true); saveDB(); render(); toast('已全部标记为已读','ok'); break; }
    case 'save-profile': { const u=user(); u.name=val('pf-name')||u.name; ['phone','dorm','college','major','grade','email','emergency'].forEach(k=>{ u[k]=val('pf-'+k)||''; }); if(u.profile) u.profile.notify=checked('pf-notify'); saveDB(); log('修改个人资料',u.name); toast('资料已保存','ok'); render(); break; }
    case 'change-account': {
      const u=user(), na=val('ac-account').trim();
      if(!na){ toast('请输入新登录账号','bad'); break; }
      if(/\s/.test(na)){ toast('账号不能包含空格','bad'); break; }
      if(DB.users.some(x=>x.id!==u.id&&x.account===na)){ toast('该账号已被其他用户使用','bad'); break; }
      if(AUTH_ONLINE){
        api('/api/change-account',{new_account:na}).then(r=>{
          if(!r.data.ok){ toast(r.data.error||'修改账号失败','bad'); return; }
          syncUserToLocal(r.data.user); saveDB(); log('修改登录账号',u.name); toast('登录账号已更新，下次登录请使用新账号','ok'); render();
        });
        break;
      }
      u.account=na; saveDB(); log('修改登录账号',u.name); toast('登录账号已更新，下次登录请使用新账号','ok'); render(); break;
    }
    case 'change-pwd': {
      const u=user(), o=val('ac-old'), np=val('ac-new'), np2=val('ac-new2');
      if(!np||np.length<6){ toast('新密码至少 6 位','bad'); break; }
      if(np!==np2){ toast('两次输入的新密码不一致','bad'); break; }
      if(AUTH_ONLINE){
        api('/api/change-pwd',{old_password:o,new_password:np}).then(r=>{
          if(!r.data.ok){ toast(r.data.error||'修改密码失败','bad'); return; }
          delete u.pwd; saveDB(); log('修改登录密码',u.name); toast('密码修改成功','ok'); render();
        });
        break;
      }
      if(o!==u.pwd){ toast('原密码不正确','bad'); break; }
      u.pwd=np; saveDB(); log('修改登录密码',u.name); toast('密码修改成功','ok'); render(); break;
    }

    /* 商家 */
    case 'dish-pub': {
      const name=val('pd-name').trim(); if(!name){ toast('请填写菜品名称','bad'); break; }
      const d={id:uid('d'),name,emoji:val('pd-emoji'),pic:'',photo:UI.photoData||'',cat:val('pd-cat'),price:+val('pd-price'),kcal:+val('pd-kcal'),protein:+val('pd-protein'),carb:+val('pd-carb'),fat:+val('pd-fat'),fiber:+val('pd-fiber'),tags:checkedGroup('pd-tag'),allergens:checkedGroup('pd-allergen'),stock:+val('pd-stock'),rating:4.5,shop:shopOf(user()),canteens:(checkedGroup('pd-canteen').length?checkedGroup('pd-canteen'):[shopOf(user())]),status:'待审核',desc:val('pd-desc')||'暂无描述'};
      DB.dishes.unshift(d); UI.photoData=''; log('提交菜品审核',name); DB.users.filter(x=>x.role==='nutritionist').forEach(x=>notify(x.id,'新菜品待审核',name+' 已提交营养数据审核。')); saveDB(); toast('菜品已提交审核','ok'); go('merchant','dishlist'); break;
    }
    case 'dish-edit': editDishModal(id); break;
    case 'dish-save': {
      const d=dishById(id); if(!d) break;
      const num=x=>{ const v=+val(x); return isNaN(v)?0:Math.max(0,v); };
      Object.assign(d,{name:val('ed-name')||d.name,cat:val('ed-cat')||d.cat,price:num('ed-price'),stock:num('ed-stock'),
        desc:val('ed-desc')||d.desc,photo:UI.editPhotoData||''});
      log('编辑菜品',d.name); saveDB(); closeModal(); toast('菜品信息已保存','ok'); render(); break;
    }
    case 'photo-pick': {
      const prefix=el.dataset.prefix, file=el.files&&el.files[0]; if(!file) break;
      compressPhoto(file,dataUrl=>{
        if(prefix==='ed') UI.editPhotoData=dataUrl; else UI.photoData=dataUrl;
        applyPhotoPreview(prefix,dataUrl);
        toast('图片已上传，提交/保存后生效','ok');
      });
      break;
    }
    case 'photo-clear': {
      const prefix=el.dataset.prefix;
      if(prefix==='ed') UI.editPhotoData=''; else UI.photoData='';
      const inp=document.getElementById(prefix+'-photo'); if(inp) inp.value='';
      applyPhotoPreview(prefix,'',prefix==='ed'?(dishById(el.dataset.id)||{}).emoji:'');
      break;
    }
    case 'dish-toggle': {
      const d=dishById(id); if(!d) break;
      d.status=d.status==='已上架'?'已下架':'已上架'; log(d.status==='已上架'?'上架菜品':'下架菜品',d.name); saveDB(); toast('已'+d.status,'ok'); render(); break;
    }

    /* 营养师 */
    case 'nutri-review': nutriReviewModal(id); break;
    case 'nutri-reanalyze': {
      const draft={kcal:+val('nr-kcal'),protein:+val('nr-protein'),carb:+val('nr-carb'),fat:+val('nr-fat'),fiber:+val('nr-fiber'),tags:checkedGroup('nr-tag'),allergens:checkedGroup('nr-allergen')};
      const box=document.getElementById('nr-analysis');
      if(box) box.innerHTML='<div class="na-title">智能营养分析（按当前填写数据）</div>'+nutriAnalysisHtml(draft);
      toast('已按当前数据重新分析','ok'); break;
    }
    case 'nutri-save-pass': {
      const d=dishById(id); if(!d) break;
      const name=val('nr-name').trim(); if(!name){ toast('请填写菜品名称','bad'); break; }
      Object.assign(d,{name,cat:val('nr-cat'),price:+val('nr-price')||d.price,stock:+val('nr-stock')||0,
        kcal:+val('nr-kcal')||0,protein:+val('nr-protein')||0,carb:+val('nr-carb')||0,fat:+val('nr-fat')||0,fiber:+val('nr-fiber')||0,
        tags:checkedGroup('nr-tag'),allergens:checkedGroup('nr-allergen'),desc:val('nr-desc'),status:'已上架'});
      log('营养分析并修正后上架',d.name);
      DB.users.filter(x=>x.role==='merchant'&&shopOf(x)===d.shop).forEach(x=>notify(x.id,'菜品审核结果',d.name+' 已完成营养核对并上架'));
      saveDB(); closeModal(); toast(d.name+' 已上架','ok'); render(); break;
    }
    case 'nutri-pass': case 'nutri-reject': {
      const d=dishById(id); if(!d) break;
      d.status=a==='nutri-pass'?'已上架':'已驳回';
      log(a==='nutri-pass'?'审核通过菜品':'驳回菜品',d.name);
      DB.users.filter(x=>x.role==='merchant'&&shopOf(x)===d.shop).forEach(x=>notify(x.id,'菜品审核结果',d.name+' '+d.status));
      saveDB(); toast(d.name+' 已'+d.status,'ok'); render(); break;
    }
    case 'assist-pass-all': {
      const list=Object.values(DB.pendingPlans||{}).filter(p=>(p.check||{}).result==='通过');
      if(!list.length){ toast('没有可一键确认发布的食谱','bad'); break; }
      list.forEach(p=>{
        publishPlanDraft(p,user().name+'（辅助复核）');
        notify(p.userId,'食谱复核结果',p.range+' 已通过营养师复核并发布，你的每周食谱与每日食谱已更新');
      });
      log('一键复核通过并发布食谱','共 '+list.length+' 份 · '+list.map(p=>p.range).slice(0,3).join('、'));
      saveDB(); toast('已一键通过并发布 '+list.length+' 份食谱','ok'); render(); break;
    }
    case 'review-plan': reviewPlanModal(id); break;
    case 'plan-pass': case 'plan-reject': {
      closeModal();
      const p=Object.values(DB.pendingPlans||{}).find(x=>x.id===id); if(!p) break;
      if(a==='plan-pass'){
        publishPlanDraft(p,user().name);
        log('复核通过并发布食谱',p.range+'（'+p.reviewLevel+'）');
        notify(p.userId,'食谱复核结果',p.range+' 已通过营养师复核并发布，你的每周食谱与每日食谱已更新');
        toast('已复核通过并发布，学生每周食谱与每日食谱已更新','ok');
      }else{
        p.status='已驳回'; p.approver=user().name;
        delete (DB.pendingPlans||{})[p.userId];
        log('驳回食谱预览',p.range+'（'+p.reviewLevel+'）');
        notify(p.userId,'食谱复核结果',p.range+' 的新食谱预览未通过复核，当前生效食谱保持不变，可再换一套');
        toast('已驳回该食谱预览，学生当前生效食谱不变','ok');
      }
      saveDB(); render(); break;
    }
    case 'rule-open': ruleModal(); break;
    case 'rule-add': {
      const name=val('rl-name').trim(); if(!name){ toast('请填写规则名称','bad'); break; }
      const confirmer=val('rl-confirmer');
      if(confirmer===user().name){ toast('创建人与确认人不得相同','bad'); break; }
      DB.rules.unshift({id:uid('r'),name,type:val('rl-type'),value:val('rl-value'),desc:val('rl-desc')||'—',status:'草案',creator:user().name,confirmer});
      log('创建规则草案',name); saveDB(); closeModal(); toast('规则草案已创建','ok'); render(); break;
    }
    case 'rule-publish': {
      const r=DB.rules.find(x=>x.id===id); if(!r) break;
      if(r.creator===r.confirmer){ toast('创建人与确认人不得相同','bad'); break; }
      r.status='已发布'; log('发布规则',r.name); saveDB(); toast('规则已发布','ok'); render(); break;
    }
    case 'rule-del': { const i=DB.rules.findIndex(x=>x.id===id); if(i>=0){const n=DB.rules[i].name;DB.rules.splice(i,1);log('删除规则',n);saveDB();render();toast('规则已删除');} break; }
    case 'student-detail': showStudent(id); break;

    /* 管理员 */
    case 'user-role': {
      const x=DB.users.find(u=>u.id===id); if(!x) break;
      if(x.role==='admin'){ toast('系统仅保留一个管理员账号，不能修改其角色','bad'); render(); break; }
      if(el.value==='admin'){ toast('系统仅保留一个管理员账号，不能新增管理员','bad'); render(); break; }
      x.role=el.value; log('修改用户角色',x.name+' → '+ROLE_LABEL[x.role]); saveDB(); toast('角色已更新','ok');
      if(id===DB.currentUserId){ location.hash='#/'+x.role+'/'+NAV[x.role][0][0]; render(); } else render();
      break;
    }
    case 'user-toggle': { const x=DB.users.find(u=>u.id===id); if(!x) break; x.status=x.status==='正常'?'已停用':'正常'; log(x.status==='正常'?'启用账号':'停用账号',x.name); saveDB(); render(); break; }
    case 'config-save': {
      const c=DB.config;
      c.recoCount=+val('cfg-count')||12; c.defaultTarget=+val('cfg-target')||1800;
      c.breakfastRatio=+val('cfg-b')||.25; c.lunchRatio=+val('cfg-l')||.4; c.dinnerRatio=+val('cfg-d')||.35; c.allowSelfPickup=checked('cfg-pickup');
      log('修改系统配置','推荐参数与营养配额'); saveDB(); toast('配置已保存','ok'); render(); break;
    }
    case 'reset-ask': confirmModal('重置演示数据','将清空所有本地修改并恢复到初始演示数据，此操作不可撤销。','reset-data','yes'); break;
    case 'reset-data': { localStorage.removeItem(KEY); DB=clone(SEED); DB.config.reviewPolicy=Object.assign({},DEFAULT_REVIEW_POLICY); DB.pendingPlans={}; DB.currentUserId='a1'; saveDB(); closeModal(); location.hash='#/admin/dashboard'; render(); toast('已恢复初始演示数据','ok'); break; }
    case 'export-log': {
      const rows=[['时间','操作人','操作','对象']].concat(DB.logs.map(l=>[l.time,l.actor,l.action,l.target]));
      const csv='\ufeff'+rows.map(r=>r.map(c=>'"'+String(c).replace(/"/g,'""')+'"').join(',')).join('\n');
      const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})); a.download='dnrs_audit_log.csv'; a.click(); URL.revokeObjectURL(a.href); toast('日志已导出','ok'); break;
    }
  }
}


/* ================= 菜品悬停预览卡（停留 420ms 显示概要） ================= */
let dhTimer=null, dhAnchor=null;
function dishHoverHtml(d){
  const u=d.photo||((typeof DISH_IMG!=='undefined')&&DISH_IMG[d.id]);
  const pic=u?'<img class="dh-img" src="'+u+'" alt="">':'<div class="dh-emoji">'+d.emoji+'</div>';
  const nutri=[['热量',d.kcal,'kcal'],['蛋白质',d.protein,'g'],['碳水',d.carb,'g'],['脂肪',d.fat,'g'],['纤维',d.fiber,'g']];
  return '<div class="dh-head">'+pic+'<div class="dh-title"><b>'+esc(d.name)+'</b><span>'+money(d.price)+' · '+esc(d.cat)+' · '+esc(d.shop)+'</span></div></div>'
    +'<div class="dh-tags">'+(d.tags||[]).map(t=>'<span class="tag">'+esc(t)+'</span>').join('')+canteenTags(d)+'</div>'
    +'<div class="dh-nutri">'+nutri.map(n=>'<div><b>'+n[1]+'</b><small>'+n[2]+'</small><span>'+n[0]+'</span></div>').join('')+'</div>'
    +((d.allergens||[]).length?'<div class="dh-warn">⚠ 含 '+d.allergens.map(esc).join('、')+'</div>':'<div class="dh-safe">✓ 未标记常见过敏原</div>')
    +'<p class="dh-desc">'+esc(d.desc)+'</p>';
}
function hideDishHover(){
  clearTimeout(dhTimer); dhTimer=null; dhAnchor=null;
  const r=document.getElementById('dish-hover-root'); if(r) r.innerHTML='';
}
function showDishHover(anchor,id){
  const d=dishById(id); if(!d||!anchor||!anchor.getBoundingClientRect) return;
  let root=document.getElementById('dish-hover-root');
  if(!root){
    root=document.createElement('div'); root.id='dish-hover-root';
    (document.body||document.documentElement).appendChild(root);
    root.addEventListener('mouseleave',hideDishHover);
  }
  root.innerHTML='<div class="dh-card">'+dishHoverHtml(d)+'</div>';
  const card=root.firstChild; if(!card||!card.style) return;
  const r=anchor.getBoundingClientRect(), cw=320, ch=card.offsetHeight||250;
  let left=r.left+r.width/2-cw/2;
  left=Math.max(12,Math.min(left,(window.innerWidth||1280)-cw-12));
  let top=r.bottom+10;
  if(top+ch>(window.innerHeight||800)-12) top=Math.max(12,r.top-ch-10);
  card.style.left=left+'px'; card.style.top=top+'px';
  dhAnchor=anchor;
}
function updateSelInfo(){
  const box=document.getElementById('ck-sel-info'); if(!box) return;
  const d=dishById(val('ck-dish'))||DB.dishes.find(x=>x.status==='已上架'); if(!d){ box.innerHTML=''; return; }
  box.innerHTML='<b>'+esc(d.name)+'</b><span>'+d.kcal+' kcal · 蛋白质 '+d.protein+'g · 碳水 '+d.carb+'g · 脂肪 '+d.fat+'g · 纤维 '+d.fiber+'g</span>'
    +'<div>'+canteenTags(d)+'</div>'
    +((d.allergens||[]).length?'<em>⚠ 过敏原：'+d.allergens.map(esc).join('、')+'</em>':'');
}
document.addEventListener('mouseover',e=>{
  const el=e.target.closest&&e.target.closest('[data-dish-hover],[data-dish-hover-select]'); if(!el) return;
  if(el===dhAnchor) return;
  clearTimeout(dhTimer);
  dhTimer=setTimeout(()=>{ showDishHover(el, el.dataset.dishHover||(el.dataset.dishHoverSelect?el.value:'')); },420);
});
document.addEventListener('mouseout',e=>{
  const el=e.target.closest&&e.target.closest('[data-dish-hover],[data-dish-hover-select]'); if(!el) return;
  const to=e.relatedTarget;
  if(to&&el.contains&&el.contains(to)) return;
  if(to&&to.closest&&to.closest('#dish-hover-root')) return;
  clearTimeout(dhTimer); hideDishHover();
});
document.addEventListener('click',hideDishHover);


/* ================= 全局事件绑定 ================= */
document.addEventListener('click',e=>{
  if(NAV_DRAG_MOVED) return;
  const el=e.target.closest('[data-act]'); if(!el) return;
  const a=el.dataset.act;
  if(a==='user-role'||a==='photo-pick') return; // 下拉框/文件选择由 change 事件处理
  if(['cat-filter','tag-filter','dish-filter','nav','switch-role','demo','dish-detail','mask'].includes(a)){ e.preventDefault(); }
  handle(a,el,e);
});
document.addEventListener('input',e=>{
  if(['login-account','login-pwd','reg-sid','reg-pwd','reg-pwd2'].includes(e.target.id)) clearAuthError();
  if(e.target.id==='dish-search'){ UI.search=e.target.value.trim(); const pos=e.target.selectionStart; render(); const n=document.getElementById('dish-search'); if(n){n.focus(); n.setSelectionRange(pos,pos);} }
  if(e.target.id==='nutri-search'){ UI.nutriSearch=e.target.value.trim(); const pos=e.target.selectionStart; render(); const n=document.getElementById('nutri-search'); if(n){n.focus();n.setSelectionRange(pos,pos);} }
  if(e.target.id==='myorder-search'){ UI.myOrderSearch=e.target.value.trim(); const pos=e.target.selectionStart; render(); const n=document.getElementById('myorder-search'); if(n){n.focus();n.setSelectionRange(pos,pos);} }
  if(e.target.id&&e.target.id.indexOf('co-')===0&&e.target.name!=='co-pay-r'){ UI.co[e.target.id.slice(3)]=e.target.value; }
});
document.addEventListener('change',e=>{
  if(e.target.id==='dish-sort'){ UI.sort=e.target.value; render(); }
  if(e.target.id==='co-delivery'){ UI.delivery=e.target.value; UI.co.delivery=e.target.value; render(); }
  if(e.target.name==='co-pay-r'){ UI.co.pay=e.target.value; render(); }
  if(e.target.id==='ck-dish'){ updateSelInfo(); }
  if(e.target.dataset.act==='user-role'){ handle('user-role',e.target,e); }
  if(e.target.dataset.act==='photo-pick'){ handle('photo-pick',e.target,e); }
});
window.addEventListener('hashchange',render);

/* 启动：优先通过服务端 SQLite 校验会话，双击离线打开时回退本地演示模式 */
async function bootstrap(){
  const h=await api('/api/health');
  AUTH_ONLINE=!!(h.data && h.data.ok);
  if(AUTH_ONLINE){
    DB.currentUserId=null;
    const t=getToken();
    if(t){
      const r=await api('/api/me');
      if(r.data.ok && r.data.user){
        const u=syncUserToLocal(r.data.user);
        DB.currentUserId=u.id; saveDB();
        if(!location.hash || location.hash.split('/')[1]!==u.role) location.hash='#/'+u.role+'/'+NAV[u.role][0][0];
        render();
        return;
      }
      setToken('');
    }
    renderLogin();
    return;
  }
  if(!location.hash && DB.currentUserId){ location.hash='#/'+user().role+'/'+NAV[user().role][0][0]; }
  render();
}
bootstrap();
