// What people say in the locker room after a game. Each entry is a short chat: [who, words], one line after another.
// who: a, b = anyone; q = the quiet one (Josh); top = most goals; gk = the goalie; beers = whoever brought them; mal = Mal Moss.
// Words in {braces} are filled in from the game just played. A chat is skipped when somebody in it isn't in the room.
(function (root) {
  'use strict';
  const QUIET = ['did7'], // Josh doesn't say much
    MAL = 'did22';
  const CHATS = {
    win: [
      [['a', 'Frame that scoreline.']],
      [['a', '{them} were cooked by the third.']],
      [['a', 'Nobody tell them how tired we were.']],
      [
        ['a', 'Did we deserve that?'],
        ['b', 'Not even slightly.'],
      ],
      [
        ['a', 'We should play like that every week.'],
        ['b', 'Steady on.'],
      ],
      [['a', '{score}. I will be mentioning that at work.']],
      [
        ['a', 'Are we good now?'],
        ['b', 'We are for about an hour.'],
      ],
    ],
    bigwin: [
      [
        ['a', '{score}! Did we remember to shake hands?'],
        ['b', 'Some of us did.'],
      ],
      [['a', 'I almost felt bad. Almost.']],
    ],
    loss: [
      [['a', 'We will get them next time.']],
      [
        ['a', 'We won the first five minutes.'],
        ['b', 'We won the warm-up.'],
      ],
      [['a', 'I blame the floor.']],
      [
        ['a', 'What went wrong?'],
        ['b', 'They scored more.'],
      ],
      [['a', 'Still beats staying home.']],
      [['a', 'Losing gives you a thirst.']],
    ],
    bigloss: [
      [
        ['a', '{score}. Nobody look it up.'],
        ['b', 'Too late, my mum was watching.'],
      ],
      [['a', 'That was a learning experience. I learned a lot.']],
    ],
    ot: [
      [
        ['a', 'Overtime. My heart cannot take it.'],
        ['b', 'Your legs went first.'],
      ],
    ],
    scorer: [
      [
        ['a', '{topn} for {topf} tonight!'],
        ['top', 'Someone had to.'],
      ],
      [
        ['top', 'Did you see the last one?'],
        ['a', 'You have told us twice.'],
      ],
    ],
    you: [
      [['a', '{topn} tonight, {you}. Leave some for us.']],
      [
        ['a', 'How did that last one go in, {you}?'],
        ['b', 'Eyes closed. I saw it.'],
      ],
    ],
    dirty: [[['a', '{pens} penalties. The ref knows our names now.']]],
    clean: [
      [
        ['a', 'No penalties. Who are we?'],
        ['b', 'Old.'],
      ],
    ],
    any: [
      [['a', 'Who has the tape?']],
      [['a', 'My shin pads are alive.']],
      [['a', 'These wheels have had it.']],
      [['a', 'Has anyone seen my other sock?']],
      [['a', 'Do not smell the gloves.']],
      [
        ['a', 'Is that my towel?'],
        ['b', 'It is now.'],
      ],
      [
        ['a', 'Pizza after?'],
        ['b', 'Always pizza after.'],
      ],
      [['a', 'My knees have lodged a complaint.']],
      [
        ['a', 'Work in the morning.'],
        ['b', 'We do not say that word in here.'],
      ],
      [
        ['a', 'Same time next week?'],
        ['b', 'If I can walk.'],
      ],
      [
        ['a', 'New stick?'],
        ['b', 'Old stick, new tape.'],
      ],
      [
        ['a', 'When did you last wash that jersey?'],
        ['b', 'It is lucky.'],
      ],
      [
        ['a', 'I pulled something.'],
        ['b', 'Not a crowd, that is for sure.'],
      ],
      [['a', 'Showers are cold again.']],
      [
        ['a', 'I was wide open.'],
        ['b', 'You were on the bench.'],
        ['a', 'Wide open.'],
      ],
      [
        ['a', 'Fees are due.'],
        ['b', 'Sorry, which way is the door?'],
      ],
    ],
    beers: [
      [
        ['a', 'These are cold. Good work, {beersf}.'],
        ['beers', 'I do my best.'],
      ],
      [
        ['a', 'Light beer, {beersf}?'],
        ['beers', 'You are welcome.'],
      ],
      [['a', 'Who is on beers next week?']],
    ],
    gk: [
      [
        ['a', '{gkf} was a wall tonight.'],
        ['gk', 'My everything hurts.'],
      ],
      [
        ['gk', 'Did anyone else feel like defending?'],
        ['a', 'We had you for that.'],
      ],
    ],
    quiet: [
      [
        ['a', 'Good game, {qf}?'],
        ['q', 'Yep.'],
      ],
      [
        ['a', '{qf}, say a few words.'],
        ['q', 'Nah.'],
      ],
      [
        ['a', 'What do you reckon, {qf}?'],
        ['q', '...'],
        ['a', 'Well said.'],
      ],
      [
        ['a', '{qf} has gone quiet.'],
        ['b', 'Gone?'],
        ['q', 'Mm.'],
      ],
      [
        ['a', 'You right, {qf}?'],
        ['q', 'Yeah.'],
        ['a', 'Two words this week. Big night.'],
      ],
    ],
    donkey: [
      [
        ['a', 'Do the donkey, Mal.'],
        ['mal', 'Hee-haw.'],
      ],
    ],
  };
  // One-liners for when something happens
  const SAY = {
    tapped: [
      'What?',
      'Good game, {you}.',
      'Cheers, {you}.',
      'I am stuck in this sock.',
      'Nice pass. That one time.',
      'You buying?',
      'I am too old for this.',
      'Mate.',
      'Same again next week.',
    ],
    tappedQ: ['...', 'Yep.', 'Mm.', 'All good.', 'Cheers.', '...'],
    bring: ['Beers are on me.', 'My turn. Who is thirsty?', 'I brought the cold ones.', 'Right, heads up.'],
    bringQ: ['Beers.'],
    you: ['Here you go, {you}.', 'Catch, {you}.', 'One for you, {you}.'],
    youQ: ['Here.'],
    thanks: ['Cheers!', 'Legend.', 'Lovely.', 'About time.', 'You beauty.', 'Ta.'],
    thanksQ: ['Ta.'],
    bye: [
      'See ya!',
      'Later, legends.',
      'I am off. Good game.',
      'Night, all.',
      'Right, that is me.',
      'My lift is here. Bye!',
      'See you next week.',
    ],
    byeback: ['See ya, {n}!', 'Later, {n}.', 'Night, {n}.', 'Bye!'],
    byebackQ: ['Bye.'],
    hit: [
      'Oi!',
      'Ow!',
      'Right, you are done.',
      'Cheap shot!',
      'In the ear!',
      'I was drinking that!',
      'Who threw that?',
    ],
    hitQ: ['...', 'Ow.', 'Hm.'],
    got: ['Got one!', 'Bullseye!', 'Too easy!', 'Have that!'],
    tape: ['Tape fight!', 'Oh, it is on.', 'Roll them up!'],
    chug: ['Bottoms up!', 'No spilling!', 'Loser cleans the showers.'],
    won: ['Too easy.', 'Next!', 'Did not even taste it.'],
    wonQ: ['...', 'Done.'],
    lost: ['Where does it all go?', 'Robbed.', 'I want a recount.', 'Beaten by {you}. Great.'],
    last: ['Get the lights, {you}?'],
  };
  root.BANTER = { CHATS, SAY, QUIET, MAL };
})(window);
