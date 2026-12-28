// Dry Ice Devils inline hockey: teams, rosters, venues, cups, beer league events, commentary.
// Plain data. Ratings are built from a team tier and a player type, so tuning one line retunes a team.
(function (root) {
  'use strict';

  // --- small seeded random, so every roster is the same on every device
  function hash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Player types. Offsets from the team tier: spd sht hnd pas def phy
  const TYPES = {
    S: { name: 'Sniper', o: [0, 13, 3, -4, -9, -3] },
    Z: { name: 'Burner', o: [14, -2, 3, -3, -5, -7] },
    D: { name: 'Dangler', o: [4, 1, 14, 0, -9, -10] },
    P: { name: 'Playmaker', o: [1, -5, 6, 14, -3, -9] },
    B: { name: 'Stay-at-home', o: [-5, -4, -6, 2, 14, 6] },
    E: { name: 'Enforcer', o: [-7, 3, -9, -6, 8, 16] },
    A: { name: 'All-rounder', o: [3, 3, 3, 3, 3, 2] },
  };
  const GTYPES = {
    R: { name: 'Reflex', o: [10, 0, 2] },
    H: { name: 'Shuffler', o: [0, 11, 0] },
    W: { name: 'Wall', o: [3, -4, 10] },
  };
  const clampR = (v) => Math.max(35, Math.min(99, Math.round(v)));

  // Power moves: one each. Spots are in metres from centre, written as if attacking to the right.
  // need: 'puck' = you are carrying it, 'nopuck' = they are, 'goalie' = shots are coming.
  const MOVES = {
    run: {
      name: 'The Long Run',
      btn: 'Run',
      need: 'puck',
      where: 'By the face-off dots in your own end',
      what: 'Flies up the left side, cuts across the front and shoots.',
      spots: [
        { x: -14, z: -6.2, r: 3.6 },
        { x: -14, z: 6.2, r: 3.6 },
      ],
    },
    bank: {
      name: 'Bank Job',
      btn: 'Bank',
      need: 'puck',
      where: 'Behind their goal line',
      what: 'Flips it over the net, off the goalie and in.',
      spots: [{ x0: 20.7, x1: 24.6, z: 7 }],
    },
    glue: {
      name: 'Glue Hands',
      btn: 'Glue',
      need: 'puck',
      where: 'The centre circle',
      what: 'A long burst, and nobody can take the puck off him.',
      spots: [{ x: 0, z: 0, r: 4.4 }],
    },
    moon: {
      name: 'Moon Ball',
      btn: 'Moon',
      need: 'puck',
      where: 'Your own side of halfway',
      what: 'A huge, slow, looping shot that drops in under the bar.',
      spots: [{ x0: -9.5, x1: -0.8, z: 11 }],
    },
    missile: {
      name: 'The Missile',
      btn: 'Missile',
      need: 'puck',
      where: 'Their blue line',
      what: 'The hardest shot in the building.',
      spots: [{ x0: 6, x1: 9.4, z: 11 }],
    },
    wreck: {
      name: 'Wrecking Ball',
      btn: 'Wreck',
      need: 'nopuck',
      where: 'Your own blue line, when they have the puck',
      what: 'Flattens everyone between him and the puck, then takes it.',
      spots: [{ x0: -12, x1: -4, z: 11.4 }],
    },
    thread: {
      name: 'Eye of the Needle',
      btn: 'Needle',
      need: 'puck',
      where: 'Along the boards in their end',
      what: 'A pass through everybody for a one-timer in the slot.',
      spots: [{ x0: 9.5, x1: 18.5, z: 11.6, zin: 7.4 }],
    },
    dangle: {
      name: 'Rug Pull',
      btn: 'Rug pull',
      need: 'puck',
      where: 'The slot, between their face-off dots',
      what: 'Left, right, goalie on the floor, tap it in.',
      spots: [{ x: 13, z: 0, r: 3.3 }],
    },
    donkey: {
      name: 'The Donkey',
      btn: 'Donkey',
      need: 'puck',
      where: 'Low in their end, either side of the net',
      what: 'Turns his back, reverses to the front of the net and kicks it in behind him.',
      spots: [
        { x: 16.6, z: -5.6, r: 3.2 },
        { x: 16.6, z: 5.6, r: 3.2 },
      ],
    },
    wall: {
      name: 'The Wall',
      btn: 'Wall',
      need: 'goalie',
      where: 'His own net, when a shot is on',
      what: 'Almost nothing gets past him for four seconds.',
    },
  };
  // The Devils each have their own. Everyone else goes by type.
  const DEVILS = {
    'Josh Bohl': 'run',
    'Jason Van Beest': 'bank',
    'Jack Hodgekinson': 'glue',
    'Nick Hodgkinson': 'moon',
    'Dan Graver': 'missile',
    'Marcus Bendall': 'wreck',
    'Mal Moss': 'donkey',
    'Xander Hobson': 'dangle',
  };
  const BYTYPE = {
    S: ['missile', 'bank'],
    Z: ['run', 'run', 'glue'],
    D: ['dangle'],
    P: ['thread', 'bank'],
    B: ['moon', 'wreck'],
    E: ['wreck'],
    A: ['glue', 'moon', 'missile'],
  };

  function makePlayer(teamId, tier, line) {
    const [name, num, type, bio, nick] = line.split('|');
    const r = rng(hash(teamId + name));
    const g = (GTYPES[type] && line.split('|')[5] === 'G') || false;
    const p = { id: teamId + num, name, num: +num, type, bio: bio || '', nick: nick || '', xp: 0 };
    const j = () => r() * 8 - 4;
    if (g) {
      p.pos = 'G';
      p.role = GTYPES[type].name;
      const o = GTYPES[type].o;
      p.ref = clampR(tier + o[0] + j());
      p.shf = clampR(tier + o[1] + j());
      p.glv = clampR(tier + o[2] + j());
    } else {
      const T = TYPES[type];
      p.pos = type === 'B' || type === 'E' ? 'D' : 'F';
      p.role = T.name;
      ['spd', 'sht', 'hnd', 'pas', 'def', 'phy'].forEach((k, i) => (p[k] = clampR(tier + T.o[i] + j())));
    }
    const list = BYTYPE[type];
    p.pow = g ? 'wall' : (teamId === 'did' && DEVILS[name]) || (list ? list[hash(name) % list.length] : 'glue');
    p.skin = Math.floor(r() * 5);
    p.hair = Math.floor(r() * 6);
    p.face = Math.floor(r() * 5);
    p.hand = r() < 0.62 ? 1 : -1;
    p.build = 0.92 + r() * 0.18 + (type === 'E' ? 0.07 : 0) - (type === 'Z' ? 0.04 : 0);
    if (teamId === 'did') {
      p.skin = 1;
      p.hair = 0;
      p.face = 0;
      p.build = 1;
    } // real people: everyone starts with the same plain look, editable in the game
    return p;
  }
  function ovr(p) {
    if (p.pos === 'G') return Math.round((p.ref * 1.1 + p.shf + p.glv) / 3.1);
    const top = [p.spd, p.sht, p.hnd, p.pas, p.def, p.phy].sort((a, b) => b - a);
    return Math.round((top[0] * 1.5 + top[1] * 1.3 + top[2] + top[3] * 0.8 + top[4] * 0.6 + top[5] * 0.3) / 5.5);
  }

  // id, name, short, tier, colours [main, second, trim, pants], pattern, logo, tag line, players (last one is the goalie)
  const T = [];
  function team(set, id, name, ab, tier, col, pat, logo, tag, players) {
    const ps = players.map((l, i) => makePlayer(id, tier, i === players.length - 1 ? pad(l) + '|G' : l));
    T.push({
      set,
      id,
      name,
      ab,
      tier,
      col,
      pat,
      logo,
      tag,
      players: ps,
      lines: ps.slice(0, -1).map((_, i) => i),
      goalie: ps.length - 1,
    });
  }
  function pad(l) {
    const a = l.split('|');
    while (a.length < 5) a.push('');
    return a.join('|');
  }

  /* ---------- THE MAIN TEAM ---------- */
  // The real roster, from Dan. Numbers marked in GUESSED are placeholders until he fills them in on the Edit players screen.
  // Types and ratings are game balance only.
  team(
    'tas',
    'did',
    'Dry Ice Devils',
    'DID',
    63,
    ['#17181c', '#f4f2ec', '#e02424', '#17181c'],
    'devils',
    'devil',
    'Minus seventy-eight degrees. Still on fire.',
    [
      'Nick Hodgkinson|19|P|Centre',
      'Dan Graver|80|D|Winger',
      'Josh Bohl|7|S|Winger',
      'Jason Van Beest|27|A|Centre',
      'Marcus Bendall|54|B|Winger',
      'Xander Hobson|11|Z|Winger',
      'Mal Moss|22|S|Winger',
      'Jack Hodgekinson|17|A|Winger',
      'Chris Biemans|30|R|Goalie',
    ],
  );
  const GUESSED = [
    'Nick Hodgkinson',
    'Jason Van Beest',
    'Xander Hobson',
    'Mal Moss',
    'Jack Hodgekinson',
    'Chris Biemans',
  ];
  /* ---------- TASSIE RIVALS ---------- */
  team(
    'tas',
    'sin',
    'Sins',
    'SIN',
    66,
    ['#141114', '#e01b1b', '#ffffff', '#141114'],
    'flame',
    'sinring',
    'Seven of them. All deadly-ish.',
    [
      "Wrath O'Malley|7|E|Has a lovely singing voice, actually.|Wrath",
      'Grant Greed|1|S|Has never passed. Will not be starting today.|Mine',
      'Pride Lyons|11|D|Watches his own replays during play.|Mirror',
      'Envy Greene|22|Z|Wants your skates.|Envy',
      'Vana Glory|18|P|Counts assists out loud.|Secondary',
      'Glutton Burke|88|B|Ate the canteen. Then the shot.|Seconds',
      'Sloth McGee|0|W|Has not moved since round one. Has not needed to.|Sloth',
    ],
  );
  team(
    'tas',
    'vdg',
    "Van Diemen's Green",
    'VDG',
    64,
    ['#0f6b3c', '#0c1f16', '#8fe39a', '#0c1f16'],
    'yoke',
    'tassie',
    'Endangered. Dangerous.',
    [
      'Taz Huxley|10|Z|Spins. Growls. Scores.|Whirlwind',
      'Cradle Mount|19|B|Has weather of his own.|The Peak',
      'Franklin Gordon|82|A|Never dammed.|Wild River',
      'Huon Pine|3|E|Two thousand years old and still will not fall over.|Timber',
      'Dee Derwent|27|P|Wide, calm, and full of surprises.|Estuary',
      'Wes Strahan|14|S|Shoots straight off the west coast.|Westie',
      'Thyla Cine|33|H|Everyone swears they saw her make that save.|Unconfirmed',
    ],
  );
  team(
    'tas',
    'war',
    'Warriors',
    'WAR',
    68,
    ['#15151b', '#f06aa8', '#36a9e1', '#15151b'],
    'sash',
    'warrior',
    'Pink, blue and black and blue.',
    [
      'Ronan Blade|5|S|Sharpens a wheel. Nobody knows how.|Edge',
      'Kat Anders|17|D|One clean cut and you are facing the wrong way.|Katana',
      'Shaun Shogun|44|E|Bows first.|Shogun',
      'Brenna Shields|6|B|Name checks out.|Shieldmaiden',
      'Miko Storm|23|Z|Gone before the thunder.|Flash',
      'Max Helm|91|P|Conducts the whole charge from the back.|The General',
      'Fort Knightly|32|R|Drawbridge up.|The Keep',
    ],
  );
  team(
    'tas',
    'gor',
    'Gorge Rollers',
    'GOR',
    61,
    ['#5b3f8c', '#f2b632', '#ffffff', '#2a1d44'],
    'chest',
    'bridge',
    'Launceston born. Swinging since.',
    [
      'Cam Bassin|8|A',
      'Trev Tamar|12|P',
      'Lonnie Kings|20|S',
      'Deb Cataract|5|B',
      'Pip Invermay|16|Z',
      'Rocky Basalt|55|E',
      'Chair Lyfte|1|H',
    ],
  );
  team(
    'tas',
    'gra',
    'Queenstown Gravel',
    'GRA',
    63,
    ['#8b8d92', '#e8762b', '#2b2b2f', '#2b2b2f'],
    'hoops',
    'rock',
    'Grass is for other towns.',
    [
      'Cobb Stone|2|E',
      'Lyell Copper|29|S',
      'Scabs Donnelly|13|A',
      'Dusty Rhode|40|B',
      'Roxanne Slate|9|D',
      'Skid Marsh|71|Z',
      'Boulder Jim|31|W',
    ],
  );
  team(
    'tas',
    'chz',
    'Bruny Cheesewheels',
    'BRU',
    58,
    ['#f4c531', '#ffffff', '#c8452a', '#5a3214'],
    'argyle',
    'cheese',
    'Aged. Sharp. Slightly unstable.',
    [
      'Bree Rind|10|P',
      'Gouda Lord|24|A',
      'Colby Jack|7|Z',
      'Monty Rey|15|D',
      'Cam N. Bear|28|S',
      'Hal Loumi|3|B',
      'Big Parma|35|W',
    ],
  );
  team(
    'tas',
    'cid',
    'Huon Ciderhouse',
    'CID',
    60,
    ['#b3212f', '#e9f0c8', '#4f8a2b', '#33201a'],
    'stripes',
    'apple',
    'Crisp starts. Cloudy finishes.',
    [
      'Granny Smythe|61|A',
      'Fuji Watt|14|Z',
      'Pinky Ladewig|11|S',
      'Jonah Golde|6|B',
      'Russ Ett|22|E',
      'Gala Winters|18|P',
      'Core Blimey|29|R',
    ],
  );

  /* ---------- BEER LEAGUE ---------- */
  team(
    'beer',
    'dad',
    'Suburban Dads',
    'DAD',
    60,
    ['#1d3f8f', '#f2f0e6', '#d8a21b', '#20242e'],
    'hoops',
    'tie',
    'Home by ten. Eleven at the latest.',
    [
      'Greg Hollis|7|P|Tells the bench about his mortgage rate. Slides perfect passes while doing it.|The Commish',
      'Todd Brannigan|14|B|Has two bad knees and one good excuse.|Toddler',
      'Kevin Marsh|88|S|Still wearing the gloves from high school. Still dry-cleans them.|Marshy',
      'Phil Danko|3|E|Coaches peewee. Yells the same amount here.|Dank',
      'Ravi Menon|21|Z|Runs marathons for fun. Nobody trusts him.|Cardio',
      'Stu Peltz|10|A|Brings orange slices. Actually good.|Slices',
      'Barry Whitlock|31|H|Watched one video about goalie angles.|The Garage Door',
    ],
  );
  team(
    'beer',
    'pyl',
    'Pylon Lager',
    'PYL',
    57,
    ['#f26a1b', '#17181c', '#ffffff', '#17181c'],
    'stripes',
    'cone',
    'Easy to skate around. Hard to outdrink.',
    [
      'Dusty Rourke|18|S|Works road crew. Knows every pothole by name.|Potholes',
      'Mick Tarrant|44|E|Once checked a parked van.|The Van',
      'Lenny Voss|9|A|Owns the brewery. Pays the ref in growlers.|Brewmaster',
      'Curt Yablonski|27|B|Has never crossed centre. Has no plans to.|Yabbo',
      'Tess Orlowski|13|D|Dangles like it is a personal insult.|Tessy',
      'Omar Haddad|5|Z|Fast because he parked in a tow zone.|Meter',
      'Big Wes Culp|1|W|Takes up most of the net. That is the whole system.|Big Wes',
    ],
  );
  team(
    'beer',
    'muh',
    'Mother Puckers',
    'MOM',
    64,
    ['#d81e6a', '#fff3f7', '#26203a', '#26203a'],
    'yoke',
    'heart',
    'The kids are asleep. Nobody is safe.',
    [
      'Jen Castellano|4|D|Four kids. Fears nothing with wheels.|Hands',
      'Marlene Fitch|22|S|Snipes from the car park.|Top Shelf',
      'Dana Kowalczyk|8|P|Runs the PTA and the power play.|Madame Chair',
      'Bea Nwosu|77|E|Will hold your hand after she knocks you over.|Hugs',
      'Carla Dietz|16|Z|Late for pickup, always.|Minivan',
      'Shawna Pike|2|B|Says no for a living.|Bedtime',
      'Rosie Tran|35|R|Can catch a falling juice box in the dark.|Juicebox',
    ],
  );
  team(
    'beer',
    'keg',
    'Tilted Kegs',
    'KEG',
    55,
    ['#7a3d12', '#f4c531', '#fff8e1', '#3b1d0a'],
    'sash',
    'keg',
    'Hydration is a strategy.',
    [
      'Donny Brisk|69|A|Picked the number himself. Obviously.|Brisket',
      'Hank Mulvaney|12|E|Bench presses the empties.|Hankles',
      'Skip Ferrara|17|S|Slapshot first, questions at the bar.|Skipper',
      'Ollie Bangs|20|D|Learned to stickhandle around bar stools.|Stools',
      'Trent Sloane|6|B|Designated driver. Designated defender.|DD',
      'Vic Lomax|11|P|Knows a guy. Passes to that guy.|The Guy',
      'Moose Petrakis|00|W|Listed as day-to-day since 2006.|Moose',
    ],
  );
  team(
    'beer',
    'brg',
    'Dusty Bearings',
    'BRG',
    66,
    ['#4a5058', '#c9d2d6', '#e2453a', '#2a2e33'],
    'chest',
    'wheel',
    'Squeaky since 1986.',
    [
      'Walt Jensen|15|P|Sixty-one years old. Has not made a bad pass since 1979.|Old Reliable',
      'Cliff Amato|28|B|Skates at one speed. It is the right one.|Glacier',
      'Ruben Salas|10|S|Tapes his stick for forty minutes.|Tape Job',
      'Earl Knox|55|E|Retired welder. Not retired from hitting.|Knoxious',
      'Gino Bertucci|19|D|Says the wheels do the work.|Silk',
      "Harv Lindgren|24|A|Fixes everyone else's skates between shifts.|WD-40",
      'Lou Sabatini|30|H|Stands up. Always stands up. It works.|Stand-Up Lou',
    ],
  );
  team(
    'beer',
    'cch',
    'Couch Surfers',
    'CCH',
    52,
    ['#1e9a8f', '#f6d9a8', '#f25f4c', '#234046'],
    'wave',
    'couch',
    'We were told there would be snacks.',
    [
      'Bodhi Lund|42|D|Has not paid rent since the last lockout.|Bodes',
      'Jax Teller-Ruiz|7|Z|Only fast when the pizza arrives.|Slice',
      'Miles Underhill|33|A|Asked twice what sport this is.|Snooze',
      'Pete Zabriskie|50|B|Defends the remote with his life.|Remote',
      'Nico Farrow|25|S|One good shot a night. Saves it.|One-Time',
      'Augie Beck|99|P|Vibes only.|Vibes',
      'Sam Oduya|40|R|Awake for exactly the right moments.|Nap Time',
    ],
  );
  team(
    'beer',
    'gnb',
    "Grandma's Boys",
    'GMA',
    59,
    ['#7c4fa3', '#e9dcf4', '#3f8f4f', '#33244a'],
    'argyle',
    'cookie',
    'She knitted the jerseys.',
    [
      'Tommy Vance|13|A|Nana is in row one. Do not swear.|Tommy Boy',
      'Eddie Vance|14|E|The other one. Nana likes him less.|Eddie Boy',
      'Rory Vance|15|Z|The fast one. Cousin, technically.|Rory Boy',
      'Clem Doyle|8|B|Not related. Comes for the cookies.|Crumbs',
      'Freddy Asante|91|S|Shoots like supper is getting cold.|Casserole',
      'Neil Bishop|26|P|Always says please before a pass.|Manners',
      'Gus Vance|29|W|Wearing three sweaters under there.|Layers',
    ],
  );
  team(
    'beer',
    'acc',
    'Accounts Payable',
    'ACC',
    62,
    ['#f4f1e4', '#1f6b45', '#17231c', '#17231c'],
    'pinstripe',
    'cash',
    'Net 30. Usually more.',
    [
      'Priya Raman|4|P|Audits your zone entries.|The Auditor',
      'Doug Fenwick|32|B|Blocks shots and requests for time off.|Denied',
      'Lyle Osgood|71|S|High risk, high return.|Hedge',
      'Marta Quist|18|D|Creative with numbers. And with pucks.|Write-Off',
      'Ben Achebe|23|Z|First out the door at 5:00.|Flex Time',
      'Craig Stubbs|47|E|From Collections.|Collections',
      'Yolanda Marks|34|R|Nothing gets past her desk.|Petty Cash',
    ],
  );

  /* ---------- STREET TOUR ---------- */
  team(
    'tour',
    'ven',
    'Venice Grinders',
    'VEN',
    72,
    ['#ff7a3d', '#1b2a5b', '#ffe3a3', '#1b2a5b'],
    'wave',
    'palm',
    'Boardwalk rules.',
    [
      'Dex Moreno|3|D',
      'Kai Alvarado|11|Z',
      'Sunny Baptiste|20|S',
      'Rex Holloway|44|E',
      'Cruz Delmar|8|P',
      'Wave Dillon|16|B',
      'Iggy Santos|1|R',
    ],
  );
  team(
    'tour',
    'tor',
    'Laneway Legends',
    'TOR',
    75,
    ['#1450b8', '#ffffff', '#c0c7d1', '#0d2350'],
    'hoops',
    'cityscape',
    'Car! Game on!',
    [
      'Nate Broadview|9|S',
      'Kofi Danforth|17|A',
      'Liam Ossington|22|P',
      'Zed Spadina|5|B',
      'Remy Dufferin|91|Z',
      'Tariq Queen|27|E',
      'Ivo Christie|31|H',
    ],
  );
  team(
    'tour',
    'phi',
    'Philly Stoops',
    'PHI',
    73,
    ['#e8581c', '#111111', '#ffffff', '#111111'],
    'yoke',
    'bell',
    'They booed the anthem singer.',
    [
      'Frankie Malfa|10|E',
      'Sal Pistone|18|S',
      'Desmond Clay|7|A',
      'Mickey Tunis|28|B',
      'Ro Whitaker|2|D',
      'Jo Passyunk|12|Z',
      'Big Ange Rizzo|33|W',
    ],
  );
  team(
    'tour',
    'mtl',
    'Dépanneur 24h',
    'MTL',
    77,
    ['#c21f30', '#1f2f7a', '#ffffff', '#1f2f7a'],
    'chest',
    'moon',
    'Open late. Shoots early.',
    [
      'Luc Charlebois|19|D',
      'Étienne Roy-Gagnon|27|P',
      'Maxime Poirier|11|S',
      'Yan Lachance|6|B',
      'Samir Belkacem|21|Z',
      'Gilles Thibodeau|55|E',
      'Rémi Desrosiers|30|R',
    ],
  );
  team(
    'tour',
    'veg',
    'Vegas High Rollers',
    'VEG',
    78,
    ['#1a1a1f', '#d9b441', '#b01030', '#1a1a1f'],
    'diamond',
    'dice',
    'The house always wins.',
    [
      'Ace Calloway|1|S',
      'Roxy St. James|21|D',
      'Lucky Navarro|7|A',
      'Vince Tropic|13|E',
      'Chip Sandoval|25|P',
      'Dee Fremont|36|B',
      'Slots McGraw|77|H',
    ],
  );
  team(
    'tour',
    'mia',
    'Miami Heatstroke',
    'MIA',
    74,
    ['#17b5b0', '#ff5fa2', '#ffffff', '#ffffff'],
    'sash',
    'flamingo',
    'It is ninety-four degrees out here.',
    [
      'Nestor Vidal|14|Z',
      'Rico Marrero|23|D',
      'Tati Cabrera|5|S',
      'Hector Palma|40|B',
      'Andre Biscayne|8|P',
      'Blaze Fontaine|66|E',
      'Coco Duarte|29|R',
    ],
  );
  team(
    'tour',
    'chi',
    'El Train Wreckers',
    'CHI',
    76,
    ['#0f5f3c', '#f0c030', '#ffffff', '#1b1b1b'],
    'stripes',
    'train',
    'Next stop, you.',
    [
      'Stan Pulaski|16|E',
      'Marcus Halsted|24|S',
      'Ed Damen|4|B',
      'Quinn Belmont|12|P',
      'Tyrell Addison|33|Z',
      'Joey Kedzie|51|A',
      'Wally Cermak|35|W',
    ],
  );
  team(
    'tour',
    'bkn',
    'Brooklyn Bodega',
    'BKN',
    79,
    ['#f2c81d', '#1b1b1b', '#e0392b', '#1b1b1b'],
    'checker',
    'cat',
    'The cat is the captain.',
    [
      'Manny Ortiz-Bell|10|D',
      'Dre Atlantic|3|Z',
      'Yuri Brighton|17|S',
      'Tony Carroll|44|E',
      'Wes Dekalb|9|P',
      'Lamar Fulton|52|B',
      'Papi Nuñez|1|R',
    ],
  );

  /* ---------- WORLD ROLLER CUP ---------- */
  team(
    'world',
    'can',
    'Canada',
    'CAN',
    88,
    ['#d2202f', '#ffffff', '#111111', '#111111'],
    'chest',
    'maple',
    'Sorry in advance.',
    [
      'Cole Hargrave|9|S',
      'Brett Lavigne|16|A',
      'Dylan McCrae|27|P',
      'Tanner Ostrow|4|B',
      'Jordy Pelletier|91|D',
      'Reid Sandhu|22|Z',
      'Mason Whitfield|31|R',
    ],
  );
  team(
    'world',
    'usa',
    'United States',
    'USA',
    88,
    ['#ffffff', '#1c3f94', '#c8202f', '#1c3f94'],
    'hoops',
    'star',
    'Loud. On purpose.',
    [
      'Chase Donnelly|7|S',
      'Tyler Brandt|19|D',
      'Marcus Webb|23|Z',
      'Hunter Lang|44|E',
      'Jake Moretti|12|P',
      'Austin Reyes|5|B',
      'Connor Blaine|35|H',
    ],
  );
  team(
    'world',
    'cze',
    'Czechia',
    'CZE',
    89,
    ['#1b4fa0', '#ffffff', '#d7263d', '#1b4fa0'],
    'yoke',
    'lion',
    'Inline royalty.',
    [
      'Radek Holub|68|D',
      'Tomáš Vrba|10|S',
      'Petr Klimeš|21|P',
      'Jiří Mašek|3|B',
      'Ondřej Sýkora|14|Z',
      'Lukáš Beneš|77|A',
      'Marek Dušek|2|R',
    ],
  );
  team(
    'world',
    'ita',
    'Italy',
    'ITA',
    82,
    ['#1d74c9', '#ffffff', '#1f8a4c', '#143a66'],
    'plain',
    'wolf',
    'Beautiful passes. Beautiful hair.',
    [
      'Matteo Ferri|11|D',
      'Luca Barone|8|P',
      'Davide Conti|18|S',
      'Paolo Greco|5|B',
      'Enzo Rinaldi|26|E',
      'Nico Santoro|91|Z',
      'Fabio Moretto|1|W',
    ],
  );
  team(
    'world',
    'fra',
    'France',
    'FRA',
    83,
    ['#20408f', '#ffffff', '#d92a3a', '#ffffff'],
    'sash',
    'rooster',
    'Artistes on eight wheels.',
    [
      'Hugo Marchand|13|D',
      'Théo Lambert|9|S',
      'Antoine Girard|20|P',
      'Bastien Moulin|6|B',
      'Malik Benali|17|Z',
      'Yves Carrel|34|E',
      'Julien Astier|30|H',
    ],
  );
  team(
    'world',
    'aus',
    'Australia',
    'AUS',
    83,
    ['#f7c51e', '#0d6b3a', '#ffffff', '#0d6b3a'],
    'yoke',
    'roo',
    "She'll be right.",
    [
      'Jacko Wattle|7|S',
      'Bindi Marlowe|15|D',
      'Lachie Dunmore|10|P',
      'Hamish Stoneway|4|B',
      'Koa Bright|21|Z',
      'Mitch Garrow|44|E',
      'Tilly Banks|1|R',
    ],
  );
  team(
    'world',
    'esp',
    'Spain',
    'ESP',
    79,
    ['#c8202a', '#f3c623', '#3a0d10', '#1f2a56'],
    'stripes',
    'bull',
    'All horns.',
    [
      'Álvaro Rey|7|D',
      'Iker Solana|9|Z',
      'Pau Ferrer|14|S',
      'Dani Crespo|22|P',
      'Unai Lekue|4|B',
      'Rafa Montes|99|E',
      'Joel Vidal|13|R',
    ],
  );
  team(
    'world',
    'arg',
    'Argentina',
    'ARG',
    77,
    ['#79b8e8', '#ffffff', '#f3b81f', '#1a1f33'],
    'stripes',
    'sun',
    'Ninety minutes of singing.',
    [
      'Lautaro Paz|10|D',
      'Nahuel Ríos|11|Z',
      'Bruno Acosta|19|S',
      'Facu Medina|5|B',
      'Tomi Ledesma|8|P',
      'Gastón Ibarra|33|E',
      'Simón Quiroga|1|W',
    ],
  );

  /* ---------- UNLOCKS ---------- */
  team(
    'secret',
    'ref',
    'The Zebras',
    'REF',
    84,
    ['#f5f5f5', '#111111', '#f28a1b', '#111111'],
    'ref',
    'whistle',
    'They finally picked a side.',
    [
      'Ron Offside|1|E',
      'Hugh Mustgo|2|A',
      'Les Obvious|5|B',
      'Phil McHooking|10|D',
      'Art Trip|20|Z',
      'Miss D. Call|40|S',
      'Seymour Nothing|99|R',
    ],
  );
  team(
    'secret',
    'elf',
    'Mall Santas',
    'HO3',
    86,
    ['#c4161c', '#ffffff', '#1d6b34', '#c4161c'],
    'fur',
    'hat',
    'It is the off-season.',
    [
      'Nick Kringle|25|S',
      'Rudy Rednose|9|Z',
      'Holly Berrington|12|D',
      'Jack Frostman|24|E',
      'Carol Singer|7|P',
      'Merry Crisp|3|B',
      'Chim Neystack|0|W',
    ],
  );
  team(
    'secret',
    'blk',
    'The Ringers',
    'RNG',
    93,
    ['#0c0d10', '#e4002b', '#8d939c', '#0c0d10'],
    'flame',
    'skull',
    'Nobody on this team is registered.',
    [
      'Mister X|13|S',
      'A. Nonymous|66|D',
      'John Doe|0|A',
      'Bruiser Smith|44|E',
      'Jet Black|87|Z',
      'Jane Roe|11|P',
      'Shutout Jones|31|R',
    ],
  );

  // Second kit, for when both sides turn up in the same colour. The Devils have a proper white one.
  const dist = (a, b) => {
    const h = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)),
      p = h(a),
      q = h(b);
    return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  };
  function altKit(t) {
    return t.pat === 'devils'
      ? { ...t, col: ['#f4f2ec', '#17181c', '#e02424', '#17181c'], alt: true }
      : { ...t, col: [dist(t.col[0], t.col[1]) > 110 ? t.col[1] : t.col[2], t.col[0], t.col[2], t.col[3]], alt: true };
  }
  function kits(a, b) {
    return shorts(...jerseys(a, b));
  }
  function jerseys(a, b) {
    if (dist(a.col[0], b.col[0]) > 120) return [a, b];
    const q = altKit(b);
    return dist(a.col[0], q.col[0]) > 120 ? [a, q] : [altKit(a), b];
  }
  // Two sides in black pants and black lids are hard to tell apart at PS1 size, so one of them changes (never the Devils).
  function shorts(a, b) {
    if (dist(a.col[3], b.col[3]) > 130) return [a, b];
    const devB = b.id === 'did' && a.id !== 'did',
      t = devB ? a : b,
      o = devB ? b : a;
    const dark =
      '#' +
      [1, 3, 5]
        .map((i) =>
          Math.round(parseInt(t.col[0].substr(i, 2), 16) * 0.72)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('');
    const pick =
      [dark, t.col[1], t.col[2], '#cfcabb'].find((c) => dist(c, o.col[3]) > 130 && dist(c, o.col[0]) > 90) || '#cfcabb';
    const q = {
      ...t,
      col: [t.col[0], t.col[1], t.col[2], pick],
      hel: dist(t.col[0], o.col[3]) > 130 ? t.col[0] : pick,
    };
    return devB ? [q, b] : [a, q];
  }
  const byId = {};
  T.forEach((t) => (byId[t.id] = t));
  function teamOvr(t) {
    const sk = t.lines.slice(0, 6).map((i, n) => ovr(t.players[i]) * (n < 3 ? 1 : 0.55)),
      g = ovr(t.players[t.goalie]);
    return Math.round((sk.reduce((a, b) => a + b, 0) / 4.65) * 0.72 + g * 0.28);
  }
  function teamBars(t) {
    const L = t.lines.slice(0, 6).map((i) => t.players[i]),
      m = (k) => Math.round(L.reduce((a, p, i) => a + p[k] * (i < 3 ? 1.6 : 1), 0) / 7.8),
      g = t.players[t.goalie];
    return {
      Wheels: m('spd'),
      Shot: m('sht'),
      Hands: Math.round((m('hnd') + m('pas')) / 2),
      Defence: Math.round((m('def') + m('phy')) / 2),
      Goalie: ovr(g),
    };
  }

  const VENUES = {
    barn: {
      name: 'The Old Roller Rink',
      sub: 'Tin roof, loud carpet',
      court: ['#2f7f86', '#2a747b'],
      line: '#f2eee0',
      fog: '#4a3b30',
      sky: '#2c2320',
      light: [1.0, 0.96, 0.86],
      rim: [1, 0.86, 0.66],
      amb: 0.56,
    },
    lot: {
      name: 'Car Park C',
      sub: 'Behind the hardware store',
      court: ['#5b5f66', '#555960'],
      line: '#f7e36a',
      fog: '#1b2140',
      sky: '#141936',
      light: [1, 0.93, 0.75],
      rim: [0.62, 0.74, 1],
      amb: 0.5,
    },
    beach: {
      name: 'Boardwalk Court',
      sub: 'Sunset, light breeze',
      court: ['#c9654a', '#bd5c43'],
      line: '#fff4df',
      fog: '#f0a070',
      sky: '#f49a62',
      light: [1.05, 0.9, 0.75],
      rim: [1, 0.66, 0.4],
      amb: 0.62,
    },
    arena: {
      name: 'Rollerdome',
      sub: 'Sold out. Somehow.',
      court: ['#2d5fa8', '#29579c'],
      line: '#ffffff',
      fog: '#10131f',
      sky: '#0b0d16',
      light: [1.05, 1.05, 1.08],
      rim: [0.66, 0.84, 1.1],
      amb: 0.55,
    },
  };

  const CUPS = {
    tas: {
      name: 'Tasmania Cup',
      blurb: "Two pools, then semis and a final. Sins, Van Diemen's Green and the Warriors are all in it.",
      set: 'tas',
      venue: 'barn',
      fmt: 'groups',
      diff: 1,
      trophy: 'The Apple Isle Plate',
      unlock: null,
      prize: 350,
    },
    lot: {
      name: 'Car Park Classic',
      blurb: 'Eight beer league teams, three rounds, one trophy made from a hubcap.',
      set: 'beer',
      venue: 'lot',
      fmt: 'ko',
      diff: 0,
      trophy: 'The Hubcap',
      unlock: 'ref',
      prize: 250,
    },
    beach: {
      name: 'Street Tour Open',
      blurb: 'City crews on the boardwalk. Faster hands, louder shorts.',
      set: 'tour',
      venue: 'beach',
      fmt: 'ko',
      diff: 1,
      trophy: 'The Golden Flip-Flop',
      unlock: 'elf',
      prize: 400,
    },
    world: {
      name: 'World Roller Cup',
      blurb: 'Two groups of four, then the semis and the final. The real thing.',
      set: 'world',
      venue: 'arena',
      fmt: 'groups',
      diff: 2,
      trophy: 'The Big Bearing',
      unlock: 'blk',
      prize: 700,
    },
  };

  // Rituals before each beer league game. eff is applied for that game only.
  const RITUALS = [
    { id: 'stretch', name: 'Actually stretch', desc: 'Legs drain slower.', eff: { legs: 0.7 } },
    { id: 'beer', name: 'Car park tinnie', desc: 'Harder shots, sloppier passes.', eff: { sht: 9, pas: -7 } },
    { id: 'tape', name: 'Retape the sticks', desc: 'Better hands.', eff: { hnd: 8 } },
    { id: 'speech', name: 'Terrible speech', desc: 'Start with half a heat meter.', eff: { heat: 50 } },
    { id: 'goalie', name: 'Buy the goalie a coffee', desc: 'Sharper goalie.', eff: { ref: 9 } },
    { id: 'lube', name: 'Clean the bearings', desc: 'Faster wheels.', eff: { spd: 7 } },
  ];

  // Things that happen between games. {P} is a random teammate.
  const EVENTS = [
    {
      t: "{P}'s kid has a recital",
      d: 'It is at exactly game time. It is the recorder.',
      a: ['Let them go', { out: 1, morale: 12 }],
      b: ['Guilt them into playing', { slump: 6, morale: -8 }],
    },
    {
      t: '{P} threw their back out',
      d: 'Reaching for a remote.',
      a: ['Rest up', { out: 1 }],
      b: ['Tape it and pray', { slump: 9 }],
    },
    {
      t: 'The rink double-booked you',
      d: 'With a figure skating class of six-year-olds.',
      a: ['Pay the late fee ($40)', { cash: -40, morale: 4 }],
      b: ['Share the floor', { morale: -6 }],
    },
    {
      t: 'A vape shop wants to sponsor you',
      d: 'Their logo is a dragon wearing sunglasses.',
      a: ['Take the money', { cash: 90, morale: -4 }],
      b: ['Keep some dignity', { morale: 9 }],
    },
    {
      t: 'Team barbecue at your place',
      d: 'Somebody has to buy the burgers.',
      a: ['Host it ($50)', { cash: -50, morale: 16 }],
      b: ['Fake a cold', { morale: -7 }],
    },
    {
      t: '{P} found "a secret drill" online',
      d: 'It involves a wheelie bin.',
      a: ['Try it', { train: 1 }],
      b: ['Absolutely not', {}],
    },
    {
      t: 'Somebody left the gear bag in a hot car',
      d: 'The smell now has a name.',
      a: ['Buy new gloves ($35)', { cash: -35, morale: 5 }],
      b: ['Play through it', { morale: -5, foeSlump: 3 }],
    },
    {
      t: '{P} is dating the other goalie',
      d: 'They say it will not be an issue.',
      a: ['Get intel', { foeSlump: 5 }],
      b: ['Respect their privacy', { morale: 6 }],
    },
    {
      t: 'Karaoke night ran late',
      d: 'Four different people did the same power ballad.',
      a: ['Worth it', { morale: 14, slumpAll: 3 }],
      b: ['Send everyone home', { morale: -4 }],
    },
    {
      t: 'You found $60 in an old shin pad',
      d: 'And a sandwich. The sandwich is from 1994.',
      a: ['Team beers', { morale: 10 }],
      b: ['Keep the cash', { cash: 60 }],
    },
    {
      t: 'League wants a volunteer timekeeper',
      d: 'It is your turn. It is always your turn.',
      a: ['Do it', { cash: 30, morale: -3 }],
      b: ['Pretend you did not see the email', { morale: 2 }],
    },
    {
      t: '{P} bought $300 wheels',
      d: 'They glow in the dark.',
      a: ['Make them share', { train: 1, morale: -3 }],
      b: ['Mock them', { morale: 7 }],
    },
  ];
  const FREE_AGENTS = [
    ['Buzz Killian', 'E', 'Banned from two other leagues. Will not say why.'],
    ['Wendy Slapp', 'S', 'The name is a coincidence.'],
    ['Chuck Roast', 'B', 'Slow cooked. Tender. Immovable.'],
    ['Zippy Laurent', 'Z', 'Courier. Leaves on time.'],
    ['Dutch Van Dangle', 'D', 'He made the name up.'],
    ['Patty Cake', 'P', 'Shares.'],
    ['Sully Sullivan Jr.', 'A', 'Son of Sully.'],
    ['Otis Redline', 'Z', 'Drives a tow truck like a getaway car.'],
    ['Mags Delaney', 'S', 'Eighteen seasons, zero backchecks.'],
    ['Rocco Stonewell', 'E', 'Speaks only in grunts and invoices.'],
    ['Fern Gully', 'P', 'Sees passes that do not exist yet.'],
    ['Louis Knuckle', 'B', 'Everyone calls him Loose.'],
    ['Trixie Vegas', 'D', 'Retired magician.'],
    ['Hal Dugout', 'A', 'Came to watch. Had his gear in the car.'],
  ];
  const SHOP = [
    {
      id: 'wheels',
      name: 'Indoor wheels',
      desc: 'Whole team skates faster.',
      k: ['spd'],
      amt: 3,
      cost: [120, 220, 380],
    },
    {
      id: 'sticks',
      name: 'Composite sticks',
      desc: 'Whole team shoots harder.',
      k: ['sht'],
      amt: 3,
      cost: [120, 220, 380],
    },
    {
      id: 'gloves',
      name: 'Gloves that fit',
      desc: 'Better hands and passing.',
      k: ['hnd', 'pas'],
      amt: 2,
      cost: [110, 200, 340],
    },
    {
      id: 'pads',
      name: 'New goalie pads',
      desc: 'Sharper goalie all round.',
      k: ['ref', 'shf', 'glv'],
      amt: 3,
      cost: [140, 250, 420],
    },
    {
      id: 'shins',
      name: 'Real shin pads',
      desc: 'Stronger on defence.',
      k: ['def', 'phy'],
      amt: 3,
      cost: [100, 190, 320],
    },
  ];
  const DIVS = [
    {
      name: 'D Grade',
      sub: 'Tuesday, 10:45 pm',
      add: -3,
      diff: 0,
      foes: ['sin', 'vdg', 'war', 'dad', 'pyl', 'cch', 'keg'],
    },
    {
      name: 'C Grade',
      sub: 'Sunday, 9:30 pm',
      add: 4,
      diff: 1,
      foes: ['sin', 'vdg', 'war', 'muh', 'gnb', 'acc', 'gra'],
    },
    {
      name: 'B Grade',
      sub: 'Thursday, 8:15 pm',
      add: 11,
      diff: 2,
      foes: ['sin', 'vdg', 'war', 'brg', 'muh', 'gor', 'cid'],
    },
    {
      name: 'A Grade',
      sub: 'Prime time, 7:00 pm',
      add: 18,
      diff: 3,
      foes: ['sin', 'vdg', 'war', 'brg', 'mtl', 'bkn', 'veg'],
    },
  ];

  const LINES = {
    slip: {
      edge: ['Caught an edge', 'Lost the wheels', 'Down you go'],
      boards: ['Met the boards', 'Straight into the wall'],
      crash: ['Tangled up', 'Traffic accident'],
      miss: ['Swing and a miss', 'Nobody there'],
    },
    goal: [
      'TOP CHEDDAR!',
      'BARN BURNER!',
      'TOO EASY!',
      'RIPPER!',
      'GET AROUND IT!',
      'LIGHT THE LAMP!',
      'BAR DOWN!',
      'GET THE BROOM!',
      'TELL YOUR MOTHER!',
      'THAT IS FILTHY!',
      'WHERE GRANDMA KEEPS THE COOKIES!',
    ],
    oneT: ['ONE-TIMER!', 'TIC TAC TOE!', 'BACK DOOR IS OPEN!'],
    og: ['WRONG NET, BUDDY!'],
    gwg: ['GOODNIGHT!', 'DRIVE HOME SAFE!'],
    save: [
      'Yeah, nah!',
      'Robbed!',
      'Not today!',
      'Shuffle and shut!',
      'Kicked aside!',
      'Read it like a menu!',
      'Denied!',
    ],
    glove: ['Snatched it!', 'Picked an apple!', 'Glove. Goodnight.'],
    post: ['PING! Off the iron!', 'Hit the post!', 'Iron says no!'],
    steal: ['Pocket picked!', 'Yoink!', 'Thanks for the puck!', 'Clean pick!'],
    deke: ['Ankles: broken!', 'Gone to buy a program!', 'Left at the bus stop!'],
    hit: ['Dumped!', 'Yard sale!', 'Into next Tuesday!', 'Timber!'],
    pen: ['Two for being annoying!', 'To the box!'],
    block: ['Ate that one!', 'Right off the shin!'],
    dump: ['Dumped it out!', 'Off the glass and out!'],
    perfect: ['Pure!', 'All of it!'],
    wide: ['Wide!', 'Missed the net by a zip code!'],
    heat: ['HEATING UP!'],
  };

  const surname = (n) => {
    const m = n.match(/^\S+ ((?:van|von|de|der|den|di|la|le|st\.) .+)$/i);
    return m ? m[1] : n.split(' ').slice(-1)[0];
  }; // keeps 'Van Beest' whole
  const nth = (n) => n + (['', 'st', 'nd', 'rd'][n] || 'th');
  // Shown on the title screen. Goes up by one with each update; CHANGELOG.md says what changed.
  const VERSION = 7;

  root.DATA = {
    VERSION,
    nth,
    MOVES,
    surname,
    GUESSED,
    altKit,
    kits,
    dist,
    hash,
    rng,
    TYPES,
    GTYPES,
    makePlayer,
    ovr,
    teamOvr,
    teamBars,
    TEAMS: T,
    byId,
    VENUES,
    CUPS,
    RITUALS,
    EVENTS,
    FREE_AGENTS,
    SHOP,
    DIVS,
    LINES,
    clampR,
  };
})(typeof window !== 'undefined' ? window : globalThis);
