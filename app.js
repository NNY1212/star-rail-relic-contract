(() => {
  const D = RelicData, M = RelicModel;
  const storageKey = 'relic-contract-prototype-v1';
  const guideKey = 'relic-contract-interactive-guide-v2';
  const demo = new URLSearchParams(location.search).has('demo');
  let s = M.initial();
  if (!demo) {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (saved?.version === 1) s = saved;
    } catch (_) { /* An invalid local save starts with the sample account. */ }
  }
  let page = 'dungeon', listDifficulty = M.difficulty(s.world), stack = [], labOpen = false;
  let serverMode = 'success', toastTimer, busy = false, tip = 0, listScroll = 0, dungeonScroll = 0;
  let guideStep = -1, guideSession = null, firstGuideVisit = true;
  let renderedGuideStep = -1, renderedGuideTarget = null;
  let guideFrame = 0, guideGeometry = '';
  const modalKeys = new WeakMap();
  let nextModalKey = 0;
  if (!demo) {
    try { if (localStorage.getItem(guideKey) === 'seen') firstGuideVisit = false; }
    catch (_) { /* The guide remains usable without local storage. */ }
  }
  const byId = id => document.getElementById(id);
  const current = () => stack.at(-1);
  const icon = (file, classes = '') => '<img class="' + classes + '" src="assets/' + file + '" alt="">';
  const contractIcon = () => icon('contract.png', 'contract-icon');
  const asset = set => icon(set.icon, 'set-art');
  const button = (label, action, classes = '', disabled = false, attrs = '') =>
    '<button type="button" class="' + classes + '" data-action="' + action + '"' + (disabled ? ' disabled' : '') + ' ' + attrs + '>' + label + '</button>';
  const xbutton = () => button('×', 'close-modal', 'icon-button close', false, 'aria-label="닫기"');
  const costIcon = type => type === 'contract' ? contractIcon() : type === 'stamina'
    ? icon('stamina.webp', 'resource-image stamina')
    : type === 'reserve' ? icon('reserve-stamina.webp', 'resource-image reserve')
    : '<span class="resource-icon ' + type + '">' + ({ credits: '◉', xp: '✧', dust: '✦' }[type] || '') + '</span>';
  const setIcon = (set, action = 'set-info') => button(asset(set), action, 'set-icon', false, 'data-set="' + set.id + '" aria-label="' + set.name + ' 세트 효과" style="--set-color:' + set.color + '"');
  const stars = n => '<span class="stars rarity-' + n + '">' + '★'.repeat(n) + '</span>';
  const fmt = n => Number(n).toLocaleString('ko-KR');

  // Keep mounted controls and images in place when their markup is unchanged.
  // Replace only nodes whose type or explicit identity has changed.
  function sameNode(current, next) {
    if (current.nodeType !== next.nodeType) return false;
    if (current.nodeType !== Node.ELEMENT_NODE) return true;
    return current.tagName === next.tagName &&
      current.getAttribute('data-render-key') === next.getAttribute('data-render-key');
  }
  function patchNode(current, next) {
    if (current.nodeType !== Node.ELEMENT_NODE) {
      if (current.nodeValue !== next.nodeValue) current.nodeValue = next.nodeValue;
      return;
    }
    for (const attr of Array.from(current.attributes)) {
      if (!next.hasAttribute(attr.name)) current.removeAttribute(attr.name);
    }
    for (const attr of next.attributes) {
      if (current.getAttribute(attr.name) !== attr.value) current.setAttribute(attr.name, attr.value);
    }
    patchChildren(current, next);
    if (current instanceof HTMLInputElement) {
      if (current.value !== next.value) current.value = next.value;
      if (current.checked !== next.checked) current.checked = next.checked;
    }
    if (current instanceof HTMLSelectElement && current.value !== next.value) current.value = next.value;
  }
  function patchChildren(parent, nextParent) {
    const wanted = Array.from(nextParent.childNodes);
    for (let i = 0; i < wanted.length; i++) {
      const current = parent.childNodes[i], next = wanted[i];
      if (!current) parent.appendChild(next.cloneNode(true));
      else if (!sameNode(current, next)) current.replaceWith(next.cloneNode(true));
      else patchNode(current, next);
    }
    while (parent.childNodes.length > wanted.length) parent.lastChild.remove();
  }
  function patchMarkup(container, markup) {
    const template = document.createElement('template');
    template.innerHTML = markup;
    patchChildren(container, template.content);
  }
  function modalKey(modal) {
    if (!modalKeys.has(modal)) modalKeys.set(modal, ++nextModalKey);
    return 'modal-' + modalKeys.get(modal);
  }

  const guideSteps = [
    { title:'주간 콘텐츠 열기', text:'주간 콘텐츠 탭을 눌러 계약서를 받을 수 있는 점수 보상을 확인해 보세요. 실습용 계정에서 진행합니다.', selector:'.guide-tabs [data-action="weekly"]', action:'weekly' },
    { title:'계약서 받기', text:'계약서 받기 버튼을 누르세요. 계약서를 처음 받으면 지정 유물 탐사 계약이 개방됩니다.', selector:'[data-action="claim"]', action:'claim' },
    { title:'생존 인덱스로 이동', text:'생존 인덱스 탭을 눌러 침식된 터널 화면으로 이동하세요.', selector:'.guide-tabs [data-action="dungeon"]', action:'dungeon' },
    { title:'지정 유물 탐사 계약 진입', text:'던전 목록 상단에 새로 생긴 배너에서 추출하기를 누르세요.', selector:'[data-action="open-list"]', action:'open-list' },
    { title:'유물 세트 선택', text:'원하는 세트의 추출 버튼을 선택합니다. 실습에서는 강조 표시된 세트를 선택해 보세요.', selector:'.extract-button:not(:disabled)', action:'extract-open' },
    { title:'추출 횟수 설정', text:'최대를 눌러 보유한 계약서를 한 번에 사용하는 횟수를 확인해 보세요.', selector:'.top-overlay [data-action="maximum"]', action:'maximum' },
    { title:'비용 확인 후 추출', text:'개척력과 계약서 소모량을 확인하고 확인 버튼을 누르세요. 기본 개척력이 부족하면 예비 개척력이 사용됩니다.', selector:'.top-overlay [data-action="confirm"]', action:'confirm' },
    { title:'획득 유물 상세 확인', text:'획득한 유물 아이콘을 누르면 부위와 옵션을 확인할 수 있습니다.', selector:'.top-overlay .result-grid button.item-card:not(:disabled)', action:'item-info' },
    { title:'유물 상세 닫기', text:'상세 정보 확인을 마치면 닫기를 눌러 획득 결과로 돌아갑니다.', selector:'.top-overlay .modal-footer [data-action="close-modal"]', action:'close-modal' },
    { title:'획득 결과 종료', text:'자동 분해 및 우편 지급 안내를 확인한 뒤 닫기를 눌러 세트 목록으로 돌아가세요.', selector:'.top-overlay .result-footer [data-action="close-modal"]', action:'close-modal' },
    { title:'테스트 도구 열기', text:'상단의 테스트 도구를 누르면 개척력, 가방 공간, 계약서와 서버 응답 등 다양한 상태를 바꿔 볼 수 있습니다.', selector:'.topbar [data-action="lab-toggle"]', action:'lab-toggle' },
    { title:'이용 가이드 완료', text:'테스트 도구에서 원하는 상황을 직접 재현해 보세요. 실습에서 받은 유물과 사용한 자원은 실습용 계정에만 반영되며, 완료하면 원래 계정으로 돌아갑니다.', selector:'.lab-panel', action:null }
  ];

  function guideTarget() {
    if (!guideSession || guideStep < 0 || busy) return null;
    return document.querySelector(guideSteps[guideStep].selector);
  }
  function positionGuide() {
    const target = guideTarget();
    const coach = document.querySelector('.guide-coach');
    if (!target || !coach) return;
    const box = coach.querySelector('.coach-card');
    const spotlight = coach.querySelector('.coach-spotlight');
    const rect = target.getBoundingClientRect(), width = window.innerWidth, height = window.innerHeight;
    const geometry = [guideStep,rect.left,rect.top,rect.right,rect.bottom,width,height,box.offsetWidth,box.offsetHeight].join('|');
    if (geometry === guideGeometry) return;
    guideGeometry = geometry;
    const pad = 6, x = Math.max(0, rect.left - pad), y = Math.max(0, rect.top - pad);
    const right = Math.min(width, rect.right + pad), bottom = Math.min(height, rect.bottom + pad);
    const regions = [[0,0,width,y], [0,bottom,width,height-bottom], [0,y,x,bottom-y], [right,y,width-right,bottom-y]];
    coach.querySelectorAll('.coach-mask').forEach((mask, index) => {
      const [left, top, w, h] = regions[index];
      Object.assign(mask.style, {left:left+'px', top:top+'px', width:w+'px', height:h+'px'});
    });
    Object.assign(spotlight.style, {left:x+'px', top:y+'px', width:(right-x)+'px', height:(bottom-y)+'px'});
    const boxWidth = box.offsetWidth, boxHeight = box.offsetHeight, gap = 15;
    const clamp = (n,min,max) => Math.min(Math.max(n,min),Math.max(min,max));
    let left = clamp((x+right)/2-boxWidth/2, 10, width-boxWidth-10), top;
    if (bottom+gap+boxHeight <= height-10) top = bottom+gap;
    else if (y-gap-boxHeight >= 10) top = y-gap-boxHeight;
    else if (x-gap-boxWidth >= 10) {
      left=x-gap-boxWidth; top=clamp((y+bottom)/2-boxHeight/2,10,height-boxHeight-10);
    } else if (right+gap+boxWidth <= width-10) {
      left=right+gap; top=clamp((y+bottom)/2-boxHeight/2,10,height-boxHeight-10);
    } else top = y >= height/2 ? 10 : Math.max(10,height-boxHeight-10);
    Object.assign(box.style,{left:left+'px',top:top+'px'});
  }
  function followGuidePosition() {
    if (!guideSession) { guideFrame = 0; return; }
    positionGuide();
    guideFrame = requestAnimationFrame(followGuidePosition);
  }
  function renderGuide() {
    const host = byId('onboarding');
    if (!guideSession || guideStep < 0 || busy) {
      if (host.firstChild) host.replaceChildren();
      renderedGuideStep = -1;
      renderedGuideTarget = null;
      guideGeometry = '';
      return;
    }
    const step = guideSteps[guideStep], target = guideTarget();
    if (!target) {
      if (!host.querySelector('.coach-fallback')) {
        host.innerHTML = '<div class="guide-coach coach-fallback"><div class="coach-full-mask"></div><section class="coach-card" role="dialog" aria-modal="true"><h3>이용 안내</h3><p>현재 단계의 조작 대상을 찾을 수 없습니다.</p><div class="coach-actions">' +
          button('건너뛰기','guide-skip','guide-skip-button') + button('다시 시작','guide-restart','primary') + '</div></section></div>';
      }
      renderedGuideStep = -1;
      renderedGuideTarget = null;
      guideGeometry = '';
      return;
    }
    if (!host.querySelector('.guide-coach:not(.coach-fallback)')) {
      host.innerHTML = '<div class="guide-coach">' + '<div class="coach-mask"></div>'.repeat(4) + '<div class="coach-spotlight"></div>' +
        '<section class="coach-card" role="dialog" aria-label="프로토타입 이용 가이드"></section></div>';
      renderedGuideStep = -1;
      guideGeometry = '';
    }
    if (renderedGuideStep === guideStep && renderedGuideTarget === target) {
      positionGuide();
      return;
    }
    if (renderedGuideTarget !== target) target.scrollIntoView({block:'nearest',inline:'nearest'});
    patchMarkup(host.querySelector('.coach-card'),
      '<div class="coach-header"><span>이용 가이드 ' + (guideStep + 1) + ' / ' + guideSteps.length + '</span>' + button('건너뛰기','guide-skip','guide-skip-button') +
      '</div><h3>' + step.title + '</h3><p>' + step.text + '</p>' +
      (step.action ? '<div class="coach-hint">강조된 버튼을 눌러 진행하세요.</div>' : '<div class="coach-actions">' + button('가이드 완료','guide-finish','primary') + '</div>'));
    renderedGuideStep = guideStep;
    renderedGuideTarget = target;
    guideGeometry = '';
    positionGuide();
    if (step.action && document.activeElement !== target) target.focus({preventScroll:true});
  }
  function resetGuide() {
    clearTimeout(toastTimer);
    byId('toast').classList.remove('show');
    s = M.initial('first');
    page = 'dungeon'; stack = []; labOpen = false; tip = 0;
    listDifficulty = M.difficulty(s.world); listScroll = 0; dungeonScroll = 0; serverMode = 'success';
    guideStep = 0; render(false);
  }
  function startGuide() {
    if (guideSession) return;
    guideSession = {state:s, page, stack, labOpen, tip, listDifficulty,
      listScroll:byId('set-scroll')?.scrollTop ?? listScroll,
      dungeonScroll:byId('dungeon-scroll')?.scrollTop ?? dungeonScroll, serverMode};
    resetGuide();
    if (!guideFrame) guideFrame = requestAnimationFrame(followGuidePosition);
  }
  function finishGuide() {
    if (!guideSession) return;
    const saved = guideSession;
    s=saved.state; page=saved.page; stack=saved.stack; labOpen=saved.labOpen; tip=saved.tip;
    listDifficulty=saved.listDifficulty; listScroll=saved.listScroll; dungeonScroll=saved.dungeonScroll; serverMode=saved.serverMode;
    guideStep=-1; guideSession=null;
    if (guideFrame) cancelAnimationFrame(guideFrame);
    guideFrame = 0;
    if (!demo) {
      try { localStorage.setItem(guideKey, 'seen'); } catch (_) { /* Session dismissal remains active. */ }
    }
    render(false); maybeTip();
  }

  function save() {
    if (!demo && !guideSession) {
      try { localStorage.setItem(storageKey, JSON.stringify(s)); }
      catch (_) { showToast('브라우저 저장 공간을 사용할 수 없습니다.'); }
    }
  }
  function update(next) {
    s = next;
    save();
    render();
  }
  function showToast(message) {
    if (guideSession) return;
    byId('toast').textContent = message;
    byId('toast').classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => byId('toast').classList.remove('show'), 3400);
  }
  function openModal(modal) {
    stack.push(modal);
    render();
  }
  function closeModal() {
    if (busy) return;
    stack.pop();
    render();
    maybeTip();
  }
  function go(next) {
    if (busy) return;
    stack = [];
    tip = 0;
    page = next;
    if (next === 'sets') {
      listDifficulty = M.difficulty(s.world);
      listScroll = 0;
    }
    render();
    maybeTip();
  }
  function maybeTip() {
    if (!s.unlocked || stack.length || tip || busy || guideStep >= 0) return;
    if (page === 'dungeon' && !s.tips[1]) tip = 2;
    else if (page === 'weekly' && !s.tips[0] && !s.tips[1]) tip = 1;
    if (tip) renderOverlay();
  }
  function topBar() {
    return '<header class="topbar"><div class="brand"><div class="brand-symbol">✧</div><div><div class="brand-sub">콘텐츠 안내</div><div class="brand-label">' + (page === 'weekly' ? '주간 콘텐츠' : '생존 인덱스') + '</div></div></div>' +
      '<div class="resources">' +
      '<div class="resource reserve-status" aria-label="예비 개척력 ' + fmt(s.reserve) + '" title="예비 개척력">' + costIcon('reserve') + '<span>' + fmt(s.reserve) + '</span></div>' +
      button(costIcon('stamina') + '<span>' + fmt(s.stamina) + ' <small>/ 300</small></span>', 'replenish-top', 'resource', false, 'aria-label="스태미나 보충"') +
      button(contractIcon() + '<span>' + s.contracts + ' <small>/ ' + s.config.MaxHold + '</small></span>', 'contract-info', 'resource contract-status') +
      '</div><div class="top-actions">' + button('가방 <b>' + M.freeSlots(s) + '</b>', 'inventory', 'quiet') + button('우편함' + (s.mail.length ? '<i class="red-dot"></i>' : ''), 'mail', 'quiet') +
      button('ⓘ 가이드', 'guide-open', 'guide-open-button', false, 'aria-label="이용 가이드 다시 보기"') +
      button('⚙ <span>테스트 도구</span>', 'lab-toggle', 'lab-button', false, 'aria-label="테스트 도구"') + '</div></header>';
  }

  function guideTabs() {
    return '<nav class="main-tabs guide-tabs" aria-label="콘텐츠 목록">' +
      button('<span class="guide-glyph">◈</span><span>주간 콘텐츠</span>', 'weekly', page === 'weekly' ? 'selected' : '') +
      button('<span class="guide-glyph">◉</span><span>생존 인덱스</span>', 'dungeon', page !== 'weekly' ? 'selected' : '') +
      '<div class="guide-tab-decoration" aria-hidden="true"><span>◇</span></div></nav>';
  }
  function sidebar() {
    if (page === 'weekly') {
      return '<aside class="sidebar"><button type="button" data-action="weekly" class="side-link active"><span>시뮬레이션 우주<small>주간 콘텐츠</small></span></button></aside>';
    }
    const categories = [
      ['모조 꽃받침(금)', '경험치 재료/신용 포인트'],
      ['모조 꽃받침(적)', '행적 재료'],
      ['정체된 허영', '캐릭터 승급 재료'],
      ['침식된 터널', '유물'],
      ['전쟁의 여운', '행적 고급 재료/광추']
    ];
    return '<aside class="sidebar">' + categories.map(([name, description]) =>
      name === '침식된 터널'
        ? '<button type="button" data-action="dungeon" class="side-link active"><span>' + name + '<small>' + description + '</small></span></button>'
        : '<div class="side-link reference-category" aria-disabled="true"><span>' + name + '<small>' + description + '</small></span></div>'
    ).join('') + '</aside>';
  }
  function guideFoot() {
    return '<div class="guide-foot"><span class="guide-level"><span>◇</span> 균형 레벨 ' + s.world + '</span><span class="guide-contract">' + contractIcon() + ' 보유한 계약서 ' + s.contracts + '</span></div>';
  }
  function dungeonView() {
    const list = M.sortedDungeons().map(d => {
      const [a, b] = d.sets.map(M.setById);
      return '<article class="dungeon-row"><div class="dungeon-thumb relic-pair">' + setIcon(a) + setIcon(b) + '</div><div class="dungeon-description"><h3>' + d.name + '</h3><p><span class="location-mark">◉</span> ' + (d.location || '침식된 터널') + '</p></div>' +
        button('♙', 'recommend', 'dungeon-recommend', false, 'data-dungeon="' + d.id + '" aria-label="' + d.name + ' 추천 캐릭터"') +
        '<div class="dungeon-entry"><span class="dungeon-cost">' + costIcon('stamina') + d.cost + '</span>' +
        button('진입', 'normal', 'outline pill', false, 'data-dungeon="' + d.id + '"') + '</div></article>';
    }).join('');
    return '<div class="workspace guide-window">' + guideTabs() + sidebar() + '<main class="dungeon-view"><div class="screen-heading"><h1>침식된 터널</h1><div class="guide-heading-actions"><span>난이도 ' + D.roman[M.difficulty(s.world)] + '</span>' + button('⚙ 결산 설정', 'settings', 'text-button') + '</div></div>' +
      (s.unlocked ? '<section class="contract-banner"><div class="banner-visual"></div><div class="banner-emblem">' + icon('contract.png') + '</div><div class="banner-copy"><h2>지정 유물 탐사 계약</h2><p>보유한 계약서 ' + contractIcon() + '<strong>' + s.contracts + '</strong></p></div>' +
        button('추출하기', 'open-list', 'primary banner-button') + '</section>' : '') +
      (s.event ? '<div class="event-strip">유물 2배 이벤트 · 적용 잔여 ' + s.doubleRemaining + '회</div>' : '') +
      '<div id="dungeon-scroll" class="scroll-region dungeon-scroll">' + list + '</div></main>' + guideFoot() + '</div>';
  }
  function weeklyView() {
    const w = s.weekly, score = Math.min(w.score, D.weeklyReward.score);
    return '<div class="workspace guide-window">' + guideTabs() + sidebar() + '<main class="weekly-view"><div class="screen-heading"><h1>시뮬레이션 우주</h1><span>주간 보상</span></div><section class="weekly-hero"><div class="orbit-art"><span>✧</span></div><div class="weekly-copy"><h2>주기 점수</h2><div class="big-number">' + fmt(w.score) + '<span> / ' + fmt(D.weeklyReward.score) + '</span></div><div class="score-track"><div style="width:' + (score / D.weeklyReward.score * 100) + '%"></div></div><p>보상 구간을 달성하면 계약서를 획득할 수 있습니다.</p>' +
      button('참여하기', 'weekly-play', 'primary', w.score >= D.weeklyReward.score) + '</div></section>' +
      '<section class="weekly-rewards"><div class="list-heading"><h2>점수 보상</h2><span>보유한 계약서 ' + contractIcon() + ' <b>' + s.contracts + ' / ' + s.config.MaxHold + '</b></span></div>' +
      '<div class="reward-tiers"><div class="tier"><span>3,000점</span><div class="tier-icon">' + costIcon('credits') + '<strong>10,000</strong></div><span class="muted">' + (w.other ? '수령 완료' : w.score < 3000 ? '점수 부족' : '수령 가능') + '</span></div>' +
      '<div class="tier contract-tier"><span>9,000점</span><div class="tier-icon">' + icon('contract.png') + '<strong>×' + D.weeklyReward.quantity + '</strong></div>' +
      button(w.contract ? '수령 완료 ✓' : '계약서 받기', 'claim', 'primary small', w.contract || w.score < D.weeklyReward.score) + '</div></div><div class="weekly-footer">' +
      button('일괄 수령', 'claim-all', 'primary', w.contract && w.other) + '</div></section></main>' + guideFoot() + '</div>';
  }
  function listView() {
    const groups = M.sortedDungeons().map(d => {
      const items = [...d.sets].sort((a, b) => a - b).map(id => {
        const set = M.setById(id);
        return '<div class="set-row">' + setIcon(set) + '<div class="set-name">' + set.name + '</div>' +
          button('추출', 'extract-open', 'outline pill extract-button', s.contracts === 0, 'data-set="' + id + '" data-dungeon="' + d.id + '"') + '</div>';
      }).join('');
      return '<section class="dungeon-group"><div class="group-title"><span class="group-mark">◇</span><h2>' + d.name + '</h2><span class="group-line"></span></div>' +
        '<div class="group-set-body"><div class="set-pair">' + items +
        button('<span class="person-icon">♙</span><small>추천</small>', 'recommend', 'recommend', false, 'data-dungeon="' + d.id + '" aria-label="' + d.name + ' 추천 캐릭터"') +
        '</div></div></section>';
    }).join('');
    return '<main class="set-view"><div class="set-panel"><div class="set-header"><div class="set-header-main"><div class="header-title"><span class="title-gem">✧</span><h1>지정 유물 탐사 계약</h1></div>' +
      button('×', 'dungeon', 'icon-button close', false, 'aria-label="세트 목록 닫기"') + '</div><div class="set-header-sub"><p>계약서를 사용해 난이도 <strong>' + D.roman[listDifficulty] + '</strong>의 유물을 빠르게 추출합니다.</p>' +
      '<div class="set-header-tools"><span>보유한 계약서 ' + contractIcon() + '<strong>' + s.contracts + '</strong></span>' + button('⚙', 'settings', 'icon-button', false, 'aria-label="결산 설정"') + '</div></div></div>' +
      '<div id="set-scroll" class="scroll-region set-scroll">' + groups + '</div></div></main>';
  }

  function confirmContent(m) {
    const dungeon = M.dungeonById(m.dungeonId), set = M.setById(m.setId), normal = m.normal;
    const maximum = normal ? 1 : M.limit(s);
    if (maximum > 0) m.count = M.integer(m.count, 1, maximum);
    const cost = M.costs(s, dungeon.id, m.count);
    const label = normal ? '침식된 터널' : '지정 유물 탐사 계약';
    return '<div class="modal-title"><h2>' + label + '</h2>' + xbutton() + '</div><div class="confirm-content"><p class="confirm-message">' + dungeon.name + (normal ? '' : ' · ' + set.name) + ' · 난이도 ' + D.roman[m.difficulty] + '의 유물을 빠르게 ' + (normal ? '획득' : '추출') + '하시겠습니까?</p>' +
      '<div class="confirm-art">' + (normal ? dungeon.sets.map(id => setIcon(M.setById(id))).join('') : setIcon(set)) + '</div>' +
      '<div class="count-text">추출 횟수 <strong>' + m.count + '</strong></div><div class="count-control">' +
      button('−', 'minus', 'step', busy || m.count <= 1 || normal) + '<span>1</span><input id="count" type="range" min="1" max="' + Math.max(1, maximum) + '" value="' + m.count + '" aria-label="추출 횟수" ' + (maximum <= 1 || busy ? 'disabled' : '') + '><span>' + Math.max(1, maximum) + '</span>' +
      button('+', 'plus', 'step', busy || m.count >= maximum) + button('최대', 'maximum', 'outline compact', busy || m.count >= maximum) +
      '</div></div><div class="modal-footer confirm-footer"><div class="costs"><span>소모</span><div class="' + (cost.sufficient ? '' : 'insufficient') + '">' + costIcon('stamina') + cost.stamina + '</div>' +
      (cost.reserve > 0 ? '<div class="' + (cost.sufficient ? '' : 'insufficient') + '">' + costIcon('reserve') + cost.reserve + '</div>' : '') +
      (normal ? '' : '<div class="' + (maximum === 0 ? 'insufficient' : '') + '">' + contractIcon() + cost.contracts + '</div>') + '</div>' +
      '<div class="action-row">' + button('취소', 'close-modal', 'outline wide', busy) + button(busy ? '처리 중…' : '확인', 'confirm', 'primary wide', busy || maximum < 1) + '</div></div>';
  }
  function settingsContent(m) {
    return '<div class="modal-title"><h2>유물 결산 설정</h2>' + xbutton() + '</div><div class="modal-body"><p class="section-label">자동 분해할 유물 등급</p><div class="setting-options">' +
      [0, 2, 3, 4].map(n => '<label class="radio-option' + (m.auto === n ? ' checked' : '') + '"><input type="radio" name="auto" value="' + n + '" ' + (m.auto === n ? 'checked' : '') + '><span>' + (n ? n + '★ 이하' : '분해 안 함') + '</span></label>').join('') +
      '</div><p class="muted">선택한 등급 이하의 유물은 획득 시 자동 분해됩니다. 결산 설정은 일반 파밍에도 적용됩니다.</p></div><div class="modal-footer action-row">' +
      button('기본 설정으로 복원', 'default-setting', 'outline wide') + button('확인', 'save-setting', 'primary wide') + '</div>';
  }
  function recommendContent(m) {
    const dungeon = M.dungeonById(m.dungeonId);
    const ids = [...dungeon.sets].sort((a, b) => a - b);
    const set = M.setById(m.selectedSetId || ids[0]);
    const tabs = ids.map(id => {
      const option = M.setById(id), selected = option.id === set.id;
      return button(asset(option), 'recommend-select', 'recommend-tab' + (selected ? ' selected' : ''), false,
        'data-set="' + id + '" aria-pressed="' + selected + '" aria-label="' + option.name + '"');
    }).join('');
    const cards = set.characters.map(id => {
      const character = D.recommendedCharacters[id];
      return '<div class="character-card' + (character.owned ? '' : ' unowned') + '">' +
        '<div class="character-avatar" style="--character-color:' + character.color + '">' +
        icon(character.portrait, 'character-portrait') + (character.owned ? '' : '<span class="ownership-status">미보유</span>') +
        '</div><div class="character-name">' + character.name + '</div></div>';
    }).join('');
    return '<div class="modal-title"><h2>해당 세트에 적합한 추천 캐릭터</h2>' + xbutton() +
      '</div><div class="modal-body recommend-body"><div class="recommend-tabs" aria-label="유물 세트 선택">' + tabs +
      '</div><section class="recommend-group"><div class="recommend-heading"><h3>' + set.name +
      '</h3><span></span></div><div class="character-row">' + cards + '</div></section></div>' +
      '<div class="recommend-footer">추천 캐릭터 및 보유 상태는 시연용 데이터입니다.</div>';
  }
  function setInfoContent(m) {
    const set = M.setById(m.setId);
    return '<div class="modal-title"><h2>세트 효과</h2>' + xbutton() + '</div><div class="modal-body set-detail"><div class="detail-head">' + asset(set) + '<h3>' + set.name + '</h3></div><div class="detail-effect"><b>2세트</b><p>' + set.effect + '</p><span class="muted">세트 효과 시연 데이터</span></div></div>';
  }
  function itemCard(item) {
    const set = M.setById(item.setId), dismantled = item.delivery === 'dismantled';
    return '<button class="item-card grade-' + item.rarity + (dismantled ? ' dismantled' : '') + '" data-action="item-info" data-id="' + item.id + '" ' + (dismantled ? 'disabled' : '') + '><div class="item-art" style="--set-color:' + set.color + '">' + asset(set) +
      '<span class="item-part">' + item.part + '</span>' + (item.delivery === 'mail' ? '<span class="delivery-mark" title="우편 지급">✉</span>' : '') + (item.locked ? '<span class="lock-mark">◆</span>' : '') + '</div>' + stars(item.rarity) + '<span class="item-name">' + item.part + '</span></button>';
  }
  function materialCard(type, count, name) {
    return '<div class="item-card material"><div class="item-art">' + costIcon(type) + '<span class="item-part">×' + fmt(count) + '</span></div><span class="item-name">' + name + '</span></div>';
  }
  function resultContent(m) {
    const r = m.result;
    return '<div class="modal-title result-title"><h2>획득 아이템</h2></div><div class="result-body"><div id="result-scroll" class="result-grid scroll-region">' +
      r.rewards.map(itemCard).join('') + materialCard('xp', r.xp, '유물 경험치 재료') + materialCard('credits', r.credits, '신용 포인트') + '</div></div>' +
      '<div class="modal-footer result-footer">' + (r.dust ? '<p>낮은 등급의 유물이 재화 ×' + r.dust + '(으)로 자동 전환되었습니다.</p>' : '') +
      (r.mail ? '<p>유물 ' + r.mail + '개는 가방 공간이 부족해 우편함으로 보냈습니다.</p>' : '') +
      button('닫기', 'close-modal', 'primary wide') + '</div>';
  }
  function findItem(id) {
    return [...s.inventory, ...s.mail, ...(s.lastResult?.rewards || [])].find(i => i.id === id);
  }
  function itemInfoContent(m) {
    const item = findItem(m.id), set = M.setById(item.setId);
    return '<div class="modal-title"><h2>유물 상세</h2>' + xbutton() + '</div><div class="modal-body item-detail"><div class="detail-head">' + asset(set) + '<div><h3>' + set.name + '</h3>' + stars(item.rarity) + '<p>' + item.part + ' · +0</p></div></div><div class="detail-effect"><span>주요 옵션</span><h3>' + item.main + ' <b>' + item.mainValue + '</b></h3></div><div class="substats">' +
      item.subs.map(sub => '<div><span>' + sub.name + '</span><b>' + sub.value + '</b></div>').join('') + '</div></div><div class="modal-footer action-row">' +
      button(item.locked ? '◆ 잠금 해제' : '◇ 잠금', 'lock-item', 'outline wide', false, 'data-id="' + item.id + '"') + button('닫기', 'close-modal', 'primary wide') + '</div>';
  }
  function inventoryContent(mail) {
    const items = mail ? s.mail : s.inventory;
    return '<div class="modal-title"><h2>' + (mail ? '우편함' : '유물 가방') + '</h2>' + xbutton() + '</div><div class="modal-body inventory-body"><div class="inventory-summary">' +
      (mail ? '보낸 유물 ' + items.length + '개' : '가방 ' + (s.capacity - M.freeSlots(s)) + ' / ' + s.capacity + ' · 빈 칸 ' + M.freeSlots(s)) +
      '</div><div class="inventory-grid">' + (items.length ? items.map(itemCard).join('') : '<p class="empty-message">' + (mail ? '수신된 유물이 없습니다.' : '이번 시연에서 획득한 유물이 없습니다.') + '</p>') +
      '</div></div><div class="modal-footer action-row">' + (mail ? button('유물 수령', 'collect-mail', 'primary wide', !items.length || !M.freeSlots(s)) : button('분해 화면', 'bag-dismantle', 'outline wide')) + button('닫기', 'close-modal', 'outline wide') + '</div>';
  }
  function contractInfoContent() {
    return '<div class="modal-title"><h2>계약서</h2>' + xbutton() + '</div><div class="modal-body"><div class="detail-head contract-detail">' + icon('contract.png') + '<div>' + stars(4) + '<h3>보유 수 ' + s.contracts + ' / ' + s.config.MaxHold + '</h3></div></div><p>스태미나와 함께 사용해, 원하는 세트의 장비를 전투 없이 추출합니다.</p><p class="muted">획득처 · 주간 콘텐츠 보상</p></div>';
  }
  function messageContent(m) {
    return '<div class="modal-title"><h2>' + m.title + '</h2>' + xbutton() + '</div><div class="modal-body message-body"><p>' + m.text + '</p></div><div class="modal-footer action-row">' + button('닫기', 'close-modal', 'outline wide') + (m.next ? button(m.nextLabel, m.next, 'primary wide') : '') + '</div>';
  }
  function replenishContent() {
    return '<div class="modal-title"><h2>스태미나 보충</h2>' + xbutton() + '</div><div class="modal-body"><div class="resource large">' + costIcon('stamina') + '<b>' + s.stamina + ' / 300</b></div><p>스태미나를 보충한 뒤 추출 확인 창으로 돌아갑니다.</p><p class="muted">보충 아이템과 비용은 시연용으로 간소화되어 있습니다.</p></div><div class="modal-footer action-row">' + button('취소', 'close-modal', 'outline wide') + button('60 보충', 'replenish', 'primary wide', s.stamina >= 300) + '</div>';
  }
  function dismantleContent() {
    return '<div class="modal-title"><h2>유물 분해</h2>' + xbutton() + '</div><div class="modal-body"><p>가방 빈 칸 <strong>' + M.freeSlots(s) + '</strong> / ' + s.capacity + '</p><p>선택한 시연용 장비를 분해해 가방 공간을 확보합니다.</p></div><div class="modal-footer action-row">' +
      button('돌아가기', 'close-modal', 'outline wide') + button('장비 5개 분해', 'dismantle', 'primary wide') + '</div>';
  }
  function renderOverlay() {
    const previous = byId('result-scroll')?.scrollTop || 0;
    const contents = {
      confirm: confirmContent, settings: settingsContent, recommend: recommendContent,
      setInfo: setInfoContent, result: resultContent, item: itemInfoContent,
      inventory: () => inventoryContent(false), mail: () => inventoryContent(true),
      contract: contractInfoContent, message: messageContent, replenish: replenishContent, dismantle: dismantleContent
    };
    patchMarkup(byId('overlays'), stack.map((m, index) => '<div data-render-key="' + modalKey(m) + '" class="overlay ' + (index === stack.length - 1 ? 'top-overlay' : 'under-overlay') + '" style="--depth:' + index + '"><section class="modal modal-' + m.type + '" role="dialog" aria-modal="' + (index === stack.length - 1) + '">' + contents[m.type](m) + '</section></div>').join('') +
      (tip && !stack.length ? '<div data-render-key="first-use-tip" class="tutorial-overlay" data-action="dismiss-tip"><div class="tutorial-box tip-' + tip + '"><span class="tutorial-tag">안내</span><p>' + (tip === 1 ? '새로운 아이템 ‘계약서’를 획득했습니다. 장비 던전 탭으로 이동해 보세요.' : '계약서로 원하는 세트의 장비를 바로 받을 수 있습니다.') + '</p><small>화면을 터치해 계속</small></div></div>' : '') +
      (busy ? '<div data-render-key="loading" class="loading-overlay"><div class="spinner"></div><span>추출 중…</span></div>' : ''));
    if (byId('result-scroll')) byId('result-scroll').scrollTop = previous;
  }
  const presetNames = {
    first: '최초 획득 전', ready: '기본 상태', empty: '계약서 0개',
    overflow: '5 → 8개 초과 수령', capped: '보유 한도 도달', bagfull: '가방 가득 + 스태미나 부족',
    mail: '가방 빈 칸 1개', shortage: '스태미나 부족', reserve: '예비분 사용',
    max: '계약서 8개 / 최대 6회', lower: '낮은 난이도 · 전량 분해', event: '유물 2배 이벤트'
  };
  function labField(label, name, value, min, max) {
    return '<label>' + label + '<input data-field="' + name + '" type="number" min="' + min + '" max="' + max + '" value="' + value + '"></label>';
  }
  function renderLab() {
    if (!labOpen) {
      if (byId('lab').firstChild) byId('lab').replaceChildren();
      return;
    }
    patchMarkup(byId('lab'), '<aside class="lab-panel"><div class="lab-heading"><div><h2>테스트 도구</h2><p>시연용 계정과 서버 응답 제어</p></div>' + button('×', 'lab-toggle', 'icon-button') + '</div><div class="lab-scroll"><h3>빠른 시나리오</h3><div class="preset-grid">' +
      Object.entries(presetNames).map(([key, name]) => button(name, 'preset', 'preset', false, 'data-preset="' + key + '"')).join('') +
      '</div><h3>상태 직접 설정</h3><div class="lab-fields">' + labField('계약서', 'contracts', s.contracts, 0, 999) + labField('균형 레벨', 'world', s.world, 1, 6) +
      labField('스태미나', 'stamina', s.stamina, 0, 300) + labField('예비분', 'reserve', s.reserve, 0, 9999) + labField('가방 최대 칸', 'capacity', s.capacity, 1, 9999) +
      labField('가방 빈 칸', 'free', M.freeSlots(s), 0, 9999) + labField('MaxHold', 'maxHold', s.config.MaxHold, 1, 999) + labField('MaxExtract', 'maxExtract', s.config.MaxExtract, 1, 99) +
      '</div><label class="check-row"><input type="checkbox" id="lab-event" ' + (s.event ? 'checked' : '') + '> 유물 2배 이벤트</label><label class="check-row"><input type="checkbox" id="lab-unlocked" ' + (s.unlocked ? 'checked' : '') + '> 기능 개방</label>' +
      button('상태 적용', 'apply-lab', 'primary full') + '<div class="action-row compact-row">' + button('다음 주', 'new-week', 'outline') + button('튜토리얼 초기화', 'reset-tips', 'outline') + '</div>' +
      '<h3>다음 추출 응답</h3><select id="server-mode">' + [['success','성공'],['reject','서버 확인 실패'],['disconnect-before','확정 전 연결 끊김'],['disconnect-after','확정 후 연결 끊김']].map(([v,n]) => '<option value="' + v + '" ' + (serverMode === v ? 'selected' : '') + '>' + n + '</option>').join('') + '</select>' +
      '<h3>판정 및 지급 기록</h3><div class="lab-summary">현재 난이도 ' + D.roman[M.difficulty(s.world)] + (page === 'sets' ? ' · 목록 고정 ' + D.roman[listDifficulty] : '') + '<br>가방 빈 칸 ' + M.freeSlots(s) + ' · 우편 ' + s.mail.length + ' · 분해 재화 ' + s.dust + '<br>2배 잔여 ' + s.doubleRemaining + '회 · 재화 ' + fmt(s.credits) + '</div>' +
      '<div class="logs">' + (s.log.length ? s.log.map(l => '<p><time>' + l.time + '</time> ' + l.text + '</p>').join('') : '<p>기록 없음</p>') + '</div><p class="lab-note">던전, 옵션·드롭 확률, 추천 역할 및 보충은 시연용 표본입니다. 초기화는 이 프로토타입의 계정만 변경합니다.</p></div></aside>');
  }
  function render(rememberScroll = true) {
    if (rememberScroll && byId('set-scroll')) listScroll = byId('set-scroll').scrollTop;
    if (rememberScroll && byId('dungeon-scroll')) dungeonScroll = byId('dungeon-scroll').scrollTop;
    patchMarkup(byId('app'), topBar() + (page === 'weekly' ? weeklyView() : page === 'sets' ? listView() : dungeonView()) +
      '<footer class="app-footer"><span>지정 유물 탐사 계약 · UI 프로토타입</span><span>' + (demo ? '독립 시연 모드' : '로컬 저장') + ' · ' + (s.event ? '2배 이벤트 진행 중' : '균형 레벨 ' + s.world) + '</span></footer>');
    if (byId('set-scroll')) byId('set-scroll').scrollTop = listScroll;
    if (byId('dungeon-scroll')) byId('dungeon-scroll').scrollTop = dungeonScroll;
    renderOverlay(); renderLab(); renderGuide();
  }
  function updateLab() {
    const n = M.clone(s), values = {};
    document.querySelectorAll('[data-field]').forEach(input => values[input.dataset.field] = M.integer(input.value, Number(input.min), Number(input.max)));
    n.contracts = values.contracts; n.world = values.world; n.stamina = values.stamina; n.reserve = values.reserve;
    n.capacity = Math.max(values.capacity, n.inventory.length);
    n.occupied = Math.max(0, n.capacity - Math.min(values.free, n.capacity) - n.inventory.length);
    n.config.MaxHold = values.maxHold; n.config.MaxExtract = values.maxExtract;
    n.event = byId('lab-event').checked; n.unlocked = byId('lab-unlocked').checked || n.contracts > 0;
    M.record(n, '테스트 상태 적용');
    update(n);
    showToast('테스트 상태가 적용되었습니다.');
  }
  function runExtraction() {
    const m = current();
    if (busy || !m || m.type !== 'confirm') return;
    const req = { id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random(), dungeonId: m.dungeonId, setId: m.setId, count: m.count, difficulty: m.difficulty };
    const check = M.requestCheck(s, req, !m.normal);
    if (check === 'bag') {
      openModal({ type:'message', title:'장비 가방이 가득 찼습니다', text:'유물 가방의 공간을 확보한 뒤 다시 시도해 주세요.', next:'open-dismantle', nextLabel:'분해' }); return;
    }
    if (check === 'stamina') { openModal({ type:'replenish' }); return; }
    busy = true; render();
    setTimeout(() => {
      const mode = check === 'ok' ? serverMode : 'reject';
      const output = M.extract(s, req, mode, Math.random, !m.normal);
      serverMode = 'success';
      s = output.state;
      if (output.status === 'success' || output.status === 'duplicate') {
        stack = [{type:'result', result:output.result}];
      } else {
        M.record(s, output.status === 'disconnect-after' ? '확정 뒤 연결 끊김 · 지급 유지' : '추출 요청 실패 · 차감 없음');
        stack = [{type:'message', title:'재접속 안내', text:output.status.startsWith('disconnect') ? '연결이 끊겼습니다. 다시 접속합니다.' : '추출에 실패했습니다. 다시 접속합니다.', next:'reconnect', nextLabel:'재접속'}];
      }
      busy = false; save(); render();
    }, 680);
  }

  const actions = {
    'guide-open': startGuide,
    'guide-restart': resetGuide,
    'guide-skip': finishGuide,
    'guide-finish': finishGuide,
    weekly: () => go('weekly'),
    dungeon: () => go('dungeon'),
    'open-list': () => go('sets'),
    'lab-toggle': () => { labOpen = !labOpen; renderLab(); },
    'contract-info': () => openModal({type:'contract'}),
    'weekly-play': () => {
      s.weekly.score = Math.min(9000, s.weekly.score + 3000); save(); render(); showToast('주기 점수 +3,000');
    },
    claim: () => { const result = M.claim(s); update(result.state); showToast(result.message); },
    'claim-all': () => { const result = M.claim(s, true); update(result.state); showToast(result.message); },
    'dismiss-tip': () => { s.tips[tip - 1] = true; tip = 0; save(); render(); },
    'close-modal': closeModal,
    'settings': () => openModal({type:'settings', auto:s.auto}),
    'default-setting': () => { current().auto = 3; renderOverlay(); },
    'save-setting': () => { s.auto = current().auto; M.record(s, '결산 설정: ' + (s.auto ? s.auto + '성 이하 분해' : '분해 안 함')); save(); closeModal(); },
    'set-info': e => openModal({type:'setInfo', setId:Number(e.dataset.set)}),
    recommend: e => openModal({type:'recommend', dungeonId:Number(e.dataset.dungeon)}),
    'recommend-select': e => {
      const m = current(), setId = Number(e.dataset.set);
      if (m.type === 'recommend' && M.dungeonById(m.dungeonId).sets.includes(setId)) {
        m.selectedSetId = setId;
        renderOverlay();
      }
    },
    'extract-open': e => { if (s.contracts) openModal({type:'confirm', setId:Number(e.dataset.set), dungeonId:Number(e.dataset.dungeon), count:1, difficulty:listDifficulty}); },
    normal: e => openModal({type:'confirm', normal:true, dungeonId:Number(e.dataset.dungeon), count:1, difficulty:M.difficulty(s.world)}),
    minus: () => { current().count--; renderOverlay(); },
    plus: () => { current().count++; renderOverlay(); },
    maximum: () => { current().count = M.limit(s); renderOverlay(); },
    confirm: runExtraction,
    'replenish-top': () => openModal({type:'replenish'}),
    replenish: () => { s.stamina = Math.min(300, s.stamina + 60); M.record(s, '스태미나 60 보충'); save(); closeModal(); },
    'open-dismantle': () => { stack.pop(); openModal({type:'dismantle'}); },
    'bag-dismantle': () => openModal({type:'dismantle'}),
    dismantle: () => { s = M.clearBag(s); save(); closeModal(); showToast('가방 공간을 확보했습니다.'); },
    reconnect: () => { stack = []; page = 'dungeon'; render(); showToast('재접속했습니다.'); },
    inventory: () => openModal({type:'inventory'}),
    mail: () => openModal({type:'mail'}),
    'collect-mail': () => { s = M.collectMail(s); save(); render(); },
    'item-info': e => { if (findItem(e.dataset.id)?.delivery !== 'dismantled') openModal({type:'item', id:e.dataset.id}); },
    'lock-item': e => { s = M.lock(s, e.dataset.id); for (const m of stack) if (m.type === 'result') m.result = s.lastResult; save(); renderOverlay(); },
    preset: e => {
      s = M.initial(e.dataset.preset); stack = []; tip = 0; serverMode = 'success';
      page = ['first','overflow','capped'].includes(e.dataset.preset) ? 'weekly' : 'dungeon';
      dungeonScroll = listScroll = 0;
      save(); render(); showToast(presetNames[e.dataset.preset] + ' 시나리오를 불러왔습니다.');
    },
    'apply-lab': updateLab,
    'new-week': () => { s = M.newWeek(s); save(); render(); showToast('다음 주 보상으로 전환했습니다.'); },
    'reset-tips': () => { s.tips = [false, false]; save(); render(); maybeTip(); }
  };
  document.addEventListener('click', e => {
    const target = e.target.closest('[data-action]');
    if (!target || target.disabled || busy) return;
    const action = target.dataset.action;
    if (guideSession) {
      if (['guide-skip','guide-finish','guide-restart'].includes(action)) {
        actions[action]();
        return;
      }
      const step = guideSteps[guideStep];
      if (action !== step.action || target !== guideTarget()) return;
      guideStep++;
      actions[action](target);
      renderGuide();
      return;
    }
    if (actions[action]) actions[action](target);
  });
  document.addEventListener('input', e => {
    if (e.target.id === 'count') {
      current().count = Number(e.target.value);
      const m = current(), cost = M.costs(s, m.dungeonId, m.count);
      // Keep the input node stable while dragging.
      const countText = document.querySelector('.top-overlay .count-text strong');
      if (countText) countText.textContent = m.count;
      const parent = e.target.closest('.modal');
      parent.querySelector('[data-action="minus"]').disabled = m.count === 1;
      parent.querySelector('[data-action="plus"]').disabled = m.count >= M.limit(s);
      parent.querySelector('[data-action="maximum"]').disabled = m.count >= M.limit(s);
      patchMarkup(parent.querySelector('.costs'), '<span>소모</span><div class="' + (cost.sufficient ? '' : 'insufficient') + '">' + costIcon('stamina') + cost.stamina + '</div>' + (cost.reserve ? '<div class="' + (cost.sufficient ? '' : 'insufficient') + '">' + costIcon('reserve') + cost.reserve + '</div>' : '') + '<div>' + contractIcon() + cost.contracts + '</div>');
    }
    if (e.target.name === 'auto') { current().auto = Number(e.target.value); renderOverlay(); }
    if (e.target.id === 'server-mode') serverMode = e.target.value;
  });
  document.addEventListener('keydown', e => {
    if (guideSession && e.key === 'Tab') {
      const target = guideTarget();
      const controls = Array.from(byId('onboarding').querySelectorAll('button:not(:disabled)'));
      const focusable = (guideSteps[guideStep].action && target ? [target,...controls] : controls);
      if (focusable.length) {
        const index = focusable.indexOf(document.activeElement);
        const next = index < 0 ? 0 : (index + (e.shiftKey ? -1 : 1) + focusable.length) % focusable.length;
        e.preventDefault(); focusable[next].focus({preventScroll:true});
      }
    }
    if (e.key === 'Escape') {
      if (guideSession && !busy) finishGuide();
      else if (tip) actions['dismiss-tip']();
      else if (stack.length) closeModal();
      else if (labOpen) actions['lab-toggle']();
      else if (page === 'sets') go('dungeon');
    }
  });
  window.addEventListener('resize', positionGuide);
  document.addEventListener('scroll', positionGuide, true);
  if (firstGuideVisit) startGuide();
  else { render(); maybeTip(); }
})();
