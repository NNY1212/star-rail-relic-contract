(function (global) {
  const D = global.RelicData;
  const clone = value => JSON.parse(JSON.stringify(value));
  const setById = id => D.sets.find(s => s.id === Number(id));
  const dungeonById = id => D.dungeons.find(d => d.id === Number(id) && d.public);
  const sortedDungeons = () => D.dungeons.filter(d => d.public).sort((a, b) => b.release - a.release);
  const integer = (value, min, max) => Math.min(max, Math.max(min, Math.floor(Number(value) || 0)));

  function initial(preset = 'ready') {
    const state = {
      version: 1, config: { ...D.config }, contracts: 3, unlocked: true, tips: [true, true],
      stamina: 240, reserve: 100, world: 6, capacity: 100, occupied: 60,
      inventory: [], mail: [], dismantle: 0, auto: 3, dust: 0, credits: 0, xp: 0,
      weekly: { number: 1, score: 9000, contract: true, other: true },
      event: false, doubleRemaining: 12, sequence: 0, requests: {}, lastResult: null, log: []
    };
    const settings = {
      first: { contracts: 0, unlocked: false, tips: [false, false], weekly: { number: 1, score: 9000, contract: false, other: false } },
      empty: { contracts: 0 },
      overflow: { contracts: 5, weekly: { number: 2, score: 9000, contract: false, other: false } },
      capped: { contracts: 6, weekly: { number: 2, score: 9000, contract: false, other: false } },
      bagfull: { contracts: 3, occupied: 100, stamina: 80, reserve: 20 },
      mail: { contracts: 3, occupied: 99, stamina: 160, reserve: 0, auto: 3 },
      shortage: { contracts: 3, stamina: 80, reserve: 20 },
      reserve: { contracts: 3, stamina: 80, reserve: 100 },
      max: { contracts: 8, stamina: 300, reserve: 0 },
      lower: { contracts: 3, world: 2, auto: 3 },
      event: { contracts: 3, event: true }
    };
    return { ...state, ...settings[preset] };
  }

  function difficulty(world) {
    return integer(world, 1, 6);
  }
  function limit(s) {
    return Math.min(s.contracts, s.config.MaxExtract);
  }
  function freeSlots(s) {
    return Math.max(0, s.capacity - s.occupied - s.inventory.length);
  }
  function costs(s, dungeonId, count) {
    const needed = dungeonById(dungeonId).cost * count;
    const stamina = Math.min(needed, s.stamina);
    const reserve = needed - stamina;
    return { needed, stamina, reserve, contracts: count, sufficient: reserve <= s.reserve };
  }
  function record(s, text) {
    s.log = [{ time: new Date().toLocaleTimeString('ko-KR', { hour12: false }), text }, ...s.log].slice(0, 35);
  }
  function claim(s, all = false) {
    const n = clone(s), w = n.weekly;
    let message = '';
    if (all && !w.other && w.score >= 3000) {
      w.other = true;
      n.credits += 10000;
      message = '다른 주간 보상을 수령했습니다.';
    }
    if (w.contract) return { state: n, message: message || '이미 수령한 보상입니다.' };
    if (w.score < D.weeklyReward.score) return { state: n, message: '필요 점수에 도달하지 않았습니다.' };
    if (n.contracts >= n.config.MaxHold) return { state: n, message: '계약서 보유 한도에 도달해 수령할 수 없습니다.' };
    const before = n.contracts;
    n.contracts += D.weeklyReward.quantity;
    n.unlocked = true;
    w.contract = true;
    record(n, '주간 보상: 계약서 ' + before + ' → ' + n.contracts);
    return { state: n, message: '계약서 ×' + D.weeklyReward.quantity + ' 획득' };
  }
  function requestCheck(s, req, usingContract) {
    const dungeon = dungeonById(req.dungeonId);
    const set = setById(req.setId);
    if (!dungeon || (usingContract && (!s.unlocked || !set || !dungeon.sets.includes(set.id))) ||
          !Number.isInteger(req.count) || req.count < 1 ||
          (usingContract ? req.count > limit(s) : req.count !== 1) ||
          !D.difficulty.includes(req.difficulty) || req.difficulty > difficulty(s.world)) return 'server';
    if (freeSlots(s) < 1) return 'bag';
    if (!costs(s, req.dungeonId, req.count).sufficient) return 'stamina';
    return 'ok';
  }
  function choose(options, random) {
    return options[Math.floor(random() * options.length)];
  }
  function extract(state, request, mode = 'success', random = Math.random, usingContract = true) {
    const saved = state.requests[request.id];
    if (saved) return { state, status: 'duplicate', result: clone(saved) };
    const check = requestCheck(state, request, usingContract);
    if (check !== 'ok') return { state, status: check };
    if (mode === 'reject' || mode === 'disconnect-before') return { state, status: mode };
    const s = clone(state), req = request, dungeon = dungeonById(req.dungeonId);
    const cost = costs(s, req.dungeonId, req.count);
    const rewards = [];
    const multiplier = usingContract || !s.event || s.doubleRemaining < 1 ? 1 : 2;
    const totalRuns = req.count * multiplier;
    for (let run = 0; run < totalRuns; run++) {
      for (const [rarity, amount] of D.rewards[req.difficulty]) {
        for (let i = 0; i < amount; i++) {
          const set = usingContract ? req.setId : choose(dungeon.sets, random);
          const part = choose(D.parts, random);
          const main = choose(part.main, random);
          const pool = D.substats.filter(option => option !== main);
          const subs = [];
          const subCount = rarity === 5 ? 3 + Math.floor(random() * 2) : Math.max(1, rarity - 2);
          for (let j = 0; j < subCount; j++) {
            const option = pool.splice(Math.floor(random() * pool.length), 1)[0];
            subs.push({ name: option, value: option === '속도' ? '+2' : ['HP', '공격력', '방어력'].includes(option) ? '+' + (15 + Math.floor(random() * 25)) : '+' + (2 + random() * 3).toFixed(1) + '%' });
          }
          rewards.push({ id: 'R' + ++s.sequence, setId: set, part: part.name, rarity, main, mainValue: main === '속도' ? '+4' : ['HP', '공격력'].includes(main) ? '+60' : '+8.6%', subs, locked: false, delivery: '' });
        }
      }
    }
    rewards.sort((a, b) => b.rarity - a.rarity);
    let dust = 0, mail = 0, bag = 0;
    for (const item of rewards) {
      if (item.rarity <= s.auto && item.rarity < 5) {
        item.delivery = 'dismantled';
        dust += D.dismantle[item.rarity];
      } else if (freeSlots(s) > 0) {
        item.delivery = 'bag';
        s.inventory.push(item);
        bag++;
      } else {
        item.delivery = 'mail';
        s.mail.push(item);
        mail++;
      }
    }
    s.stamina -= cost.stamina;
    s.reserve -= cost.reserve;
    if (usingContract) s.contracts -= req.count;
    else if (multiplier === 2) s.doubleRemaining -= 1;
    s.dust += dust;
    const xp = 4 * totalRuns, credits = 3200 * totalRuns;
    s.xp += xp; s.credits += credits;
    const result = { requestId: req.id, rewards, dust, mail, bag, xp, credits, count: req.count, difficulty: req.difficulty, contract: usingContract, multiplier };
    s.requests[req.id] = result;
    s.lastResult = result;
    record(s, (usingContract ? '계약 추출 ' : '일반 파밍 ') + req.count + '회 · 가방 ' + bag + ' / 우편 ' + mail + ' / 분해 ' + rewards.filter(r => r.delivery === 'dismantled').length);
    return { state: s, status: mode === 'disconnect-after' ? mode : 'success', result };
  }
  function lock(s, id) {
    const n = clone(s);
    const item = [...n.inventory, ...n.mail].find(i => i.id === id);
    if (!item) return s;
    item.locked = !item.locked;
    for (const result of Object.values(n.requests)) {
      const match = result.rewards.find(i => i.id === id);
      if (match) match.locked = item.locked;
    }
    const last = n.lastResult?.rewards.find(i => i.id === id);
    if (last) last.locked = item.locked;
    return n;
  }
  function clearBag(s, amount = 5) {
    const n = clone(s);
    const filler = Math.min(n.occupied, amount);
    n.occupied -= filler;
    let left = amount - filler;
    n.inventory = n.inventory.filter(item => {
      if (left && !item.locked && item.rarity < 5) {
        left--; n.dust += D.dismantle[item.rarity] || 0; return false;
      }
      return true;
    });
    record(n, '가방 분해: 빈 칸 ' + freeSlots(n));
    return n;
  }
  function collectMail(s) {
    const n = clone(s);
    while (freeSlots(n) && n.mail.length) {
      const item = n.mail.shift();
      item.delivery = 'bag'; n.inventory.push(item);
    }
    return n;
  }
  function newWeek(s) {
    const n = clone(s);
    n.weekly = { number: s.weekly.number + 1, score: 9000, contract: false, other: false };
    record(n, '주간 보상 갱신');
    return n;
  }
  const model = { initial, clone, setById, dungeonById, sortedDungeons, integer, difficulty, limit, freeSlots, costs, claim, requestCheck, extract, lock, clearBag, collectMail, newWeek, record };
  global.RelicModel = model;
  if (typeof module !== 'undefined') module.exports = model;
})(globalThis);
