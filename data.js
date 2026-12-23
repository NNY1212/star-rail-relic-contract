(function (global) {
  const sets = [
    { id: 101, name: '무대 위의 환상', icon: 'relic-mask.webp', color: '#b9656d', effect: '치명타 확률 증가', characters: ['kafka', 'white'] },
    { id: 102, name: '별빛의 약속', icon: 'relic-heart.webp', color: '#dcad82', effect: '치유량 증가', characters: ['pink', 'white'] },
    { id: 201, name: '꿈을 좇는 항해자', icon: 'relic-orbit.webp', color: '#75a9bc', effect: '속도 증가', characters: ['silver-wolf', 'pink'] },
    { id: 202, name: '길을 여는 개척자', icon: 'relic-hat.webp', color: '#b6a27c', effect: '공격력 증가', characters: ['kafka'] },
    { id: 301, name: '성운의 수호자', icon: 'relic-helmet.webp', color: '#7aa8cb', effect: '방어력 증가', characters: ['silver-wolf'] },
    { id: 302, name: '빛을 가리는 순례자', icon: 'relic-cloak.webp', color: '#d6ba7e', effect: '격파 특수효과 증가', characters: ['white', 'pink'] },
    { id: 401, name: '혹한 밀림의 사냥꾼', icon: 'relic-hunter.webp', color: '#87b8d7', effect: '얼음 속성 피해 증가', characters: ['pink'] },
    { id: 402, name: '밤낮의 경계를 나는 매', icon: 'relic-falcon.webp', color: '#c8b9dd', effect: '바람 속성 피해 증가', characters: ['silver-wolf'] }
  ];
  // 시연용 추천 목록 및 보유 여부. 실제 게임의 추천 기록은 연결하지 않았다.
  const recommendedCharacters = {
    kafka: { name:'카프카', portrait:'character-kafka.webp', owned:true, color:'#9d677f' },
    'silver-wolf': { name:'은랑', portrait:'character-silver-wolf.webp', owned:false, color:'#7f95bd' },
    pink: { name:'시연 캐릭터 A', portrait:'character-pink.webp', owned:true, color:'#d094b0' },
    white: { name:'시연 캐릭터 B', portrait:'character-white.webp', owned:false, color:'#b7a0a1' }
  };
  const dungeons = [
    { id: 4, name: '은밀한 연극인의 길', location: '생명과학연구원', release: 4, sets: [101, 301], public: true, cost: 40 },
    { id: 3, name: '점거된 악의 길', location: '그래피아 아카데미', release: 3, sets: [102, 201], public: true, cost: 40 },
    { id: 2, name: '숨겨진 구원의 길', location: '「세상 매트릭스」 이름 없는 티탄의 거대 무덤', release: 2, sets: [202, 302], public: true, cost: 40 },
    { id: 1, name: '서릿바람의 길', release: 1, sets: [401, 402], public: true, cost: 40 }
  ];
  const data = {
    config: { ItemId: 'ITEM_CONTRACT', MaxHold: 6, MaxExtract: 6, FeatureId: 'FEATURE_CONTRACT', BannerImage: 'banner.png', TooltipKeys: ['TIP_CONTRACT_1', 'TIP_CONTRACT_2'] },
    weeklyReward: { score: 9000, quantity: 3 },
    sets, dungeons, recommendedCharacters,
    parts: [
      { name: '머리', main: ['HP'], icon: '머리' },
      { name: '손', main: ['공격력'], icon: '손' },
      { name: '몸통', main: ['HP', '공격력', '방어력', '치명타 확률', '치명타 피해', '치유량', '효과 명중'], icon: '몸통' },
      { name: '신발', main: ['HP', '공격력', '방어력', '속도'], icon: '신발' }
    ],
    substats: ['HP', '공격력', '방어력', '속도', '치명타 확률', '치명타 피해', '효과 명중', '효과 저항', '격파 특수효과'],
    difficulty: [1, 2, 3, 4, 5, 6],
    // 시연용 보상표. 실제 게임의 보상 및 옵션 확률 테이블은 연결하지 않았다.
    rewards: {
      1: [[3, 2], [2, 2]], 2: [[3, 3], [2, 2]], 3: [[4, 1], [3, 3]],
      4: [[4, 2], [3, 3]], 5: [[5, 1], [4, 2], [3, 2]], 6: [[5, 2], [4, 2], [3, 2]]
    },
    dismantle: { 2: 1, 3: 2, 4: 4 },
    roman: ['', 'I', 'II', 'III', 'IV', 'V', 'VI']
  };
  global.RelicData = data;
  if (typeof module !== 'undefined') module.exports = data;
})(globalThis);
