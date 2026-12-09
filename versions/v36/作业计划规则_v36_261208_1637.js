(function(root){
  'use strict';
  function validDate(value){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value||''))return false;
    const date=new Date(value+'T00:00:00Z');
    return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
  }
  function addDays(date,days){
    if(!validDate(date)||!Number.isInteger(days))return '';
    const value=new Date(date+'T00:00:00Z');value.setUTCDate(value.getUTCDate()+days);
    return value.toISOString().slice(0,10);
  }
  function build({mode='set',totalSets=1,setIds=[],items=[],dailyAmount}={}){
    const fallback=mode==='set'?1:20;
    let amount=dailyAmount==null||String(dailyAmount).trim()===''?fallback:Number(dailyAmount);
    if(mode==='set'&&Number.isFinite(amount)&&(amount<1||amount>Math.max(1,Math.ceil(Number(totalSets)||1))))amount=Math.max(1,Math.ceil(Number(totalSets)||1));
    const fail=error=>({valid:false,error,amount,days:null,schedule:[]});
    if(!Number.isSafeInteger(amount)||amount<1)return fail(mode==='set'?'每日完成套数须为大于等于 1 的整数。':'每日完成题数须为大于等于 1 的整数。');
    if(mode==='set'){
      const count=Math.max(1,Math.ceil(Number(totalSets)||1));
      const schedule=Array.from({length:Math.ceil(count/amount)},(_,index)=>({day:index+1,setIds:Array.from({length:Math.min(amount,count-index*amount)},(_,i)=>String(setIds[index*amount+i]??`unit-${index*amount+i+1}`)),setCount:Math.min(amount,count-index*amount),questionIds:[]}));
      return {valid:true,error:'',amount,days:schedule.length,schedule};
    }
    if(items.length>100)return fail(`组卷最多支持 100 题（含同类题），当前共 ${items.length} 题，请减少选题后重试。`);
    const groups=new Map(),ids=new Set(),originalByQuestion=new Map(),parent=new Map();
    for(const [index,item]of items.entries()){
      if(!item.recordingKey)return fail('部分题目缺少录音稿关联，请调整选题后再布置。');
      const id=String(item.id),key=String(item.recordingKey);
      if(ids.has(id))return fail('题目标识重复，请调整选题后再布置。');ids.add(id);
      const row={...item,id,index,key};
      if(!groups.has(key)){groups.set(key,[]);parent.set(key,key);}groups.get(key).push(row);
      if(item.kind!=='similar')originalByQuestion.set(String(item.questionId??item.id),row);
    }
    const root=key=>{let r=key;while(parent.get(r)!==r)r=parent.get(r);while(parent.get(key)!==r){const next=parent.get(key);parent.set(key,r);key=next;}return r;};
    const join=(a,b)=>{const ar=root(a),br=root(b);if(ar!==br)parent.set(br,ar);};
    const isAttached=row=>row.kind==='similar'&&originalByQuestion.has(String(row.sourceId));
    for(const rows of groups.values())for(const row of rows)if(isAttached(row))join(originalByQuestion.get(String(row.sourceId)).key,row.key);
    // Both a whole recording and its generated related questions must remain in one paper.
    const components=new Map();
    for(const [key,rows]of groups){const r=root(key);if(!components.has(r))components.set(r,[]);components.get(r).push(...rows);}
    const blocks=Array.from(components.values(),rows=>{
      const primary=rows.filter(row=>!isAttached(row)).sort((a,b)=>a.index-b.index),related=rows.filter(isAttached).sort((a,b)=>a.index-b.index);
      return {primary,related,primaryCount:primary.length,order:Math.min(...primary.map(row=>row.index),...rows.map(row=>row.index))};
    }).sort((a,b)=>a.order-b.order);
    const largest=Math.max(0,...blocks.map(block=>block.primaryCount));
    if(largest>amount)return fail(`同一录音稿或关联题组包含 ${largest} 道原题，每日完成题数至少设为 ${largest}，不能拆分同一录音稿。`);
    const schedule=[];let current={day:1,recordingKeys:[],questionIds:[],questionCount:0};
    for(const block of blocks){
      if(current.questionCount&&current.questionCount+block.primaryCount>amount){schedule.push(current);current={day:schedule.length+1,recordingKeys:[],questionIds:[],questionCount:0};}
      const rows=[...block.primary,...block.related];
      for(const row of rows)if(!current.recordingKeys.includes(row.key))current.recordingKeys.push(row.key);
      current.questionIds.push(...rows.map(row=>row.id));current.questionCount+=rows.length;
    }
    if(current.questionCount||!schedule.length)schedule.push(current);
    return {valid:true,error:'',amount,days:schedule.length,schedule};
  }
  function validateTimingIssue({startAt,now=Date.now(),startMode='now',deadlineOnly=false,planEndDate,endMode='plan',endDate,endTime}={}){
    const fail=(field,message)=>({field,message});
    if(!validDate(planEndDate))return fail('start','请先填写有效的每日完成量和开始日期。');
    const start=new Date(startAt).getTime();
    if(!Number.isFinite(start))return fail('start','请填写完整且有效的开始日期和时间。');
    if(!deadlineOnly&&startMode!=='now'&&start<Number(now))return fail('start','指定开始时间不能早于当前时间。');
    const date=endMode==='custom'?endDate:planEndDate;
    const time=endMode==='custom'?endTime:'23:59';
    if(!validDate(date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time||''))return fail('end','请填写完整且有效的结束日期和时间。');
    if(endMode==='custom'&&date<planEndDate)return fail('end','自选结束日期不能早于计划结束当天，可以选择同一天。');
    if(endMode==='custom'&&time==='00:00')return fail('end','自选结束时间不能选择 00:00，请选择 00:01 或之后的时间。');
    const end=new Date(`${date}T${time}:00+08:00`).getTime();
    if(Math.floor(end/60000)===Math.floor(start/60000))return fail('end','结束时间不能和开始时间在同一分钟。');
    if(end<start)return fail('end','结束时间不能早于开始时间。');
    return {field:'',message:''};
  }
  function validateTiming(options){return validateTimingIssue(options).message;}
  function nextWholeHour(now=Date.now()){
    const instant=Number(now);if(!Number.isFinite(instant))return '';
    const next=(Math.floor(instant/3600000)+1)*3600000;
    return new Date(next+8*3600000).toISOString().slice(0,16);
  }
  const api=Object.freeze({build,addDays,validDate,validateTiming,validateTimingIssue,nextWholeHour});
  root.TeacherAssignmentPlan=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
