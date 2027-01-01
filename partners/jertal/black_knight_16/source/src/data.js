// All game content: cards, classes, enemies, floors, pacts. Numbers live here; wording is generated in text.js.

// ── Cards ────────────────────────────────────────────────
// up = what changes when the card is forged.
export const CARDS = {
  light_atk:   { name: ['Light Attack', 'Ataque Leve'], type: 'attack', icon: 'dagger', cost: 1, dmg: 7, up: { dmg: 10 } },
  med_atk:     { name: ['Medium Attack', 'Ataque Médio'], type: 'attack', icon: 'sword', cost: 2, dmg: 16, up: { dmg: 21 } },
  heavy_atk:   { name: ['Heavy Attack', 'Ataque Pesado'], type: 'attack', icon: 'axe', cost: 3, dmg: 27, up: { dmg: 35 } },
  light_blk:   { name: ['Light Guard', 'Guarda Leve'], type: 'guard', icon: 'shield', cost: 1, block: 7, up: { block: 10 } },
  heavy_blk:   { name: ['Heavy Guard', 'Guarda Pesada'], type: 'guard', icon: 'tower', cost: 2, block: 15, up: { block: 20 } },
  soul_tap:    { name: ['Soul Tap', 'Toque da Alma'], type: 'attack', icon: 'soul', cost: 0, dmg: 6, pierce: true, hpCost: 2, up: { dmg: 10 } },
  marked_shot: { name: ['Marked Shot', 'Tiro Marcado'], type: 'attack', icon: 'target', cost: 1, dmg: 6, mark: true, up: { dmg: 9 } },

  rending_strike: { name: ['Rending Strike', 'Golpe Dilacerante'], type: 'special', icon: 'claw', cost: 2, dmg: 15, expose: 2, up: { dmg: 19, expose: 3 } },
  execute:        { name: ['Execute', 'Execução'], type: 'special', icon: 'skull', cost: 2, dmg: 14, execute: 32, up: { dmg: 18, execute: 44 } },
  mana_siphon:    { name: ['Mana Siphon', 'Sifão de Mana'], type: 'special', icon: 'drop', cost: 2, dmg: 15, mana: 3, up: { dmg: 19, mana: 4 } },
  riposte:        { name: ['Riposte', 'Resposta'], type: 'special', icon: 'swords', cost: 1, dmg: 15, needsGuard: true, up: { dmg: 21 } },
  skull_crusher:  { name: ['Skull Crusher', 'Esmaga-Crânios'], type: 'special', icon: 'hammer', cost: 3, dmg: 28, shatter: true, up: { dmg: 38 } },
  twin_strike:    { name: ['Twin Strike', 'Golpe Duplo'], type: 'special', icon: 'swords', cost: 1, dmg: 5, hits: 2, up: { dmg: 7 } },
  momentum_c:     { name: ['Momentum', 'Ímpeto'], type: 'special', icon: 'fist', cost: 1, dmg: 6, combo: 4, up: { dmg: 8, combo: 6 } },
  lifedrain:      { name: ['Lifedrain', 'Dreno Vital'], type: 'special', icon: 'heart', cost: 3, dmg: 24, heal: 5, up: { dmg: 31, heal: 8 } },
  void_pierce:    { name: ['Void Pierce', 'Perfuração do Vazio'], type: 'special', icon: 'spear', cost: 2, dmg: 19, pierce: true, up: { dmg: 25 } },
  iron_blow:      { name: ['Iron Blow', 'Golpe de Ferro'], type: 'special', icon: 'fist', cost: 1, dmg: 6, block: 6, up: { dmg: 9, block: 8 } },

  shadow_step:    { name: ['Shadow Step', 'Passo das Sombras'], type: 'spell', icon: 'moon', cost: 1, manaCost: 1, block: 12, nextAtk: 6, up: { block: 16, nextAtk: 10 } },
  mana_harvest:   { name: ['Mana Harvest', 'Colheita de Mana'], type: 'spell', icon: 'drop', cost: 1, manaCost: 1, mana: 3, draw: 2, up: { mana: 4, draw: 3 } },
  ember_curse:    { name: ['Ember Curse', 'Maldição das Brasas'], type: 'spell', icon: 'flame', cost: 1, manaCost: 1, dmg: 12, element: ['hellfire', 1], up: { dmg: 16, element: ['hellfire', 2] } },
  manarend:       { name: ['Manarend', 'Dilacerar Mana'], type: 'spell', icon: 'burst', cost: 2, manaCost: 3, dmg: 26, heal: 8, exhaust: true, up: { dmg: 34, heal: 12 } },
  voidward:       { name: ['Voidward', 'Égide do Vazio'], type: 'spell', icon: 'ward', cost: 1, manaCost: 2, block: 20, hold: true, exhaust: true, up: { block: 27 } },
  dread_curse:    { name: ['Dread Curse', 'Maldição do Pavor'], type: 'spell', icon: 'eye', cost: 1, manaCost: 2, dread: 3, up: { dread: 4 } },
  hellfire_brand: { name: ['Hellfire Brand', 'Marca Infernal'], type: 'spell', icon: 'flame', cost: 1, manaCost: 2, atkBuff: [6, 3], up: { atkBuff: [8, 4] } },
  poison_strike:  { name: ['Poison Strike', 'Golpe Venenoso'], type: 'spell', icon: 'poison', cost: 1, manaCost: 2, element: ['poison', 5], up: { element: ['poison', 7] } },
  ethereal_binding: { name: ['Ethereal Binding', 'Vínculo Etéreo'], type: 'spell', icon: 'star', cost: 0, manaCost: 5, refill: true, draw: 2, rare: true, up: { manaCost: 4, draw: 3 } },
  demons_bargain: { name: ["Demon's Bargain", 'Barganha do Demônio'], type: 'spell', icon: 'pact', cost: 0, manaCost: 1, heal: 6, exhaust: true, rare: true, up: { heal: 10 } },

  curse:          { name: ['Curse', 'Maldição'], type: 'curse', icon: 'skull', cost: 0, curse: 3 },
};
export const SPECIALS = ['rending_strike', 'execute', 'mana_siphon', 'riposte', 'skull_crusher', 'twin_strike', 'momentum_c', 'lifedrain', 'void_pierce', 'iron_blow'];
export const SPELLS = ['shadow_step', 'mana_harvest', 'ember_curse', 'manarend', 'voidward', 'dread_curse', 'hellfire_brand', 'poison_strike'];

// Potions sit on the belt (three slots) and are used up when drunk or thrown.
export const POTIONS = {
  minor_heal:      { name: ['Healing Vial', 'Frasco de Cura'], icon: 'potion', color: '#d8433f', heal: 15, price: 18 },
  greater_heal:    { name: ['Greater Healing', 'Cura Maior'], icon: 'potion', color: '#ff5a7a', heal: 30, price: 34 },
  explosive_flask: { name: ['Explosive Flask', 'Frasco Explosivo'], icon: 'potion', color: '#f08a24', dmg: 22, pierce: true, price: 20 },
  shock_bomb:      { name: ['Shock Bomb', 'Bomba de Choque'], icon: 'potion', color: '#4bb7e8', stun: true, price: 30 },
  smoke_bomb:      { name: ['Smoke Bomb', 'Bomba de Fumaça'], icon: 'potion', color: '#8d97a8', block: 22, hold: true, price: 20 },
  strength_tonic:  { name: ['Strength Tonic', 'Tônico da Força'], icon: 'potion', color: '#c2571f', atkBuff: [6, 2], price: 20 },
  mana_draught:    { name: ['Mana Draught', 'Poção de Mana'], icon: 'potion', color: '#4a6df0', mana: 5, price: 16 },
  antivenom:       { name: ['Antivenom', 'Antídoto'], icon: 'potion', color: '#dcc25a', cleanse: true, heal: 8, price: 16 },
  poison_flask:    { name: ['Poison Flask', 'Frasco Venenoso'], icon: 'potion', color: '#58b53c', element: ['poison', 6], price: 22 },
};
export const BELT = 3;

// ── Classes ──────────────────────────────────────────────
const GUARDS = ['light_blk', 'light_blk', 'light_blk', 'heavy_blk', 'heavy_blk', 'heavy_blk'];
const x = (n, id) => Array(n).fill(id);
export const CLASSES = {
  greatsword: { title: ['Destroyer', 'Destruidor'], weapon: ['Greatsword', 'Espadão'], sprite: 'hero_greatsword', hp: 64,
    ability: ['Heavy attacks cost 1 less, ignore block and give you 4 block.', 'Ataques pesados custam 1 a menos, ignoram bloqueio e dão 4 de bloqueio.'],
    deck: [...GUARDS, ...x(3, 'light_atk'), ...x(3, 'med_atk'), ...x(6, 'heavy_atk')] },
  sword: { title: ['Knight', 'Cavaleiro'], weapon: ['Sword', 'Espada'], sprite: 'hero_sword', hp: 66,
    ability: ['After you guard, your attacks deal +8 damage that turn.', 'Depois de se defender, seus ataques causam +8 de dano no turno.'], parry: 8,
    deck: [...GUARDS, ...x(5, 'light_atk'), ...x(4, 'med_atk'), ...x(2, 'heavy_atk')] },
  staff: { title: ['Arcanist', 'Arcanista'], weapon: ['Staff', 'Cajado'], sprite: 'hero_staff', hp: 44,
    ability: ['Attacks give 1 Mana. Spells heal 1 HP.', 'Ataques geram 1 de Mana. Feitiços curam 1 de Vida.'],
    deck: [...GUARDS, ...x(2, 'soul_tap'), ...x(4, 'light_atk'), ...x(3, 'ember_curse'), ...x(2, 'mana_harvest'), 'heavy_atk'] },
  bow: { title: ['Ranger', 'Patrulheiro'], weapon: ['Bow', 'Arco'], sprite: 'hero_bow', hp: 52,
    ability: ['Your first attack each turn is a critical hit (+50%).', 'Seu primeiro ataque em cada turno é crítico (+50%).'],
    deck: [...GUARDS, ...x(4, 'marked_shot'), ...x(4, 'light_atk'), ...x(4, 'med_atk')] },
  gauntlets: { title: ['Brawler', 'Lutador'], weapon: ['Gauntlets', 'Manoplas'], sprite: 'hero_gauntlets', hp: 44,
    ability: ['Your 3rd attack each turn is free.', 'Seu 3º ataque em cada turno é grátis.'],
    deck: [...GUARDS, ...x(8, 'light_atk'), ...x(4, 'med_atk')] },
};

// ── Pacts ────────────────────────────────────────────────
export const PACTS = {
  blood:     { name: ['Blood', 'Sangue'], icon: 'shield', color: '#b3262e', desc: ['Start every fight with *8* block.', 'Comece cada luta com *8* de bloqueio.'] },
  hunger:    { name: ['Hunger', 'Fome'], icon: 'skull', color: '#c2571f', desc: ['Heal *3* HP for every kill.', 'Cure *3* de Vida a cada morte.'] },
  knowledge: { name: ['Knowledge', 'Conhecimento'], icon: 'book', color: '#7440b5', desc: ['Start every fight with *2* extra cards and *2* extra Mana.', 'Comece cada luta com *2* cartas e *2* de Mana a mais.'] },
  scales:    { name: ['The Scales', 'A Balança'], icon: 'scales', color: '#a87a14', desc: ['Attacks deal *+2* damage for every 15 HP you are missing.', 'Ataques causam *+2* de dano a cada 15 de Vida que lhe faltam.'] },
  elements:  { name: ['Elements', 'Elementos'], icon: 'flame', color: '#1f7fa3', desc: ['Shrines bless *2* more cards. Start with *4* blessed cards.', 'Santuários abençoam mais *2* cartas. Comece com *4* cartas abençoadas.'] },
  void:      { name: ['The Void', 'O Vazio'], icon: 'heart', color: '#4d5570', desc: ['*+15* max HP, but you start with no gold.', '*+15* de Vida máxima, mas você começa sem ouro.'] },
};

// ── Level-up stats ───────────────────────────────────────
export const STATS = {
  str: { name: ['Strength', 'Força'], icon: 'sword', desc: ['Attacks deal *+12%* damage', 'Ataques causam *+12%* de dano'] },
  end: { name: ['Endurance', 'Resistência'], icon: 'heart', desc: ['*+8* max HP', '*+8* de Vida máxima'] },
  vow: { name: ['Vow', 'Voto'], icon: 'drop', desc: ['Spells deal *+4* damage, fights start with *+1* Mana', 'Feitiços causam *+4* de dano, lutas começam com *+1* de Mana'] },
  gri: { name: ['Grit', 'Garra'], icon: 'target', desc: ['*+12%* critical chance', '*+12%* de chance de crítico'] },
  shd: { name: ['Shieldcraft', 'Maestria de Escudo'], icon: 'shield', desc: ['Cards that block give *+2* more', 'Cartas de bloqueio dão *+2* a mais'] },
  ins: { name: ['Insight', 'Percepção'], icon: 'cards', max: 2, desc: ['Draw *+1* card each turn', 'Compre *+1* carta por turno'] },
};
export const XP = [0, 90, 220, 380, 580, 820, 1120, 1500, 1950, 2500];

// ── Shrine elements ──────────────────────────────────────
export const ELEMENTS = {
  hellfire:  { name: ['Hellfire', 'Fogo Infernal'], icon: 'flame', color: '#e2491b', desc: ['Every *4th* stack bursts for *20* damage.', 'A cada *4* acúmulos, explode causando *20* de dano.'] },
  lightning: { name: ['Lightning', 'Relâmpago'], icon: 'bolt', color: '#2b9fd6', desc: ['Each hit has a *40%* chance to strike for *10* more.', 'Cada golpe tem *40%* de chance de causar mais *10*.'] },
  poison:    { name: ['Poison', 'Veneno'], icon: 'poison', color: '#4a9e2f', desc: ['*2* damage per stack each turn. Loses 1 stack a turn.', '*2* de dano por acúmulo a cada turno. Perde 1 acúmulo por turno.'] },
  shadow:    { name: ['Shadow', 'Sombra'], icon: 'moon', color: '#7440b5', desc: ['The enemy deals *4%* less per stack, up to 40%.', 'O inimigo causa *4%* a menos por acúmulo, até 40%.'] },
};

// ── Floors ───────────────────────────────────────────────
// hp / dmg scale the enemy numbers below; they are the difficulty dials (see test/sim.mjs).
export const FLOORS = [null,
  { name: ['The Rotting Crypts', 'As Criptas Pútridas'], accent: '#8f8ac8', bg: 'bg1', hp: 1.2, dmg: 1.05, foes: ['giant_rat', 'skeleton_sentry', 'zombie_crawler', 'bonewitch'], elite: 'tomb_guardian', boss: 'floor1_boss' },
  { name: ['The Goblin Warrens', 'Os Covis Goblins'], accent: '#5fae4c', bg: 'bg2', hp: 1.3, dmg: 1.1, foes: ['goblin_scrapper', 'goblin_shaman', 'goblin_assassin'], elite: 'hobgoblin_warchief', boss: 'floor2_boss' },
  { name: ['The Ashen Halls', 'Os Salões de Cinzas'], accent: '#e2653a', bg: 'bg3', hp: 1.3, dmg: 1.05, foes: ['ashen_knight', 'ember_wraith', 'cinder_golem'], elite: 'ashen_colossus', boss: 'floor3_boss' },
  { name: ['The Fungal Depths', 'As Profundezas Fúngicas'], accent: '#a3b84a', bg: 'bg4', hp: 1.3, dmg: 0.88, foes: ['spore_shrieker', 'fungal_crawler', 'mycelid_priest'], elite: 'fungal_queen', boss: 'floor4_boss' },
  { name: ['The Void Spire', 'A Torre do Vazio'], accent: '#a66bf0', bg: 'bg5', hp: 1.3, dmg: 0.88, foes: ['void_wraith', 'rift_stalker', 'nullborn'], elite: 'void_sovereign', boss: 'floor5_boss' },
  { name: ['The Demon Throne', 'O Trono Demoníaco'], accent: '#e8413c', bg: 'bg6', bossBg: 'bg6b', hp: 1.3, dmg: 0.88, foes: ['demon_guard', 'hellbound', 'infernal_knight'], elite: 'demon_champion', boss: 'floor6_boss' },
];

// ── Enemies ──────────────────────────────────────────────
// Move fields: w weight · dmg/hits · block · pierce · strip (block removed first) · scorch/weak/poison (put on you)
// drain (Mana) · heal · curse · expose (on itself) · only: 'opener' | 'follow' | 'low' | 'phase3' | 'timed'
export const ENEMIES = {
  // Floor 1
  giant_rat: { name: ['Giant Rat', 'Rato Gigante'], hp: 48, xp: 15, gold: [4, 8], moves: {
    gnaw: { name: ['Gnaw', 'Roer'], w: 50, dmg: 7 }, pounce: { name: ['Pounce', 'Bote'], w: 30, dmg: 10 }, scratch: { name: ['Scratch', 'Arranhar'], w: 20, dmg: 4, hits: 2 } } },
  skeleton_sentry: { name: ['Skeleton Sentry', 'Sentinela Esquelético'], hp: 55, xp: 20, gold: [5, 9], shards: 4,
    trait: ['*Bone Shards:* deals 4 damage when it dies.', '*Estilhaços:* causa 4 de dano ao morrer.'], moves: {
      sword_strike: { name: ['Sword Strike', 'Golpe de Espada'], w: 40, dmg: 10 }, shield_cover: { name: ['Cover & Strike', 'Cobrir e Golpear'], w: 30, dmg: 7, block: 7 },
      heavy_blow: { name: ['Heavy Blow', 'Golpe Pesado'], w: 15, dmg: 15 }, raise_guard: { name: ['Raise Guard', 'Erguer Guarda'], w: 15, block: 12 } } },
  zombie_crawler: { name: ['Zombie Crawler', 'Rastejante Zumbi'], hp: 68, xp: 22, gold: [5, 9], regen: 3,
    trait: ['*Undead Flesh:* heals 3 HP a turn.', '*Carne Morta:* cura 3 de Vida por turno.'], moves: {
      claw_drag: { name: ['Claw Drag', 'Arrasto de Garras'], w: 50, dmg: 9 }, rotting_slam: { name: ['Rotting Slam', 'Pancada Pútrida'], w: 30, dmg: 13 }, shamble: { name: ['Shamble', 'Cambalear'], w: 20 } } },
  bonewitch: { name: ['Bonewitch', 'Bruxa de Ossos'], hp: 64, xp: 25, gold: [6, 11], boneShield: true,
    trait: ['*Bone Shield:* the first hit against her does nothing.', '*Escudo de Osso:* o primeiro golpe contra ela não causa dano.'], moves: {
      bone_bolt: { name: ['Bone Bolt', 'Raio de Osso'], w: 40, dmg: 11 }, warding_shield: { name: ['Warding Shield', 'Escudo Protetor'], w: 20, block: 11 },
      hexed_shard: { name: ['Hexed Shard', 'Estilhaço Amaldiçoado'], w: 25, dmg: 9, block: 6 }, cursed_wail: { name: ['Cursed Wail', 'Lamento Amaldiçoado'], w: 15, dmg: 7, weak: 2 } } },
  tomb_guardian: { name: ['Tomb Guardian', 'Guardião do Túmulo'], hp: 105, xp: 55, gold: [18, 26], ward: 8,
    trait: ['*Fortress Stance:* gains 8 block every turn.', '*Postura de Fortaleza:* ganha 8 de bloqueio por turno.'], moves: {
      shield_slam: { name: ['Shield Slam', 'Pancada de Escudo'], w: 40, dmg: 13, block: 6 }, greatsword_strike: { name: ['Greatsword Strike', 'Golpe de Espadão'], w: 35, dmg: 20 }, fortress: { name: ['Fortress', 'Fortaleza'], w: 20, block: 12 } } },
  floor1_boss: { name: ['The Crypt Lord', 'O Senhor da Cripta'], hp: 145, xp: 80, gold: [34, 44], third: { block: 15 },
    trait: ['*Bone Summons:* gains 15 block every 3rd turn.', '*Invocar Ossos:* ganha 15 de bloqueio a cada 3 turnos.'], moves: {
      bone_slam: { name: ['Bone Slam', 'Pancada de Osso'], w: 40, dmg: 19 }, dark_decree: { name: ['Dark Decree', 'Decreto Sombrio'], w: 30, dmg: 14, block: 10 }, grave_chill: { name: ['Grave Chill', 'Frio da Sepultura'], w: 30, dmg: 11, weak: 2 } } },

  // Floor 2
  goblin_scrapper: { name: ['Goblin Scrapper', 'Goblin Brigão'], hp: 76, xp: 24, gold: [6, 11], moves: {
    quick_slash: { name: ['Quick Slash', 'Corte Rápido'], w: 40, dmg: 6, hits: 2 }, frenzied: { name: ['Frenzied Strike', 'Golpe Frenético'], w: 30, dmg: 17, expose: 2 }, shield_bash: { name: ['Shield Bash', 'Pancada de Escudo'], w: 30, dmg: 9, block: 9 } } },
  goblin_shaman: { name: ['Goblin Shaman', 'Xamã Goblin'], hp: 80, xp: 28, gold: [7, 13],
    trait: ['*Hex:* its bolts slip Curses into your discard pile.', '*Feitiço:* seus raios põem Maldições no seu descarte.'], moves: {
      hex_bolt: { name: ['Hex Bolt', 'Raio Enfeitiçado'], w: 40, dmg: 11, curse: 1 }, dark_ward: { name: ['Dark Ward', 'Proteção Sombria'], w: 25, block: 15 }, spirit_drain: { name: ['Spirit Drain', 'Dreno Espiritual'], w: 35, dmg: 12, drain: 1 } } },
  goblin_assassin: { name: ['Goblin Assassin', 'Assassino Goblin'], hp: 74, xp: 26, gold: [7, 12],
    trait: ['*Vanish:* a Backstab always follows.', '*Desaparecer:* sempre vem um Ataque pelas Costas em seguida.'], moves: {
      quick_strike: { name: ['Quick Strike', 'Golpe Rápido'], w: 45, dmg: 13 }, vanish: { name: ['Vanish', 'Desaparecer'], w: 25, block: 10, then: 'backstab' },
      backstab: { name: ['Backstab', 'Ataque pelas Costas'], only: 'follow', dmg: 24 }, dirty_trick: { name: ['Dirty Trick', 'Truque Sujo'], w: 30, dmg: 9, weak: 2 } } },
  hobgoblin_warchief: { name: ['Hobgoblin Warchief', 'Chefe de Guerra Hobgoblin'], hp: 158, xp: 70, gold: [22, 32], moves: {
    war_cry: { name: ['War Cry', 'Grito de Guerra'], only: 'opener', block: 12, rage: [5, 3] }, cleave: { name: ['Cleave', 'Talhar'], w: 40, dmg: 21 },
    shield_smash: { name: ['Shield Smash', 'Esmagamento de Escudo'], w: 35, dmg: 14, block: 14 }, brutalize: { name: ['Brutalize', 'Brutalizar'], w: 25, dmg: 24 } } },
  floor2_boss: { name: ['The Goblin King', 'O Rei Goblin'], hp: 180, xp: 95, gold: [42, 58], third: { block: 16, rage: [8, 1] },
    trait: ['*Royal Guard:* every 3rd turn, 16 block and a stronger next attack.', '*Guarda Real:* a cada 3 turnos, 16 de bloqueio e um próximo ataque mais forte.'], moves: {
      royal_smash: { name: ['Royal Smash', 'Pancada Real'], w: 35, dmg: 22 }, bellow: { name: ['Bellow', 'Brado'], w: 20, block: 20, rage: [8, 1] },
      crown_strike: { name: ['Crown Strike', 'Golpe da Coroa'], w: 30, dmg: 16, block: 12 }, execute_order: { name: ['Execute Order', 'Ordem de Execução'], w: 15, dmg: 28 } } },

  // Floor 3
  ashen_knight: { name: ['Ashen Knight', 'Cavaleiro das Cinzas'], hp: 108, xp: 34, gold: [9, 16], moves: {
    scorched_blade: { name: ['Scorched Blade', 'Lâmina Chamuscada'], w: 40, dmg: 15, scorch: 2 }, shield_of_ash: { name: ['Shield of Ash', 'Escudo de Cinzas'], w: 20, block: 20 },
    ember_strike: { name: ['Ember Strike', 'Golpe de Brasa'], w: 25, dmg: 21 }, ash_cloud: { name: ['Ash Cloud', 'Nuvem de Cinzas'], w: 15, dmg: 12, block: 10 } } },
  ember_wraith: { name: ['Ember Wraith', 'Espectro das Brasas'], hp: 86, xp: 32, gold: [8, 14], ward: 8,
    trait: ['*Intangible:* gains 8 block every turn.', '*Intangível:* ganha 8 de bloqueio por turno.'], moves: {
      mana_sear: { name: ['Mana Sear', 'Queimar Mana'], w: 40, dmg: 14, scorch: 2, drain: 1 }, phantom_strike: { name: ['Phantom Strike', 'Golpe Fantasma'], w: 35, dmg: 15, pierce: true }, wail: { name: ['Wailing Surge', 'Onda de Lamento'], w: 25, dmg: 9, hits: 2 } } },
  cinder_golem: { name: ['Cinder Golem', 'Golem de Cinzas'], hp: 124, xp: 38, gold: [10, 17], moves: {
    magma_fist: { name: ['Magma Fists', 'Punhos de Magma'], w: 35, dmg: 10, hits: 2 }, eruption: { name: ['Eruption', 'Erupção'], w: 25, dmg: 8, hits: 2, scorch: 2 }, stone_wall: { name: ['Stone Wall', 'Muralha de Pedra'], w: 20, block: 24 }, smash: { name: ['Smash', 'Esmagar'], w: 20, dmg: 26 } } },
  ashen_colossus: { name: ['Ashen Colossus', 'Colosso das Cinzas'], hp: 162, xp: 85, gold: [26, 38], enrage: 6,
    trait: ['*Enrage:* below half HP, attacks deal +6.', '*Fúria:* abaixo de metade da Vida, ataques causam +6.'], moves: {
      colossal_strike: { name: ['Colossal Strike', 'Golpe Colossal'], w: 35, dmg: 24 }, stone_aegis: { name: ['Stone Aegis', 'Égide de Pedra'], w: 20, block: 26 },
      ground_slam: { name: ['Ground Slam', 'Pancada no Solo'], w: 25, dmg: 19, scorch: 2 }, inferno_charge: { name: ['Inferno Charge', 'Investida Ardente'], w: 20, dmg: 25 } } },
  floor3_boss: { name: ['The Ashen Lord', 'O Senhor das Cinzas'], hp: 225, xp: 120, gold: [52, 70], timed: ['cataclysm', 5],
    trait: ['*Rising Inferno:* unleashes Cataclysm every 5th turn.', '*Inferno Crescente:* libera Cataclismo a cada 5 turnos.'], moves: {
      hellfire_lash: { name: ['Hellfire Lash', 'Açoite Infernal'], w: 40, dmg: 20, scorch: 2 }, ashwall: { name: ['Ashwall', 'Muralha de Cinzas'], w: 25, block: 28 },
      incinerate: { name: ['Incinerate', 'Incinerar'], w: 35, dmg: 17, strip: 12, scorch: 2 }, cataclysm: { name: ['Cataclysm', 'Cataclismo'], only: 'timed', dmg: 38, scorch: 2 } } },

  // Floor 4
  spore_shrieker: { name: ['Spore Shrieker', 'Gritador de Esporos'], hp: 136, xp: 42, gold: [11, 18], moves: {
    spore_burst: { name: ['Spore Burst', 'Explosão de Esporos'], w: 35, dmg: 15, poison: 2 }, slam: { name: ['Fungal Slam', 'Pancada Fúngica'], w: 25, dmg: 23 }, spore_shield: { name: ['Spore Shield', 'Escudo de Esporos'], w: 20, block: 24 }, toxic_shriek: { name: ['Toxic Shriek', 'Grito Tóxico'], w: 20, dmg: 10, poison: 3 } } },
  fungal_crawler: { name: ['Fungal Crawler', 'Rastejante Fúngico'], hp: 138, xp: 44, gold: [11, 19], regen: 6,
    trait: ['*Regrowth:* heals 6 HP a turn.', '*Regeneração:* cura 6 de Vida por turno.'], moves: {
      claw_slash: { name: ['Claw Slash', 'Corte de Garras'], w: 40, dmg: 10, hits: 2 }, spore_spray: { name: ['Spore Spray', 'Jato de Esporos'], w: 25, dmg: 14, poison: 2 }, harden: { name: ['Harden', 'Endurecer'], w: 15, block: 26 }, fungal_bite: { name: ['Fungal Bite', 'Mordida Fúngica'], w: 20, dmg: 17, heal: 8 } } },
  mycelid_priest: { name: ['Mycelid Priest', 'Sacerdote Micélio'], hp: 130, xp: 42, gold: [11, 18], low: 'spore_nova',
    trait: ['*Rot Communion:* casts Spore Nova when below 40% HP.', '*Comunhão:* lança Nova de Esporos abaixo de 40% de Vida.'], moves: {
      rot_bolt: { name: ['Rot Bolt', 'Raio Pútrido'], w: 40, dmg: 16, poison: 2 }, fungal_wall: { name: ['Fungal Wall', 'Muralha Fúngica'], w: 25, block: 24 }, spore_cloud: { name: ['Spore Cloud', 'Nuvem de Esporos'], w: 35, dmg: 10, poison: 3 }, spore_nova: { name: ['Spore Nova', 'Nova de Esporos'], only: 'low', dmg: 24, poison: 3 } } },
  fungal_queen: { name: ['Fungal Queen', 'Rainha Fúngica'], hp: 190, xp: 100, gold: [30, 42], third: { poison: 2, heal: 15 },
    trait: ['*Spore Mother:* every 3rd turn, heals 15 and poisons you.', '*Mãe dos Esporos:* a cada 3 turnos, cura 15 e envenena você.'], moves: {
      tendril_whip: { name: ['Tendril Whip', 'Chicote de Tentáculo'], w: 40, dmg: 12, hits: 2 }, spore_torrent: { name: ['Spore Torrent', 'Torrente de Esporos'], w: 25, dmg: 18, poison: 3 }, fungal_fortress: { name: ['Fungal Fortress', 'Fortaleza Fúngica'], w: 15, block: 30 }, decompose: { name: ['Decompose', 'Decompor'], w: 20, dmg: 22, strip: 10 } } },
  floor4_boss: { name: ['The Mycelid Sovereign', 'O Soberano Micélio'], hp: 250, xp: 135, gold: [60, 80], undying: 60,
    trait: ['*Undying:* returns once with 60 HP.', '*Imortal:* retorna uma vez com 60 de Vida.'], moves: {
      rot_wave: { name: ['Rot Wave', 'Onda Pútrida'], w: 35, dmg: 19, poison: 2 }, fungal_dominion: { name: ['Fungal Dominion', 'Domínio Fúngico'], w: 20, block: 30, heal: 15 }, twin_spore: { name: ['Twin Burst', 'Explosão Dupla'], w: 25, dmg: 10, hits: 2, poison: 2 }, decomposition: { name: ['Decomposition', 'Decomposição'], w: 20, dmg: 26, strip: 12 } } },

  // Floor 5
  void_wraith: { name: ['Voidling', 'Espectro Menor'], hp: 140, xp: 52, gold: [14, 23], ward: 12,
    trait: ['*Phase Shift:* gains 12 block every turn.', '*Mudança de Fase:* ganha 12 de bloqueio por turno.'], moves: {
      void_slash: { name: ['Void Slash', 'Corte do Vazio'], w: 40, dmg: 23 }, mana_drain_v: { name: ['Mana Drain', 'Dreno de Mana'], w: 30, dmg: 19, drain: 2 }, phase_pulse: { name: ['Phase Pulse', 'Pulso de Fase'], w: 30, dmg: 18, pierce: true } } },
  rift_stalker: { name: ['Rift Stalker', 'Espreitador da Fenda'], hp: 156, xp: 50, gold: [13, 22], moves: {
    rift_slash: { name: ['Rift Slash', 'Corte da Fenda'], w: 30, dmg: 27 }, phase_strike: { name: ['Phase Strike', 'Golpe de Fase'], w: 25, dmg: 19, pierce: true }, void_claw: { name: ['Void Claws', 'Garras do Vazio'], w: 25, dmg: 9, hits: 3 }, dimension_rend: { name: ['Rift Step', 'Passo da Fenda'], w: 20, dmg: 16, block: 18 } } },
  nullborn: { name: ['Nullborn', 'Nascido do Nada'], hp: 168, xp: 54, gold: [14, 24], moves: {
    null_strike: { name: ['Null Strike', 'Golpe Nulo'], w: 35, dmg: 22, drain: 1 }, void_crush: { name: ['Void Crush', 'Esmagamento do Vazio'], w: 25, dmg: 29 }, null_shield: { name: ['Null Shield', 'Escudo do Nada'], w: 20, block: 30 }, mana_rend: { name: ['Mana Rend', 'Dilacerar Mana'], w: 20, dmg: 18, drain: 3 } } },
  void_sovereign: { name: ['Void Wraith', 'Espectro do Vazio'], hp: 225, xp: 115, gold: [34, 48], sprite: 'void_wraith', moves: {
    mana_rend_s: { name: ['Mana Feast', 'Banquete de Mana'], w: 35, dmg: 25, drain: 2, heal: 12 }, void_storm: { name: ['Void Storm', 'Tempestade do Vazio'], w: 25, dmg: 10, hits: 3 }, null_fortress: { name: ['Null Fortress', 'Fortaleza do Nada'], w: 20, block: 36 }, annihilate: { name: ['Annihilate', 'Aniquilar'], w: 20, dmg: 27, pierce: true } } },
  floor5_boss: { name: ['The Null King', 'O Rei do Nada'], hp: 300, xp: 160, gold: [70, 95], zero: 12, low: 'final_void',
    trait: ['*Absolute Zero:* at half HP, wipes your block and deals 12.', '*Zero Absoluto:* com metade da Vida, apaga seu bloqueio e causa 12.'], moves: {
      void_rend: { name: ['Void Rend', 'Dilacerar do Vazio'], w: 40, dmg: 24, drain: 2 }, null_cascade: { name: ['Null Cascade', 'Cascata do Nada'], w: 35, dmg: 13, hits: 2 }, dark_dominion: { name: ['Dark Dominion', 'Domínio Sombrio'], w: 25, block: 38, drain: 2 }, final_void: { name: ['Final Void', 'Vazio Final'], only: 'low', dmg: 28, pierce: true } } },

  // Floor 6
  demon_guard: { name: ['Imp', 'Diabrete'], hp: 178, xp: 64, gold: [17, 27], moves: {
    hell_strike: { name: ['Hell Strike', 'Golpe Infernal'], w: 35, dmg: 24, scorch: 2 }, shield_wall: { name: ['Shield Wall', 'Muralha de Escudos'], w: 20, block: 32 }, infernal_slash: { name: ['Infernal Slash', 'Corte Infernal'], w: 25, dmg: 31 }, hellfire_blast: { name: ['Hellfire Blast', 'Explosão Infernal'], w: 20, dmg: 13, hits: 2, scorch: 2 } } },
  hellbound: { name: ['Hellhound', 'Cão Infernal'], hp: 170, xp: 62, gold: [16, 26], moves: {
    chain_strike: { name: ['Chain Strike', 'Golpe de Corrente'], w: 30, dmg: 25, strip: 8 }, demonic_howl: { name: ['Demonic Howl', 'Uivo Demoníaco'], w: 20, block: 26, poison: 3 }, whip_crack: { name: ['Savage Bites', 'Mordidas Selvagens'], w: 30, dmg: 10, hits: 3 }, infernal_chain: { name: ['Infernal Chain', 'Corrente Infernal'], w: 20, dmg: 26, strip: 16 } } },
  infernal_knight: { name: ['Infernal Knight', 'Cavaleiro Infernal'], hp: 190, xp: 68, gold: [17, 28], moves: {
    shadow_slash: { name: ['Shadow Slash', 'Corte Sombrio'], w: 35, dmg: 28 }, infernal_thrust: { name: ['Infernal Thrust', 'Estocada Infernal'], w: 25, dmg: 21, pierce: true }, dark_shield: { name: ['Dark Shield', 'Escudo Sombrio'], w: 15, block: 34 }, hell_charge: { name: ['Hell Charge', 'Investida Infernal'], w: 25, dmg: 32, scorch: 2 } } },
  demon_champion: { name: ['Demon Champion', 'Campeão Demônio'], hp: 250, xp: 130, gold: [36, 52], enrage: 10,
    trait: ['*Unholy Rage:* below half HP, attacks deal +10.', '*Fúria Profana:* abaixo de metade da Vida, ataques causam +10.'], moves: {
      champion_strike: { name: ['Champion Strike', 'Golpe do Campeão'], w: 35, dmg: 29 }, void_rend_c: { name: ['Void Rend', 'Dilacerar do Vazio'], w: 25, dmg: 21, pierce: true }, demon_shield: { name: ['Demon Shield', 'Escudo Demoníaco'], w: 20, block: 40 }, unholy_fury: { name: ['Unholy Fury', 'Fúria Profana'], w: 20, dmg: 35, scorch: 2 } } },
  floor6_boss: { name: ['The Hollow King', 'O Rei Oco'], hp: 390, xp: 200, gold: [80, 110], phases: true,
    trait: ['*Hollow Void:* at 60% HP his attacks scorch you. *Hollow Fury:* at 30% they deal +8.', '*Vazio Oco:* com 60% de Vida, seus ataques chamuscam. *Fúria Oca:* com 30%, causam +8.'], moves: {
      void_smash: { name: ['Void Smash', 'Pancada do Vazio'], w: 35, dmg: 29 }, hollow_tide: { name: ['Hollow Tide', 'Maré Oca'], w: 25, dmg: 15, hits: 2 }, crown_of_thorns: { name: ['Crown of Thorns', 'Coroa de Espinhos'], w: 20, block: 42, drain: 2 }, hollow_rend: { name: ['Hollow Rend', 'Dilacerar Oco'], w: 20, dmg: 27, pierce: true }, annihilation: { name: ['Annihilation', 'Aniquilação'], only: 'phase3', w: 15, dmg: 40 } } },

  // Mystery fights
  living_tome: { name: ['The Bound Beast', 'A Besta Acorrentada'], hp: 100, xp: 45, gold: [15, 20], moves: {
    cursed_verse: { name: ['Cursed Verse', 'Verso Maldito'], w: 30, dmg: 14 }, ink_barrage: { name: ['Ink Barrage', 'Rajada de Tinta'], w: 25, dmg: 5, hits: 3 }, binding_words: { name: ['Binding Words', 'Palavras de Amarra'], w: 15, dmg: 11, weak: 2 }, vellum_guard: { name: ['Vellum Guard', 'Guarda de Pergaminho'], w: 15, block: 20 }, dread_chapter: { name: ['Dread Chapter', 'Capítulo do Pavor'], w: 15, dmg: 10, poison: 3 } } },
  unchained_beast: { name: ['The Unchained Beast', 'A Besta Desacorrentada'], hp: 115, xp: 45, gold: [40, 40], moves: {
    savage_bite: { name: ['Savage Bite', 'Mordida Selvagem'], w: 30, dmg: 20 }, claw_swipe: { name: ['Claw Swipe', 'Golpe de Garras'], w: 25, dmg: 8, hits: 2 }, guard_stance: { name: ['Brace', 'Firmar-se'], w: 20, block: 18 }, feral_pounce: { name: ['Feral Pounce', 'Bote Feroz'], w: 25, dmg: 14, block: 8 } } },
  cloaked_stranger: { name: ['The Cloaked Stranger', 'O Estranho Encapuzado'], hp: 115, xp: 45, gold: [60, 60], moves: {
    shadow_lash: { name: ['Shadow Lash', 'Açoite Sombrio'], w: 30, dmg: 9, hits: 2 }, phantom_flurry: { name: ['Phantom Flurry', 'Rajada Fantasma'], w: 20, dmg: 6, hits: 3 }, void_barrage: { name: ['Void Barrage', 'Barragem do Vazio'], w: 15, dmg: 5, hits: 4 }, spectral_guard: { name: ['Spectral Guard', 'Guarda Espectral'], w: 20, block: 20 }, curse_volley: { name: ['Curse Volley', 'Saraivada Maldita'], w: 15, dmg: 12, weak: 2 } } },
};
