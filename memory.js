// Picture cards and retrieval practice share the existing vocabulary, audio and local progress.
const byId = id => document.getElementById(id);
const memory = window.A1_MEMORY || {};
const schedule = ReviewSchedule;
const wordIndex = new Map(ALL_WORDS.map(w => [w.word, w]));
const reviewDialog = byId('reviewDialog');
const reviewEntry = byId('reviewEntry');
const photoDialog = byId('photoDialog');
const clueFor = word => Object.hasOwn(memory, word) ? memory[word] : null;
const isA1 = word => wordIndex.get(word)?.cefr === 'A1';

function setPhoto(host, word) {
  const sceneAlt = clueFor(word)?.[2]?.alt;
  const hd = window.A1_SCENES?.[word];
  const img = new Image();
  img.alt = hd?.alt || sceneAlt || '词义配图';
  img.width = hd?.width || (sceneAlt ? 1536 : 1200);
  img.height = hd?.height || (sceneAlt ? 1024 : 800);
  img.decoding = 'async';
  host.hidden = false;
  host.replaceChildren(img);
  img.onerror = () => {
    if (img.parentNode !== host) return;
    if (hd && location.protocol === 'file:' && img.getAttribute('src') !== original) {
      img.src = original;
      return;
    }
    host.hidden = true;
    if (host === byId('wordPhoto')) byId('wordHero').classList.remove('illustrated');
  };
  const original = hd ? './a1/scenes/' + word + '.png' : './a1/mnemonics/' + word + '.webp';
  img.src = hd ? './a1/scenes/' + hd.file : original;
}

// Each chunk is only a spelling cue. The normal audio button teaches the pronunciation.
function renderCues(host, pair) {
  const parts = pair?.[2]?.parts;
  host.replaceChildren();
  host.hidden = !parts;
  if (!parts) return;
  const label = document.createElement('span');
  label.className = 'cue-label';
  label.textContent = '拼写联想';
  host.append(label);
  for (const [chunk, hint] of parts) {
    const group = document.createElement('span');
    group.className = 'cue-part';
    const letters = document.createElement('b');
    letters.textContent = chunk;
    group.append(letters, hint);
    host.append(group);
  }
}

function setLookupTitle(word) {
  const title = byId('lettersRow');
  if (word && clueFor(word)) {
    title.dataset.word = word;
    title.setAttribute('role', 'button');
    title.tabIndex = 0;
    title.title = '查看联想助记';
  } else {
    title.removeAttribute('data-word');
    title.removeAttribute('role');
    title.removeAttribute('tabindex');
    title.removeAttribute('title');
  }
}

function presentWord(w) {
  setLookupTitle(w?.word);
  const pair = w && clueFor(w.word);
  const photo = byId('wordPhoto');
  const hero = byId('wordHero');
  const small = byId('coreMeaning');
  const trial = state.tier === 'pictures';
  byId('card').classList.toggle('picture-lesson', trial);
  byId('pictureRecallEntry').hidden = !trial || !w;
  byId('nextBtn').querySelector('span').textContent =
    trial && state.currentIndex === state.groupWords.length - 1 ? '从头看' : '下一个';
  renderCues(byId('wordCues'), pair);
  byId('memoryLine').classList.toggle('with-cues', !!pair?.[2]);
  hero.classList.toggle('illustrated', !!pair);
  byId('card').classList.toggle('with-memory', !!pair);
  byId('card').classList.toggle('dictating', state.mode === 'dictation');
  byId('card').classList.toggle('no-matches', !w);
  byId('meaningToggle').hidden = !pair;
  byId('meaningToggle').setAttribute('aria-expanded', 'false');
  byId('transBox').hidden = !!pair || !w;
  small.hidden = !pair;
  small.textContent = pair?.[0] || '';
  byId('masterBtn').hidden = !w;
  byId('memoryLine').hidden = true;
  if (!pair) {
    photo.hidden = true;
    photo.replaceChildren();
    return;
  }
  setPhoto(photo, w.word);
  const row = byId('lettersRow');
  row.style.setProperty('--chars', w.word.length);
  byId('clueText').textContent = pair[1];
  // Don't leave the new word's photo off-screen after navigating from the footer.
  byId('card').parentNode.scrollTop = 0;
}

function showClueIfAllowed(w) {
  const concealed = state.mode === 'dictation' && !state.completed && !state.peeking;
  setLookupTitle(concealed ? null : w.word);
  if (concealed) closeLookupPopover();
  byId('memoryLine').hidden = concealed || !clueFor(w.word)?.[1];
  byId('wordHero').classList.toggle('concealed', concealed);
  byId('phrasesSection').hidden = concealed;
}

byId('meaningToggle').onclick = e => {
  const box = byId('transBox');
  box.hidden = !box.hidden;
  e.currentTarget.setAttribute('aria-expanded', String(!box.hidden));
};
function enlargeWordPhoto(word) {
  if (!word || !clueFor(word)) return;
  clearAutoNextTimer();
  setPhoto(byId('largePhoto'), word);
  photoDialog.showModal();
}
byId('wordPhoto').onclick = () => enlargeWordPhoto(state.groupWords[state.currentIndex]?.word);
byId('photoClose').onclick = () => photoDialog.close();
for (const dialog of [photoDialog, reviewDialog]) {
  dialog.addEventListener('click', e => {
    if (e.target === dialog) dialog.close();
  });
}

// A single schedule per word. Existing vocabulary progress and notebook entries are
// consulted lazily, so an older backup needs no migration / mass rewrite.
function recordFor(word) {
  const rec = state.reviews[word];
  if (schedule.valid(rec)) return rec;
  const nb = state.notebook[word];
  return {
    stage: 0,
    next: nb?.nextReviewAt ? schedule.day(nb.nextReviewAt) : 0,
    updatedAt: 0,
  };
}
function registerView(word, wasSeen) {
  if (wasSeen || !isA1(word) || state.mastered.has(word) || state.notebook[word] || state.reviews[word]) return;
  state.reviews[word] = { ...schedule.start(), initial: true };
}
function saveReview(word, rec) {
  state.reviews[word] = rec;
  if (rec.next === null) {
    state.mastered.add(word);
    state.wrong.delete(word);
  } else {
    state.mastered.delete(word);
  }
}
function setMastery(word, mastered) {
  saveReview(word, schedule.grade(recordFor(word), mastered ? 'master' : 'resume'));
}
function mergeReviews(incoming, mastered = []) {
  // A new device displays one card before its first sync. Its automatic view
  // must never replace a deliberate rating, even if its timestamp is newer.
  for (const word of mastered) {
    if (state.reviews[word]?.initial && !incoming?.[word]) delete state.reviews[word];
  }
  for (const [word, rec] of Object.entries(incoming || {})) {
    if (!/^[a-z'-]+$/i.test(word) || !schedule.valid(rec)) continue;
    const current = state.reviews[word];
    if (rec.initial) {
      // Keep whichever device first showed this new word, unless it was graded.
      if (state.mastered.has(word) || (current && (!current.initial || current.next <= rec.next))) continue;
      saveReview(word, rec);
    } else if (!current || current.initial || current.updatedAt < rec.updatedAt) {
      saveReview(word, rec);
    }
  }
  // An older device might still send its pre-review list of mastered words.
  for (const [word, rec] of Object.entries(state.reviews)) {
    if (schedule.valid(rec)) saveReview(word, rec);
  }
}
function isDue(word, today = schedule.day()) {
  if (state.mastered.has(word)) return false;
  const next = recordFor(word).next;
  return next !== null && next <= today;
}
function reviewPool() {
  const names = new Set([...state.seen].filter(isA1));
  for (const word of Object.keys(state.notebook)) {
    if (wordIndex.has(word) || (Object.hasOwn(MINI_DICT, word) && MINI_DICT[word][1])) names.add(word);
  }
  const pool = [];
  for (const word of names) {
    if (state.mastered.has(word)) continue;
    const rec = recordFor(word);
    if (rec.next !== null) pool.push({word, ...rec});
  }
  return pool.sort((a, b) => a.next - b.next);
}
function refreshReviewCount() {
  const today = schedule.day();
  const pool = reviewPool();
  const count = pool.filter(x => x.next <= today).length;
  byId('reviewCount').hidden = !count;
  byId('reviewCount').textContent = String(count);
  reviewEntry.title = count ? '今天还要复习 ' + count + ' 词' : '查看复习安排或提前练习';
  const w = state.groupWords[state.currentIndex];
  const status = byId('wordSchedule');
  status.hidden = !w || !isA1(w.word);
  if (!status.hidden) {
    const rec = recordFor(w.word);
    status.textContent = state.mastered.has(w.word) ? '已免复习' :
      rec.next <= today ? '今天复习' : dateLabel(rec.next) + '复习';
  }
}
function dateLabel(time) {
  if (time <= schedule.day()) return '今天';
  if (time === schedule.day(Date.now(), 1)) return '明天';
  const d = new Date(time);
  return (d.getMonth()+1) + ' 月 ' + d.getDate() + ' 日';
}

let round;
const panels = ['reviewHome', 'reviewQuestion', 'reviewSummary', 'pictureRecall'];
function renderPanel(id) {
  for (const panel of panels) byId(panel).hidden = panel !== id;
  byId('reviewBody').scrollTop = 0;
}
function overview() {
  round = null;
  const pool = reviewPool();
  const today = schedule.day();
  const due = pool.filter(x => x.next <= today).length;
  const count = Math.min(due || pool.length, 10);
  byId('reviewTitle').textContent = '今日复习';
  byId('reviewHeadline').textContent = due ? '今天还有 ' + due + ' 个词' : '今天没有到期的词';
  byId('reviewSub').textContent = due
    ? '先回想词义，想不起来再看图。每组最多 10 个词。'
    : pool.length ? dateLabel(pool[0].next) + '有 ' + pool.filter(x => x.next === pool[0].next).length +
      ' 个词要复习。现在也可以提前练习。' : '学过的 A1 单词会自动排进来。已经掌握的词会跳过。';
  byId('reviewStart').textContent = count ? (due ? '开始复习' : '提前练习') + ' · ' + count + ' 词' : '继续学词';
  byId('reviewStart').onclick = () => {
    if (count) beginRound();
    else { reviewDialog.close(); switchTab('vocab'); }
  };
  byId('earFirst').parentNode.hidden = !count;
  byId('reviewRules').open = false;
  renderPanel('reviewHome');
}
function beginRound() {
  const pool = reviewPool();
  const today = schedule.day();
  const due = pool.filter(x => x.next <= today);
  if (!pool.length) return overview();
  // Give priority to overdue cards. Early practice can sample the whole pool.
  const candidates = due.length ? due.slice(0, 10) : pool;
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  round = { items:candidates.slice(0, 10), early: !due.length, pos: 0, repeat: [], finished: 0, retired: 0 };
  ask();
}
function ask() {
  stopAllSpeech();
  round.shown = false;
  round.hinted = false;
  const item = round.items[round.pos];
  const word = item.word;
  const pair = clueFor(word);
  byId('reviewTitle').textContent = (item.retry ? '再想一次' : round.early ? '提前练习' : '今日复习') +
    ' · ' + (round.pos + 1) + ' / ' + round.items.length;
  byId('reviewProgress').max = round.items.length;
  byId('reviewProgress').value = round.pos + 1;
  const listenFirst = byId('earFirst').checked;
  const showSpelling = () => {
    byId('reviewWord').textContent = word;
    byId('reviewWord').hidden = false;
    byId('showReviewWord').hidden = true;
  };
  byId('reviewWord').textContent = '';
  byId('reviewWord').hidden = listenFirst;
  byId('showReviewWord').hidden = !listenFirst;
  byId('showReviewWord').onclick = () => {
    round.hinted = true;
    showSpelling();
  };
  if (listenFirst) speakText(word, '2');
  else showSpelling();
  byId('reviewAudio').onclick = () => speakText(word, '2');
  byId('reviewPic').replaceChildren();
  byId('reviewPic').hidden = true;
  byId('reviewPrompt').hidden = false;
  byId('reviewAnswer').hidden = true;
  // A few number scenes show a different count. Use arithmetic as the optional cue.
  const numberCue = window.A1_SCENES?.[word] ? null : {six: '7 − 1 = ?', ten: '5 + 5 = ?', fifteen: '5 + 10 = ?'}[word];
  byId('numberHint').hidden = true;
  byId('revealPhoto').textContent = numberCue ? '数量提示' : '看图提示';
  byId('revealPhoto').hidden = !pair;
  byId('revealPhoto').onclick = () => {
    round.hinted = true;
    byId('revealPhoto').hidden = true;
    if (numberCue) {
      byId('numberHint').textContent = numberCue;
      byId('numberHint').hidden = false;
    } else setPhoto(byId('reviewPic'), word);
  };
  byId('revealAnswer').onclick = () => {
    if (round.shown) return;
    round.shown = true;
    byId('reviewPrompt').hidden = true;
    showSpelling();
    byId('numberHint').hidden = true;
    if (pair && !byId('reviewPic').childElementCount) setPhoto(byId('reviewPic'), word);
    byId('againWhen').textContent = item.retry ? '明天复习' : '组末再练';
    const trans = wordIndex.get(word)?.trans;
    byId('reviewMeaning').textContent = pair?.[0] || trans?.map(x => x.cn).join('、') || MINI_DICT[word]?.[1] || '';
    byId('reviewClue').textContent = pair?.[1] || '';
    byId('reviewClue').hidden = !pair?.[1];
    renderCues(byId('reviewCues'), pair);
    byId('reviewAnswer').hidden = false;
    byId('gradeNote').textContent = item.retry ? '这次重练不计入掌握次数。' :
      round.hinted ? '这次看过提示，明天再试一次。' :
      round.early ? '提前练习不会增加掌握次数。' : '按看答案之前的印象选择。';
    const predicted = schedule.grade(recordFor(word), 'good', round.hinted || !!item.retry);
    byId('goodWhen').textContent = predicted.next === null ? '以后免复习' : dateLabel(predicted.next) + '复习';
    byId('reviewBody').scrollTop = 0;
    byId('gradeGood').focus({preventScroll:true});
  };
  renderPanel('reviewQuestion');
  byId('revealAnswer').focus({preventScroll:true});
}

function gradeCurrent(choice) {
  if (!round?.shown) return;
  round.shown = false;
  const item = round.items[round.pos];
  const word = item.word;
  const current = recordFor(word);
  if (!state.mastered.has(word)) {
    const next = schedule.grade(current, choice, round.hinted || !!item.retry);
    if (next !== current) saveReview(word, next);
    if (next.next === null) round.retired++;
    if (!item.retry && choice === 'again') round.repeat.push({...item, retry:true});
  }
  if (!item.retry) round.finished++;
  recordTodayActivity();
  persist();
  refreshReviewCount();
  round.pos++;
  if (round.pos === round.items.length && round.repeat.length) {
    round.items.push(...round.repeat);
    round.repeat = [];
  }
  if (round.pos < round.items.length) return ask();
  stopAllSpeech();
  const today = schedule.day();
  const remaining = reviewPool().filter(x => x.next <= today).length;
  const nextDue = round.items.filter(x => !x.retry && !state.mastered.has(x.word))
    .map(x => recordFor(x.word).next).sort((a,b) => a-b);
  byId('reviewTitle').textContent = '本组完成';
  byId('roundHeadline').textContent = '练完了 ' + round.finished + ' 个词';
  byId('roundDetail').textContent = (round.retired ? round.retired + ' 个已免复习。' : '') +
    (remaining ? '今天还有 ' + remaining + ' 个词待复习。' :
      nextDue.length ? '这组里有 ' + nextDue.filter(x => x === nextDue[0]).length + ' 个词将在' + dateLabel(nextDue[0]) + '复习。' :
      '今天没有其他到期的词了。');
  byId('anotherRound').hidden = !remaining;
  round = null;
  renderPanel('reviewSummary');
  byId(remaining ? 'anotherRound' : 'backToStudy').focus();
}
reviewEntry.onclick = () => {
  clearAutoNextTimer();
  stopAllSpeech();
  closeLookupPopover();
  closeMobileDrawer();
  overview();
  reviewDialog.showModal();
  byId('reviewStart').focus();
};
for (const btn of reviewDialog.querySelectorAll('[data-grade]')) {
  btn.onclick = () => gradeCurrent(btn.dataset.grade);
}
byId('anotherRound').onclick = beginRound;
byId('reviewClose').onclick = byId('backToStudy').onclick = () => reviewDialog.close();
reviewDialog.addEventListener('close', () => {
  stopAllSpeech();
  round = null;
  const w = state.groupWords[state.currentIndex];
  if (['due','unmastered','wrong'].includes(state.tier)) applyFilters(w?.word);
  else {
    if (w) renderMasterButton(w);
    renderSidebar();
  }
  reviewEntry.blur();
});

// A picture-only rehearsal, deliberately independent of the spaced-review grades.
function startPictureRecall() {
  const words = state.filtered.map(w => w.word);
  if (state.tier !== 'pictures' || !words.length) return;
  clearAutoNextTimer();
  stopAllSpeech();
  closeLookupPopover();
  closeMobileDrawer();
  for (let i = words.length - 1; i > 0; --i) {
    const j = Math.floor(Math.random() * (i + 1));
    [words[i], words[j]] = [words[j], words[i]];
  }
  // Don't start by testing the word still visible on the card.
  if (words.length > 1 && words[0] === state.groupWords[state.currentIndex].word) words.push(words.shift());
  let pos = 0;
  const input = byId('pictureSpelling');
  const submit = byId('pictureContinue');
  const answer = byId('pictureAnswer');
  const retry = byId('pictureRetry');
  function promptPicture() {
    stopAllSpeech();
    byId('reviewTitle').textContent = '看图回想 · ' + (pos + 1) + ' / ' + words.length;
    setPhoto(byId('recallPic'), words[pos]);
    input.value = '';
    submit.textContent = '看答案';
    byId('pictureQuestion').hidden = false;
    answer.hidden = retry.hidden = true;
    byId('reviewBody').scrollTop = 0;
    const focusTarget = matchMedia('(pointer: fine)').matches ? input : submit;
    focusTarget.focus({preventScroll:true});
  }
  input.oninput = () => { submit.textContent = input.value.trim() ? '核对拼写' : '看答案'; };
  byId('pictureAudio').onclick = () => speakText(words[pos], '2');
  retry.onclick = promptPicture;
  byId('recallForm').onsubmit = e => {
    e.preventDefault();
    if (!answer.hidden) {
      if (++pos === words.length) return reviewDialog.close();
      return promptPicture();
    }
    const word = words[pos];
    const pair = clueFor(word);
    const attempt = input.value.trim().toLowerCase();
    byId('pictureQuestion').hidden = true;
    byId('pictureWord').textContent = word;
    const feedback = byId('pictureFeedback');
    feedback.hidden = !attempt;
    feedback.classList.toggle('correct', attempt === word);
    feedback.textContent = attempt === word ? '拼对了' : '你写的是 ' + attempt;
    byId('pictureMeaning').textContent = pair[0];
    renderCues(byId('pictureCues'), pair);
    if (attempt && attempt !== word) {
      if (attempt.startsWith(word)) {
        feedback.textContent += '，末尾多写了 ' + attempt.slice(word.length);
      } else {
        // Name the visual cue for the first mismatch, without asking the learner to know a second word.
        let start = 0;
        for (const [letters, cue] of pair[2].parts) {
          if (!attempt.startsWith(letters, start)) {
            feedback.textContent += '，再看「' + cue + '」对应的 ' + letters;
            break;
          }
          start += letters.length;
        }
      }
    }
    byId('pictureStory').textContent = pair[1];
    answer.hidden = retry.hidden = false;
    submit.textContent = pos + 1 === words.length ? '完成练习' : '下一张';
    submit.focus({preventScroll:true});
    speakText(word, '2');
  };
  renderPanel('pictureRecall');
  reviewDialog.showModal();
  promptPicture();
}
byId('pictureAudio').innerHTML = ico('volume','ico-lg');
byId('pictureRecallEntry').onclick = startPictureRecall;
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshReviewCount();
});
setInterval(refreshReviewCount, 60000);
byId('reviewAudio').innerHTML = ico('volume','ico-lg');

// Keep review reachable on mobile without adding another navigation page.
const compactHeader = matchMedia('(max-width:620px)');
function layoutToolbar() {
  const compact = compactHeader.matches;
  const anchor = byId(compact ? 'themeToggleBtnMobile' : 'progressModalBtn');
  anchor.before(reviewEntry);
  byId('mobileMore').setAttribute('aria-expanded', 'false');
}
compactHeader.addEventListener('change', layoutToolbar);
layoutToolbar();
byId('mobileMore').onclick = e => {
  const btn = e.currentTarget;
  btn.setAttribute('aria-expanded', String(btn.getAttribute('aria-expanded') !== 'true'));
};
