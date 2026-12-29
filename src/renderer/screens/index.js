'use strict';

// 화면 목록.
// 새 화면을 더하려면 이 폴더에 파일을 만들고
//   1) modules에 파일을 한 줄 추가하고
//   2) handlers에 '화면 이름: 입력을 받을 함수 이름'을 한 줄 추가한다.

const modules = [
  require('./debug'),
  require('./menu'),
  require('./town'),
  require('./dungeon'),
  require('./encounter'),
  require('./combat'),
  require('./crafting'),
  require('./unit'),
  require('./facility'),
  require('./misc'),
  require('./tool'),
  require('./training'),
  // v2 패널 화면
  require('./panels'),
  require('./combat2'),
  require('./unitlist2'),
  require('./extraction2'),
  require('./fusion2'),
  require('./hub')
];

const handlers = {
  main_menu:           'handleMainMenu',
  new_game_slot:       'handleNewGameSlot',
  intro:               'handleIntro',
  save_slot:           'handleSaveSlot',
  heal_player:         'handleHealPlayer',
  dungeon_prep:        'handleDungeonPrep',
  dungeon_node:        'handleDungeonNode',
  encounter:           'handleEncounter',
  recruit_choice:      'handleRecruitChoice',
  combat:              'handleCombat',
  combat_result:       'handleCombatResult',
  crafting:            'handleCrafting',
  crafting_process:    'handleCraftingProcess',
  crafting_process_eq: 'handleCraftingProcessEq',
  crafting_qty:        'handleCraftingQty',
  notebook:            'handleNotebook',
  workshop_orders:     'handleWorkshopOrders',
  crafting_combine:    'handleCraftingCombine',
  crafting_combine_b:  'handleCraftingCombineB',
  spring_confirm:      'handleSpringConfirm',
  craft_result:        'handleCraftResult',
  recipe_list:         'handleRecipeList',
  unit_management:     'handleUnitManagement',
  unit_detail:         'handleUnitDetail',
  unit_fusion_a:       'handleFusionSelectA',
  unit_fusion_b:       'handleFusionSelectB',
  unit_fusion_confirm: 'handleFusionConfirm',
  city_facilities:     'handleCityFacilities',
  facility_detail:     'handleFacilityDetail',
  facility_assign:     'handleFacilityAssign',
  compendium:          'handleCompendium',
  inventory:           'handleInventory',
  tool_manage:         'handleToolManagement',
  tool_detail:         'handleToolDetail',
  tool_upgrade:        'handleToolUpgrade',
  training_select:     'handleTrainingSelect',
  training_menu:       'handleTrainingMenu',
  training_part:       'handleTrainingPart',
  training_action:     'handleTrainingAction',
  advance_day:         'handleAdvanceDay',
  hub:                 'handleHub',
  end_game:            'handleEndGame',

  // null = 패널 화면 (입력창 대신 패널이 직접 입력을 받음)
  unit_roster: null,
  extraction: null,
  fusion2: null,
  combat2: null,
  residence: null
};

module.exports = { modules, handlers };
