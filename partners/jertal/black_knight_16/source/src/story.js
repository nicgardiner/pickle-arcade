// Story: the demon's opening lines, the four quests, and the mystery rooms. Kept to a few short lines each.
// Effects ("fx") are data, so the game can both apply them and show the player exactly what they do.

export const INTRO = [
  ['Your soul is mine, knight. You signed the pact.', 'Sua alma é minha, cavaleiro. Você assinou o pacto.'],
  ['Six floors down sits the Hollow King, who calls himself a god.', 'Seis andares abaixo está o Rei Oco, que se diz um deus.'],
  ['Bring me his crown, and we will discuss your debt.', 'Traga-me a coroa dele, e falaremos da sua dívida.'],
];

// when: 'win' (after a fight) · 'floor' (on arrival) · 'boss' (before the boss) · or a room type
export const QUESTS = {
  widows_bargain: [
    { floor: 1, when: 'win', title: ['A Letter on a Dead Man', 'Uma Carta em um Morto'], fx: { gold: 12 }, lines: [
      ['A soldier sits dead against the wall, a worn letter in his pocket.', 'Um soldado jaz morto contra a parede, com uma carta gasta no bolso.'],
      ['“Aldric, do not follow me. If I kill what lives at the bottom, our son comes back. — Sera”', '“Aldric, não me siga. Se eu matar o que vive no fundo, nosso filho volta. — Sera”']] },
    { floor: 2, when: 'merchant', title: ['The Merchant Knew Her', 'O Mercador a Conhecia'], fx: { gold: 15 }, lines: [
      ['“You found Aldric. His wife came through here. She paid with her son’s christening ruby.”', '“Você encontrou Aldric. A esposa dele passou por aqui. Pagou com o rubi de batismo do filho.”'],
      ['He slides you some coins. “She would have wanted someone to make it.”', 'Ele lhe passa algumas moedas. “Ela ia querer que alguém conseguisse.”']] },
    { floor: 3, when: 'mystery', force: 'mystery', title: ['Sera’s Wall', 'O Muro de Sera'], fx: { maxHp: 8 }, lines: [
      ['Small, careful letters are scratched into the stone.', 'Letras pequenas e cuidadosas estão riscadas na pedra.'],
      ['“He is not dead. The King keeps him behind glass, on floor six. He looked at me.”', '“Ele não morreu. O Rei o guarda atrás do vidro, no sexto andar. Ele olhou para mim.”']] },
    { floor: 4, when: 'win-boss', title: ['The Child’s Hand', 'A Mão da Criança'], fx: { stat: 'str' }, lines: [
      ['A pale light, no bigger than a child’s hand, pulses in the stairwell and points down.', 'Uma luz pálida, do tamanho da mão de uma criança, pulsa na escada e aponta para baixo.'],
      ['Something down there wants you to win.', 'Algo lá embaixo quer que você vença.']] },
    { floor: 5, when: 'rest', force: 'rest', title: ['The Glass Room', 'A Sala de Vidro'], fx: { healPct: 100 }, lines: [
      ['You dream of a boy sitting very still in a room of glass.', 'Você sonha com um menino imóvel em uma sala de vidro.'],
      ['He sees you. He says one word, and the glass breaks.', 'Ele vê você. Diz uma palavra, e o vidro se quebra.']] },
    { floor: 6, when: 'floor', title: ['Sera’s Locket', 'O Medalhão de Sera'], fx: { flag: 'locket' }, note: ['Once, a blow that would drop you below 15 HP leaves you at 15.', 'Uma vez, um golpe que o deixaria abaixo de 15 de Vida deixa você com 15.'], lines: [
      ['There is a locket in your pack that was not there before. Inside, a painted boy.', 'Há um medalhão na sua bolsa que não estava lá antes. Dentro, um menino pintado.']] },
  ],
  the_other_one: [
    { floor: 1, when: 'mystery', force: 'mystery', title: ['Something in the Dark', 'Algo na Escuridão'], fx: { flag: 'steady' }, note: ['Your guards give +2 block.', 'Suas guardas dão +2 de bloqueio.'], lines: [
      ['The room is empty, but one shadow is the wrong shape. It is watching you.', 'A sala está vazia, mas uma sombra tem a forma errada. Ela observa você.'],
      ['It stands the way you stand.', 'Ela fica de pé do jeito que você fica.']] },
    { floor: 2, when: 'win', title: ['Not Alone', 'Não Está Sozinho'], fx: { gold: 25 }, lines: [
      ['Something moves behind you. When you turn, there are only coins on the floor.', 'Algo se move atrás de você. Quando você se vira, há apenas moedas no chão.']] },
    { floor: 3, when: 'mystery', force: 'mystery', title: ['The Figure in the Doorway', 'A Figura na Porta'], fx: { card: 'copy', flag: 'ambush' }, note: ['It copies one of your attacks and hands it back.', 'Ela copia um dos seus ataques e o devolve.'], lines: [
      ['Your height. Your armour, almost. It speaks with your voice, a second late.', 'Sua altura. Sua armadura, quase. Fala com a sua voz, um segundo atrasada.']] },
    { floor: 4, when: 'rest', force: 'rest', title: ['The Watched Rest', 'O Descanso Vigiado'], fx: { maxHp: 10 }, lines: [
      ['It is already sitting by the fire when you arrive.', 'Já está sentada junto ao fogo quando você chega.'],
      ['By morning the fire still burns. It kept watch while you slept.', 'De manhã o fogo ainda arde. Ela vigiou enquanto você dormia.']] },
    { floor: 5, when: 'win', title: ['It Went Ahead', 'Ela Foi à Frente'], fx: { healPct: 60 }, lines: [
      ['There are wounds on this floor’s champion that you did not make.', 'Há feridas no campeão deste andar que você não fez.']] },
    { floor: 6, when: 'floor', title: ['Outside the Door', 'Do Lado de Fora da Porta'], fx: { flag: 'parting' }, note: ['Start the final fight with 25 block.', 'Comece a luta final com 25 de bloqueio.'], lines: [
      ['It waits in the corridor, nods once, and steps back into the dark.', 'Ela espera no corredor, acena uma vez e recua para a escuridão.']] },
  ],
  the_archivist: [
    { floor: 1, when: 'mystery', force: 'mystery', title: ['The Cataloguer', 'O Catalogador'], fx: { gold: 12 }, lines: [
      ['An old man writes at a desk stacked to the ceiling with books.', 'Um velho escreve em uma mesa com livros empilhados até o teto.'],
      ['“You got further than the last one. The King was human once, you know. He refused to die.”', '“Você foi mais longe que o último. O Rei já foi humano, sabia? Ele se recusou a morrer.”']] },
    { floor: 2, when: 'win', title: ['The Margin Note', 'A Nota à Margem'], fx: { card: 'spell' }, lines: [
      ['A page he gave you has new writing: “I want this one to win.”', 'A página que ele lhe deu tem algo novo escrito: “Quero que este vença.”'],
      ['Beneath it, he has sketched a spell.', 'Abaixo, ele esboçou um feitiço.']] },
    { floor: 3, when: 'shrine', force: 'shrine', title: ['Cedric at the Shrine', 'Cedric no Santuário'], fx: { flag: 'shrine' }, note: ['This shrine blesses 1 more card.', 'Este santuário abençoa mais 1 carta.'], lines: [
      ['“I watched a woman pray here once. I could have warned her. I only wrote it down.”', '“Vi uma mulher rezar aqui. Eu poderia tê-la avisado. Só anotei.”']] },
    { floor: 4, when: 'win', title: ['The Hidden Page', 'A Página Oculta'], fx: { maxHp: 10 }, lines: [
      ['“The King asked to read about the knight. I told him it was not finished.”', '“O Rei pediu para ler sobre o cavaleiro. Eu disse que não estava terminado.”']] },
    { floor: 5, when: 'boss', title: ['One Last Chapter', 'Um Último Capítulo'], fx: { heal: 20 }, lines: [
      ['Cedric waits outside the boss’s door with one book under his arm.', 'Cedric espera do lado de fora da porta do chefe com um livro debaixo do braço.'],
      ['“Four thousand years of bad endings. Let me write one good one.”', '“Quatro mil anos de finais ruins. Deixe-me escrever um bom.”']] },
    { floor: 6, when: 'floor', title: ['The Last Chapter', 'O Último Capítulo'], fx: { flag: 'rattled' }, note: ['The Hollow King’s hits deal 4 less.', 'Os golpes do Rei Oco causam 4 a menos.'], lines: [
      ['“He knows we are here. He has not been angry in a very long time. Use that.”', '“Ele sabe que estamos aqui. Faz muito tempo que não sente raiva. Use isso.”']] },
  ],
  ones_before: [
    { floor: 1, when: 'rest', force: 'rest', title: ['The Running Figure', 'A Figura Correndo'], fx: { healPct: 30 }, lines: [
      ['You close your eyes and see a knight you do not know, running for a door.', 'Você fecha os olhos e vê um cavaleiro desconhecido correndo até uma porta.'],
      ['They turn and look straight at you.', 'Ele se vira e olha direto para você.']] },
    { floor: 2, when: 'win', title: ['A Memory Not Yours', 'Uma Memória que Não é Sua'], fx: { gold: 15 }, lines: [
      ['Someone else stood here once, over this same enemy. They left their gold behind.', 'Outra pessoa já esteve aqui, sobre este mesmo inimigo. Deixou o ouro para trás.']] },
    { floor: 3, when: 'merchant', force: 'merchant', title: ['Someone Else’s Face', 'O Rosto de Outra Pessoa'], fx: { flag: 'discount' }, note: ['This merchant’s prices are 30% lower.', 'Os preços deste mercador caem 30%.'], lines: [
      ['“Sorry. You looked like someone who came through long ago. They got as far as floor four.”', '“Desculpe. Você parecia alguém que passou aqui há muito tempo. Chegou até o quarto andar.”']] },
    { floor: 4, when: 'rest', force: 'rest', title: ['The Three', 'Os Três'], fx: { maxHp: 6 }, lines: [
      ['Three knights sit where you are sitting, passing a flask, laughing.', 'Três cavaleiros sentam onde você está, passando um frasco, rindo.'],
      ['Then they go in together. The vision is kind enough to stop there.', 'Então entram juntos. A visão tem a gentileza de parar ali.']] },
    { floor: 5, when: 'win', title: ['They Found the Weakness', 'Eles Encontraram a Fraqueza'], fx: { flag: 'burst' }, note: ['Your next first strike deals double damage.', 'Seu próximo primeiro golpe causa o dobro de dano.'], lines: [
      ['For a second, hands like yours play these same cards. They did not win, but they learned.', 'Por um segundo, mãos como as suas jogam estas mesmas cartas. Não venceram, mas aprenderam.']] },
    { floor: 6, when: 'floor', title: ['They Stand Aside', 'Eles se Afastam'], fx: { healPct: 40, flag: 'fullboss' }, note: ['You will face the King at full HP.', 'Você enfrentará o Rei com a Vida cheia.'], lines: [
      ['Everyone who came this far is here. One by one, they step back to let you through.', 'Todos os que chegaram até aqui estão presentes. Um a um, abrem caminho para você.']] },
  ],
};

// roll: outcomes with odds. Without a roll the single outcome is certain.
export const MYSTERIES = {
  weeping_altar: { title: ['The Weeping Altar', 'O Altar Choroso'], desc: ['Old blood, old coins, and the feeling of being heard.', 'Sangue velho, moedas velhas e a sensação de ser ouvido.'], options: [
    { text: ['Offer blood', 'Oferecer sangue'], fx: { hp: -8, gold: 25 } }, { text: ['Pray', 'Rezar'], fx: { heal: 14 } }] },
  shadowed_library: { title: ['The Shadowed Library', 'A Biblioteca Sombria'], desc: ['One book opens by itself. Something is bound inside it.', 'Um livro se abre sozinho. Algo está preso dentro dele.'], options: [
    { text: ['Read it', 'Ler'], fight: 'living_tome', prize: 'ethereal_binding' }, { text: ['Leave it shut', 'Deixá-lo fechado'], fx: {} }] },
  poison_well: { title: ['The Poison Well', 'O Poço Venenoso'], desc: ['Green, foul, and oddly familiar.', 'Verde, fétido e estranhamente familiar.'], options: [
    { text: ['Fill a flask', 'Encher um frasco'], fx: { potion: 'poison_flask' } }, { text: ['Drink deep', 'Beber até o fundo'], fx: { maxHp: -5, regen: 1 } }] },
  demon_bargain: { title: ['The Demon’s Bargain', 'A Barganha do Demônio'], desc: ['An imp holds out a glowing card and taps its chest. It wants paying.', 'Um diabrete estende uma carta brilhante e bate no peito. Quer pagamento.'], options: [
    { text: ['Pay in blood', 'Pagar com sangue'], fx: { maxHp: -3, card: 'demons_bargain' } }, { text: ['Pay in gold', 'Pagar com ouro'], cost: 20, fx: { card: 'demons_bargain' } }, { text: ['Walk away', 'Ir embora'], fx: {} }] },
  dark_mirror: { title: ['The Dark Mirror', 'O Espelho Sombrio'], desc: ['Your reflection smiles. You are not smiling.', 'Seu reflexo sorri. Você não está sorrindo.'], options: [
    { text: ['Touch it', 'Tocá-lo'], roll: [[60, { maxHp: 8 }], [40, { maxHp: -5 }]] }, { text: ['Smash it', 'Quebrá-lo'], fx: { hp: -5, gold: 18 } }] },
  forgotten_cache: { title: ['The Forgotten Cache', 'O Esconderijo Esquecido'], desc: ['A loose stone hides something someone meant to come back for.', 'Uma pedra solta esconde algo que alguém pretendia buscar.'], options: [
    { text: ['Open it carefully', 'Abrir com cuidado'], fx: { gold: 18 } }, { text: ['Force it', 'Forçar'], roll: [[60, { gold: 40 }], [40, { hp: -12 }]] }] },
  soul_fragment: { title: ['A Soul Fragment', 'Um Fragmento de Alma'], desc: ['Someone’s last moment, still drifting.', 'O último momento de alguém, ainda à deriva.'], options: [
    { text: ['Absorb it', 'Absorver'], fx: { energy: 1, maxHp: -8 } }, { text: ['Channel it', 'Canalizar'], fx: { startMana: 2 } }, { text: ['Let it go', 'Libertar'], fx: { heal: 15 } }] },
  chained_beast: { title: ['The Chained Beast', 'A Besta Acorrentada'], desc: ['It strains against rusted chains. Its eyes are not an animal’s.', 'Ela força as correntes enferrujadas. Seus olhos não são de animal.'], options: [
    { text: ['Free it and fight', 'Libertar e lutar'], fight: 'unchained_beast' }, { text: ['Take its keeper’s purse', 'Pegar a bolsa do guardião'], fx: { gold: 20 } }] },
  blood_fountain: { title: ['The Blood Fountain', 'A Fonte de Sangue'], desc: ['Warm, red, and somehow good for you.', 'Morna, vermelha e, de algum modo, boa para você.'], options: [
    { text: ['Drink deep', 'Beber muito'], roll: [[60, { heal: 25 }], [40, { heal: 25, maxHp: -3 }]] }, { text: ['Take a sip', 'Dar um gole'], fx: { heal: 12 } }] },
  alchemist_lab: { title: ['The Alchemist’s Workshop', 'A Oficina do Alquimista'], desc: ['The alchemist is a skeleton. The experiment is still simmering.', 'O alquimista é um esqueleto. O experimento ainda ferve.'], options: [
    { text: ['Bottle a potion', 'Engarrafar uma poção'], fx: { potion: 'random' } }, { text: ['Finish the experiment', 'Concluir o experimento'], roll: [[40, { maxHp: 8 }], [30, { startMana: 2 }], [30, { hp: -10 }]] }] },
  ancient_shrine: { title: ['An Ancient Shrine', 'Um Santuário Antigo'], desc: ['It asks for nothing. It takes what is given.', 'Não pede nada. Aceita o que é dado.'], options: [
    { text: ['Leave an offering', 'Deixar uma oferenda'], cost: 15, fx: { maxHp: 8 } }, { text: ['Rob it', 'Roubar'], roll: [[60, { gold: 20 }], [40, { gold: 20, maxHp: -4 }]] }, { text: ['Walk away', 'Ir embora'], fx: {} }] },
  ritual_circle: { title: ['The Ritual Circle', 'O Círculo Ritual'], desc: ['The rite was never finished.', 'O ritual nunca foi concluído.'], options: [
    { text: ['Step inside', 'Entrar'], roll: [[25, { healPct: 100 }], [25, { maxHp: 10 }], [20, { energy: 1 }], [30, { hp: -15 }]] }, { text: ['Scuff out the runes', 'Apagar as runas'], fx: { gold: 15 } }] },
  whispering_walls: { title: ['The Whispering Walls', 'As Paredes Sussurrantes'], desc: ['Names, numbers, warnings, all at once.', 'Nomes, números, avisos, tudo ao mesmo tempo.'], options: [
    { text: ['Listen', 'Ouvir'], fx: { gold: 20 } }, { text: ['Clear your mind', 'Limpar a mente'], fx: { startMana: 1, heal: 8 } }] },
  dead_traveller: { title: ['The Dead Traveller', 'O Viajante Morto'], desc: ['They look almost relieved. Their pack is within reach.', 'Parece quase aliviado. A mochila está ao alcance.'], options: [
    { text: ['Take the gold', 'Pegar o ouro'], fx: { gold: 22 } }, { text: ['Take a card', 'Pegar uma carta'], fx: { card: 'special' } }] },
  cursed_idol: { title: ['The Cursed Idol', 'O Ídolo Amaldiçoado'], desc: ['Solid gold, and heavier than it should be.', 'Ouro maciço, e mais pesado do que deveria.'], options: [
    { text: ['Take it', 'Pegar'], roll: [[50, { gold: 40 }], [50, { gold: 40, maxHp: -6 }]] }, { text: ['Leave it', 'Deixar'], fx: {} }] },
  prisoner: { title: ['The Golden Chamber', 'A Câmara Dourada'], desc: ['A room full of gold, and a hooded figure telling you to leave.', 'Uma sala cheia de ouro e uma figura encapuzada mandando você sair.'], options: [
    { text: ['Take the gold and fight', 'Pegar o ouro e lutar'], fight: 'cloaked_stranger' }, { text: ['Leave', 'Sair'], fx: {} }] },
};
