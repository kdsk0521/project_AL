'use strict';

// 성인 특성별 조교 반응 — 특성 하나가 함수 하나.
// 새 반응을 더하려면 아래에 '특성 id(c, T) { ... }'를 추가한다.
//   c: 이번 행위의 수치 (c.senGain, c.lewdGain, c.submissionGain, c.fearGain, c.resentGain, c.loveGain을 고친다)
//   T: 조교 시스템 (T.PARTS, T.PART_NAMES)
//
// 여기서 하는 일이 없는 특성:
//   AT_ARMOR_SEAL — 갑옷 봉인: 해금 시 중간부터 시작
//   AT_TRUST_UNLOCK — 신뢰개방: 잠긴 부위 시도 시 반감
//   AT_GUARD_RELEASE — 보호벽 해제: 해금 시 연모 대량 상승
//   AT_REFINED_SENSITIVITY — 정제감도: 최고 1개만 유지, 나머지 감소
//   AT_EXCESS_ACCUMULATION — 과잉축적: 경험치 1.5배
//   AT_INFILTRATION_SENSITIVITY — 침투감도: 순서 강제 (getAvailableParts에서 처리)
//   AT_DISSECTION_PART 부위분리, AT_ANESTHESIA_SENSE 마취감도, AT_ANATOMY_SENSE 해부감도, AT_PERSISTENT_TRACKING 집요추적
const REACTIONS = {
  // 미경험: 첫 자극에 큰 변동폭
  AT_INEXPERIENCED(c, T) {
    const { primaryPart, sen, extraText } = c;
    if ((sen[primaryPart] || 0) < 5) {
      c.senGain *= 3;
      c.lewdGain *= 2;
      extraText.push('첫 자극에 크게 반응했다!');
    }
  },

  // 저체온: 음란 50 미만이면 0.5배, 이상이면 3배
  AT_HYPOTHERMIA(c, T) {
    const { gs, extraText } = c;
    if (gs.lewdness < 50) {
      c.senGain = Math.floor(c.senGain * 0.5);
      extraText.push('차가운 몸이 반응이 느리다...');
    } else {
      c.senGain *= 3;
      extraText.push('임계점을 넘었다! 감도가 폭발적으로 상승!');
    }
  },

  // 감각차단: 도구 없으면 음란만 미세 상승
  AT_SENSORY_BLOCK(c, T) {
    const { hasTool, primaryPart, extraText } = c;
    if (!hasTool && primaryPart !== 'skin') {
      c.senGain = 0;
      c.lewdGain = 1;
      extraText.push('도구 없이는 거의 반응하지 않는다.');
    }
  },

  // 수치심 과잉: 반감 2배, 복종>반감이면 음란으로 전환
  AT_SHAME_EXCESS(c, T) {
    const { action, gs, extraText } = c;
    if (gs.submission > gs.resentment) {
      c.lewdGain *= 2;
      extraText.push('복종이 수치심을 넘어 음란으로 전환된다.');
    } else {
      c.resentGain = action.intensity * 2;
      extraText.push('수치심으로 반감이 크게 상승...');
    }
  },

  // 과감도: 음란 1.5배, 70이상이면 공포+반감
  AT_HYPERSENSITIVITY(c, T) {
    const { gs, extraText } = c;
    c.lewdGain = Math.floor(c.lewdGain * 1.5);
    if (gs.lewdness >= 70) {
      c.fearGain += 2;
      c.resentGain += 2;
      extraText.push('폭주 위험! 공포와 반감이 동시에 상승.');
    }
  },

  // 감각혼선: 랜덤 부위에 감도 상승
  AT_SENSORY_CONFUSION(c, T) {
    const { primaryPart, extraText } = c;
    const otherParts = T.PARTS.filter(p => p !== primaryPart);
    const targetPart = otherParts[Math.floor(Math.random() * otherParts.length)];
    extraText.push(`자극한 부위가 아닌 ${T.PART_NAMES[targetPart]}의 감도가 올랐다!`);
    c.redirectPart = targetPart;
  },

  // S기질: 복종 하락, 공포가 높으면 복종 상승
  AT_SADIST(c, T) {
    const { action, gs, extraText } = c;
    if (gs.fear >= 30) {
      c.submissionGain = action.intensity;
      extraText.push('공포에 의해 복종이 상승한다.');
    } else {
      c.submissionGain = -action.intensity;
      c.resentGain = Math.floor(action.intensity * 1.5);
      extraText.push('거칠게 저항한다. 복종이 하락.');
    }
  },

  // 가소성: 처음 3부위 2배, 나머지 0.5배
  AT_PLASTICITY(c, T) {
    const { unit, primaryPart, extraText } = c;
    if (!unit._plasticParts) unit._plasticParts = [];
    if (unit._plasticParts.length < 3 && !unit._plasticParts.includes(primaryPart)) {
      unit._plasticParts.push(primaryPart);
    }
    if (unit._plasticParts.includes(primaryPart)) {
      c.senGain *= 2;
      extraText.push('각인된 부위. 반응이 강하다.');
    } else {
      c.senGain = Math.floor(c.senGain * 0.5);
    }
  },

  // 둔감체질: 0.3배, 임계점마다 음란 +15
  AT_NUMB_CONSTITUTION(c, T) {
    const { primaryPart, sen, extraText } = c;
    c.senGain = Math.floor(c.senGain * 0.3);
    const oldSen = sen[primaryPart] || 0;
    const newSen = oldSen + c.senGain;
    if (Math.floor(newSen / 30) > Math.floor(oldSen / 30)) {
      c.lewdGain += 15;
      extraText.push('임계점 돌파! 음란이 크게 상승!');
    }
  },

  // 집착결속: 최고 부위 3배, 나머지 동결
  AT_OBSESSIVE_BOND(c, T) {
    const { primaryPart, sen, extraText } = c;
    const maxPart = T.PARTS.reduce((max, p) => (sen[p] || 0) > (sen[max] || 0) ? p : max, 'mouth');
    if (primaryPart === maxPart) {
      c.senGain *= 3;
      c.loveGain += 2;
      extraText.push('집착 부위. 강렬한 반응과 연모.');
    } else {
      c.senGain = 0;
      extraText.push('관심 없는 부위... 무반응.');
    }
  },

  // 축적형: 표시 안 됨, 임계점마다 일괄 공개
  AT_ACCUMULATIVE(c, T) {
    const { extraText } = c;
    extraText.push('반응을 감추고 있다... (???)');
    // Sensitivity still increases internally
  },

  // 용해체질: 피부도 동시 상승, 음란 1.5배
  AT_DISSOLVING_BODY(c, T) {
    const { primaryPart, sen, extraText } = c;
    if (primaryPart !== 'skin') {
      sen.skin = (sen.skin || 0) + Math.floor(c.senGain * 0.5);
      extraText.push('피부 감도도 동시에 상승.');
    }
    c.lewdGain = Math.floor(c.lewdGain * 1.5);
  },

  // 학습형 반응: 같은 부위 연속이면 가속
  AT_LEARNING_RESPONSE(c, T) {
    const { unit, primaryPart, extraText } = c;
    if (!unit._lastTrainPart) unit._lastTrainPart = null;
    if (!unit._trainCombo) unit._trainCombo = 0;
    if (unit._lastTrainPart === primaryPart) {
      unit._trainCombo++;
      c.senGain = Math.floor(c.senGain * (1 + unit._trainCombo * 0.2));
      extraText.push(`연속 자극 ${unit._trainCombo + 1}회! 반응 가속.`);
    } else {
      unit._trainCombo = 0;
    }
    unit._lastTrainPart = primaryPart;
  },

  // 촉수감각: 피부 2배, 피부 높으면 음란 1.5배
  AT_TENTACLE_SENSE(c, T) {
    const { primaryPart, sen } = c;
    if (primaryPart === 'skin') c.senGain *= 2;
    if ((sen.skin || 0) > Math.max(...T.PARTS.filter(p => p !== 'skin').map(p => sen[p] || 0))) {
      c.lewdGain = Math.floor(c.lewdGain * 1.5);
    }
  },

  // 경계용해: 반감 불가, 공포 2배, 음란=연모
  AT_BOUNDARY_DISSOLVE(c, T) {
    const { action, extraText } = c;
    c.resentGain = 0;
    c.fearGain = action.intensity * 2;
    c.loveGain = c.lewdGain;
    extraText.push('반감 없이 공포와 연모가 상승.');
  },

  // 심연의 고독: 전부위 동시 상승, 연모 3배
  AT_ABYSS_LONELINESS(c, T) {
    const { action, primaryPart, sen, extraText } = c;
    for (const p of T.PARTS) {
      if (p !== primaryPart) sen[p] = (sen[p] || 0) + Math.floor(c.senGain * 0.5);
    }
    c.senGain *= 2;
    c.loveGain = action.intensity * 3;
    extraText.push('전 부위가 동시에 반응. 연모가 크게 상승.');
  },

  // 선별반응: 반응 부위 2배
  AT_SELECTIVE_RESPONSE(c, T) {
    const { unit, primaryPart, extraText } = c;
    if (unit._selectiveParts && unit._selectiveParts.includes(primaryPart)) {
      c.senGain *= 2;
      extraText.push('반응하는 부위! 감도가 크게 상승.');
    }
  },

  // 분석거부: 같은 행위 연속 시 반감
  AT_ANALYSIS_REFUSAL(c, T) {
    const { unit, actionId, extraText } = c;
    if (!unit._lastTrainAction) unit._lastTrainAction = null;
    if (unit._lastTrainAction === actionId) {
      c.resentGain += 3;
      c.lewdGain = 0;
      extraText.push('패턴을 간파했다. 반감 상승!');
    } else {
      c.lewdGain = Math.floor(c.lewdGain * 1.3);
      extraText.push('새로운 자극에 반응.');
    }
    unit._lastTrainAction = actionId;
  },

  // 독감도: 음란 높을수록 스태미나 추가 소모
  AT_POISON_SENSITIVITY(c, T) {
    const { gs, extraText } = c;
    const extraCost = Math.floor(gs.lewdness / 30);
    if (extraCost > 0) {
      extraText.push(`독기 역류! 추가 스태미나 -${extraCost}`);
    }
    c.resentGain = 0; // 본인은 불쾌해하지 않음
  },

  // 결벽증: 음란 오르면 반감도 동시 (1:0.5)
  AT_CLEANLINESS_OBSESSION(c, T) {
    const { gs, extraText } = c;
    c.resentGain = Math.floor(c.lewdGain * 0.5);
    if (gs.submission >= 30) {
      c.resentGain = Math.floor(c.lewdGain * 0.2);
      extraText.push('복종으로 반감 비율이 감소.');
    }
    if (gs.resentment > gs.lewdness) {
      extraText.push('반감이 음란을 넘었다. 조교 거부 상태!');
      c.senGain = 0;
      c.lewdGain = 0;
    }
  },

  // 기록체질: 같은 행위 반복 시 효율 감소
  AT_RECORD_CONSTITUTION(c, T) {
    const { unit, actionId, primaryPart, extraText } = c;
    if (!unit._trainHistory) unit._trainHistory = {};
    const key = `${primaryPart}_${actionId}`;
    unit._trainHistory[key] = (unit._trainHistory[key] || 0) + 1;
    const repeats = unit._trainHistory[key];
    const efficiency = Math.max(0.3, 1 - (repeats - 1) * 0.1);
    c.senGain = Math.floor(c.senGain * efficiency);
    if (repeats === 1) {
      c.senGain = Math.floor(c.senGain * 1.2);
      extraText.push('새로운 조합! 보너스 +20%');
    } else if (repeats >= 5) {
      extraText.push(`${repeats}회 반복... 효율 ${Math.floor(efficiency * 100)}%`);
    }
    c.loveGain = Math.floor(Object.keys(unit._trainHistory).length * 0.3);
  },

  // 역정제: 복종 불가, 음란=반감, 연모 50이상이면 해제
  AT_REVERSE_REFINE(c, T) {
    const { action, gs, extraText } = c;
    c.submissionGain = 0;
    if (gs.love < 50) {
      c.resentGain = c.lewdGain;
      extraText.push('플레이어를 분석한다. 반감이 음란과 동시 상승.');
    } else {
      c.resentGain = 0;
      if (gs.love >= 80) c.submissionGain = action.intensity;
      extraText.push('연모에 의해 저항이 풀리고 있다.');
    }
  },

  // 단일집중: 첫 고감도 부위 고정
  AT_SINGLE_FOCUS(c, T) {
    const { unit, primaryPart, extraText } = c;
    if (!unit._focusPart) {
      // Not yet determined — first training sets it
      unit._focusPart = primaryPart;
      extraText.push(`${T.PART_NAMES[primaryPart]}이(가) 집중 부위로 고정되었다!`);
    }
    if (primaryPart === unit._focusPart) {
      c.senGain *= 3;
      c.lewdGain = Math.floor(c.lewdGain * 1.5);
      extraText.push('집중 부위! 강렬한 반응.');
    } else {
      c.senGain = Math.floor(c.senGain * 0.3);
      c.lewdGain = 0;
      extraText.push('집중 부위가 아니라 거의 무반응.');
    }
  },

  // 추적감각: 이전 최다 자극 부위 기억
  AT_TRACKING_SENSE(c, T) {
    const { unit, primaryPart, extraText } = c;
    if (!unit._trackHistory) unit._trackHistory = {};
    unit._trackHistory[primaryPart] = (unit._trackHistory[primaryPart] || 0) + 1;
    const mostStimulated = Object.entries(unit._trackHistory).reduce((a, b) => b[1] > a[1] ? b : a, ['', 0])[0];
    if (primaryPart === mostStimulated) {
      c.lewdGain = Math.floor(c.lewdGain * 1.5);
      c.loveGain += 1;
      extraText.push('기억하는 부위... 음란과 연모 상승.');
    } else {
      c.resentGain += 1;
      extraText.push('다른 부위에 소량 반감.');
    }
  }
};

module.exports = REACTIONS;
