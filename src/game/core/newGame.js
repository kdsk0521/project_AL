'use strict';

// 새 게임 — 처음 시작할 때의 상태와 지급품
// engine.js에 합쳐지는 조각이다. 여기의 this는 게임 엔진이다.
class NewGamePart {
  newGame() {
    const start = key => this.balance.num('economy.csv', 'starting_resources', key);
    this.state = {
      // Time
      month: 1,
      day: 1,
      year: 1,

      // Resources
      stamina: start('stamina'),
      maxStamina: start('maxStamina'),
      soulPower: start('soulPower'), // 극소량 시작 (alpha_progression: 납품 전까지 경제 압박 없음)

      // v2: 하루 행동(AP) — 메인 행동 6종이 1씩 소비, 하루 넘기면 회복
      ap: start('ap'),
      apMax: start('ap'),

      // v2: 삼원질 비축 (추출로 획득 → 합체에 주입)
      prima: { 염: 0, 수은: 0, 유황: 0 },

      // 하루 행동 루트 (프린세스메이커식)
      // null=미선택, 'dungeon'=탐사중, 'training'=조교/교류중
      dayAction: null,

      // Player
      player: {
        name: '\uC5F0\uAE08\uC220\uC0AC',
        level: 1,
        hp: start('player_hp'),
        maxHp: start('player_hp'),
        atk: start('player_atk'),
        def: start('player_def'),
        spd: start('player_spd'),
        traits: [],
        equipment: { weapon: null, armor: null, accessory: null },
        recoveryDays: 0  // 0 = 탐사 가능, >0 = 부상으로 탐사 불가
      },

      // Units owned by player
      ownedUnits: [],

      // Party (유닛만 센다. 연금술사는 지휘만 한다)
      party: [], // array of unit instance IDs
      maxPartySize: this.balance.num('economy.csv', 'party', 'initial_size'),

      // 연구노트: 적어 둔 조합과 오늘 쓴 장수
      notebook: { usedToday: 0, entries: {} },
      // 돌아가는 기기 (기기 → { matId, resultId, qty, daysLeft })
      machines: {},
      // 가공소 유닛에게 매일 밤 맡긴 일 ({ mats: [재료], result })
      workshopOrders: [],

      // Inventory
      inventory: {}, // {materialId: quantity}
      craftedItems: [], // array of crafted item objects

      // City facilities
      facilities: {
        // 자원 수급 (구현)
        well: { level: 0, unitId: null },
        slimeFarm: { level: 0, unitId: null },
        fishery: { level: 0, unitId: null },
        greenhouse: { level: 0, unitId: null },
        // 기능 (구현)
        expeditionHQ: { level: 0, unitId: null },
        workshop: { level: 1, unitId: null },
        // v1.2 확장 10종 (건설·강화·유지비만 — 고유 기능은 TODO)
        kitchen: { level: 0, unitId: null },
        storage: { level: 0, unitId: null },
        compendiumOffice: { level: 0, unitId: null },
        trainingGround: { level: 0, unitId: null },
        dormitory: { level: 0, unitId: null },
        plaza: { level: 0, unitId: null },
        trainingWorkshop: { level: 0, unitId: null },
        butterflyFarm: { level: 0, unitId: null },
        observatory: { level: 0, unitId: null },
        laboratory: { level: 0, unitId: null }
      },

      // 부품 제작 레시피 (도구키_슬롯인덱스 → [재료A, 재료B])
      partRecipes: {
        'pickaxe_0': ['MAT_IRON_ORE','MAT_IRON_ORE'],
        'pickaxe_1': ['MAT_CATALYST_HERB','MAT_WATER'],
        'pickaxe_2': ['MAT_SLIME_CORE','MAT_WATER'],
        'rod_0': ['MAT_IRON_ORE','MAT_SLIME_CORE'],
        'rod_1': ['MAT_CATALYST_HERB','MAT_CATALYST_HERB'],
        'rod_2': ['MAT_IRON_ORE','MAT_WATER'],
        'staff_0': ['MAT_HERB','MAT_MAGIC_STONE'],
        'staff_1': ['MAT_IRON_ORE','MAT_CATALYST_HERB'],
        'staff_2': ['MAT_MAGIC_STONE','MAT_SLIME_CORE'],
        'dummy_0': ['MAT_SLIME_CORE','MAT_IRON_ORE'],
        'dummy_1': ['MAT_SLIME_CORE','MAT_CATALYST_HERB'],
        'dummy_2': ['MAT_IRON_ORE','MAT_WATER'],
        'treadmill_0': ['MAT_CATALYST_HERB','MAT_CATALYST_HERB'],
        'treadmill_1': ['MAT_IRON_ORE','MAT_IRON_ORE'],
        'treadmill_2': ['MAT_SLIME_CORE','MAT_WATER'],
        'rotor_0': ['MAT_MAGIC_STONE','MAT_SLIME_CORE'],
        'rotor_1': ['MAT_SLIME_CORE','MAT_WATER'],
        'rotor_2': ['MAT_IRON_ORE','MAT_CATALYST_HERB'],
        'textbook_0': ['MAT_IRON_ORE','MAT_CATALYST_HERB'],
        'textbook_1': ['MAT_CATALYST_HERB','MAT_WATER'],
        'textbook_2': ['MAT_MAGIC_STONE','MAT_IRON_ORE'],
      },

      // Workshop equipment
      equipment: {
        furnace: true,
        crusher: true,
        compressor: false
      },

      // 도구 7종 + 부품 3슬롯 (system_tool_upgrade.md v0.1)
      tools: {
        // 채집 도구 (3종)
        pickaxe: {
          name: '곡괭이', type: 'gather', gatherZone: '광맥',
          parts: [
            { slot: '머리', tags: [], tier: 0 },
            { slot: '자루', tags: [], tier: 0 },
            { slot: '손잡이', tags: [], tier: 0 }
          ]
        },
        rod: {
          name: '낚시대', type: 'gather', gatherZone: '수계',
          parts: [
            { slot: '바늘', tags: [], tier: 0 },
            { slot: '줄', tags: [], tier: 0 },
            { slot: '막대', tags: [], tier: 0 }
          ]
        },
        staff: {
          name: '채집봉', type: 'gather', gatherZone: '수풀',
          parts: [
            { slot: '끝장식', tags: [], tier: 0 },
            { slot: '봉체', tags: [], tier: 0 },
            { slot: '보석', tags: [], tier: 0 }
          ]
        },
        // 육성 도구 (2종)
        dummy: {
          name: '타격 인형', type: 'training_combat',
          parts: [
            { slot: '팔', tags: [], tier: 0 },
            { slot: '몸통', tags: [], tier: 0 },
            { slot: '받침대', tags: [], tier: 0 }
          ]
        },
        treadmill: {
          name: '달리기 기구', type: 'training_body',
          parts: [
            { slot: '벨트', tags: [], tier: 0 },
            { slot: '프레임', tags: [], tier: 0 },
            { slot: '바퀴', tags: [], tier: 0 }
          ]
        },
        // 조교 도구 (2종)
        rotor: {
          name: '로터', type: 'training_adult',
          parts: [
            { slot: '모터', tags: [], tier: 0 },
            { slot: '표면', tags: [], tier: 0 },
            { slot: '손잡이', tags: [], tier: 0 }
          ]
        },
        textbook: {
          name: '교본', type: 'training_personality',
          parts: [
            { slot: '표지', tags: [], tier: 0 },
            { slot: '내지', tags: [], tier: 0 },
            { slot: '잠금장치', tags: [], tier: 0 }
          ]
        }
      },
      // 부품 인벤토리 (탈착한 부품 보관)
      partInventory: [],

      // Dungeon progress
      dungeon: {
        maxFloorReached: 0,
        startFloors: [1],     // 탐사를 시작할 수 있는 층. 보스를 잡으면 그다음 층이 열린다
        currentFloor: null,
        currentNode: null,
        previousNode: null,   // 바로 전에 있던 노드 (보스에게서 도망치면 여기로 물러난다)
        inDungeon: false,
        collectedThisRun: [], // materials collected
        bossesDefeated: [],   // boss IDs defeated
        visitedChests: []     // one-time chest IDs
      },

      // Compendium
      compendium: {
        registered: [], // unit IDs that have been registered
        basicPool: [    // available from start (기초풀 units)
          'UNIT_THORN_IMP', 'UNIT_SALT_SLIME', 'UNIT_MUD_DOLL',
          'UNIT_CRYSTAL_SPIDER', 'UNIT_BUBBLE_SLIME', 'UNIT_YARD_SPIDER',
          'UNIT_HERB_FAIRY', 'UNIT_DISTILLER_DOLL', 'UNIT_SCORPION_GIRL',
          'UNIT_EROSION_SPIDER', 'UNIT_MIST_JELLYFISH', 'UNIT_SYMBIOTE_GIRL',
          'UNIT_SLAG_GOLEM', 'UNIT_STONE_MAIDEN'
        ]
      },

      // Calendar events
      activeSignals: [1, 5], // month 1: active sigils

      // Maintenance cost tracking
      maintenanceCost: 0, // 0 until compressor built

      // Milestone flags
      milestones: {
        firstBossDefeated: false,
        compressorBuilt: false,
        floor10Cleared: false,
        floor15Cleared: false
      },

      // 튜토리얼 진행 플래그 (alpha_progression.md)
      tutorial: {
        firstExploration: false,   // 1단계: 첫 탐사 완료
        firstCrafting: false,      // 2단계: 첫 조합 완료
        firstRecruitment: false,   // 3단계: 첫 유닛 영입
        firstPlacement: false,     // 4단계: 첫 도시 배치
        firstBoss: false,          // 5단계: 첫 보스 격파
        firstDelivery: false,      // 납품 경험
      },

      // 조합·가공으로 새로 생긴 아이템 정보 (core/items.js)
      createdItems: {},

      // Unit instance counter
      nextUnitInstanceId: 1
    };

    this.resetItemList();

    // Give starter unit
    this.giveStarterUnit();

    // Give starting materials
    for (const [matId, qty] of Object.entries(this.balance.getKV('economy.csv', 'starting_materials'))) {
      this.addMaterial(matId, qty);
    }
  }

  giveStarterUnit() {
    // Give UNIT_FOAM_SLIME (Lv.3)
    const unitDef = this.data.units.find(u => u.id === 'UNIT_BUBBLE_SLIME');
    if (unitDef) {
      const instance = this.createUnitInstance(unitDef);
      instance.affection = 15; // starts at recognition level
      this.state.ownedUnits.push(instance);
      this.state.party.push(instance.instanceId);
    }
  }
}

module.exports = NewGamePart;
