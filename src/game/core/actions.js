'use strict';

// 하루 행동(AP), 스태미나, 연금술사 체력
// engine.js에 합쳐지는 조각이다. 여기의 this는 게임 엔진이다.
class ActionsPart {
  // Heal player with item or amount
  healPlayer(amount) {
    const p = this.state.player;
    const before = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + amount);
    return { healed: p.hp - before, hp: p.hp, maxHp: p.maxHp };
  }

  // Check if player can explore
  canExplore() {
    if (this.state.player.hp <= 0) return { ok: false, reason: '체력이 없어 탐사할 수 없습니다.' };
    if (this.state.player.recoveryDays > 0) return { ok: false, reason: `부상 회복 중입니다. (${this.state.player.recoveryDays}일 남음)` };
    return { ok: true };
  }

  // Stamina
  useStamina(amount) {
    if (this.state.stamina < amount) return false;
    this.state.stamina -= amount;
    return true;
  }

  // ── v2: AP 행동 / 삼원질 / 변용 헬퍼 ──

  // 구버전 세이브 호환 — v2 필드 lazy init
  ensureV2State() {
    const s = this.state;
    if (!s) return;
    if (s.apMax == null) s.apMax = 3;
    if (s.ap == null) s.ap = s.apMax;
    if (!s.prima) s.prima = { 염: 0, 수은: 0, 유황: 0 };
    // v1.2: 시설 16종 백필 (구세이브 호환)
    const FAC16 = ['well','slimeFarm','fishery','greenhouse','expeditionHQ','workshop',
      'kitchen','storage','compendiumOffice','trainingGround','dormitory','plaza',
      'trainingWorkshop','butterflyFarm','observatory','laboratory'];
    if (!s.facilities) s.facilities = {};
    for (const k of FAC16) if (!s.facilities[k]) s.facilities[k] = { level: 0, unitId: null };
  }

  canAct(n = 1) {
    this.ensureV2State();
    return this.state.ap >= n;
  }

  spendAction(n = 1) {
    this.ensureV2State();
    if (this.state.ap < n) return false;
    this.state.ap -= n;
    return true;
  }
}

module.exports = ActionsPart;
