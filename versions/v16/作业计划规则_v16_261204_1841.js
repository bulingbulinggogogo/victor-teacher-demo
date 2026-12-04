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
    const amount=dailyAmount==null||String(dailyAmount).trim()===''?fallback:Number(dailyAmount);
    const fail=error=>({valid:false,error,amount,days:null,schedule:[]});
    if(!Number.isSafeInteger(amount)||amount<1)
      return fail(mode==='set'?'每日完成套数须为大于等于 1 的整数。':'每日完成题数须为大于等于 1 的整数。');
    if(mode==='set'){
      const count=Math.max(1,Math.ceil(Number(totalSets)||1));
      const schedule=Array.from({length:Math.ceil(count/amount)},(_,index)=>({day:index+1,setIds:Array.from({length:Math.min(amount,count-index*amount)},(_,i)=>String(setIds[index*amount+i]??`unit-${index*amount+i+1}`)),setCount:Math.min(amount,count-index*amount),questionIds:[]}));
      return {valid:true,error:'',amount,days:schedule.length,schedule};
    }
    const groups=new Map();
    for(const item of items){
      if(!item.recordingKey)return fail('部分题目缺少录音稿关联，请调整选题后再布置。');
      if(!groups.has(String(item.recordingKey)))groups.set(String(item.recordingKey),[]);
      groups.get(String(item.recordingKey)).push(String(item.id));
    }
    const largest=Math.max(0,...Array.from(groups.values(),group=>group.length));
    if(largest>amount)return fail(`同一录音稿包含 ${largest} 道题，每日完成题数至少设为 ${largest}，不能拆分同一录音稿。`);
    const schedule=[];let current={day:1,recordingKeys:[],questionIds:[],questionCount:0};
    for(const [key,ids] of groups){
      if(current.questionCount&&current.questionCount+ids.length>amount){schedule.push(current);current={day:schedule.length+1,recordingKeys:[],questionIds:[],questionCount:0};}
      current.recordingKeys.push(key);current.questionIds.push(...ids);current.questionCount+=ids.length;
    }
    if(current.questionCount||!schedule.length)schedule.push(current);
    return {valid:true,error:'',amount,days:schedule.length,schedule};
  }
  function validateTiming({startAt,now=Date.now(),startMode='now',deadlineOnly=false,planEndDate,endMode='plan',endDate,endTime}={}){
    if(!validDate(planEndDate))return '请先填写有效的每日完成量和开始日期。';
    const start=new Date(startAt).getTime();
    if(!Number.isFinite(start))return '请填写完整且有效的开始日期和时间。';
    if(!deadlineOnly&&startMode!=='now'&&start<Number(now))return '指定开始时间不能早于当前时间。';
    const date=endMode==='custom'?endDate:planEndDate;
    const time=endMode==='custom'?endTime:'23:59';
    if(!validDate(date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time||''))return '请填写完整且有效的结束日期和时间。';
    if(endMode==='custom'&&date<planEndDate)return '自选结束日期不能早于计划结束当天，可以选择同一天。';
    if(endMode==='custom'&&time==='00:00')return '自选结束时间不能选择 00:00，请选择 00:01 或之后的时间。';
    const end=new Date(`${date}T${time}:00+08:00`).getTime();
    if(Math.floor(end/60000)===Math.floor(start/60000))return '结束时间不能和开始时间在同一分钟。';
    if(end<start)return '结束时间不能早于开始时间。';
    return '';
  }
  const api=Object.freeze({build,addDays,validDate,validateTiming});
  root.TeacherAssignmentPlan=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
