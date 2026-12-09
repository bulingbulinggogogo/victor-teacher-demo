/* Task-level grades are read from the same report scope, without navigating or changing a task. */
(() => {
  'use strict';
  let exporting = false;
  function contextFor(taskOrId) {
    const task = typeof taskOrId === 'object' ? taskOrId : workTaskById(taskOrId);
    if (!task || task.type !== 'paper' || task.responseMode !== 'app') return null;
    const keys = ['page', 'workReportTaskId', 'workReportClassName', 'bookClassName'];
    const previous = Object.fromEntries(keys.map(key => [key, state[key]]));
    try {
      Object.assign(state, { page: 'work-report', workReportTaskId: task.id, workReportClassName: 'all', bookClassName: 'all' });
      const rows = sharedReportClasses().flatMap(info => bookStudentAverageRows(info.id).map(student => ({
        ...student, classId: info.id,
        className: info.cohort && !info.name.includes(info.cohort) ? `${info.name}（${info.cohort}）` : info.name,
        score: Number.isFinite(student.averageScore) ? student.averageScore : null,
        graded: Number.isFinite(student.averageScore),
      }))).sort((a, b) => String(a.studentNo ?? '').localeCompare(String(b.studentNo ?? ''), 'zh-Hans-CN', { numeric: true })
        || String(a.classId).localeCompare(String(b.classId), 'zh-Hans-CN', { numeric: true }));
      return { id: `task-${task.id}`, title: task.name || '作业成绩', set: { setName: task.name, questions: [] }, rows, graded: true, className: 'all', formatScore: value => `${new Intl.NumberFormat('zh-CN', { useGrouping: false, maximumFractionDigits: 2 }).format(value)}/30` };
    } finally {
      Object.assign(state, previous);
    }
  }
  async function exportGrades(taskId, format, button) {
    if (exporting || !['excel', 'text'].includes(format)) return;
    const adapter = window.V6StudentScoreAdapter;
    const toggle = button?.closest('.work-score-export-menu')?.querySelector('[data-work-more-toggle]');
    closeWorkMoreMenus();
    exporting = true;
    document.querySelectorAll('[data-work-score-export]').forEach(item => { item.disabled = true; });
    try {
      const task = workTaskById(taskId), ctx = contextFor(task);
      if (!ctx?.rows.length) { showAppNotice('当前作业暂无可导出的学生。', 'info'); return; }
      if (format === 'text') {
        await adapter.copyText(adapter.exportText(ctx));
        showAppNotice(`已复制 ${ctx.rows.length} 名学生成绩，可直接粘贴。`, 'success');
      } else {
        const blob = new Blob([adapter.workbook(ctx)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const url = URL.createObjectURL(blob), link = document.createElement('a');
        const title = String(task.name || '作业').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 80) || '作业';
        link.href = url; link.download = `${title}_学生成绩_v27_${adapter.beijingStamp()}.xlsx`;
        document.body.append(link); link.click(); link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 2000);
        showAppNotice(`已导出 ${ctx.rows.length} 名学生成绩。`, 'success');
      }
    } catch (error) {
      showAppNotice('导出成绩失败，请重试。', 'error');
    } finally {
      exporting = false;
      document.querySelectorAll('[data-work-score-export]').forEach(item => { item.disabled = false; });
      if (toggle?.isConnected) toggle.focus();
    }
  }
  function positionMenu(menu) {
    const rect = menu.getBoundingClientRect();
    menu.classList.toggle('opens-up', rect.bottom + 108 > window.innerHeight && rect.top > 108);
  }
  document.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const toggle = event.target.closest('.work-score-export-menu > [data-work-more-toggle]');
    if (toggle) positionMenu(toggle.closest('.work-score-export-menu'));
  });
  document.addEventListener('focusin', event => {
    document.querySelectorAll('.work-score-export-menu').forEach(menu => {
      if (menu.contains(event.target)) return;
      menu.querySelector('.work-more-popover')?.classList.add('hidden');
      menu.querySelector('[data-work-more-toggle]')?.setAttribute('aria-expanded', 'false');
    });
  });
  document.addEventListener('keydown', event => {
    if (!(event.target instanceof Element)) return;
    const menu = event.target.closest('.work-score-export-menu');
    if (!menu) return;
    const toggle = menu.querySelector('[data-work-more-toggle]');
    const items = [...menu.querySelectorAll('[data-work-score-export]:not(:disabled)')];
    if (event.key === 'Escape') {
      event.preventDefault(); closeWorkMoreMenus(); toggle.focus(); return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) || !items.length) return;
    event.preventDefault();
    closeWorkMoreMenus(menu);
    positionMenu(menu);
    const index = items.indexOf(event.target);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
      : index < 0 ? event.key === 'ArrowUp' ? items.length - 1 : 0
      : (index + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
    items[next].focus();
  });
  window.WorkTaskScoreExporter = Object.freeze({ contextFor, export: exportGrades });
})();
