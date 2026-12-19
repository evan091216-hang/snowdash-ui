// 중계석 자막 (너오리 · 나오리). 멘트는 모두 새로 쓴 문장입니다. 원하는 대사로 자유롭게 바꾸세요.
const A = '너오리', B = '나오리';
const L = {
  ready: [[A, '노스피아 하늘이 맑습니다! 오늘 레이스, 기대되는데요?'], [B, '출발선에 썰매들이 모두 정렬했습니다!']],
  go: [[A, '출발! 모두 힘차게 튀어나갑니다!'], [B, '스타트 좋아요! 첫 내리막으로 직행합니다!']],
  sector: {
    1: [[A, '스타디움을 빠져나와 급경사! 속도가 엄청납니다!'], [B, '점프대 착지 각도, 여기서 순위가 갈려요!']],
    2: [[B, '전나무 숲 진입! 나무에 부딪히면 그대로 멈춥니다!'], [A, '좌우로 꺾이는 슬라럼, 드리프트 실력이 나와야죠!']],
    3: [[A, '얼음동굴입니다! 바닥 전체가 빙판이에요!'], [B, '고드름 그림자 보이시죠? 1초 뒤에 떨어집니다!']],
    4: [[B, '설산 능선! 가드레일 없는 구간이 이어집니다!'], [A, '오르막에서 부스터를 아껴둔 팀이 웃겠네요!']],
    5: [[A, '안개 골짜기… 앞이 거의 안 보입니다!'], [B, '표지판 화살표만 믿고 가야 해요!']],
    6: [[B, '크레바스 협곡! 끊어진 다리를 점프로 넘어야 합니다!'], [A, '얼음 다리가 무너지기 전에 빨리 건너세요!']],
    7: [[A, '스타디움이 보입니다! 마지막 직선!'], [B, '부스터 패드 연속 구간, 역전 가능합니다!']],
  },
  jump: [[B, '훌쩍! 깔끔한 점프!'], [A, '공중 자세 좋아요!']],
  bigLand: [[A, '와, 엄청난 비거리! 착지까지 완벽해요!'], [B, '관중석이 들썩입니다!']],
  superJump: [[B, '슈퍼점프! 하늘 높이 날아오릅니다!'], [A, '저 팀만의 특기가 나왔네요!']],
  crash: [[A, '아이쿠! 정면으로 부딪혔어요!'], [B, '빙글빙글… 잠시 멈춰 섭니다!']],
  smash: [[B, '장애물을 그냥 뚫고 지나갑니다! 대단한 힘이에요!'], [A, '속도를 잃지 않고 돌파!']],
  fall: [[A, '아앗, 코스 밖으로 떨어집니다!'], [B, '체크포인트에서 다시 출발해야겠네요!']],
  boostPad: [[B, '부스터 패드! 쭉 치고 나갑니다!']],
  pickup: [[A, '막대사탕 연료 획득! 부스터 게이지가 찹니다!']],
  drain: [[B, '얼음 안개에 부스터 게이지가 줄어듭니다!']],
  bridge: [[A, '얼음 다리 위! 금이 가기 시작합니다!']],
  overtake: [[B, '추월! 순위가 올라갑니다!'], [A, '한 대를 제쳤어요!']],
  lead: [[A, '선두로 올라섰습니다!']],
  finish: [[A, '결승선 통과! 수고하셨습니다!'], [B, '오늘 레이스 정말 멋졌어요!']],
  win: [[B, '우승입니다! 노스피아의 새 챔피언!'], [A, '완벽한 레이스였어요!']],
};
export function createCommentary(el) {
  let queue = [], showing = false, last = {}, hideT;
  function show([who, text]) {
    showing = true;
    el.querySelector('.who').textContent = who; el.querySelector('.who').dataset.who = who === A ? 'a' : 'b';
    el.querySelector('.txt').textContent = text;
    el.classList.add('on'); clearTimeout(hideT);
    hideT = setTimeout(() => { showing = false; if (queue.length) show(queue.shift()); else el.classList.remove('on'); }, 2600);
  }
  return {
    say(key, sub, { force = false, cooldown = 4 } = {}) {
      const now = performance.now() / 1000, k = key + (sub ?? '');
      if (!force && last[k] && now - last[k] < cooldown) return;
      last[k] = now;
      let pool = sub != null ? L[key]?.[sub] : L[key]; if (!pool) return;
      const line = pool[Math.floor(Math.random() * pool.length)];
      if (showing) { if (queue.length < 2) queue.push(line); } else show(line);
    },
    clear() { queue = []; showing = false; el.classList.remove('on'); clearTimeout(hideT); },
    lines: L,
  };
}
