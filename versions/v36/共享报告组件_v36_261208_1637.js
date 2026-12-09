
function sharedReportIsTask(){return state.page==='work-report';}
function sharedReportTask(){return sharedReportIsTask()?workTaskById(state.workReportTaskId):null;}
function sharedReportClasses(){
 const task=sharedReportTask();return task?TEACHER_CLASSES.filter(c=>task.classes?.includes(c.id)):TEACHER_CLASSES;
}
function sharedReportRosters(){
 const task=sharedReportTask(),ids=new Set(task?.studentIds||[]),out={};
 sharedReportClasses().forEach(c=>out[c.id]=(CLASS_STUDENTS[c.id]||[]).filter(s=>!task||!ids.size||ids.has(s.id)));
 out.all=sharedReportClasses().flatMap(c=>out[c.id]);return out;
}
const sharedSourceClassResult=classResultForQuestion;
const sharedBookCatalog=allBookCatalogSets;
const sharedBookSets=bookSets;
function sharedTaskReportSets(task=sharedReportTask()){
 if(!task)return [];
 const questions=workReportQuestionSet(task).questions;
 if(assignmentOrigin(task)!=='book')return composedTaskSets(task);
 const catalog=sharedBookCatalog();
 const ids=task.sourceSetIds?.length?task.sourceSetIds:[...new Set((task.questions||[]).map(q=>q.catalogSetId||q.sourceId||q.setId||q.question?.catalogSetId||q.question?.setId).filter(Boolean))];
 return ids.map(Number).map(id=>{
  const record=catalog.find(set=>Number(set.setId)===id);if(!record)return null;
  const source=sharedBookSets().find(set=>Number(set.setId)===Number(record.sourceSetId||id));
  const assigned=questions.filter(q=>q.catalogSetId?Number(q.catalogSetId)===id:Number(q.setId)===Number(record.sourceSetId||id));
  const name=task.assignmentSetNames?.[publishSetNameKey('book',[id])]||record.name;
  return { ...source,setId:id,setName:name,displaySetName:name,group:record.group,
   questions:(assigned.length?assigned:source?.questions||[]).map(q=>({...q,catalogSetId:id,displaySetName:name})) };
 }).filter(Boolean);
}
function sharedTaskReportSet(id=null){
 const sets=sharedTaskReportSets();
 if(id!==null)return sets.find(set=>Number(set.setId)===Number(id))||null;
 if(sets.length===1)return sets[0];
 const task=sharedReportTask();return task?{setId:900001,setName:task.name,questions:sets.flatMap(set=>set.questions)}:null;
}
(function installSharedReportData(){
 const record=catalogSetRecord,rows=bookStudentRows,graded=bookSetIsGraded,result=bookQuestionResult,count=workTaskClassStudentCount,progress=workTaskClassProgress;
 bookSets=function(){return sharedReportIsTask()?sharedTaskReportSets():sharedBookSets();};
 allBookCatalogSets=function(){return sharedReportIsTask()?sharedTaskReportSets().map(set=>({setId:set.setId,sourceSetId:set.setId,name:set.setName,available:true,group:set.group||{code:'ASSIGNMENT',title:'本次作业'}})):sharedBookCatalog();};
 catalogSetRecord=function(id){return sharedReportIsTask()?allBookCatalogSets().find(set=>set.setId===Number(id))||null:record(id);};
 function submitted(task,set,cls){
  const data=workTaskCompletionData(task,cls);
  const units=[String(set.setId)];
  return new Set(data.rows.filter(row=>units.every(id=>row.completed.has(id))).map(row=>row.id));
 }
 bookSetIsGraded=function(id,cls=state.bookClassName){
  const task=sharedReportTask();if(!task)return graded(id,cls);
  const set=sharedTaskReportSet(id);return Boolean(set&&submitted(task,set,cls).size);
 };
 bookStudentRows=function(set,cls=state.bookClassName,force=null){
  if(cls==='all')return sharedReportClasses().flatMap(c=>bookStudentRows(set,c.id,force));
  const task=sharedReportTask();if(!task)return rows(set,cls,force);
  const ids=new Set((sharedReportRosters()[cls]||[]).map(s=>s.id)),done=submitted(task,set,cls);
  return rows(set,cls,true).filter(row=>ids.has(row.id)).map(row=>done.has(row.id)?row:{...row,graded:false,score:null,correctCount:0,uploadTime:'--'});
 };
 bookQuestionResult=function(q,cls=state.bookClassName,force=false){
  if(!sharedReportIsTask())return result(q,cls,force);
  if(cls==='all'){
   const items=sharedReportClasses().map(c=>bookQuestionResult(q,c.id,force));
   const total=items.reduce((n,r)=>n+r.total,0),correctCount=items.reduce((n,r)=>n+r.correctCount,0);
   return {total,correctCount,rate:total?correctCount/total*100:0,source:'class'};
  }
  const set=sharedTaskReportSet(q.catalogSetId)||sharedTaskReportSet(q.setId)||sharedTaskReportSet();
  const submittedRows=bookStudentRows(set,cls,true).filter(row=>row.graded);
  const correctCount=submittedRows.filter(row=>bookStudentCorrectForQuestion(q,cls,row.index)).length;
  return {total:submittedRows.length,correctCount,rate:submittedRows.length?correctCount/submittedRows.length*100:0,source:'class'};
 };
 workTaskClassStudentCount=function(task,cls){return cls==='all'?(task.classes||[]).reduce((n,c)=>n+count(task,c),0):count(task,cls);};
 workTaskClassProgress=function(task,status,cls){
  if(cls!=='all')return progress(task,status,cls);
  const rs=(task.classes||[]).map(c=>progress(task,status,c)),total=rs.reduce((n,r)=>n+r.total,0),done=rs.reduce((n,r)=>n+r.done,0);
  return {total,done,percent:total?Math.round(done/total*100):0,summary:`${done}/${total} 人已完成`};
 };
 const scope=listeningScopeQuestions;
 listeningScopeQuestions=function(){return sharedReportIsTask()&&state.listeningWorkspaceMode==='book-mistakes'?sharedTaskReportSet().questions:scope();};
})();
// Every report surface uses the assignment scope; source-book fixtures remain isolated.
classResultForQuestion=function(question,className=state.filterClass){
 return sharedReportIsTask()?bookQuestionResult(question,className,true):sharedSourceClassResult(question,className);
};
(function installTaskCompletionMetric(){
 const metrics=bookClassBookMetrics;
 bookClassBookMetrics=function(className=state.bookClassName,unit='all'){
  const value=metrics(className,unit),task=sharedReportTask();
  if(!task)return value;
  const data=workTaskCompletionData(task,className);
  return {...value,totalSets:data.units.length,gradedCount:data.completedSets};
 };
})();
const renderOriginalBookCatalog=renderBookOverviewSets;
function renderSharedReportCatalog(cls=state.bookClassName){
 if(!sharedReportIsTask())return renderOriginalBookCatalog(cls);
 if(state.bookOverviewSetDetailId)return renderBookOverviewSetDetail(cls);
 const rows=sortedBookCatalogSets(cls),book=assignmentOrigin(sharedReportTask())==='book';
 const metric=bookCatalogMetricMode(),label=metric==='score'?'平均分':'正答率';
 return `<div class="book-overview-report-page is-sets" data-shared-report="catalog"><div class="book-assignment-sets-layout book-catalog-report-layout"><section class="table-panel book-assignment-set-table-card book-catalog-report-table-card ${book?'has-unit':''}"><div class="panel-title-row"><div class="panel-title-main"><h2>试题列表</h2></div></div><div class="table-wrap"><table class="listening-data-table"><colgroup><col class="book-set-number">${book?'<col class="book-set-unit">':''}<col class="book-set-name"><col class="book-set-rate"><col class="book-set-progress"><col class="book-set-latest"><col class="book-set-lecture"></colgroup><thead><tr><th>序号</th>${book?'<th>单元</th>':''}<th>套题</th><th class="answer-dist-heading">${label}</th><th>作答情况</th><th>${renderBookCatalogSortHeader('latest','最新作答时间')}</th><th>操作</th></tr></thead><tbody>${rows.map(({catalogSet:set,graded,rate,score,activity},i)=>{
 const value=metric==='score'?(graded&&Number.isFinite(score)?`${Math.round(score*100)/100}/30`:'-/30'):(graded?formatBookRate(rate):'--');
 return `<tr><td>${i+1}</td>${book?`<td><strong>${escapeHtml(set.group.code)}</strong></td>`:''}<td><strong>${escapeHtml(shortCatalogSetName(set))}</strong></td><td>${value}</td><td><div class="book-catalog-answer-progress"><span><b>${activity.answered}</b>/${activity.total}</span></div></td><td>${formatListDate(activity.latest)}</td><td><div class="row-actions book-catalog-lecture-actions"><button type="button" class="link-button" data-book-overview-play-set="${set.setId}"><span data-icon="headphones"></span>播放音频</button><button type="button" class="link-button" data-book-overview-full-set="${set.setId}"><span data-icon="expand"></span>全屏讲解</button><button type="button" class="link-button" data-book-overview-open-set="${set.setId}" ${graded?'':'disabled'}><span data-icon="chart"></span>查看报告</button></div></td></tr>`;
 }).join('')}</tbody></table></div></section></div></div>`;
}
renderBookOverviewSets=renderSharedReportCatalog;

/* Shared set-report presentation aligned with the current school-book report. */
(function () {
  "use strict";

  const originalOverview = renderBookDataOverview;
  const originalQuestions = renderBookDataQuestions;

  renderBookOverviewSetDetail = function (className = state.bookClassName) {
    const set = bookCatalogDisplaySet(state.bookOverviewSetDetailId);
    if (!set) {
      state.bookOverviewSetDetailId = null;
      return renderBookOverviewSets(className);
    }
    const catalog = catalogSetRecord(state.bookOverviewSetDetailId);
    const unitName = catalog?.group?.title || catalog?.group?.code || "--";
    const fullSetName = set.displaySetName || set.setName || "--";
    const setName = catalog ? shortCatalogSetName(catalog) : fullSetName;
    const tabs = [["overview", "学情总览"], ["questions", "单题正确率"], ["students", "学生得分"]];
    return `<div class="book-overview-report-page is-set-detail v5-shared-set-report">
      <section class="book-overview-set-detail-shell">
        <header class="book-overview-set-detail-head">
          <button type="button" data-book-overview-back-to-sets><span data-icon="arrow-left"></span>返回试题列表</button>
          <div class="v5-report-context" aria-label="当前套题">
            <span class="v5-report-context-label">单元：</span><strong class="v5-report-context-unit" title="${escapeHtml(unitName)}">${escapeHtml(unitName)}</strong>
            <span class="v5-report-context-label">套题：</span><strong class="v5-report-context-set" title="${escapeHtml(fullSetName)}">${escapeHtml(setName)}</strong>
          </div>
          <nav class="book-data-tabs book-overview-set-detail-tabs" role="tablist" aria-label="套题报告视图">
            ${tabs.map(([key, label]) => `<button type="button" class="${state.bookOverviewSetDetailTab === key ? "active" : ""}" data-book-overview-set-detail-tab="${key}" role="tab" aria-selected="${state.bookOverviewSetDetailTab === key}">${label}</button>`).join("")}
          </nav>
        </header>
        <section id="bookOverviewSetDetailContent" class="book-data-panel book-overview-set-detail-content" aria-label="${escapeHtml(fullSetName)}报告内容"></section>
      </section>
    </div>`;
  };

  renderBookDataOverview = function (set, metrics, rows, graded, context = {}) {
    let html = originalOverview(set, metrics, rows, graded, context);
    const finiteScores = rows.map((row) => row.score).filter(Number.isFinite);
    if (graded && finiteScores.length) {
      const average = finiteScores.reduce((sum, score) => sum + score, 0) / finiteScores.length;
      const label = new Intl.NumberFormat("zh-CN", { useGrouping: false, maximumFractionDigits: 2 }).format(average);
      html = html.replace(/(<span>平均分<\/span>\s*<strong>)[^<]*(<\/strong>)/, (_match, before, after) => `${before}${label}${after}`);
    }
    // Single-class overview in the reference contains the four score cards and question-rate chart.
    // Other metrics keep their original calculations; remove the obsolete score-distribution panel.
    html = html.replace(/\s*<div class="book-score-distribution">[\s\S]*?<div id="bookDataScoreDistributionChart"[\s\S]*?<\/div>\s*<\/div>/, "");
    html = html.replace(/<em>未批改 \d+ 人<\/em>/, "");
    html = html.replace(/(<strong>)(\d+)\.0(<\/strong>)/g, "$1$2$3");
    return html;
  };

  renderBookDataQuestions = function (set, graded, context = {}) {
    return originalQuestions(set, graded, context).replace(/错误人数\/班级人数/g, "错误人数/作答人数");
  };

  renderBookDataPager = function (type, page, pageCount, total, pageSize) {
    const count = Math.max(1, Math.trunc(Number(pageCount)) || 1);
    const current = Math.max(1, Math.min(count, Math.trunc(Number(page)) || 1));
    const visible = new Set([1, count]);
    if (count <= 7) {
      for (let i = 1; i <= count; i += 1) visible.add(i);
    } else {
      for (let i = Math.max(2, current - 1); i <= Math.min(count - 1, current + 2); i += 1) visible.add(i);
      if (current <= 3) for (let i = 2; i <= Math.min(4, count - 1); i += 1) visible.add(i);
      if (current >= count - 2) for (let i = Math.max(2, count - 3); i < count; i += 1) visible.add(i);
    }
    const pages = [...visible].sort((a, b) => a - b);
    const escapedType = escapeHtml(String(type));
    const buttons = pages.map((item, index) => `${index > 0 && item - pages[index - 1] > 1 ? '<span class="v5-report-page-gap" aria-hidden="true">…</span>' : ""}<button type="button" class="${item === current ? "active" : ""}" data-book-data-page="${escapedType}" data-page="${item}" ${item === current ? 'aria-current="page"' : ""}>${item}</button>`).join("");
    return `<footer class="book-data-pager" data-book-data-pager="${escapedType}">
      <span>共 ${total} 条 · ${pageSize} 条/页</span>
      <div aria-label="分页">
        <button type="button" data-book-data-page="${escapedType}" data-page="${current - 1}" ${current <= 1 ? "disabled" : ""} aria-label="上一页"><span data-icon="arrow-left"></span></button>
        ${buttons}
        <button type="button" data-book-data-page="${escapedType}" data-page="${current + 1}" ${current >= count ? "disabled" : ""} aria-label="下一页"><span data-icon="arrow-right"></span></button>
      </div>
    </footer>`;
  };

  if (typeof renderWorkReport === "function" && state.page === "work-report") renderWorkReport();
})();

/* Local student-score adapter. Shared source/time/score data remain unchanged. */
(() => {
  'use strict';
  let current = null;
  let serial = 0;
  let exporting = false;
  let sheetOpener = null;
  let previousOverflow = '';
  const html = value => escapeHtml(String(value ?? ''));
  const xml = value => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  const classLabel = value => typeof teacherClassLabel === 'function' ? teacherClassLabel(value) : value;
  const setTitle = ctx => ctx.set.displaySetName || ctx.set.setName || ctx.set.name || '听力训练';
  const bookTitle = ctx => ctx.set.bookName || ctx.set.questions?.[0]?.bookName || '听力进阶 高一上';
  const rowClass = (ctx, row) => row.classId || ctx.className;
  const rowClassLabel = (ctx, row) => row.className || classLabel(rowClass(ctx, row));
  const exportTitle = ctx => ctx.title || `《${bookTitle(ctx)}》${setTitle(ctx)}`;
  const isGraded = (ctx, row) => Boolean(ctx.graded && row.graded !== false);
  const rowIndex = (ctx, row) => {
    if (Number.isInteger(Number(row.index)) && Number(row.index) >= 0) return Number(row.index);
    const roster = typeof sharedReportRosters() !== 'undefined' ? sharedReportRosters()[rowClass(ctx, row)] || [] : [];
    const found = roster.findIndex(item => item.id === row.id || String(item.studentNo) === String(row.studentNo));
    return found >= 0 ? found : ctx.rows.indexOf(row);
  };
  // Image availability is an explicit local fixture field; never infer a real submission from it.
  const hasCard = (ctx, row) => isGraded(ctx, row) && Boolean(ctx.set.questions?.length)
    && row.demoAnswerSheetAvailable !== false;

  renderBookDataStudents = function(set, rows, graded, context = {}) {
    const sorted = [...rows].sort((a, b) => String(a.studentNo).localeCompare(String(b.studentNo), 'zh-Hans-CN', { numeric: true }));
    const pageSize = 10;
    const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
    const pageKey = context.studentPageKey || 'bookStudentDataPage';
    state[pageKey] = Math.min(Math.max(1, Number(state[pageKey]) || 1), pageCount);
    const start = (state[pageKey] - 1) * pageSize;
    current = { id: String(++serial), set, rows: sorted, graded, context, className: context.className || state.bookClassName };
    const ctx = current;
    const body = sorted.slice(start, start + pageSize).map((row) => {
      const available = isGraded(ctx, row);
      const rate = set.questions.length ? (Number(row.correctCount) || 0) / set.questions.length * 100 : null;
      const count = available && rate !== null ? attemptHistoryForSeed(row.studentNo, Math.round(rate)).length : 0;
      const scoreValue = available && rate !== null ? (ctx.formatScore ? ctx.formatScore(row.score) : formatBookScore(row.score)) : '-/30';
      const score = count > 0
        ? `<button type="button" class="book-attempt-rate" data-book-attempt-history data-book-attempt-metric="score" data-book-attempt-rate="${Math.round(rate)}" data-book-attempt-seed="${html(row.studentNo)}">${scoreValue}（作答${count}次）</button>`
        : `${scoreValue}（作答0次）`;
      return `<tr class="${context.highlightStudentId === row.id ? 'is-highlighted-student' : ''}">
        <td>${html(row.studentNo)}</td><td><strong>${html(row.name)}</strong></td><td>${score}</td>
        <td>${available && rate !== null ? latestAttemptDuration(row.studentNo, Math.round(rate)) : '-'}</td>
        <td>${available && rate !== null ? latestAttemptTime(row.studentNo, Math.round(rate)) : '-'}</td>
      </tr>`;
    }).join('');
    return `<div class="v6-student-score-view">
      <div class="v6-student-export-toolbar"><details class="v6-student-export-menu" data-v6-export-menu>
        <summary><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M4 15v5h16v-5"/></svg>导出<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary>
        <div class="v6-student-export-options"><button type="button" data-v6-export="excel" data-v6-context="${ctx.id}">导出 Excel</button><button type="button" data-v6-export="text" data-v6-context="${ctx.id}">导出文字</button></div>
      </details></div>
      <div class="book-data-table-card"><table class="book-student-data"><thead><tr><th>学号</th><th>姓名</th><th>得分</th><th>最新作答时长</th><th>最新作答时间</th></tr></thead><tbody>${body || '<tr><td colspan="5">暂无学生</td></tr>'}</tbody></table>
      ${renderBookDataPager('students', state[pageKey], pageCount, sorted.length, pageSize)}</div>
    </div>`;
  };

  function closeMenus(focus = false) {
    document.querySelectorAll('[data-v6-export-menu][open]').forEach(menu => {
      if (focus) menu.querySelector('summary')?.focus();
      menu.open = false;
    });
  }

  function splitLines(value, max = 34) {
    const chars = Array.from(String(value));
    const lines = [];
    for (let i = 0; i < chars.length; i += max) lines.push(chars.slice(i, i + max).join(''));
    return lines.length ? lines : [''];
  }

  function answerCardURLs(ctx, row) {
    if (!hasCard(ctx, row)) return [];
    const questions = [...ctx.set.questions].sort((a, b) => Number(a.questionNo) - Number(b.questionNo));
    const pages = [];
    const index = rowIndex(ctx, row);
    for (let offset = 0; offset < questions.length; offset += 20) {
      const chunk = questions.slice(offset, offset + 20);
      const titleLines = splitLines(exportTitle(ctx), 36);
      const top = 145 + titleLines.length * 24;
      const height = Math.max(1020, top + 74 + chunk.length * 34 + 95);
      const parts = [
        `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="${height}" viewBox="0 0 760 ${height}">`,
        '<rect width="760" height="100%" fill="#fff"/><rect x="22" y="22" width="716" height="976" rx="10" fill="none" stroke="#dbe4ef"/>',
        '<g font-family="Arial,PingFang SC,Microsoft YaHei,sans-serif">',
        '<text x="380" y="65" text-anchor="middle" font-size="30" font-weight="700" fill="#182b49">演示答题卡</text>',
        `<text x="44" y="106" font-size="18" fill="#425570">学号：${xml(row.studentNo)}　姓名：${xml(row.name)}</text>`,
        `<text x="44" y="136" font-size="18" fill="#425570">班级：${xml(rowClassLabel(ctx, row))}　得分：${xml(formatBookScore(row.score))}</text>`,
        ...titleLines.map((line, i) => `<text x="44" y="${165 + i * 24}" font-size="17" fill="#425570">${xml(line)}</text>`),
        `<rect x="44" y="${top + 18}" width="672" height="38" fill="#edf3fb"/>`,
        ...[[75, '题号'], [250, '学生答案'], [430, '正确答案'], [620, '判定']].map(([x, text]) => `<text x="${x}" y="${top + 44}" text-anchor="middle" font-size="17" font-weight="700" fill="#425570">${text}</text>`),
      ];
      chunk.forEach((question, n) => {
        const answer = bookStudentAnswerForQuestion(question, rowClass(ctx, row), index);
        const correct = String(answer) === String(question.answerKey);
        const y = top + 80 + n * 34;
        const color = correct ? '#13995f' : '#dd4057';
        parts.push(`<line x1="44" y1="${y + 11}" x2="716" y2="${y + 11}" stroke="#e8edf4"/>`,
          `<text x="75" y="${y}" text-anchor="middle" font-size="19" fill="#425570">${xml(question.questionNo)}</text>`,
          `<text x="250" y="${y}" text-anchor="middle" font-size="21" font-weight="700" fill="${color}">${xml(answer || '--')}</text>`,
          `<text x="430" y="${y}" text-anchor="middle" font-size="21" fill="#425570">${xml(question.answerKey || '--')}</text>`,
          `<text x="620" y="${y}" text-anchor="middle" font-size="21" font-weight="700" fill="${color}">${correct ? '✓' : '×'}</text>`);
      });
      parts.push(`<text x="380" y="${height - 52}" text-anchor="middle" font-size="16" fill="#7c8799">本地模拟生成，非真实扫描答题卡 · 第 ${pages.length + 1} 页</text>`, '</g></svg>');
      pages.push('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(parts.join('')));
    }
    return pages;
  }

  function closeSheet() {
    const overlay = document.getElementById('v6AnswerSheetDialog');
    if (!overlay) return;
    overlay.remove();
    document.body.style.overflow = previousOverflow;
    const opener = sheetOpener;
    sheetOpener = null;
    if (opener?.isConnected) opener.focus();
  }

  function openSheet(ctx, row, button) {
    closeSheet();
    closeMenus();
    sheetOpener = button;
    previousOverflow = document.body.style.overflow;
    const urls = answerCardURLs(ctx, row);
    const overlay = document.createElement('div');
    overlay.id = 'v6AnswerSheetDialog';
    overlay.className = 'v6-answer-sheet-overlay';
    overlay.innerHTML = `<section class="v6-answer-sheet-dialog" role="dialog" aria-modal="true" aria-label="查看原图答题卡" tabindex="-1">
      <div class="v6-answer-sheet-header"><button type="button" data-v6-sheet-close aria-label="关闭查看原图">×</button></div>
      <div class="v6-answer-sheet-body">${urls.length ? `<div class="v6-answer-sheet-images">${urls.map((url, i) => `<img class="v6-answer-sheet-image" src="${html(url)}" alt="${html(row.name)}的演示答题卡第 ${i + 1} 张"/>`).join('')}</div>` : '<div class="v6-answer-sheet-state">暂无答题卡</div>'}</div>
    </section>`;
    overlay.addEventListener('click', event => {
      if (event.target === overlay || event.target.closest('[data-v6-sheet-close]')) closeSheet();
    });
    document.body.append(overlay);
    document.body.style.overflow = 'hidden';
    overlay.querySelector('[data-v6-sheet-close]').focus();
  }

  function exportRows(ctx) {
    return ctx.rows.map(row => [String(row.studentNo ?? ''), rowClassLabel(ctx, row), String(row.name ?? ''),
      isGraded(ctx, row) && Number.isFinite(Number(row.score)) && row.score !== null ? (ctx.formatScore ? ctx.formatScore(row.score) : formatBookScore(row.score)) : '-/30']);
  }

  function exportText(ctx) {
    const clean = value => String(value).replace(/[\t\r\n]+/g, ' ');
    return [exportTitle(ctx), ['学号', '班级', '姓名', '分数'].join('\t'),
      ...exportRows(ctx).map(row => row.map(clean).join('\t'))].join('\n');
  }

  const encoder = new TextEncoder();
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  function crc32(bytes) {
    let crc = 0xffffffff;
    bytes.forEach(value => { crc = crcTable[(crc ^ value) & 255] ^ (crc >>> 8); });
    return (crc ^ 0xffffffff) >>> 0;
  }
  function concat(chunks) {
    const out = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
    let offset = 0;
    chunks.forEach(chunk => { out.set(chunk, offset); offset += chunk.length; });
    return out;
  }
  function storedZIP(files) {
    const locals = [], centrals = [];
    let offset = 0;
    const now = new Date();
    const time = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
    const date = ((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    files.forEach(([path, text]) => {
      const name = encoder.encode(path), bytes = encoder.encode(text), crc = crc32(bytes);
      const local = new Uint8Array(30), a = new DataView(local.buffer);
      a.setUint32(0, 0x04034b50, true); a.setUint16(4, 20, true); a.setUint16(6, 0x800, true);
      a.setUint16(10, time, true); a.setUint16(12, date, true); a.setUint32(14, crc, true);
      a.setUint32(18, bytes.length, true); a.setUint32(22, bytes.length, true); a.setUint16(26, name.length, true);
      locals.push(local, name, bytes);
      const central = new Uint8Array(46), b = new DataView(central.buffer);
      b.setUint32(0, 0x02014b50, true); b.setUint16(4, 20, true); b.setUint16(6, 20, true); b.setUint16(8, 0x800, true);
      b.setUint16(12, time, true); b.setUint16(14, date, true); b.setUint32(16, crc, true);
      b.setUint32(20, bytes.length, true); b.setUint32(24, bytes.length, true); b.setUint16(28, name.length, true);
      b.setUint32(42, offset, true); centrals.push(central, name);
      offset += local.length + name.length + bytes.length;
    });
    const directory = concat(centrals), end = new Uint8Array(22), view = new DataView(end.buffer);
    view.setUint32(0, 0x06054b50, true); view.setUint16(8, files.length, true); view.setUint16(10, files.length, true);
    view.setUint32(12, directory.length, true); view.setUint32(16, offset, true);
    return concat([...locals, directory, end]);
  }

  function workbook(ctx) {
    const textCell = (ref, text, style = '') => `<c r="${ref}" t="inlineStr"${style ? ` s="${style}"` : ''}><is><t xml:space="preserve">${xml(text)}</t></is></c>`;
    const head = ['学号', '班级', '姓名', '分数'];
    const data = exportRows(ctx);
    const rows = [`<row r="1" ht="30" customHeight="1">${textCell('A1', exportTitle(ctx), '1')}</row>`,
      `<row r="2" ht="24" customHeight="1">${head.map((value, i) => textCell(`${'ABCD'[i]}2`, value, '2')).join('')}</row>`,
      ...data.map((row, i) => `<row r="${i + 3}">${row.map((value, j) => j === 3 && typeof value === 'number'
        ? `<c r="D${i + 3}"><v>${value}</v></c>` : textCell(`${'ABCD'[j]}${i + 3}`, value)).join('')}</row>`)];
    const prefix = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    return storedZIP([
      ['[Content_Types].xml', prefix + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
      ['_rels/.rels', prefix + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', prefix + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="学生成绩" sheetId="1" r:id="rId1"/></sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', prefix + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
      ['xl/styles.xml', prefix + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="12"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEAF1FB"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
      ['xl/worksheets/sheet1.xml', prefix + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:D${data.length + 2}"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="22"/><cols><col min="1" max="1" width="16" customWidth="1"/><col min="2" max="2" width="18" customWidth="1"/><col min="3" max="3" width="18" customWidth="1"/><col min="4" max="4" width="12" customWidth="1"/></cols><sheetData>${rows.join('')}</sheetData><mergeCells count="1"><mergeCell ref="A1:D1"/></mergeCells></worksheet>`],
    ]);
  }

  function beijingStamp() {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', year: '2-digit', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
    return `${values.year}${values.month}${values.day}_${values.hour}${values.minute}`;
  }

  async function copyText(value) {
    if (navigator.clipboard?.writeText) {
      try { await navigator.clipboard.writeText(value); return; } catch (_) { /* Local-browser fallback below. */ }
    }
    const field = document.createElement('textarea');
    field.value = value; field.readOnly = true; field.style.position = 'fixed'; field.style.left = '-9999px';
    document.body.append(field); field.select();
    try { if (!document.execCommand('copy')) throw new Error('Copy failed'); }
    finally { field.remove(); }
  }

  async function performExport(format, button) {
    if (!current || button.dataset.v6Context !== current.id || exporting) return;
    const ctx = current;
    const summary = button.closest('details')?.querySelector('summary');
    closeMenus(true); exporting = true;
    document.querySelectorAll('[data-v6-export]').forEach(item => { item.disabled = true; });
    try {
      if (format === 'text') {
        await copyText(exportText(ctx));
        showAppNotice('已复制学生得分', 'success');
      } else {
        const blob = new Blob([workbook(ctx)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const url = URL.createObjectURL(blob), link = document.createElement('a');
        link.href = url; link.download = `学生得分_v9_${beijingStamp()}.xlsx`;
        document.body.append(link); link.click(); link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      }
    } catch (error) {
      showAppNotice('导出学生得分失败，请重试', 'error');
    } finally {
      exporting = false;
      document.querySelectorAll('[data-v6-export]').forEach(item => { item.disabled = false; });
      if (summary?.isConnected) summary.focus();
    }
  }

  document.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const exportButton = event.target.closest('[data-v6-export]');
    if (exportButton) { performExport(exportButton.dataset.v6Export, exportButton); return; }
    const viewButton = event.target.closest('[data-v6-view-sheet]');
    if (viewButton && !viewButton.disabled && current && viewButton.dataset.v6Context === current.id) {
      const row = current.rows[Number(viewButton.dataset.v6ViewSheet)];
      if (row && hasCard(current, row)) openSheet(current, row, viewButton);
    }
  });
  document.addEventListener('pointerdown', event => {
    if (!(event.target instanceof Element) || !event.target.closest('[data-v6-export-menu]')) closeMenus();
  });
  document.addEventListener('focusin', event => {
    const overlay = document.getElementById('v6AnswerSheetDialog');
    if (overlay && !overlay.contains(event.target)) {
      overlay.querySelector('[data-v6-sheet-close]').focus();
      return;
    }
    if (!(event.target instanceof Element) || !event.target.closest('[data-v6-export-menu]')) closeMenus();
  });
  document.addEventListener('keydown', event => {
    const overlay = document.getElementById('v6AnswerSheetDialog');
    if (overlay && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeSheet(); return; }
    if (overlay && event.key === 'Tab') { event.preventDefault(); event.stopPropagation(); overlay.querySelector('[data-v6-sheet-close]').focus(); return; }
    if (event.key === 'Escape') closeMenus(true);
  }, true);

  window.V5StudentScoreAdapter = window.V6StudentScoreAdapter = Object.freeze({ current: () => current, workbook, exportText, answerCardURLs, hasCard, copyText, beijingStamp });
})();

function composedReportUsesRates() {
  const task=sharedReportTask();
  return Boolean(task)&&assignmentOrigin(task)==='composed';
}

function composedReportRateBins(rows) {
  const definitions=[['<60%',0,60,false],['60–70%',60,70,false],['70–80%',70,80,false],['80–90%',80,90,false],['90–100%',90,100,true]];
  const valid=rows.filter(row=>Number.isFinite(row.rate)&&row.rate>=0&&row.rate<=100);
  return definitions.map(([label,min,max,includeMax])=>{
    const count=valid.filter(row=>row.rate>=min&&(includeMax?row.rate<=max:row.rate<max)).length;
    return {label,min,max,includeMax,count,percent:valid.length?count/valid.length*100:0,total:valid.length};
  });
}

/* v6: aggregate only local demonstration rosters; restore the production report structure. */
(() => {
  'use strict';
  const ALL = 'all';
  const points = ['地点与去向', '数字与计算', '请求与建议', '谈话者观点/态度', '谈话背景/谈话者关系、身份', '原因与目的', '人物与事件', '方式与方法', '主旨与要义'];
  // This book's fixture currently contains nine categories; rendering has no category limit.
  const fixture = window.V6_REPORT_FIXTURE = { knowledgeCategories: points.map(label => ({ label })), ...(window.V6_REPORT_FIXTURE || {}) };
  const pointById = { 3: points[0], 2: points[1], 5: points[2], 9: points[3], 8: points[4], 7: points[5], 4: points[6], 6: points[7], 10: points[8] };
  const showClassSummary = (className, context = {}) => Boolean(context.showClassScoreSummary
    ?? fixture.reportRightsByClass?.[className]?.showClassScoreSummary
    ?? fixture.showClassScoreSummary ?? (className === ALL));
  const colors = ['#ff5f57', '#ff8a2a', '#f6bd16', '#46c86f', '#3d82f6'];
  const mean = values => {
    const valid = values.filter(Number.isFinite);
    return valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : null;
  };
  const display = value => Number.isFinite(value) ? String(Math.round(value * 100) / 100) : '--';
  const escape = value => escapeHtml(String(value ?? ''));
  const baseGraded = bookSetIsGraded;
  bookSetIsGraded = function(setId, className = state.bookClassName) {
    return className === ALL ? sharedReportClasses().some(item => baseGraded(setId, item.id)) : baseGraded(setId, className);
  };
  const baseActivity = bookCatalogClassActivity;
  bookCatalogClassActivity = function(record, className = state.bookClassName, graded = false) {
    if (className !== ALL) return baseActivity(record, className, graded);
    if (!graded) return { total: sharedReportRosters().all.length, answered: 0, percent: 0, latest: '--' };
    const items = sharedReportClasses().map(item => baseActivity(record, item.id, baseGraded(record.setId, item.id)));
    const total = items.reduce((sum, item) => sum + item.total, 0);
    const answered = items.reduce((sum, item) => sum + item.answered, 0);
    return { total, answered, percent: total ? Math.round(answered / total * 100) : 0,
      latest: items.map(item => item.latest).filter(value => value && value !== '--').sort().at(-1) || '--' };
  };
  bookCatalogRowData = function(catalog, className = state.bookClassName) {
    const sourceSet = bookCatalogSourceSet(catalog);
    const isReady = Boolean(sourceSet && bookSetIsGraded(catalog.setId, className));
    const rows = isReady ? bookStudentRows(sourceSet, className, true) : [];
    const submitted = rows.filter(row => row.graded !== false && Number.isFinite(row.score));
    const score = mean(submitted.map(row => row.score));
    const total = sharedReportRosters()[className]?.length || 0;
    const latest = submitted.map(row => latestAttemptTime(row.studentNo, Math.round((Number(row.correctCount) || 0) / Math.max(1, sourceSet.questions.length) * 100))).sort().at(-1) || '--';
    return { sourceSet, graded: isReady && submitted.length > 0, score, rate: score === null ? null : score / 30 * 100,
      activity: { total, answered: submitted.length, percent: total ? Math.round(submitted.length / total * 100) : 0, latest } };
  };

  function rateText(value) { return Number.isFinite(value)?`${display(value)}%`:'--'; }
  function rateAxisTicks() { return [100,80,60,40,20,0].map(value=>`<span style="top:${100-value}%">${value}%</span>`).join(''); }
  function composedClassRateRows(set = null) {
    return sharedReportClasses().map(item=>{
      const metrics=set?[bookSetMetrics(set,item.id,true)]:bookClassBookMetrics(item.id,'all').rowsBySet.map(row=>row.metrics);
      const correct=metrics.reduce((sum,row)=>sum+row.correctCount,0),total=metrics.reduce((sum,row)=>sum+row.total,0);
      return {id:item.id,name:item.name,correct,total,rate:total?correct/total*100:null};
    });
  }
  function composedGradeRate(items) {
    const correct=items.reduce((sum,row)=>sum+row.correct,0),total=items.reduce((sum,row)=>sum+row.total,0);
    return total?correct/total*100:null;
  }
  function composedSetRateItems(className) {
    return allBookCatalogSets().map(catalog=>{
      const set=bookCatalogDisplaySet(catalog.setId);
      const classMetrics=set?bookSetMetrics(set,className,true):null;
      const classes=set?composedClassRateRows(set):[];
      return {label:shortCatalogSetName(catalog),rate:classMetrics?.total?classMetrics.correctCount/classMetrics.total*100:null,
        gradeRate:composedGradeRate(classes),setId:bookSetIsGraded(catalog.setId,className)?catalog.setId:null};
    });
  }
  function rateLegend(chartId,secondName='年级正答率') {
    return `<div class="score-legend"><button type="button" aria-pressed="true" data-v6-score-legend="班级正答率" data-v6-chart="${chartId}"><i class="score-legend-icon"></i>班级正答率</button><button type="button" aria-pressed="true" data-v6-score-legend="${secondName}" data-v6-chart="${chartId}"><i class="score-legend-icon is-line" style="color:#f0445b"></i>${secondName}</button></div>`;
  }
  function composedClassRateCard(id,book) {
    const items=composedClassRateRows(id==='v6SetClassAverageChart'?bookCatalogDisplaySet(state.bookOverviewSetDetailId):null),average=composedGradeRate(items);
    const secondName=book?'年级正答率':'2026级（高一）正答率';
    if(book)return `<section class="book-overview-card class-score-card full"><header><strong>各班级正答率汇总</strong><span class="grade-score-summary">年级正答率：${rateText(average)}</span></header>${rateLegend(id)}<div class="score-plot" style="grid-template-columns:48px minmax(0,1fr) 46px"><div class="score-y-axis" style="top:10px;bottom:42px" aria-hidden="true">${rateAxisTicks()}</div><div class="book-overview-chart-scroll" data-v6-score-scroll="${id}"><div id="${id}" class="book-overview-chart class-score-chart" style="min-width:${items.length*88}px" role="img" aria-label="各班级正答率汇总"></div></div><div class="class-score-labels" style="top:10px;bottom:42px" aria-hidden="true"><span data-v6-mean-label="年级正答率" style="top:${100-(average||0)}%;color:#f0445b">${rateText(average)}</span></div></div></section>`;
    return `<section class="book-data-chart-card"><div class="book-class-average-head"><div class="book-data-card-title"><strong>各班级正答率汇总</strong><span class="book-grade-summary">${secondName}：${rateText(average)}</span></div>${rateLegend(id,secondName)}</div><div id="${id}" class="book-data-echart class-score-chart" role="img" aria-label="各班级正答率汇总"></div></section>`;
  }
  function composedChapterRatePlot() {
    return `${rateLegend('bookOverviewQuestionScoreChart')}<div class="score-plot v6-chapter-score-plot"><div class="score-y-axis" aria-hidden="true">${rateAxisTicks()}</div><div class="book-overview-chart-scroll" data-v6-score-scroll="bookOverviewQuestionScoreChart"><div id="bookOverviewQuestionScoreChart" class="book-overview-chart book-overview-question-chart" role="img" aria-label="各套试题班级与年级正答率分布"></div></div></div><div class="score-scrollbar"><input type="range" min="0" max="100" step="0.1" value="0" data-v6-score-scrollbar="bookOverviewQuestionScoreChart" aria-label="横向滚动试题正答率分布"/></div>`;
  }
  function mountComposedRateDistribution(rows) {
    const bins=composedReportRateBins(rows),values=bins.map(row=>Math.round(row.percent)),max=Math.max(0,...values);
    initBookOverviewChart('bookOverviewScoreDistribution',{
      textStyle:{fontFamily:chartFont()},animation:true,animationDuration:700,aria:{enabled:true,description:'学生正答率分布，五档左闭右开，最后一档包含100%'},
      grid:{left:70,right:26,top:max>90?44:24,bottom:40},
      tooltip:{trigger:'axis',formatter:items=>{const bin=bins[items[0]?.dataIndex||0];return `${escape(bin.label)}<br/>${bin.includeMax?'['+bin.min+'%, '+bin.max+'%]':'['+bin.min+'%, '+bin.max+'%)'}<br/>${bin.count}人 · ${display(bin.percent)}%`; }},
      xAxis:{type:'category',data:bins.map(row=>row.label),axisTick:{show:false},axisLine:{lineStyle:{color:'#dfe7f2'}},axisLabel:{color:'#506a9b',fontSize:12,margin:16,interval:0}},
      yAxis:{type:'value',min:0,max:Math.min(100,Math.max(50,Math.ceil((max+10)/10)*10)),interval:10,axisLabel:{color:'#506a9b',fontSize:12,formatter:'{value}%'},splitLine:{lineStyle:{color:'#e7edf6'}}},
      series:[{name:'学生占比',type:'bar',barWidth:38,data:values.map((value,index)=>({value,itemStyle:{color:colors[index]}})),itemStyle:{borderRadius:[5,5,0,0]},label:{show:true,position:'top',distance:8,color:'#101d3d',fontSize:12,fontWeight:700,lineHeight:17,formatter:item=>`${item.value}%\n${bins[item.dataIndex].count}人`}}]
    });
  }
  function mountComposedClassRateChart(id,init,set = null) {
    const items=composedClassRateRows(set),average=composedGradeRate(items),whole=id==='v6WholeClassAverageChart',secondName=whole?'年级正答率':'2026级（高一）正答率';
    const marker={silent:true,symbol:'none',lineStyle:{color:'#f0445b',width:3,type:'solid'},label:{show:false},data:Number.isFinite(average)?[{yAxis:average}]:[]};
    init(id,{textStyle:{fontFamily:chartFont()},animation:true,animationDuration:650,aria:{enabled:true,description:'各班级正答率汇总'},
      grid:whole?{left:0,right:0,top:10,bottom:42,outerBoundsMode:'none'}:{left:48,right:10,top:24,bottom:66},legend:{show:false,data:['班级正答率',secondName]},
      tooltip:{trigger:'axis',axisPointer:{type:'shadow'},formatter:values=>`${escape(values[0]?.axisValue||'')}<br/>班级正答率 ${rateText(values[0]?.value)}<br/>${secondName} ${rateText(average)}`},
      xAxis:{type:'category',data:items.map(row=>row.name),axisTick:{show:false},axisLine:{lineStyle:{color:'#dfe7f2'}},axisLabel:{color:'#66758b',fontSize:11,interval:0,margin:12}},
      yAxis:{type:'value',min:0,max:100,interval:20,axisLabel:whole?{show:false}:{color:'#718198',formatter:'{value}%'},splitLine:{lineStyle:{color:'#e8eef6',type:'dashed'}}},
      series:[{name:'班级正答率',type:'bar',barMaxWidth:24,data:items.map(row=>row.rate),itemStyle:{color:gradient(),borderRadius:[4,4,0,0]},label:{show:true,position:'top',color:'#51647f',fontSize:10,formatter:item=>rateText(item.value)}},
        {name:secondName,type:'line',data:[],lineStyle:{color:'#f0445b'},itemStyle:{color:'#f0445b'},markLine:marker}]
    });
  }
  function mountComposedChapterRateChart(className,options = {}) {
    const items=composedSetRateItems(className),node=document.getElementById('bookOverviewQuestionScoreChart'),width=items.length*((1311-36-10)/20)+10;
    if(node){node.style.width='';node.style.minWidth=`${width}px`;}
    initBookOverviewChart('bookOverviewQuestionScoreChart',{
      animationDuration:700,textStyle:{fontFamily:chartFont()},aria:{enabled:true,description:'各套试题班级与年级正答率分布'},grid:{left:0,right:10,top:22,bottom:68,outerBoundsMode:'none'},legend:{show:false,data:['班级正答率','年级正答率']},
      tooltip:{trigger:'axis',axisPointer:{type:'shadow'},formatter:values=>`<div>${escape(values[0]?.axisValue||'')}</div><div class="comparison-tooltip-scores">${values.map(value=>`<span>${escape(value.seriesName)}</span><span>${rateText(value.value)}</span>`).join('')}</div>`},
      xAxis:{type:'category',data:items.map(row=>row.label),triggerEvent:true,axisTick:{show:false},axisLine:{lineStyle:{color:'#dfe7f2'}},axisLabel:chapterAxisLabel(node?.clientWidth||width,items.length,chartFont())},
      yAxis:{type:'value',min:0,max:100,interval:20,axisLabel:{show:false},splitLine:{lineStyle:{color:'#e7edf6',type:'dashed'}}},
      series:[{name:'班级正答率',type:'bar',barWidth:22,z:3,data:items.map(row=>({value:row.rate,cursor:row.setId?'pointer':'default'})),itemStyle:{color:gradient(true),borderRadius:[4,4,0,0]},label:{show:true,position:'top',color:'#101d3d',fontSize:12,formatter:item=>rateText(item.value)}},
        {name:'年级正答率',type:'line',z:1,data:items.map(row=>({value:row.gradeRate,cursor:row.setId?'pointer':'default'})),symbol:'circle',symbolSize:6,lineStyle:{color:'#f0445b',width:2.5},itemStyle:{color:'#f0445b',borderColor:'#fff',borderWidth:1}}]
    },item=>{const selected=items[item.dataIndex];if(!selected?.setId)return;state.bookOverviewSetDetailId=selected.setId;state.bookOverviewSetDetailTab='overview';state.bookOverviewSetStudentPage=1;options.onSetClick?.();});
  }

  function classAverageRows(set = null) {
    return sharedReportClasses().map(item => {
      const sets = set ? [set] : gradedBookSetsForClass(item.id, 'all');
      const students = sets.flatMap(record => bookStudentRows(record, item.id, true));
      return { id: item.id, name: item.name, score: mean(students.map(student => student.score)), students };
    });
  }
  function classGradeMean(items) { return mean(items.flatMap(item => item.students.map(student => student.score))); }
  const axisTicks = () => [30, 25, 20, 15, 10, 5, 0].map(value => `<span style="top:${(30 - value) / 30 * 100}%">${value}</span>`).join('');
  function legend(chartId, secondName = '年级平均分', chapter = false) {
    return `<div class="score-legend"><button type="button" aria-pressed="true" data-v6-score-legend="班级平均分" data-v6-chart="${chartId}"><i class="score-legend-icon"></i>班级平均分</button><button type="button" aria-pressed="true" data-v6-score-legend="${secondName}" data-v6-chart="${chartId}"><i class="score-legend-icon is-line ${chapter ? 'is-chapter' : ''}" style="color:#f0445b"></i>${secondName}</button></div>`;
  }
  function classCard(id, classItems, book = false) {
    if(composedReportUsesRates())return composedClassRateCard(id,book);
    const average = classGradeMean(classItems);
    const secondName = book ? '年级平均分' : '2026级（高一）平均分';
    if (book) return `<section class="book-overview-card class-score-card full"><header><strong>各班级平均分汇总</strong><span class="grade-score-summary">年级平均分：${display(average)}分</span></header>${legend(id)}<div class="score-plot" style="grid-template-columns:48px minmax(0,1fr) 46px"><div class="score-y-axis" style="top:10px;bottom:42px" aria-hidden="true">${axisTicks()}</div><div class="book-overview-chart-scroll" data-v6-score-scroll="${id}"><div id="${id}" class="book-overview-chart class-score-chart" style="min-width:${classItems.length * 88}px" role="img" aria-label="${sharedReportClasses().length}个班级平均分汇总"></div></div><div class="class-score-labels" style="top:10px;bottom:42px" aria-hidden="true"><span data-v6-mean-label="年级平均分" style="top:${(30 - (average || 0)) / 30 * 100}%;color:#f0445b">${display(average)}分</span></div></div></section>`;
    return `<section class="book-data-chart-card"><div class="book-class-average-head"><div class="book-data-card-title"><strong>各班级平均分汇总</strong><span class="book-grade-summary">${secondName}：${display(average)}分</span></div><div class="book-class-average-legend"><span class="book-class-average-legend-item"><i class="book-class-average-legend-bar"></i>班级平均分</span><span class="book-class-average-legend-item"><i class="book-class-average-legend-line" style="--legend-color:#e8475f"></i>${secondName}</span></div></div><div id="${id}" class="book-data-echart class-score-chart" role="img" aria-label="${sharedReportClasses().length}个班级平均分汇总"></div></section>`;
  }
  function orderedPoints(className) {
    const values = new Map(aggregateBookQuestionRates(className, question => pointById[Number(question.examPointId)] || bookOverviewExamPointLabel(question), 'all').map(item => [item.label, item]));
    return fixture.knowledgeCategories.map(category => {
      const label = typeof category === 'string' ? category : category.label;
      return { label, rate: values.get(label)?.rate ?? category.rate ?? null, count: values.get(label)?.count || category.count || 0 };
    });
  }
  function pointBars(className) {
    const items = orderedPoints(className);
    let output = renderBookOverviewPointBars(items);
    items.forEach(item => { output = output.replace(`<strong>${escape(item.label)}</strong>`, `<strong title="${escape(item.label)}">${escape(item.label)}</strong>`); });
    return output;
  }
  function chapterPlot() {
    if(composedReportUsesRates())return composedChapterRatePlot();
    return `${legend('bookOverviewQuestionScoreChart', '年级平均分', true)}<div class="score-plot v6-chapter-score-plot"><div class="score-y-axis" aria-hidden="true">${axisTicks()}</div><div class="book-overview-chart-scroll" data-v6-score-scroll="bookOverviewQuestionScoreChart"><div id="bookOverviewQuestionScoreChart" class="book-overview-chart book-overview-question-chart" role="img" aria-label="40套题的班级与年级平均分分布"></div></div></div><div class="score-scrollbar"><input type="range" min="0" max="100" step="0.1" value="0" data-v6-score-scrollbar="bookOverviewQuestionScoreChart" aria-label="横向滚动试题平均分分布"/></div>`;
  }

  bookOverviewSetScoreItems = function(className = state.bookClassName, unit = 'all') {
    return allBookCatalogSets().filter(item => unit === 'all' || item.group.code === unit).map(catalog => {
      const set = bookCatalogDisplaySet(catalog.setId);
      const scoreFor = id => set && bookSetIsGraded(catalog.setId, id) ? bookStudentRows(set, id, true).map(row => row.score) : [];
      const score = mean(scoreFor(className));
      const gradeScore = mean(sharedReportClasses().flatMap(item => scoreFor(item.id)));
      return { label: shortCatalogSetName(catalog), score, nationalScore: gradeScore, gradeScore,
        rate: score === null ? null : score / 30 * 100,
        nationalRate: gradeScore === null ? null : gradeScore / 30 * 100,
        setId: bookSetIsGraded(catalog.setId, className) ? catalog.setId : null };
    });
  };

  renderBookOverviewWhole = function(className = state.bookClassName) {
    const metrics = bookClassBookMetrics(className, 'all');
    const abilities = aggregateBookQuestionRates(className, question => question.questionType || '听力理解', 'all');
    return `<div class="book-overview-report-page is-whole v6-overall-report" data-v6-report-scope="${escape(className)}" data-v6-student-count="${sharedReportRosters()[className]?.length || 0}">
      ${renderBookOverviewMetricCards(metrics, abilities)}
      <div class="book-overview-grid">
        <section class="book-overview-card"><header><strong>${composedReportUsesRates()?'学生正答率分布':'学生平均分分布'}</strong></header><div id="bookOverviewScoreDistribution" class="book-overview-chart book-overview-score-chart" role="img" aria-label="${composedReportUsesRates()?'学生正答率分布':'学生平均分分布'}"></div></section>
        <section class="book-overview-card v6-exam-point-card"><header><strong>考点分布-正答率</strong></header>${pointBars(className)}</section>
        ${showClassSummary(className) ? classCard('v6WholeClassAverageChart', classAverageRows(), true) : ''}
        <section class="book-overview-card chapter-score-card full"><header><strong>${composedReportUsesRates()?'试题正答率分布':'试题平均分分布'}</strong></header>${chapterPlot()}</section>
      </div>
    </div>`;
  };

  renderBookDataOverview = function(set, metrics, rows, graded, context = {}) {
    const className = context.className || state.bookClassName;
    const submitted = rows.filter(row => row.graded !== false && Number.isFinite(row.score));
    const scores = submitted.map(row => row.score);
    const average = mean(scores);
    return `<div class="book-data-overview v6-set-overview" data-v6-report-scope="${escape(className)}" data-v6-student-count="${rows.length}">
      <div class="book-review-line"><span data-icon="check-filled"></span><strong>已批改 ${submitted.length}/${rows.length}</strong></div>
      <section class="book-data-chart-card book-score-overview-card">
        <div class="book-score-summary"><div class="book-data-card-title"><strong>得分概况</strong></div><div class="book-score-grid">
          <div><span>平均分</span><strong>${graded ? display(average) : '--'}</strong></div><div><span>最高分</span><strong>${graded && scores.length ? display(Math.max(...scores)) : '--'}</strong></div><div><span>最低分</span><strong>${graded && scores.length ? display(Math.min(...scores)) : '--'}</strong></div><div><span>满分人数</span><strong>${graded ? `${scores.filter(score => score === 30).length} 人` : '--'}</strong></div>
        </div></div>
        <div class="book-score-distribution"><div class="book-data-card-title"><strong>学生得分分布</strong></div><div class="book-score-scroll"><div id="bookDataScoreDistributionChart" class="book-data-echart is-score" role="img" aria-label="学生得分分布柱状图"></div></div></div>
      </section>
      ${showClassSummary(className, context) ? classCard('v6SetClassAverageChart', classAverageRows(set)) : ''}
      <section class="book-data-chart-card"><div class="book-data-card-title"><strong>整套题正答率</strong><span class="book-rate-summary">套题正答率：${graded ? `${display(metrics.rate)}%` : '--'}</span></div><div class="book-class-average-plot"><div class="book-rate-scroll"><div id="bookDataQuestionRateChart" class="book-data-echart is-rate" role="img" aria-label="整套题各题班级正答率" style="min-width:${set.questions.length * 64 + 48}px"></div></div><div class="book-class-average-labels book-question-rate-label" aria-hidden="true"><span style="top:${100 - (Number(metrics.rate) || 0)}%">${display(metrics.rate)}%</span></div></div></section>
    </div>`;
  };

  function axesOption(labels, max = null, percent = false) {
    return { animationDuration: 450, textStyle: { fontFamily: 'Arial,PingFang SC,Microsoft YaHei,sans-serif' },
      grid: { left: 48, right: 28, top: 32, bottom: 58 },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      xAxis: { type: 'category', data: labels, axisTick: { show: false }, axisLine: { lineStyle: { color: '#dfe7f2' } }, axisLabel: { color: '#66758b', fontSize: 12, interval: 0 } },
      yAxis: { type: 'value', min: 0, ...(max === null ? {} : { max }), minInterval: 1, axisLabel: { color: '#718198', fontSize: 11, formatter: percent ? '{value}%' : '{value}' }, splitLine: { lineStyle: { color: '#e8eef6', type: 'dashed' } } },
    };
  }
  function chartFont() { return typeof getComputedStyle === 'function' && document.documentElement ? getComputedStyle(document.documentElement).getPropertyValue('--font-text').trim() : 'Arial'; }
  function gradient(chapter = false) { return new window.echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: chapter ? 'rgba(40, 122, 244, .78)' : 'rgba(40, 122, 244, .76)' }, { offset: 1, color: chapter ? 'rgba(185, 210, 251, .46)' : 'rgba(185, 210, 251, .42)' }]); }
  let measuringContext = null;
  function fitText(text, width, font, suffix = '') {
    if (!measuringContext) measuringContext = document.createElement('canvas').getContext('2d');
    measuringContext.font = font;
    if (measuringContext.measureText(text).width <= width) return text;
    let result = '';
    for (const character of Array.from(text)) {
      if (measuringContext.measureText(result + character + suffix).width > width) break;
      result += character;
    }
    return result ? result + suffix : '';
  }
  function chapterAxisLabel(width, count, family) {
    const available = Math.max(0, (width - 10) / count - 6);
    const font = `11px ${family}`;
    return { color: '#506a9b', fontSize: 11, interval: 0, lineHeight: 16, margin: 12, formatter(value) {
      const lines = [];
      let remaining = String(value).replace(/\s+/g, ' ').trim();
      while (remaining && lines.length < 2) {
        const fitted = fitText(remaining, available, font);
        if (!fitted) break;
        const wordSafe = (/[A-Za-z0-9]/.test(remaining.charAt(fitted.length)) ? fitted.replace(/[A-Za-z0-9]+$/, '').trimEnd() : '') || fitted;
        lines.push(wordSafe.trimEnd());
        remaining = remaining.slice(wordSafe.length).trimStart();
      }
      if (remaining) lines.push(fitText(remaining, available, font, '…'));
      return lines.join('\n');
    } };
  }
  function scoreBarSeries(values) { return { name: '班级平均分', type: 'bar', barMaxWidth: 34, data: values, itemStyle: { color: gradient(), borderRadius: [5, 5, 0, 0] } }; }
  function meanLine(value, count, label = '年级平均分') { return { name: label, type: 'line', data: Array(count).fill(value), showSymbol: false, symbol: 'none', silent: true, lineStyle: { color: '#ed5568', width: 2, type: 'solid' }, endLabel: { show: true, color: '#d92d46', formatter: () => display(value) } }; }
  function mountClassChart(id, items, init) {
    if(composedReportUsesRates())return mountComposedClassRateChart(id,init,id==='v6SetClassAverageChart'?bookCatalogDisplaySet(state.bookOverviewSetDetailId):null);
    const whole = id === 'v6WholeClassAverageChart';
    const secondName = whole ? '年级平均分' : '2026级（高一）平均分';
    const average = classGradeMean(items);
    const values = items.map(item => item.score);
    const marker = { silent: true, symbol: 'none', lineStyle: { color: whole ? '#f0445b' : '#e8475f', width: 3, type: 'solid' }, label: { show: false }, data: [{ yAxis: average }] };
    const option = { textStyle: { fontFamily: chartFont() }, animation: true, animationDuration: 650, aria: { enabled: true, description: '各班级平均分汇总' },
      grid: whole ? { left: 0, right: 0, top: 10, bottom: 42, outerBoundsMode: 'none' } : { left: 48, right: 0, top: 24, bottom: 66 },
      legend: { show: false, data: ['班级平均分', secondName] },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: values => `${escape(values[0]?.axisValue || '')}<br/>${whole ? '班级平均分' : '平均分'} ${display(values[0]?.value)}分` },
      xAxis: { type: 'category', data: items.map(item => item.name), triggerEvent: true, axisTick: { show: false }, axisLine: { lineStyle: { color: '#dfe7f2' } }, axisLabel: { color: '#66758b', fontSize: 11, lineHeight: 14, margin: 12, interval: 0, rotate: 0, ...(whole ? { width: 80, overflow: 'truncate' } : {}) }, tooltip: { show: true, formatter: ({ value }) => escape(value) } },
      yAxis: { type: 'value', min: 0, max: 30, ...(whole ? { interval: 5 } : {}), axisLabel: whole ? { show: false } : { color: '#718198', fontSize: 11 }, splitLine: { lineStyle: { color: '#e8eef6', type: 'dashed' } } },
      series: [{ name: '班级平均分', type: 'bar', cursor: 'default', z: whole ? 10 : 3, barMaxWidth: 24, data: values, itemStyle: { color: gradient(), borderRadius: [4,4,0,0] },
        label: whole ? { show: true, position: 'top', distance: 7, color: '#51647f', fontSize: 10, formatter: item => `${display(item.value)}分` } : { show: false }, ...(whole ? {} : { markLine: marker }) },
        whole ? { name: secondName, type: 'line', data: [], lineStyle: { color: '#f0445b' }, itemStyle: { color: '#f0445b' }, markLine: marker }
          : { name: '班级平均分数值', type: 'line', z: 10, silent: true, symbol: 'circle', symbolSize: 0, lineStyle: { opacity: 0 }, tooltip: { show: false }, data: values, label: { show: true, position: 'top', distance: 7, color: '#51647f', fontSize: 10, formatter: item => display(Number(item.value)) } }],
    };
    init(id, option);
  }
  function mountDistribution(id, rows, percent, init) {
    const valid = rows.filter(row => Number.isFinite(row.score));
    const bins = bookScoreDistribution(valid);
    const counts = bins.map(item => item.count);
    const values = counts.map(count => percent ? (valid.length ? Math.round(count / valid.length * 100) : 0) : count);
    const maxPercent = Math.max(0, ...values);
    const option = { textStyle: { fontFamily: chartFont() }, animation: true, animationDuration: percent ? 700 : 650, aria: { enabled: true, description: percent ? '学生平均分分布' : '学生得分分布' },
      grid: percent ? { left: 85, right: 36, top: maxPercent > 90 ? 44 : 24, bottom: 40 } : { left: 44, right: 18, top: 28, bottom: 42 },
      tooltip: { trigger: 'axis', ...(percent ? {} : { axisPointer: { type: 'shadow' } }), formatter: items => `${escape(items[0]?.axisValue || '')}<br/>${percent ? `${items[0]?.value}% · ` : ''}${counts[items[0]?.dataIndex || 0]}${percent ? '人' : ' 人'}` },
      xAxis: { type: 'category', ...(percent ? { boundaryGap: true } : {}), data: bins.map(item => `${item.label}分`), axisTick: { show: false }, axisLine: { lineStyle: { color: '#dfe7f2' } }, axisLabel: { color: percent ? '#506a9b' : '#66758b', fontSize: percent ? 13 : 12, margin: percent ? 16 : 14 } },
      yAxis: { type: 'value', min: 0, ...(percent ? { max: Math.min(100, Math.max(50, Math.ceil((maxPercent + 10) / 10) * 10)), interval: 10 } : { minInterval: 1 }), axisLabel: percent ? { color: '#506a9b', fontSize: 12, margin: 58, formatter: '{value}%' } : { color: '#718198', fontSize: 11 }, splitLine: { lineStyle: percent ? { color: '#e7edf6' } : { color: '#e8eef6', type: 'dashed' } } },
      series: [{ type: 'bar', ...(percent ? { cursor: 'default' } : {}), barWidth: percent ? 38 : 34, data: values.map((value, index) => ({ value, itemStyle: { color: colors[index] } })), itemStyle: { borderRadius: [5,5,0,0] }, emphasis: { itemStyle: { opacity: .82 } }, label: { show: true, position: 'top', distance: 8, color: percent ? '#101d3d' : '#263854', fontSize: 12, fontWeight: 700, ...(percent ? { lineHeight: 17, formatter: item => `${item.value}%\n${counts[item.dataIndex]}人` } : {}) } }],
    };
    init(id, option);
  }

  mountBookDataOverviewCharts = function(set, metrics, rows, graded, context = {}) {
    if (!window.echarts) return;
    const className = context.className || state.bookClassName;
    mountDistribution('bookDataScoreDistributionChart', rows, false, initBookDataChart);
    if (showClassSummary(className, context)) mountClassChart('v6SetClassAverageChart', classAverageRows(set), initBookDataChart);
    const questions = set.questions;
    const values = questions.map(question => {
      const result = classResultForQuestion(question, className);
      return graded && result.total ? result.correctCount / result.total * 100 : 0;
    });
    const option = { textStyle: { fontFamily: chartFont() }, animation: true, animationDuration: 650, aria: { enabled: true, description: '整套题各题班级正答率' },
      grid: { left: 48, right: 0, top: 34, bottom: 42 }, tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: values => `第 ${escape(values[0]?.axisValue || '')} 题<br/>班级正答率 ${display(values[0]?.value)}%` },
      xAxis: { type: 'category', data: questions.map(question => question.questionNo), triggerEvent: true, axisTick: { show: false }, axisLine: { lineStyle: { color: '#dfe7f2' } }, axisLabel: { color: '#66758b', fontSize: 11, margin: 12, interval: 0 } },
      yAxis: { type: 'value', min: 0, max: 100, interval: 20, axisLabel: { color: '#718198', fontSize: 11, formatter: '{value}%' }, splitLine: { lineStyle: { color: '#e8eef6', type: 'dashed' } } },
      series: [{ name: '班级正答率', type: 'bar', z: 3, barMaxWidth: 24, data: values, itemStyle: { color: gradient(), borderRadius: [4,4,0,0] }, label: { show: true, position: 'top', distance: 7, color: '#51647f', fontSize: 10, formatter: item => `${display(item.value)}%` }, markLine: { silent: true, symbol: 'none', lineStyle: { color: '#f0445b', width: 3, type: 'solid' }, label: { show: false }, data: [{ yAxis: graded ? metrics.rate : 0 }] } }],
    };
    initBookDataChart('bookDataQuestionRateChart', option);
  };

  renderBookOverviewCharts = function(className = state.bookClassName, options = {}) {
    if (!window.echarts) return;
    const metrics = bookClassBookMetrics(className, 'all');
    const abilities = aggregateBookQuestionRates(className, question => question.questionType || '听力理解', 'all');
    const progress = metrics.totalSets ? metrics.gradedCount / metrics.totalSets * 100 : 0;
    const progressOption = bookOverviewRingOption(progress, '#176cf2', '#e8eef7', 23);
    progressOption.aria = { enabled: true, description: `完成进度 ${Math.round(progress)}%` };
    initBookOverviewChart('bookOverviewProgressChart', progressOption);
    const grid = document.querySelector(':is(#workReportContent,#bookOverviewContent) .book-overview-ability-grid');
    for (const [key, label, color, track] of [['short', '短对话', '#2f7af5', '#e7eefb'], ['long', '长对话', '#7947e8', '#eee8fb'], ['solo', '独白', '#18b7ad', '#dff2f2']]) {
      const node = document.getElementById(`bookOverviewAbility${key}`);
      if (grid && node?.parentElement) grid.append(node.parentElement);
      initBookOverviewChart(`bookOverviewAbility${key}`, bookOverviewRingOption(bookOverviewAbilityValue(abilities, label), color, track, 20, label));
    }
    const studentRows=bookStudentAverageRows(className);
    if(composedReportUsesRates())mountComposedRateDistribution(studentRows.filter(row=>Number.isFinite(row.averageScore)));
    else mountDistribution('bookOverviewScoreDistribution',studentRows.map(row=>({score:row.averageScore})),true,initBookOverviewChart);
    if (showClassSummary(className)) mountClassChart('v6WholeClassAverageChart', classAverageRows(), initBookOverviewChart);
    if(composedReportUsesRates())return mountComposedChapterRateChart(className,options);
    const items = bookOverviewSetScoreItems(className, 'all');
    const scoreNode = document.getElementById('bookOverviewQuestionScoreChart');
    const chartWidth = items.length * ((1311 - 36 - 10) / 20) + 10;
    if (scoreNode) { scoreNode.style.width = ''; scoreNode.style.minWidth = `${chartWidth}px`; }
    const option = { animationDuration: 700, textStyle: { fontFamily: chartFont() }, aria: { enabled: true },
      grid: { left: 0, right: 10, top: 22, bottom: 68, outerBoundsMode: 'none' }, legend: { show: false, data: ['班级平均分', '年级平均分'] },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: values => `<div>${escape(values[0]?.axisValue || '')}</div><div class="comparison-tooltip-scores">${values.map(value => `<span>${escape(value.seriesName)}</span><span>${value.value == null ? '--' : `${display(value.value)}分`}</span>`).join('')}</div>` },
      xAxis: { type: 'category', data: items.map(item => item.label), triggerEvent: true, axisTick: { show: false }, axisLine: { lineStyle: { color: '#dfe7f2' } }, axisLabel: chapterAxisLabel(scoreNode?.clientWidth || chartWidth, items.length, chartFont()), tooltip: { show: true, formatter: ({ value }) => escape(value) } },
      yAxis: { type: 'value', min: 0, max: 30, interval: 5, axisLabel: { show: false }, splitLine: { lineStyle: { color: '#e7edf6', type: 'dashed' } } },
      series: [{ name: '班级平均分', type: 'bar', barWidth: 22, z: 3, data: items.map(item => ({ value: item.score, cursor: item.setId ? 'pointer' : 'default' })), itemStyle: { borderRadius: [4,4,0,0], color: gradient(true) }, emphasis: { itemStyle: { color: 'rgba(23, 108, 242, .88)' } }, label: { show: true, position: 'top', color: '#101d3d', fontSize: 12, formatter: item => item.value == null ? '--' : `${display(item.value)}分` } },
        { name: '年级平均分', type: 'line', z: 1, data: items.map(item => ({ value: item.gradeScore, cursor: item.setId ? 'pointer' : 'default' })), symbol: 'circle', symbolSize: 6, lineStyle: { color: '#f0445b', width: 2.5 }, itemStyle: { color: '#f0445b', borderColor: '#fff', borderWidth: 1 } }],
    };
    initBookOverviewChart('bookOverviewQuestionScoreChart', option, item => {
      const selected = items[item.dataIndex];
      if (!selected?.setId) return;
      state.bookOverviewSetDetailId = selected.setId;
      state.bookOverviewSetDetailTab = 'overview';
      state.bookOverviewSetStudentPage = 1;
      options.onSetClick?.();
    });
  };

  document.addEventListener('click', event => {
    const button = event.target.closest?.('[data-v6-score-legend]');
    if (!button) return;
    const node = document.getElementById(button.dataset.v6Chart);
    const chart = node && window.echarts?.getInstanceByDom(node);
    if (!chart) return;
    const next = button.getAttribute('aria-pressed') !== 'true';
    chart.dispatchAction({ type: next ? 'legendSelect' : 'legendUnSelect', name: button.dataset.v6ScoreLegend });
    button.setAttribute('aria-pressed', String(next));
    const label = node.closest('.score-plot')?.querySelector(`[data-v6-mean-label="${button.dataset.v6ScoreLegend}"]`);
    if (label) label.hidden = !next;
  });
  document.addEventListener('input', event => {
    const input = event.target.closest?.('[data-v6-score-scrollbar]');
    if (!input) return;
    const scroller = document.querySelector(`[data-v6-score-scroll="${input.dataset.v6ScoreScrollbar}"]`);
    if (scroller) scroller.scrollLeft = (scroller.scrollWidth - scroller.clientWidth) * Number(input.value) / 100;
  });
  document.addEventListener('scroll', event => {
    const scroller = event.target;
    if (!scroller.matches?.('[data-v6-score-scroll]')) return;
    const input = document.querySelector(`[data-v6-score-scrollbar="${scroller.dataset.v6ScoreScroll}"]`);
    if (input) input.value = String(scroller.scrollWidth > scroller.clientWidth ? scroller.scrollLeft / (scroller.scrollWidth - scroller.clientWidth) * 100 : 0);
  }, true);

  window.V6ReportScope = Object.freeze({ classes: () => sharedReportClasses().map(item => ({ id: item.id, name: item.name })),
    students: className => (sharedReportRosters()[className] || []).map(item => ({ ...item })),
    classAverageRows, orderedPoints, fixture, showClassSummary });
  if (state.page === 'work-report') renderWorkReport();
})();


formatBookScoreValue=function(value){return value===null||value===undefined||value===''||!Number.isFinite(Number(value))?'--':String(Math.round(Number(value)*100)/100)};
renderBookOverviewSetDetail=function(cls=state.bookClassName){
 const set=bookCatalogDisplaySet(state.bookOverviewSetDetailId);if(!set){state.bookOverviewSetDetailId=null;return renderSharedReportCatalog(cls)}
 const unit=catalogSetRecord(state.bookOverviewSetDetailId)?.group;
 const showUnit=!sharedReportIsTask()||assignmentOrigin(sharedReportTask())==='book';
 const name=set.displaySetName||set.setName||'',tabs=[['overview','学情总览'],['questions','单题正确率'],['students','学生得分']];
 return `<div class="book-overview-report-page is-set-detail v5-shared-set-report" data-shared-report="set-detail"><section class="book-overview-set-detail-shell"><header class="book-overview-set-detail-head set-report__nav"><div class="set-report__heading"><button type="button" class="set-report__back" data-book-overview-back-to-sets><span data-icon="arrow-left"></span>返回${sharedReportIsTask()?'试题列表':'试题详情'}</button><div class="set-report__title">${showUnit?`<div class="set-report__unit">单元：<strong>${escapeHtml(unit?.code||'--')}</strong></div>`:''}<div class="set-report__name">套题：<strong title="${escapeHtml(name)}">${escapeHtml(name)}</strong></div></div></div><nav class="book-data-tabs book-overview-set-detail-tabs" role="tablist" aria-label="套题报告视图">${tabs.map(([key,label])=>`<button type="button" data-book-overview-set-detail-tab="${key}" role="tab" aria-selected="${state.bookOverviewSetDetailTab===key}" class="${state.bookOverviewSetDetailTab===key?'active':''}">${label}</button>`).join('')}</nav><span class="book-overview-set-detail-head-spacer" aria-hidden="true"></span></header><section id="bookOverviewSetDetailContent" class="book-data-panel book-overview-set-detail-content" aria-label="${escapeHtml(name)}报告内容"></section></section></div>`;
};
(function normalizeAssignmentReportLanguage(){
 const overview=renderBookDataOverview,questions=renderBookDataQuestions;
 renderBookDataOverview=function(...args){
  const result=overview(...args);
  return sharedReportIsTask()?result.replace(/批改进度/g,'完成进度').replace(/已批改/g,'已完成'):result;
 };
 renderBookDataQuestions=function(...args){
  const result=questions(...args);
  return sharedReportIsTask()?result.replace(/错误人数\/班级人数/g,'错误人数/作答人数').replace(/未批改/g,'未作答'):result;
 };
})();
(function installSharedShell(){
 const bookRender=renderBookOverview,taskRender=renderWorkReport;
 function decorate(){
  const page=document.getElementById(sharedReportIsTask()?'workReportPage':'bookOverviewPage');
  page.classList.toggle('v6-catalog-view',!(state.bookOverviewSetDetailId)&& (sharedReportIsTask()?state.workReportTab==='catalog':state.bookOverviewTab==='catalog'));
  page.classList.toggle('v6-set-view',Boolean(state.bookOverviewSetDetailId));
  page.classList.toggle('v6-overall-view',sharedReportIsTask()?state.workReportTab==='overall':state.bookOverviewTab==='whole');
 }
 renderBookOverview=function(){document.getElementById('workReportContent').replaceChildren();bookRender();decorate();};
 renderWorkReport=function(){taskRender();decorate();};
 const charts=()=>{if(!window.echarts)return;document.querySelectorAll(':is(#workReportContent,#bookOverviewContent) [_echarts_instance_]').forEach(n=>{if(n.clientWidth&&n.clientHeight)window.echarts.getInstanceByDom(n)?.resize()})};
 if(window.ResizeObserver)for(const id of ['workReportContent','bookOverviewContent'])new ResizeObserver(()=>requestAnimationFrame(charts)).observe(document.getElementById(id));
 const renderScope=renderBookOverviewMetricCards;
 renderBookOverviewMetricCards=function(metrics,abilities,options){let result=renderScope(metrics,abilities,options).replace('班级平均分</strong>',`班级平均分（${escapeHtml(teacherClassLabel(state.bookClassName))}）</strong>`).replace('班级正答率</strong>',`班级正答率（${escapeHtml(teacherClassLabel(state.bookClassName))}）</strong>`);return sharedReportIsTask()?result.replace(/批改进度/g,'完成进度').replace(/已批改/g,'已完成'):result};
 window.SharedTeacherReport=Object.freeze({version:4,catalog:renderSharedReportCatalog,setDetail:()=>renderBookOverviewSetDetail,students:()=>renderBookDataStudents,overview:()=>renderBookDataOverview});
})();


boot().catch((error) => {
  console.error(error);
  document.body.innerHTML = `<pre style="padding:24px;color:#b42318">原型数据加载失败：${escapeHtml(error.message)}</pre>`;
});
