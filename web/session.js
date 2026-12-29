import {tr, locale} from './i18n.js';
/** Shared prioritization controls. All authoritative changes go through dispatch. */
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const closeIcon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
export function formatTime(seconds) {
  const total = Math.max(0, Math.ceil(Number(seconds) || 0));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
export function votingResults(state) {
  const counts = new Map();
  for (const ids of Object.values(state.voting?.votes || {})) {
    for (const id of new Set(ids)) if (state.objects[id]?.type === 'sticky') counts.set(id, (counts.get(id) || 0) + 1);
  }
  return [...counts].map(([id, count]) => ({...state.objects[id], count})).sort((a,b) => b.count - a.count || a.id.localeCompare(b.id));
}

export function createSessionUI({panel, timerPopover, store, focus = () => {}, setVoting = () => {}, closePanel = () => { panel.hidden = true; }, closeTimer = () => { timerPopover.hidden = true; }}) {
  const actor = store.actor;
  const dispatch = async cmd => { const next = await store.send(cmd); if (next) api.update(next); };
  const onFocusNode = focus, onVoteModeChange = setVoting;
  const onError = () => {}, onTimerTick = () => {}, now = () => store.now();
  let state, busy = false, error = '', selectedLimit = 3, timerOpen = false, timerSeconds = 300, lastPhase, lastTimerVersion, destroyed = false;
  panel.classList.add('session-panel');
  panel.setAttribute('aria-label', tr('Team voting', 'Сессия приоритизации'));
  timerPopover.classList.add('session-timer');
  timerPopover.hidden = true;
  timerPopover.setAttribute('role','dialog');
  timerPopover.setAttribute('aria-label',tr('Session timer', 'Таймер сессии'));

  async function send(command) {
    if (busy || destroyed) return;
    busy = true; error = ''; render();
    try { await dispatch(command); }
    catch (e) { error = e.message || tr('Could not save your change. Try again.', 'Не удалось сохранить изменение. Попробуйте ещё раз.'); onError(e); }
    finally { busy = false; if (!destroyed) render(); }
  }
  const plural = new Intl.PluralRules(locale);
  const voteCount = n => {
    const forms = {one:'голос', few:'голоса', many:'голосов'};
    return n + ' ' + tr(n === 1 ? 'vote' : 'votes', forms[plural.select(n)] || 'голосов');
  };
  const blankNote = tr('Blank sticky note', 'Стикер без текста');
  function limitControl() {
    return `<label class="session-label" for="session-limit">${tr('Votes per person', 'Голосов на участника')}</label>
      <div class="session-limit-row">
        <button type="button" data-action="less" aria-label="${tr('Lower vote limit', 'Уменьшить лимит')}" ${selectedLimit <= 1 || busy ? 'disabled' : ''}>−</button>
        <input id="session-limit" type="number" min="1" max="10" step="1" value="${selectedLimit}" ${busy ? 'disabled' : ''}>
        <button type="button" data-action="more" aria-label="${tr('Raise vote limit', 'Увеличить лимит')}" ${selectedLimit >= 10 || busy ? 'disabled' : ''}>+</button>
      </div>
      <p class="session-hint">${tr('Choose 1 to 10 votes. One vote per sticky note.', 'От 1 до 10. Один голос на стикер.')}</p>`;
  }
  function choiceMarkup(id) {
    const note = state.objects[id];
    const label = escapeHTML(note?.text || blankNote);
    return `<li>
      <button class="session-choice" data-focus="${escapeHTML(id)}">
        <span class="session-note-dot tone-${escapeHTML(note?.color || 'yellow')}"></span><span>${label}</span>
      </button>
      <button class="session-remove" data-remove="${escapeHTML(id)}" aria-label="${tr('Remove vote for ', 'Забрать голос: ')}${label}" ${busy ? 'disabled' : ''}>${closeIcon}</button>
    </li>`;
  }
  function resultMarkup(o, i, results) {
    return `<li><button data-focus="${escapeHTML(o.id)}" class="session-result">
      <span class="session-rank">${i && o.count === results[i-1].count ? '=' : i + 1}</span>
      <span class="session-result-body">
        <span class="session-result-text">${escapeHTML(o.text || blankNote)}</span>
        <span class="session-result-bar"><span style="width:${100 * o.count / results[0].count}%"></span></span>
      </span>
      <strong>${o.count}</strong>
    </button></li>`;
  }
  let lastPanelMarkup, lastPanelBoard;
  function render() {
    if (!state) return;
    const voting = state.voting;
    const open = voting.phase === 'open', closed = voting.phase === 'closed';
    const mine = voting.votes[actor] || [];
    const results = votingResults(state);
    const people = Object.values(voting.votes).filter(v => v.length > 0).length;
    const total = Object.values(voting.votes).reduce((n,v) => n + v.length, 0);
    const stickyCount = Object.values(state.objects).filter(o => o.type === 'sticky').length;
    const phaseText = open ? tr('Voting in progress', 'Голосование идёт') : closed ? tr('Round complete', 'Раунд завершён') : tr('Ready to start', 'Можно начинать');
    let content;
    if (open) {
      const hint = mine.length >= voting.limit
        ? tr('You used all your votes. Click a selected note to take one back.', 'Все голоса отданы. Нажмите на выбранный стикер, чтобы забрать голос.')
        : tr('Click a sticky note on the board to vote for it.', 'Нажимайте на стикеры на доске, чтобы поддержать идеи.');
      const choices = mine.length
        ? `<ul class="session-choices">${mine.map(choiceMarkup).join('')}</ul>`
        : `<p class="session-empty">${tr('Choose your first idea on the board.', 'Выберите первую идею на холсте.')}</p>`;
      content = `<section class="session-section">
          <div class="session-progress-label">
            <strong>${tr('Your votes', 'Ваши голоса')}</strong>
            <span>${mine.length} ${tr('of', 'из')} ${voting.limit}</span>
          </div>
          <progress class="session-progress" max="${voting.limit}" value="${mine.length}" aria-label="${tr('Votes used', 'Использовано ваших голосов')}"></progress>
          <p class="session-hint">${hint}</p>
        </section>
        <section class="session-section"><h3>${tr('Your picks', 'Вы выбрали')}</h3>${choices}</section>
        <div class="session-summary"><span>${tr('Total votes', 'Голосов от команды')}</span><strong>${total}</strong></div>
        <div class="session-summary"><span>${tr('People who voted', 'Проголосовали')}</span><strong>${people}</strong></div>
        <div class="session-footer">
          <button class="session-button session-primary" data-action="end" ${busy ? 'disabled' : ''}>${tr('End voting', 'Завершить голосование')}</button>
          <p class="session-hint">${tr('This ends the round for everyone.', 'Завершает раунд для всех участников.')}</p>
        </div>`;
    } else if (closed) {
      const ranking = results.length
        ? `<ol class="session-results">${results.map(resultMarkup).join('')}</ol>`
        : `<p class="session-empty">${tr('No one voted this round. Start a new round to pick priorities.', 'В этом раунде никто не проголосовал. Начните новый раунд, чтобы выбрать приоритеты.')}</p>`;
      content = `<section class="session-section">
          <div class="session-progress-label"><h3>${tr('Team priorities', 'Приоритеты команды')}</h3><span>${voteCount(total)}</span></div>
          ${ranking}
        </section>
        <p class="session-hint">${tr(
          'Click a result to find the idea on the board. Ideas with the same vote count share a rank.',
          'Нажмите на результат, чтобы найти идею на доске. При равном числе голосов идеи равнозначны.')}</p>
        <div class="session-footer">
          ${limitControl()}
          <button class="session-button session-primary" data-action="start" ${busy || !stickyCount ? 'disabled' : ''}>${tr('Next round', 'Следующий раунд')}</button>
          <p class="session-hint">${tr('Starting a new round clears the current votes.', 'Новый раунд обнулит текущие голоса.')}</p>
        </div>`;
    } else {
      const hint = stickyCount
        ? tr('Everyone votes in the same round.', 'Один общий раунд для всей команды.')
        : tr('Add sticky notes to the board first.', 'Сначала добавьте стикеры на доску.');
      content = `<section class="session-section">
          <h3>${tr('Choose what to work on first', 'Выберите, с чего начать')}</h3>
          <p class="session-description">${tr(
            'Vote for the ideas you like. When everyone finishes, review the results together.',
            'Распределите голоса между идеями. Когда все закончат, сравните результаты вместе.')}</p>
        </section>
        <section class="session-section">${limitControl()}</section>
        <div class="session-rule">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="5" y="4" width="14" height="16" rx="2"/><path d="m9 12 2 2 4-4"/></svg>
          <p>${tr('Vote on sticky notes. Use text and matrices to guide the discussion.', 'Голосовать можно за стикеры. Тексты и матрицы помогают обсуждению.')}</p>
        </div>
        <div class="session-footer">
          <button class="session-button session-primary" data-action="start" ${busy || !stickyCount ? 'disabled' : ''}>${tr('Start voting', 'Начать голосование')}</button>
          <p class="session-hint">${hint}</p>
        </div>`;
    }
    const markup = `<div class="session-heading">
        <h2>${closed ? tr('Voting results', 'Итоги голосования') : tr('Team voting', 'Сессия команды')}</h2>
        <button class="session-close" data-action="close" aria-label="${tr('Hide voting panel', 'Скрыть панель сессии')}">${closeIcon}</button>
      </div>
      <div class="session-phase ${open ? 'is-open' : ''}">
        <span class="session-status-dot"></span><span>${phaseText}</span>
        ${voting.round ? `<span class="session-round">${tr('Round', 'Раунд')} ${voting.round}</span>` : ''}
      </div>
      <ol class="session-steps" aria-label="${tr('Voting stages', 'Этапы сессии')}">
        <li class="is-done">${tr('Ideas', 'Идеи')}</li>
        <li class="${open ? 'is-current' : closed ? 'is-done' : ''}">${tr('Votes', 'Голоса')}</li>
        <li class="${closed ? 'is-current' : ''}">${tr('Results', 'Итоги')}</li>
      </ol>
      <div class="session-content">${content}</div>
      <p class="session-error" role="alert" ${error ? '' : 'hidden'}>${escapeHTML(error)}</p>`;
    const panelBoard = store.getBoardId?.();
    if (markup !== lastPanelMarkup || panelBoard !== lastPanelBoard) { panel.innerHTML = markup; lastPanelMarkup = markup; lastPanelBoard = panelBoard; }
    renderTimer();
  }
  function remaining() {
    const t = state?.timer;
    return t ? (t.endAt !== null ? Math.max(0, (t.endAt - now()) / 1000) : t.remaining) : timerSeconds;
  }
  function renderTimer() {
    if (timerPopover.hidden || !state) return;
    const running = state.timer.endAt !== null && remaining() > 0;
    const status = running ? tr('Running for everyone', 'Идёт у всей команды') : remaining() <= 0 ? tr("Time's up", 'Время вышло') : tr('Paused', 'На паузе');
    const action = running ? tr('Pause', 'Пауза') : remaining() <= 0 ? tr('Restart', 'Запустить снова') : tr('Start', 'Запустить');
    const presets = [3,5,10].map(n => `<button data-minutes="${n}" ${running || busy ? 'disabled' : ''}>${n} ${tr('min', 'мин')}</button>`).join('');
    timerPopover.innerHTML = `<div class="session-heading">
        <h2>${tr('Timer', 'Таймер')}</h2>
        <button class="session-close" data-timer="close" aria-label="${tr('Close timer', 'Закрыть таймер')}">${closeIcon}</button>
      </div>
      <div class="session-clock" role="timer" aria-label="${tr('Time remaining', 'Осталось времени')}">${formatTime(remaining())}</div>
      <p class="session-timer-state">${status}</p>
      <label class="session-label" for="session-minutes">${tr('Duration in minutes', 'Длительность, минуты')}</label>
      <input id="session-minutes" class="session-time-input" type="number" min="1" max="120" step="1" value="${timerSeconds / 60}" ${running || busy ? 'disabled' : ''}>
      <div class="session-timer-presets">${presets}</div>
      <div class="session-timer-actions">
        <button class="session-button session-primary" data-timer="${running ? 'pause' : 'start'}" ${busy ? 'disabled' : ''}>${action}</button>
        <button class="session-button session-secondary" data-timer="reset" ${busy ? 'disabled' : ''}>${tr('Reset', 'Сбросить')}</button>
      </div>
      <p class="session-hint">${tr('Everyone shares this timer. End voting separately.', 'Таймер общий. Голосование завершается отдельно.')}</p>`;
  }
  function handlePanel(event) {
    const button = event.target.closest('button');
    if (!button || button.disabled || !state) return;
    if (button.dataset.focus) return onFocusNode(button.dataset.focus);
    if (button.dataset.remove) return send({type:'vote',round:state.voting.round,id:button.dataset.remove});
    const action = button.dataset.action;
    if (action === 'less' || action === 'more') { selectedLimit = Math.max(1,Math.min(10,selectedLimit + (action === 'more' ? 1 : -1))); render(); }
    if (action === 'start') send({type:'startVote',limit:selectedLimit,round:state.voting.round});
    if (action === 'end') send({type:'endVote',round:state.voting.round});
    if (action === 'close') closePanel();
  }
  function changeLimit(event) {
    if (event.target.id !== 'session-limit') return;
    selectedLimit = Math.max(1,Math.min(10,Math.round(Number(event.target.value) || 3)));
    event.target.value=selectedLimit;
  }
  function handleTimer(event) {
    const button = event.target.closest('button');
    if (!button || button.disabled || !state) return;
    if (button.dataset.minutes) { timerSeconds = Number(button.dataset.minutes) * 60; renderTimer(); return; }
    const action = button.dataset.timer;
    if (action === 'close') { timerOpen = false; closeTimer(); return; }
    if (!['start','pause','reset'].includes(action)) return;
    const cmd = {type:'timer',action,version:state.timer.version};
    if (action === 'reset' || (action === 'start' && (remaining() <= 0 || timerSeconds !== state.timer.duration))) cmd.seconds = timerSeconds;
    send(cmd);
  }
  function changeMinutes(event) {
    if (event.target.id === 'session-minutes') {
      timerSeconds = Math.max(1, Math.min(120, Math.round(Number(event.target.value) || 5))) * 60;
      event.target.value = timerSeconds / 60;
    }
  }
  panel.addEventListener('click', handlePanel); panel.addEventListener('change', changeLimit);
  timerPopover.addEventListener('click', handleTimer); timerPopover.addEventListener('change', changeMinutes);
  const tick = setInterval(() => {
    if (!state) return;
    const time = formatTime(remaining());
    const clock = timerPopover.querySelector('.session-clock');
    if (clock) clock.textContent = time;
    onTimerTick(time, state.timer.endAt !== null && remaining() > 0);
    if (timerOpen && state.timer.endAt !== null && remaining() <= 0 && timerPopover.querySelector('[data-timer="pause"]')) renderTimer();
  }, 250);
  const api = {
    update(nextState) {
      state = nextState;
      if (lastPhase !== state.voting.phase) { selectedLimit = state.voting.limit; lastPhase = state.voting.phase; onVoteModeChange(lastPhase === 'open'); }
      if (lastTimerVersion !== state.timer.version) { timerSeconds = state.timer.duration; lastTimerVersion = state.timer.version; }
      render(); onTimerTick(formatTime(remaining()), state.timer.endAt !== null && remaining() > 0);
    },
    showTimer() { timerOpen = true; renderTimer(); },
    destroy() {
      destroyed = true; clearInterval(tick);
      panel.removeEventListener('click', handlePanel); panel.removeEventListener('change', changeLimit);
      timerPopover.removeEventListener('click', handleTimer); timerPopover.removeEventListener('change', changeMinutes);
    }
  };
  return api;
}
