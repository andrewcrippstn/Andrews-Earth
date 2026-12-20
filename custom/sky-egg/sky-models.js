/* ============================================================================================
   SKY MODELS (1.22.0): the aircraft roster, the polygon aircraft models and the historical engagements of the Dogfight egg.
   Taken from the standalone Channel Skies page (aircraft roster "AC", parametric models, renderPlane / shadowPlane, HIST).
   window.SkyModels = { AC, FIGHTERS, BOMBERS, HIST, HIST_BY, MODELS, V, basisOf, squareUp, hex, shade, light, renderPlane, shadowPlane, MUZZLES, SPRITE_M, toThree, altV, altD, visGam, softLayer }
   Body axes of every model: x forward, y left, z up; length = 1 (nose +.5, tail -.5).
   ============================================================================================ */
(function () {
'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const SPRITE_M=160;                                  // plane length in metres on the ground
const MUZZLES=[[.5,.022,.028],[.5,-.022,.028]];
const AC={
  spit:{id:'spit',doc:'stern',mk:'raf',short:'Spitfire',name:'Supermarine Spitfire Mk Ia',nation:'RAF',side:'raf',role:'fighter',year:1940,
    facts:['Engine: Rolls-Royce Merlin III, 1,030 hp','Max speed ≈ 580 km/h, ceiling ≈ 10,400 m','Armament: 8 × .303 in Browning','Elliptical wing: tight turns, light controls'],
    thrust:3.6,battle:{spd:125,turn:.95},advSpd:150,sz:1},
  bf109:{id:'bf109',doc:'stern',mk:'lw',short:'Bf 109',name:'Messerschmitt Bf 109E-4',nation:'Luftwaffe',side:'lw',role:'fighter',year:1940,pl:'Bf 109s',
    facts:['Engine: Daimler-Benz DB 601A, 1,175 hp','Max speed ≈ 560 km/h, ceiling ≈ 11,000 m','Armament: 2 × 7.92 mm MG 17, 2 × 20 mm MG FF','Fuel injection: keeps running in negative G'],
    thrust:3.3,battle:{spd:120,turn:.8},advSpd:148,sz:1},
  hurricane:{id:'hurricane',doc:'stern',mk:'hurricane',short:'Hurricane',name:'Hawker Hurricane Mk I',nation:'RAF',side:'raf',role:'fighter',year:1940,
    facts:['Engine: Rolls-Royce Merlin III, 1,030 hp','Max speed ≈ 520 km/h, ceiling ≈ 10,000 m','Armament: 8 × .303 in Browning','Rugged fabric-and-tube fuselage, stable gun platform'],
    thrust:3.35,battle:{spd:118,turn:.9},advSpd:140,sz:1.04,nLim:6,vs:33,rollMax:1.7,tough:1.15,dmg:1,vlow:88},
  p51:{id:'p51',doc:'stern',mk:'p51',short:'P-51D',name:'North American P-51D Mustang',nation:'USAAF',side:'raf',role:'fighter',year:1944,
    facts:['Engine: Packard Merlin V-1650-7, 1,490 hp','Max speed ≈ 700 km/h, ceiling ≈ 12,700 m','Armament: 6 × .50 in Browning','Long range: escorted bombers to Berlin'],
    thrust:4.4,battle:{spd:135,turn:.9},advSpd:165,sz:1.08,nLim:6.5,vs:38,rollMax:2.3,tough:1.3,dmg:1.5,vne:230,vlow:100},
  p47:{id:'p47',doc:'stern',mk:'p47',short:'P-47D',name:'Republic P-47D Thunderbolt',nation:'USAAF',side:'raf',role:'fighter',year:1944,
    facts:['Engine: Pratt & Whitney R-2800, 2,000 hp','Max speed ≈ 690 km/h, ceiling ≈ 12,800 m','Armament: 8 × .50 in Browning','Very heavy and tough; superb in a dive'],
    thrust:4.3,battle:{spd:140,turn:.65},advSpd:165,sz:1.15,nLim:6,vs:42,rollMax:1.9,tough:2.2,dmg:2,vne:250,vlow:105},
  f4f:{id:'f4f',doc:'stern',mk:'f4f',short:'F4F',name:'Grumman F4F-4 Wildcat',nation:'US Navy',side:'raf',role:'fighter',year:1942,
    facts:['Engine: Pratt & Whitney R-1830, 1,200 hp','Max speed ≈ 510 km/h, ceiling ≈ 10,400 m','Armament: 6 × .50 in Browning','Slower than the Zero but rugged — hence the Thach Weave'],
    thrust:3.15,battle:{spd:112,turn:.8},advSpd:135,sz:1,nLim:6,vs:36,rollMax:1.8,tough:1.7,dmg:1.35,vlow:86},
  fw190:{id:'fw190',doc:'head',mk:'fw190',short:'Fw 190',name:'Focke-Wulf Fw 190A-8',nation:'Luftwaffe',side:'lw',role:'fighter',year:1944,
    facts:['Engine: BMW 801D radial, 1,700 hp','Max speed ≈ 650 km/h, ceiling ≈ 11,400 m','Armament: 2 × 13 mm MG 131, 4 × 20 mm MG 151/20','Fast roll rate; favoured the head-on attack on bomber boxes'],
    thrust:4.1,battle:{spd:135,turn:.8},advSpd:160,sz:1.04,nLim:6.5,vs:40,rollMax:2.9,tough:1.5,dmg:1.9,vne:240,vlow:100},
  zero:{id:'zero',doc:'stern',mk:'zero',short:'A6M',name:'Mitsubishi A6M2 Zero (Model 21)',nation:'Imperial Japanese Navy',side:'lw',role:'fighter',year:1942,
    facts:['Engine: Nakajima Sakae 12, 950 hp','Max speed ≈ 530 km/h, ceiling ≈ 10,000 m','Armament: 2 × 7.7 mm, 2 × 20 mm Type 99','Very light: outturns almost anything, but fragile and slow in a dive'],
    thrust:3.2,battle:{spd:112,turn:1.1},advSpd:135,sz:1.02,nLim:5.2,vs:29,rollMax:2.0,tough:.8,dmg:1.3,vne:175,vlow:78},
  me262:{id:'me262',doc:'stern',mk:'me262',short:'Me 262',name:'Messerschmitt Me 262A-1a',nation:'Luftwaffe',side:'lw',role:'fighter',year:1944,
    facts:['Engines: 2 × Junkers Jumo 004B turbojets','Max speed ≈ 870 km/h, ceiling ≈ 11,400 m','Armament: 4 × 30 mm MK 108','Far faster than any Allied fighter; few shots per pass'],
    thrust:5.6,battle:{spd:160,turn:.5},advSpd:185,sz:1.1,nLim:5,vs:45,rollMax:1.8,tough:1.4,dmg:3.2,vne:240,vlow:115,jet:1},
  bf110:{id:'bf110',doc:'stern',mk:'bf110',short:'Bf 110',name:'Messerschmitt Bf 110C-4',nation:'Luftwaffe',side:'lw',role:'fighter',year:1940,
    facts:['Engines: 2 × DB 601A, 1,175 hp each','Max speed ≈ 560 km/h, ceiling ≈ 10,000 m','Armament: 2 × 20 mm, 4 × 7.92 mm nose; 1 rear gun','Long-range escort — outclassed by single-seaters'],
    thrust:3.4,battle:{spd:118,turn:.55},advSpd:145,sz:1.25,nLim:4.5,vs:40,rollMax:1.2,tough:1.6,dmg:1.6,vlow:95,
    guns:[{p:[-.1,.0,.07],d:[-1,0,.15],cone:.7,rate:.11,dmg:.7,range:600,n:1,acc:.05}]},

  b17:{id:'b17',mk:'b17',short:'B-17',name:'Boeing B-17G Flying Fortress',nation:'USAAF',side:'raf',role:'bomber',year:1944,
    facts:['Engines: 4 × Wright R-1820, 1,200 hp each','Cruise ≈ 290 km/h, max ≈ 460 km/h, ceiling ≈ 10,800 m','Defence: 13 × .50 in Browning, crew of 10','Typical load 4,000–6,000 lb; flew in mutually-covering combat boxes'],
    thrust:2.6,vmax:132,cruise:100,advSpd:100,sz:1.7,nLim:2.6,vs:46,rollMax:.5,rollAcc:1.4,tough:3.4,dmg:1,vne:150,vlow:62,aeroV:78,
    bomb:{n:8,kg:225,label:'8 × 500 lb',fuse:0},method:'level',alt:7000,
    guns:[{w:'Chin turret (2 × .50)',p:[.38,0,.04],d:[1,0,0],cone:1.0,rate:.11,dmg:1.5,range:850,n:2,acc:.045},
          {w:'Top turret (2 × .50)',p:[.12,0,.1],d:[0,0,1],cone:1.75,rate:.11,dmg:1.5,range:900,n:2,acc:.04},
          {w:'Ball turret (2 × .50)',p:[.02,0,-.09],d:[0,0,-1],cone:1.75,rate:.11,dmg:1.5,range:900,n:2,acc:.04},
          {w:'Port waist window (.50)',p:[-.1,.07,.0],d:[0,1,0],cone:1.0,rate:.12,dmg:1.4,range:800,n:1,acc:.06},
          {w:'Starboard waist window (.50)',p:[-.1,-.07,.0],d:[0,-1,0],cone:1.0,rate:.12,dmg:1.4,range:800,n:1,acc:.06},
          {w:'Port cheek window (.50)',p:[.33,.05,.0],d:[.55,1,0],cone:1.0,rate:.12,dmg:1.4,range:800,n:1,acc:.06},
          {w:'Starboard cheek window (.50)',p:[.33,-.05,.0],d:[.55,-1,0],cone:1.0,rate:.12,dmg:1.4,range:800,n:1,acc:.06},
          {w:'Radio-room hatch (.50)',p:[-.2,0,.09],d:[-.4,0,1],cone:1.2,rate:.12,dmg:1.4,range:800,n:1,acc:.06},
          {w:'Tail turret (2 × .50)',p:[-.5,0,.04],d:[-1,0,0],cone:1.1,rate:.1,dmg:1.5,range:900,n:2,acc:.04}]},
  lanc:{id:'lanc',mk:'lanc',short:'Lancaster',name:'Avro Lancaster B.III',nation:'RAF',side:'raf',role:'bomber',year:1943,
    facts:['Engines: 4 × Packard Merlin 28, ≈ 1,300 hp each','Cruise ≈ 320 km/h, max ≈ 460 km/h, ceiling ≈ 7,500 m','Defence: 8 × .303 in Browning, crew of 7','Huge bomb bay; flew by night in the Bomber Command stream'],
    thrust:2.55,vmax:130,cruise:90,advSpd:92,sz:1.65,nLim:2.8,vs:44,rollMax:.6,rollAcc:1.6,tough:3,dmg:1,vne:150,vlow:60,aeroV:80,
    bomb:{n:10,kg:340,label:'10 × 750 lb',fuse:0},method:'level',alt:5500,
    guns:[{w:'Nose turret (2 × .303)',p:[.45,0,.0],d:[1,0,0],cone:.9,rate:.12,dmg:.65,range:600,n:2,acc:.07},
          {w:'Mid-upper turret (2 × .303)',p:[-.24,0,.1],d:[0,0,1],cone:1.75,rate:.12,dmg:.65,range:700,n:2,acc:.06},
          {w:'Rear turret (4 × .303)',p:[-.5,0,.04],d:[-1,0,0],cone:1.15,rate:.1,dmg:.65,range:750,n:4,acc:.05}]},
  he111:{id:'he111',mk:'he111',short:'He 111',name:'Heinkel He 111H-3',nation:'Luftwaffe',side:'lw',role:'bomber',year:1940,
    facts:['Engines: 2 × Junkers Jumo 211, ≈ 1,200 hp each','Max speed ≈ 400 km/h, ceiling ≈ 8,400 m','Defence: 3–5 × 7.92 mm MG 15, crew of 5','Medium bomber of the Blitz; 2,000 kg bomb load'],
    thrust:2.4,vmax:112,cruise:92,advSpd:98,sz:1.4,nLim:3,vs:42,rollMax:.9,tough:2.2,dmg:1,vne:155,vlow:58,aeroV:78,
    bomb:{n:8,kg:250,label:'8 × 250 kg',fuse:0},method:'level',alt:4500,
    guns:[{w:'Nose position (MG 15)',p:[.42,0,.03],d:[1,0,0],cone:.8,rate:.14,dmg:.6,range:550,n:1,acc:.08},
          {w:'Dorsal position (MG 15)',p:[.1,0,.1],d:[-.3,0,1],cone:1.5,rate:.14,dmg:.6,range:600,n:1,acc:.07},
          {w:'Ventral gondola (MG 15)',p:[.0,0,-.08],d:[-.4,0,-1],cone:1.4,rate:.14,dmg:.6,range:600,n:1,acc:.07},
          {w:'Beam window (MG 15)',p:[.02,.06,.04],d:[0,1,0],cone:.9,rate:.14,dmg:.6,range:550,n:1,acc:.08}]},
  do17:{id:'do17',mk:'do17',short:'Do 17',name:'Dornier Do 17Z-2',nation:'Luftwaffe',side:'lw',role:'bomber',year:1940,
    facts:['Engines: 2 × Bramo 323P radials, 1,000 hp each','Max speed ≈ 410 km/h, ceiling ≈ 8,200 m','Defence: up to 6 × 7.92 mm MG 15, crew of 4','"Flying Pencil": slim, fast for 1939, lightly armed'],
    thrust:2.4,vmax:114,cruise:94,advSpd:98,sz:1.3,nLim:3.2,vs:40,rollMax:1.0,tough:1.8,dmg:1,vne:155,vlow:58,aeroV:76,
    bomb:{n:6,kg:160,label:'1,000 kg in bombs',fuse:0},method:'level',alt:4300,
    guns:[{w:'Nose position (MG 15)',p:[.45,0,.04],d:[1,0,0],cone:.9,rate:.14,dmg:.6,range:550,n:1,acc:.08},
          {w:'Dorsal position (MG 15)',p:[.15,0,.1],d:[-.2,0,1],cone:1.4,rate:.14,dmg:.6,range:600,n:1,acc:.07},
          {w:'Ventral position (MG 15)',p:[.05,0,-.08],d:[-.5,0,-1],cone:1.3,rate:.14,dmg:.6,range:600,n:1,acc:.07}]},
  ju88:{id:'ju88',mk:'ju88',short:'Ju 88',name:'Junkers Ju 88A-4',nation:'Luftwaffe',side:'lw',role:'bomber',year:1941,
    facts:['Engines: 2 × Jumo 211J, ≈ 1,340 hp each','Max speed ≈ 450 km/h, ceiling ≈ 8,200 m','Defence: 3–5 × 7.92 mm / 13 mm, crew of 4','Fast and versatile; could dive-bomb at shallow angles'],
    thrust:2.7,vmax:124,cruise:95,advSpd:105,sz:1.35,nLim:4,vs:42,rollMax:1.0,tough:2.4,dmg:1,vne:170,vlow:60,aeroV:80,cdMul:1,
    bomb:{n:8,kg:250,label:'8 × 250 kg',fuse:0},method:'glide',alt:3800,
    guns:[{w:'Windscreen gun (MG 81)',p:[.4,0,.05],d:[1,0,0],cone:.8,rate:.13,dmg:.7,range:600,n:1,acc:.07},
          {w:'Dorsal position (twin MG 81)',p:[.18,0,.08],d:[-.2,0,1],cone:1.5,rate:.13,dmg:.75,range:650,n:2,acc:.065},
          {w:'Ventral gondola (MG 81)',p:[.05,0,-.07],d:[-.6,0,-1],cone:1.3,rate:.13,dmg:.7,range:600,n:1,acc:.07}]},
  ju87:{id:'ju87',mk:'ju87',short:'Ju 87',name:'Junkers Ju 87B-2 Stuka',nation:'Luftwaffe',side:'lw',role:'bomber',year:1940,
    facts:['Engine: Junkers Jumo 211Da, 1,100 hp','Max speed ≈ 380 km/h, ceiling ≈ 8,000 m','Armament: 2 × 7.92 mm wing guns, 1 rear gun; crew of 2','Dive brakes and an automatic pull-out; the "Jericho trumpet" siren'],
    thrust:2.3,vmax:105,cruise:78,advSpd:100,sz:1.15,nLim:6,vs:36,rollMax:1.4,tough:1.7,dmg:1,vne:150,vlow:52,aeroV:70,cdMul:1,siren:1,
    bomb:{n:1,kg:250,label:'1 × 250 kg',fuse:0},method:'dive',alt:4300,diveAng:1.35,
    muz:[[.1,.1,-.02,1,0,0],[.1,-.1,-.02,1,0,0]],
    guns:[{w:'Rear cockpit (MG 15)',p:[-.12,0,.1],d:[-1,0,.3],cone:1.1,rate:.14,dmg:.6,range:550,n:1,acc:.08}]},
  sbd:{id:'sbd',mk:'sbd',short:'SBD',name:'Douglas SBD-3 Dauntless',nation:'US Navy',side:'raf',role:'bomber',year:1942,
    facts:['Engine: Wright R-1820, 1,000 hp','Max speed ≈ 400 km/h, ceiling ≈ 8,300 m','Armament: 2 × .50 in forward, twin .30 in rear; crew of 2','Split perforated dive flaps; sank four Japanese carriers at Midway'],
    thrust:2.5,vmax:111,cruise:82,advSpd:100,sz:1.15,nLim:6,vs:36,rollMax:1.6,tough:1.8,dmg:1,vne:150,vlow:52,aeroV:70,cdMul:1,
    bomb:{n:1,kg:450,label:'1 × 1,000 lb',fuse:0},method:'dive',alt:4300,diveAng:1.22,
    muz:[[.15,.04,.03,1,0,0],[.15,-.04,.03,1,0,0]],
    guns:[{w:'Rear cockpit (twin .30)',p:[-.12,0,.1],d:[-1,0,.3],cone:1.2,rate:.12,dmg:.7,range:600,n:2,acc:.07}]},
  mosq:{id:'mosq',mk:'mosq',short:'Mosquito',name:'de Havilland Mosquito B.IV',nation:'RAF',side:'raf',role:'bomber',year:1942,
    facts:['Engines: 2 × Rolls-Royce Merlin 21, ≈ 1,250 hp each','Max speed ≈ 610 km/h, ceiling ≈ 10,000 m','Unarmed: relied on speed; crew of 2','Wooden "Wooden Wonder"; precision low-level raids'],
    thrust:3.9,vmax:150,cruise:115,advSpd:125,sz:1.2,nLim:5,vs:38,rollMax:1.5,tough:1.2,dmg:1,vne:210,vlow:70,aeroV:85,
    bomb:{n:4,kg:225,label:'4 × 500 lb',fuse:11},method:'low',alt:30,guns:[]},
  b25:{id:'b25',mk:'b25',short:'B-25',name:'North American B-25J Mitchell',nation:'USAAF',side:'raf',role:'bomber',year:1944,
    facts:['Engines: 2 × Wright R-2600, 1,700 hp each','Max speed ≈ 440 km/h, ceiling ≈ 7,600 m','Defence: up to 13 × .50 in Browning, crew of 6','Rugged; used for low-level skip bombing of ships'],
    thrust:2.7,vmax:122,cruise:96,advSpd:100,sz:1.35,nLim:3.5,vs:42,rollMax:.9,tough:2.4,dmg:1,vne:160,vlow:58,aeroV:78,
    bomb:{n:4,kg:225,label:'4 × 500 lb',fuse:5},method:'skip',alt:20,
    muz:[[.46,.03,.0,1,0,0],[.46,-.03,.0,1,0,0],[.3,.06,-.02,1,0,0],[.3,-.06,-.02,1,0,0]],
    guns:[{w:'Top turret (2 × .50)',p:[.1,0,.1],d:[0,0,1],cone:1.75,rate:.11,dmg:1.5,range:850,n:2,acc:.045},
          {w:'Tail position (2 × .50)',p:[-.46,0,.04],d:[-1,0,0],cone:1.1,rate:.11,dmg:1.5,range:800,n:2,acc:.05},
          {w:'Port waist (.50)',p:[-.1,.05,0],d:[0,1,0],cone:1,rate:.13,dmg:1.4,range:700,n:1,acc:.06},
          {w:'Starboard waist (.50)',p:[-.1,-.05,0],d:[0,-1,0],cone:1,rate:.13,dmg:1.4,range:700,n:1,acc:.06}]}
};
// Bf 110G-4 night fighter: radar-equipped, with the upward-firing "Schräge Musik" cannon pair
AC.bf110g={id:'bf110g',doc:'night',autoThr:1,mk:'bf110n',short:'Bf 110G',name:'Messerschmitt Bf 110G-4 (night fighter)',nation:'Luftwaffe',side:'lw',role:'fighter',year:1944,night:1,
  facts:['Engines: 2 × DB 605B, ≈ 1,475 hp each','Max speed ≈ 550 km/h, ceiling ≈ 11,000 m','Armament: 2 × 30 mm MK 108, 2 × 20 mm; 2 × 20 mm angled upward','Radar-guided; "Schräge Musik" fired up into the bomber\'s belly'],
  thrust:3.6,battle:{spd:118,turn:.55},advSpd:140,sz:1.25,nLim:4.5,vs:42,rollMax:1.2,tough:1.6,dmg:2.2,vlow:95,
  muz:[[.45,.02,.0,1,0,0],[.45,-.02,.0,1,0,0],[-.05,.04,.07,.34,0,.94],[-.05,-.04,.07,.34,0,.94]]};
for(const k of ['p51','p47','f4f','sbd','b17','b25'])AC[k].snd='50';
AC.lanc.cork=1;AC.me262.sndF=110;for(const k of ['b17','lanc','he111','do17','ju88','b25'])AC[k].sndF=40;AC.mosq.sndF=56;AC.ju87.sndF=58;

/* ---- aircraft added for the historical dogfights and the Tasmania raids ---- */
AC.p40b={id:'p40b',doc:'stern',mk:'p40b',short:'P-40B',name:'Curtiss P-40B Warhawk',nation:'USAAF',side:'raf',role:'fighter',year:1941,
  facts:['Engine: Allison V-1710-33, 1,040 hp','Max speed ≈ 555 km/h, ceiling ≈ 9,900 m','Armament: 2 × .50 in and 4 × .30 in Browning','Fast in a dive and sturdy, but it cannot turn or climb with a Zero'],
  thrust:3.3,battle:{spd:118,turn:.8},advSpd:140,sz:1.02,nLim:5.2,vs:34,rollMax:1.7,tough:1.2,dmg:1,vne:215,vlow:86};
AC.p40e={id:'p40e',doc:'stern',mk:'p40e',short:'P-40E',name:'Curtiss P-40E Warhawk',nation:'USAAF',side:'raf',role:'fighter',year:1942,
  facts:['Engine: Allison V-1710-39, 1,150 hp','Max speed ≈ 580 km/h, ceiling ≈ 8,800 m','Armament: 6 × .50 in Browning','Heavy and tough; best used in diving, slashing attacks'],
  thrust:3.4,battle:{spd:120,turn:.8},advSpd:142,sz:1.02,nLim:5.2,vs:34,rollMax:1.7,tough:1.3,dmg:1.35,vne:220,vlow:88};
AC.kitty={id:'kitty',doc:'stern',mk:'kitty',short:'Kittyhawk',name:'Curtiss Kittyhawk Ia (P-40E)',nation:'RAAF',side:'raf',role:'fighter',year:1942,
  facts:['Engine: Allison V-1710-39, 1,150 hp','Max speed ≈ 580 km/h, ceiling ≈ 8,800 m','Armament: 6 × .50 in Browning','The RAAF\'s main fighter in the defence of northern Australia and New Guinea'],
  thrust:3.4,battle:{spd:120,turn:.8},advSpd:142,sz:1.02,nLim:5.2,vs:34,rollMax:1.7,tough:1.3,dmg:1.35,vne:220,vlow:88};
AC.spitv={id:'spitv',doc:'stern',mk:'raf',short:'Spitfire V',name:'Supermarine Spitfire Mk Vc',nation:'RAAF',side:'raf',role:'fighter',year:1943,
  facts:['Engine: Rolls-Royce Merlin 46, 1,100 hp (clipped-wing tropical version)','Max speed ≈ 600 km/h, ceiling ≈ 11,000 m','Armament: 2 × 20 mm Hispano, 4 × .303 in Browning','Flown by No. 1 Fighter Wing RAAF over Darwin in 1943'],
  thrust:3.7,battle:{spd:128,turn:.96},advSpd:152,sz:1,nLim:6.2,vs:30,rollMax:2.5,tough:1,dmg:1.25,vne:255,vlow:84};
AC.d3a={id:'d3a',mk:'d3a',short:'D3A Val',name:'Aichi D3A1 Type 99 (Val)',nation:'Imperial Japanese Navy',side:'lw',role:'bomber',year:1942,
  facts:['Engine: Mitsubishi Kinsei 43, 1,075 hp','Max speed ≈ 385 km/h, ceiling ≈ 10,500 m','Armament: 2 × 7.7 mm wing guns, 1 rear gun; crew of 2','Fixed undercarriage; dive-bombed at Pearl Harbor and Darwin'],
  thrust:2.3,vmax:107,cruise:80,advSpd:102,sz:1.12,nLim:6,vs:36,rollMax:1.5,tough:1.4,dmg:1,vne:150,vlow:52,aeroV:70,cdMul:1,
  bomb:{n:1,kg:250,label:'1 × 250 kg',fuse:0},method:'dive',alt:3800,diveAng:1.3,
  muz:[[.1,.1,-.02,1,0,0],[.1,-.1,-.02,1,0,0]],
  guns:[{w:'Rear cockpit (7.7 mm)',p:[-.12,0,.1],d:[-1,0,.3],cone:1.1,rate:.14,dmg:.6,range:550,n:1,acc:.08}]};
AC.b5n={id:'b5n',mk:'b5n',short:'B5N Kate',name:'Nakajima B5N2 Type 97 (Kate)',nation:'Imperial Japanese Navy',side:'lw',role:'bomber',year:1942,
  facts:['Engine: Nakajima Sakae 11, 1,000 hp','Max speed ≈ 380 km/h, ceiling ≈ 8,200 m','Armament: 1 rear gun (7.7 mm); crew of 3','Carrier torpedo bomber that also bombed from level flight at Pearl Harbor'],
  thrust:2.3,vmax:106,cruise:84,advSpd:102,sz:1.2,nLim:4,vs:38,rollMax:1.2,tough:1.4,dmg:1,vne:150,vlow:54,aeroV:72,
  bomb:{n:3,kg:250,label:'3 × 250 kg',fuse:0},method:'level',alt:3200,
  guns:[{w:'Rear cockpit (7.7 mm)',p:[-.1,0,.1],d:[-1,0,.3],cone:1.2,rate:.14,dmg:.6,range:550,n:1,acc:.08}]};
AC.g4m={id:'g4m',mk:'g4m',short:'G4M Betty',name:'Mitsubishi G4M1 Type 1 (Betty)',nation:'Imperial Japanese Navy',side:'lw',role:'bomber',year:1942,
  facts:['Engines: 2 × Mitsubishi Kasei 11, 1,530 hp each','Max speed ≈ 430 km/h, long range ≈ 6,000 km','Defence: 7.7 mm guns and a 20 mm tail cannon; crew of 7','Fast and long-ranged but lightly armoured; it burned easily'],
  thrust:2.7,vmax:120,cruise:98,advSpd:104,sz:1.45,nLim:3,vs:44,rollMax:.9,tough:1.15,dmg:1,vne:165,vlow:60,aeroV:80,
  bomb:{n:4,kg:250,label:'4 × 250 kg',fuse:0},method:'level',alt:5000,
  guns:[{w:'Nose position (7.7 mm)',p:[.42,0,.03],d:[1,0,0],cone:.8,rate:.14,dmg:.6,range:550,n:1,acc:.08},
        {w:'Dorsal turret (7.7 mm)',p:[.1,0,.1],d:[-.3,0,1],cone:1.5,rate:.14,dmg:.6,range:600,n:1,acc:.07},
        {w:'Tail cannon (20 mm)',p:[-.46,0,.03],d:[-1,0,0],cone:.9,rate:.22,dmg:1.3,range:750,n:1,acc:.06},
        {w:'Beam window (7.7 mm)',p:[0,.06,.04],d:[0,1,0],cone:.9,rate:.14,dmg:.6,range:550,n:1,acc:.08}]};
for(const k in AC){const a=AC[k];a.side=a.side||'raf';a.nat=a.nation==='Imperial Japanese Navy'?'IJN':a.nation;if(!a.pl)a.pl=a.short+'s';if(a.role==='bomber'&&!a.battle)a.battle={spd:a.cruise||95,turn:.3}}
const FIGHTERS=Object.keys(AC).filter(k=>AC[k].role==='fighter'&&k!=='bf110g'),BOMBERS=Object.keys(AC).filter(k=>AC[k].role==='bomber');
const V={
  add:(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],
  sub:(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],
  mul:(a,s)=>[a[0]*s,a[1]*s,a[2]*s],
  dot:(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],
  cross:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],
  norm:a=>{const l=Math.hypot(a[0],a[1],a[2])||1;return [a[0]/l,a[1]/l,a[2]/l]},
  mix:(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]
};
const WORLD_UP=[0,0,1];
// forward / left / up vectors from heading, climb angle and roll (positive roll = left wing down)
function basisOf(h,g,r){
  const ch=Math.cos(h),sh=Math.sin(h),cg=Math.cos(g),sg=Math.sin(g),c=Math.cos(r),s=Math.sin(r);
  const f=[cg*ch,cg*sh,sg],l0=[-sh,ch,0],u0=[-sg*ch,-sg*sh,cg];
  return {f,u:V.add(V.mul(u0,c),V.mul(l0,s)),l:V.sub(V.mul(l0,c),V.mul(u0,s))};
}
function squareUp(f,u){       // keep the three axes at right angles
  f=V.norm(f);u=V.norm(V.sub(u,V.mul(f,V.dot(f,u))));
  return {f,u,l:V.cross(u,f)};
}

const hex=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
const shade=(c,k,a)=>`rgba(${c.map(v=>Math.round(clamp(v*k,0,255))).join(',')},${a===undefined?1:a})`;
const SUN=V.norm([-.35,.4,.85]);
const light=n=>.68+.46*Math.max(0,V.dot(n,SUN))+.06*Math.max(0,-n[2]);

function buildModel(team){
  const raf=team==='raf';
  const C={top:hex(raf?'#5d6e3a':'#74857c'),camo:hex(raf?'#7a6241':'#55655f'),under:hex(raf?'#a9cb9d':'#86bcdc'),
    nose:hex(raf?'#c8202a':'#e8c21a'),tip:hex(raf?'#c8202a':'#2b3033'),glass:hex('#a9cde6'),dark:hex('#222c30'),
    bay:hex(raf?'#718f6d':'#587f98'),wheel:hex('#39464a'),hub:hex('#9aa6a8'),
    blue:hex('#1c3f9a'),white:hex('#f4f4f0'),red:hex('#c8202a'),black:hex('#111111')};
  const ring=(cx,cy,r,n=14)=>Array.from({length:n},(_,i)=>[cx+r*Math.cos(i/n*6.2832),cy+r*Math.sin(i/n*6.2832)]);
  const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
  const roundel=(x,y,r)=>[[ring(x,y,r),C.blue],[ring(x,y,r*.68),C.white],[ring(x,y,r*.34),C.red]];
  const plus=(x,y,a,w)=>[[x-a,y-w],[x-w,y-w],[x-w,y-a],[x+w,y-a],[x+w,y-w],[x+a,y-w],[x+a,y+w],[x+w,y+w],[x+w,y+a],[x-w,y+a],[x-w,y+w],[x-a,y+w]];
  const cross=(x,y,a)=>[[plus(x,y,a*1.14,a*.46),C.white],[plus(x,y,a,a*.27),C.black]];

  /* flying surfaces: leading and trailing edge points from root to tip */
  let wingLE,wingTE,tailLE,tailTE;
  if(raf){   // the Spitfire's elliptical wing and tailplane
    const ys=[0,.07,.14,.21,.28,.35,.41,.455,.483,.5];
    const ell=(y,span,chord)=>chord*Math.sqrt(Math.max(0,1-(y/span)**2));
    wingLE=ys.map(y=>[.025+.4*ell(y,.5,.27),y]);wingTE=ys.map(y=>[.025-.6*ell(y,.5,.27),y]);
    const ts=[0,.05,.1,.14,.168,.18];
    tailLE=ts.map(y=>[-.405+.4*ell(y,.18,.13),y]);tailTE=ts.map(y=>[-.405-.6*ell(y,.18,.13),y]);
  }else{     // the Bf 109's straight taper and square tips
    wingLE=[[.14,0],[.04,.465],[.015,.495],[-.01,.5]];wingTE=[[-.12,0],[-.085,.465],[-.072,.495],[-.05,.5]];
    tailLE=[[-.34,0],[-.395,.17],[-.42,.18]];tailTE=[[-.47,0],[-.47,.17],[-.455,.18]];
  }
  const surface=(le,te,side,z0,k,topDecals,botDecals)=>{
    const put=([x,y])=>[x,side*y,z0+k*y];
    const pts=[...le.map(put),...te.slice().reverse().map(put)];
    const dec=list=>list.map(([poly,col])=>({pts:poly.map(([x,y])=>put([x,y])),col}));
    const my=le[le.length-1][1]*.45;
    return {pts,n:V.norm([0,-k*side,1]),mid:put([0,my]),top:dec(topDecals(side)),bot:dec(botDecals(side))};
  };
  const wingTop=s=>raf?[
      [s>0?[[.2,.07],[0,.17],[-.2,.12],[-.2,.23],[-.01,.29],[.2,.21]]:[[.2,.2],[.01,.27],[-.2,.23],[-.2,.4],[0,.36],[.2,.41]],C.camo],
      ...roundel(-.005,.34,.062)]:[
      [s>0?[[.2,.09],[-.2,.24],[-.2,.34],[.2,.2]]:[[.2,.26],[-.2,.1],[-.2,.19],[.2,.37]],C.camo],
      ...cross(-.012,.34,.052)];
  // undersides: wheel wells, radiators and national markings. On the Spitfire the big radiator is under the right wing.
  const wingBot=s=>{
    const d=[[[[.04,.055],[.028,.2],[.008,.2],[.02,.055]],C.wheel],[ring(.022,.205,.032),C.wheel],[ring(.022,.205,.012,8),C.hub]];
    if(raf){
      if(s<0)d.push([rect(-.135,.07,.1,.11),C.bay],[rect(-.062,.08,.027,.09),C.dark]);
      else d.push([rect(-.1,.075,.055,.055),C.bay],[rect(-.064,.083,.019,.04),C.dark]);
      d.push([[[-.098,.1],[-.092,.1],[-.092,.4],[-.098,.4]],C.bay],...roundel(-.005,.34,.066));
    }else d.push([rect(-.095,.07,.075,.09),C.bay],[rect(-.044,.078,.024,.074),C.dark],
      [[[-.082,.1],[-.076,.1],[-.058,.45],[-.064,.45]],C.bay],...cross(-.012,.34,.056));
    return d;
  };
  const none=()=>[];
  const wings=[1,-1].map(s=>surface(wingLE,wingTE,s,-.028,.095,wingTop,wingBot));
  const tails=[1,-1].map(s=>surface(tailLE,tailTE,s,.008,0,none,none));

  /* fuselage: elliptical cross-sections from tail to spinner */
  const ST=[ // x, half-width, half-height, centre height
    [-.485,.004,.008,.022],[-.45,.014,.022,.019],[-.36,.025,.036,.013],[-.24,.039,.05,.006],[-.1,.054,.066,0],[.04,.061,.071,0],
    [.17,.06,.068,0],[.29,.053,.058,0],[.37,.047,.048,0],[.405,.043,.043,0],[.455,.031,.031,0],[.49,.017,.017,0],[.51,.002,.002,0]];
  const N=12,body=[];
  const at=(s,t)=>[s[0],s[1]*Math.cos(t),s[3]+s[2]*Math.sin(t)];
  for(let i=0;i<ST.length-1;i++){
    const a=ST[i],b=ST[i+1],slope=-((b[1]+b[2])-(a[1]+a[2]))/2/(b[0]-a[0]);
    for(let j=0;j<N;j++){
      const t0=j/N*6.2832,t1=(j+1)/N*6.2832,tm=(t0+t1)/2,xm=(a[0]+b[0])/2;
      const under=Math.sin(tm)<-.45;
      let col=under?C.under:((i*2+(j<N/4?0:3))%7<3?C.camo:C.top);
      if(raf){if(xm>.4)col=C.nose}else{if(xm>.3)col=C.nose;if(xm>.45)col=C.tip}
      body.push({pts:[at(a,t0),at(a,t1),at(b,t1),at(b,t0)],n:V.norm([slope,Math.cos(tm),Math.sin(tm)]),col});
    }
  }
  const sideDecals=[];
  for(const s of [1,-1]){
    const y=s*.052,list=raf?roundel(-.175,.004,.036):cross(-.2,.006,.03);
    for(const [poly,col] of list)sideDecals.push({pts:poly.map(([x,z])=>[x,y,z]),n:[0,s,0],col});
  }
  const bellyDecals=[];
  const belly=(poly,z,col)=>bellyDecals.push({pts:poly.map(([x,y])=>[x,y,z]),n:[0,0,-1],col});
  const oval=(x,rx,ry)=>ring(0,0,1).map(([cx,cy])=>[x+cx*rx,cy*ry]);
  if(raf){belly(oval(.1,.075,.027),-.073,C.bay);belly(oval(.155,.018,.021),-.075,C.dark)}
  else{belly(oval(.275,.068,.034),-.066,C.bay);belly(oval(.32,.022,.026),-.068,C.dark)}
  belly(oval(-.39,.017,.014),-.034,C.dark);

  const fin=raf?[[-.3,.034],[-.37,.09],[-.415,.15],[-.45,.175],[-.485,.165],[-.5,.12],[-.49,.025]]
               :[[-.3,.034],[-.405,.15],[-.435,.17],[-.48,.165],[-.5,.11],[-.49,.025]];
  const stripe=(x,col)=>[[[x,.06],[x-.018,.06],[x-.018,.125],[x,.125]],col];
  const finParts={pts:fin.map(([x,z])=>[x,0,z]),n:[0,1,0],mid:[-.43,0,.09],
    dec:(raf?[stripe(-.4,C.red),stripe(-.418,C.white),stripe(-.436,C.blue)]:[]).map(([p,col])=>({pts:p.map(([x,z])=>[x,0,z]),col}))};

  /* canopy bubble */
  const CS=[[-.085,.008,.004,.056],[-.05,.026,.03,.06],[.02,.032,.044,.062],[.085,.03,.038,.062],[.135,.012,.004,.06]];
  const canopy=[],M=6;
  const cp=(s,t)=>[s[0],s[1]*Math.cos(t),s[3]+s[2]*Math.sin(t)];
  for(let i=0;i<CS.length-1;i++)for(let j=0;j<M;j++){
    const t0=j/M*3.1416,t1=(j+1)/M*3.1416,tm=(t0+t1)/2,a=CS[i],b=CS[i+1];
    canopy.push({pts:[cp(a,t0),cp(a,t1),cp(b,t1),cp(b,t0)],n:V.norm([-(b[2]-a[2])/(b[0]-a[0])*Math.sin(tm),Math.cos(tm),Math.sin(tm)]),col:C.glass,frame:j===0||j===M-1});
  }
  const plan=[...ST.map(s=>[s[0],s[1],0]),...ST.slice().reverse().map(s=>[s[0],-s[1],0])];
  const profile=[...ST.map(s=>[s[0],0,s[3]+s[2]]),...ST.slice().reverse().map(s=>[s[0],0,s[3]-s[2]])];
  return {C,wings,tails,body,sideDecals,bellyDecals,fin:finParts,canopy,plan,profile,edge:raf?'rgba(25,38,18,.75)':'rgba(18,32,42,.75)'};
}
const MODELS={raf:buildModel('raf'),lw:buildModel('lw')};
for(const k of ['raf','lw']){const M=MODELS[k];M.fins=[M.fin];M.pods=[];M.plans=[M.plan];M.span=1;
  M.glint={at:[.04,0,.1],a:[.065,.012,.102],b:[-.01,.014,.106]};M.props=[{x:.485,y:0,z:0,R:.15,b:3}]}
/* =====================================================================
   PARAMETRIC AIRCRAFT MODELS — same polygon format as the original Spitfire / Bf 109 models,
   built from a short description (fuselage stations, wing planform, tail, engines, markings).
   Body axes: x forward, y left, z up; length = 1 (nose +.5, tail -.5). Dimensions are real
   proportions (span / length etc.) from standard references.
   ===================================================================== */
function buildAircraft(s){
  const P=s.paint,H=hex;
  const C={top:H(P.top),camo:H(P.camo||P.top),under:H(P.under),nose:H(P.nose||P.top),tip:H(P.tip||P.nose||P.top),
    glass:H('#a9cde6'),dark:H('#222c30'),bay:H(P.bay||P.under),wheel:H('#39464a'),hub:H('#9aa6a8'),
    blue:H('#1c3f9a'),white:H('#f4f4f0'),red:H('#c8202a'),black:H('#111111'),yellow:H('#e8c21a'),grey:H('#6c767a'),ol:H('#c9a227')};
  const ring=(cx,cy,r,n=14)=>Array.from({length:n},(_,i)=>[cx+r*Math.cos(i/n*6.2832),cy+r*Math.sin(i/n*6.2832)]);
  const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
  const plus=(x,y,a,w)=>[[x-a,y-w],[x-w,y-w],[x-w,y-a],[x+w,y-a],[x+w,y-w],[x+a,y-w],[x+a,y+w],[x+w,y+w],[x+w,y+a],[x-w,y+a],[x-w,y+w],[x-a,y+w]];
  const star=(x,y,r)=>Array.from({length:10},(_,i)=>{const a=-Math.PI/2+i*Math.PI/5,q=i%2?r*.4:r;return [x+q*Math.cos(a),y+q*Math.sin(a)]});
  // national markings, centred at (x,y) with radius r, drawn in the local (u,v) plane of the surface they sit on
  const MK={
    raf:(x,y,r)=>[[ring(x,y,r),C.blue],[ring(x,y,r*.68),C.white],[ring(x,y,r*.34),C.red]],
    rafc:(x,y,r)=>[[ring(x,y,r*1.22),C.yellow],[ring(x,y,r),C.blue],[ring(x,y,r*.62),C.white],[ring(x,y,r*.3),C.red]],
    cross:(x,y,r)=>[[plus(x,y,r*1.14,r*.46),C.white],[plus(x,y,r,r*.27),C.black]],
    usa:(x,y,r)=>[[rect(x-r*.34,y-r*2.05,r*.68,r*1.1),C.white],[rect(x-r*.34,y+r*.95,r*.68,r*1.1),C.white],
                  [rect(x-r*.2,y-r*1.95,r*.4,r*.9),C.blue],[rect(x-r*.2,y+r*1.05,r*.4,r*.9),C.blue],[ring(x,y,r),C.blue],[star(x,y,r*.82),C.white]],
    sun:(x,y,r)=>[[ring(x,y,r*1.12),C.white],[ring(x,y,r),C.red]]
  };
  const lerp=(a,b,t)=>a+(b-a)*t;

  /* wings and tailplane: stations [y, leading edge x, trailing edge x, optional extra height] */
  const surf=(def,z0,k,side,topD,botD)=>{
    const st=def,put=(x,y,dz)=>[x,side*y,z0+k*y+(dz||0)];
    const pts=[...st.map(r=>put(r[1],r[0],r[3])),...st.slice().reverse().map(r=>put(r[2],r[0],r[3]))];
    const at=(y,a)=>{let i=0;while(i<st.length-2&&st[i+1][0]<y)i++;const r0=st[i],r1=st[i+1],t=clamp((y-r0[0])/((r1[0]-r0[0])||1),0,1);
      return [lerp(lerp(r0[1],r0[2],a),lerp(r1[1],r1[2],a),t),y]};
    const hy=st[st.length-1][0],my=hy*.45;
    const dec=list=>list.map(([poly,col])=>({pts:poly.map(([x,y])=>put(x,y,0)),col}));
    return {pts,n:V.norm([0,-k*side,1]),mid:put(at(my,.5)[0],my,0),top:dec(topD(side,at,hy)),bot:dec(botD(side,at,hy)),hy};
  };
  const mk=s.marks||{};
  const wTop=(side,at,hy)=>{
    const d=[];
    if(P.camo&&P.camo!==P.top&&!s.noWingCamo){
      const b=(y0,y1,a0,a1)=>[at(y0*hy,a0),at(y1*hy,a0+(a1-a0)*.9),at(y1*hy,a1),at(y0*hy,a1)];
      if(side>0)d.push([b(.08,.36,-.2,.5),C.camo],[b(.5,.8,.4,1.2),C.camo]);else d.push([b(.1,.4,.45,1.2),C.camo],[b(.55,.9,-.2,.55),C.camo]);
    }
    if(mk.wing&&MK[mk.type])d.push(...MK[mk.type](mk.wing[0],mk.wing[1],mk.wing[2]));
    return d;
  };
  const wBot=(side,at,hy)=>{
    const d=[];
    for(const f of (s.wells||[.3])){const y=f*hy,x=at(y,.45)[0];
      d.push([[[x+.03,y-.02],[x+.03,y+.02],[x-.03,y+.02],[x-.03,y-.02]],C.wheel],[ring(x,y,.016,8),C.hub]);}
    if(s.rad){const q=s.rad;if(side<0)d.push([rect(q[0],q[1],q[2],q[3]),C.bay],[rect(q[0]+q[2]*.45,q[1]+q[3]*.1,q[2]*.28,q[3]*.8),C.dark])}
    if(mk.wing&&MK[mk.type])d.push(...MK[mk.type](mk.wing[0],mk.wing[1],mk.wing[2]));
    return d;
  };
  const none=()=>[];
  const wings=[1,-1].map(sd=>surf(s.wing.st,s.wing.z,s.wing.k,sd,wTop,wBot));
  const tails=[1,-1].map(sd=>surf(s.tail.st,s.tail.z,s.tail.k||0,sd,none,none));

  /* fuselage tube from elliptical stations [x, half width, half height, centre z] */
  const ST=s.fus,N=12;
  const at=(q,t)=>[q[0],q[1]*Math.cos(t),q[3]+q[2]*Math.sin(t)];
  const tube=(stat,off,col)=>{
    const out=[];
    for(let i=0;i<stat.length-1;i++){
      const a=stat[i],b=stat[i+1],slope=-((b[1]+b[2])-(a[1]+a[2]))/2/((b[0]-a[0])||1e-3);
      for(let j=0;j<N;j++){
        const t0=j/N*6.2832,t1=(j+1)/N*6.2832,tm=(t0+t1)/2,xm=(a[0]+b[0])/2;
        const q=(st,t)=>{const p=at(st,t);return [p[0],p[1]+off[0],p[2]+off[1]]};
        out.push({pts:[q(a,t0),q(a,t1),q(b,t1),q(b,t0)],n:V.norm([slope,Math.cos(tm),Math.sin(tm)]),col:col(i,j,tm,xm)});
      }
    }
    return out;
  };
  const noseX=P.noseX===undefined?9:P.noseX,tipX=P.tipX===undefined?9:P.tipX;
  const body=tube(ST,[0,0],(i,j,tm,xm)=>{
    if(Math.sin(tm)<-.45)return C.under;
    let c=P.camo&&P.camo!==P.top&&!s.noBodyCamo?((i*2+(j<N/4?0:3))%7<3?C.camo:C.top):C.top;
    if(xm>noseX)c=C.nose;if(xm>tipX)c=C.tip;return c});
  // nacelles (engines on the wings): mirrored pairs, each a tube from [x, radius] stations
  const pods=[],podPlans=[];
  for(const nc of (s.nac||[])){
    for(const sd of (nc.single?[1]:[1,-1])){
      const stat=nc.s.map(([x,r])=>[x,r,r,0]);
      const yy=sd*nc.y;
      pods.push(...tube(stat,[yy,nc.z],(i,j,tm)=>Math.sin(tm)<-.4?C.under:(nc.col?C[nc.col]:C.top)));
      podPlans.push([...nc.s.map(([x,r])=>[x,yy+r,0]),...nc.s.slice().reverse().map(([x,r])=>[x,yy-r,0])]);
    }
  }
  const sideDecals=[],bellyDecals=[];
  if(mk.fus&&MK[mk.ftype||mk.type])for(const sd of [1,-1]){
    const [fx,fz,fr]=mk.fus,hw=(ST.reduce((b,q)=>Math.abs(q[0]-fx)<Math.abs(b[0]-fx)?q:b)[1]);
    for(const [poly,col] of MK[mk.ftype||mk.type](fx,fz,fr))sideDecals.push({pts:poly.map(([x,z])=>[x,sd*(hw+.001),z]),n:[0,sd,0],col});
  }
  const belly=(poly,z,col)=>bellyDecals.push({pts:poly.map(([x,y])=>[x,y,z]),n:[0,0,-1],col});
  const oval=(x,rx,ry)=>ring(0,0,1).map(([cx,cy])=>[x+cx*rx,cy*ry]);
  for(const b of (s.belly||[]))belly(oval(b[0],b[1],b[2]),b[3],C[b[4]||'dark']);

  /* fins: side-view polygons [x, z], one per lateral position */
  const fins=(s.fin.ys||[0]).map(y=>{
    const dec=[];
    if(s.fin.flash)dec.push(...[[-.0,C.red],[-.018,C.white],[-.036,C.blue]].map(([o,col])=>{
      const x0=s.fin.flash[0]+o;return {pts:[[x0,s.fin.flash[1]],[x0-.018,s.fin.flash[1]],[x0-.018,s.fin.flash[2]],[x0,s.fin.flash[2]]].map(([x,z])=>[x,y,z]),col}}));
    const pp=s.fin.pts;let mx=0,mz=0;pp.forEach(q=>{mx+=q[0]/pp.length;mz+=q[1]/pp.length});
    return {pts:pp.map(([x,z])=>[x,y,z]),n:[0,1,0],mid:[mx,y,mz],dec};
  });

  /* canopies and glazing: top half (or full) ellipses along stations [x, half width, half height, centre z] */
  const canopy=[];
  for(const cn of (s.cano||[])){
    const CS=cn.s,M=cn.full?12:6,span=cn.full?6.2832:3.1416;
    const cp=(q,t)=>[q[0],q[1]*Math.cos(t)+(cn.y||0),q[3]+q[2]*Math.sin(t)];
    for(let i=0;i<CS.length-1;i++)for(let j=0;j<M;j++){
      const t0=j/M*span,t1=(j+1)/M*span,tm=(t0+t1)/2,a=CS[i],b=CS[i+1];
      canopy.push({pts:[cp(a,t0),cp(a,t1),cp(b,t1),cp(b,t0)],n:V.norm([-(b[2]-a[2])/((b[0]-a[0])||1e-3)*Math.sin(tm),Math.cos(tm),Math.sin(tm)]),col:cn.col?C[cn.col]:C.glass,frame:j===0||j===M-1});
    }
  }
  const c0=(s.cano&&s.cano[0])?s.cano[0].s:null;
  const glint=c0?{at:[(c0[1][0]+c0[2][0])/2,0,c0[2][3]+c0[2][2]*.9],a:[c0[2][0]+.025,.012,c0[2][3]+c0[2][2]*.92],b:[c0[1][0]-.01,.014,c0[1][3]+c0[1][2]*.95]}:null;
  const plan=[...ST.map(q=>[q[0],q[1],0]),...ST.slice().reverse().map(q=>[q[0],-q[1],0])];
  const profile=[...ST.map(q=>[q[0],0,q[3]+q[2]]),...ST.slice().reverse().map(q=>[q[0],0,q[3]-q[2]])];
  const span=Math.max(...s.wing.st.map(r=>r[0]))*2;
  return {C,wings,tails,body,pods,sideDecals,bellyDecals,fins,canopy,glint,plan,plans:[plan,...podPlans],profile,props:s.props||[],
    span,edge:s.edge||'rgba(20,30,25,.75)',key:s.id};
}

/* ----- the roster of models. Every figure is a fraction of the aircraft's length ----- */
const SKY='#8fb6cc',NM='#b9c1c4';   // light blue-grey undersides, natural-metal sheen
const MODEL_DEFS={
  hurricane:{id:'hurricane',
    fus:[[-.5,.004,.008,.03],[-.46,.012,.022,.028],[-.36,.03,.045,.022],[-.25,.045,.065,.015],[-.12,.056,.082,.01],[.0,.06,.088,.008],[.12,.06,.076,.005],[.26,.054,.062,0],[.38,.046,.05,0],[.46,.032,.034,0],[.5,.006,.006,0],[.51,.002,.002,0]],
    wing:{st:[[0,.11,-.19],[.15,.1,-.16],[.35,.09,-.11],[.52,.075,-.06],[.62,.055,-.03],[.64,.04,-.02]],z:-.04,k:.06},
    tail:{st:[[0,-.37,-.49],[.1,-.39,-.5],[.2,-.42,-.5],[.24,-.44,-.5]],z:.04,k:0},
    fin:{pts:[[-.33,.05],[-.37,.12],[-.43,.18],[-.48,.2],[-.505,.17],[-.5,.04]],flash:[-.4,.07,.14]},
    cano:[{s:[[-.12,.012,.01,.088],[-.05,.03,.04,.09],[.03,.036,.05,.09],[.1,.03,.04,.09],[.13,.01,.005,.09]]}],
    props:[{x:.5,y:0,z:0,R:.16,b:3}],wells:[.28],rad:[-.12,.08,.1,.1],
    paint:{top:'#4d5a33',camo:'#6b573a',under:'#a9cb9d',nose:'#4d5a33',tip:'#c8202a',noseX:9,tipX:.44},
    marks:{type:'raf',wing:[-.02,.38,.065],fus:[-.19,.05,.036],ftype:'rafc'},belly:[[.08,.07,.026,-.075,'bay']],edge:'rgba(25,38,18,.75)'},
  p51:{id:'p51',
    fus:[[-.5,.004,.008,.03],[-.46,.012,.02,.028],[-.36,.028,.04,.02],[-.26,.044,.058,.012],[-.14,.055,.068,.006],[-.04,.06,.072,.003],[.06,.058,.066,0],[.18,.05,.06,0],[.32,.046,.054,0],[.43,.04,.046,0],[.48,.026,.03,0],[.51,.004,.004,0]],
    wing:{st:[[0,.06,-.21],[.2,.052,-.17],[.4,.045,-.12],[.54,.035,-.09],[.574,.025,-.08]],z:-.035,k:.07},
    tail:{st:[[0,-.4,-.47],[.1,-.42,-.49],[.19,-.45,-.5],[.22,-.46,-.5]],z:.025,k:0},
    fin:{pts:[[-.29,.04],[-.36,.1],[-.44,.17],[-.48,.19],[-.505,.16],[-.5,.04]]},
    cano:[{s:[[-.15,.01,.01,.07],[-.1,.03,.048,.074],[-.02,.04,.062,.074],[.07,.034,.05,.074],[.13,.01,.01,.07]]}],
    props:[{x:.5,y:0,z:0,R:.19,b:4}],wells:[.26],rad:[-.17,.08,.1,.11],
    paint:{top:'#aeb5b8',camo:'#aeb5b8',under:'#c9d0d2',nose:'#aeb5b8',tip:'#9aa0a3',noseX:.4,tipX:9},noBodyCamo:true,noWingCamo:true,
    marks:{type:'usa',wing:[-.02,.38,.058],fus:[-.17,.04,.032]},belly:[[-.02,.1,.03,-.07,'bay']],edge:'rgba(35,40,48,.7)'},
  p47:{id:'p47',
    fus:[[-.5,.004,.01,.05],[-.46,.014,.028,.045],[-.38,.03,.05,.035],[-.28,.052,.07,.02],[-.16,.074,.084,.006],[-.04,.088,.09,0],[.1,.094,.094,0],[.24,.098,.098,0],[.36,.098,.098,0],[.44,.092,.092,0],[.48,.07,.07,0],[.505,.02,.02,0],[.515,.002,.002,0]],
    wing:{st:[[0,.1,-.16],[.2,.085,-.12],[.4,.06,-.08],[.55,.035,-.05],[.62,.02,-.035]],z:-.02,k:.05},
    tail:{st:[[0,-.4,-.49],[.1,-.41,-.5],[.22,-.43,-.5],[.25,-.44,-.5]],z:.03,k:0},
    fin:{pts:[[-.3,.06],[-.37,.14],[-.44,.2],[-.49,.21],[-.515,.17],[-.51,.04]]},
    cano:[{s:[[-.18,.012,.012,.1],[-.12,.034,.05,.104],[-.04,.044,.06,.104],[.04,.034,.04,.104],[.07,.01,.005,.1]]}],
    props:[{x:.505,y:0,z:0,R:.19,b:4}],wells:[.3],
    paint:{top:'#5b6240',camo:'#6e6a4a',under:'#a5aaa3',nose:'#5b6240',tip:'#5b6240',noseX:9,tipX:9},noBodyCamo:true,
    marks:{type:'usa',wing:[.0,.4,.058],fus:[-.2,.06,.04]},edge:'rgba(25,30,20,.75)'},
  f4f:{id:'f4f',
    fus:[[-.5,.004,.01,.04],[-.45,.014,.03,.036],[-.36,.036,.06,.028],[-.25,.06,.082,.016],[-.12,.08,.096,.006],[.0,.09,.1,0],[.12,.09,.098,0],[.26,.088,.092,0],[.38,.084,.088,0],[.46,.076,.078,0],[.495,.05,.05,0],[.51,.004,.004,0]],
    wing:{st:[[0,.115,-.125],[.3,.11,-.12],[.55,.1,-.1],[.64,.085,-.07],[.665,.05,-.04]],z:.0,k:.02},
    tail:{st:[[0,-.37,-.5],[.14,-.39,-.5],[.25,-.42,-.5],[.28,-.44,-.5]],z:.05,k:0},
    fin:{pts:[[-.3,.08],[-.36,.16],[-.43,.22],[-.48,.23],[-.51,.18],[-.5,.05]]},
    cano:[{s:[[-.15,.012,.01,.1],[-.08,.034,.045,.104],[0,.042,.056,.104],[.07,.034,.04,.104],[.1,.01,.005,.1]]}],
    props:[{x:.5,y:0,z:0,R:.19,b:3}],wells:[.24],
    paint:{top:'#5d7288',camo:'#5d7288',under:'#c9cfd0',nose:'#5d7288',tip:'#5d7288'},noBodyCamo:true,noWingCamo:true,
    marks:{type:'usa',wing:[.0,.43,.056],fus:[-.17,.06,.04]},edge:'rgba(20,32,45,.75)'},
  fw190:{id:'fw190',
    fus:[[-.5,.004,.008,.03],[-.46,.012,.022,.026],[-.36,.03,.045,.02],[-.24,.048,.066,.01],[-.1,.062,.076,.004],[.04,.07,.082,0],[.16,.074,.08,0],[.28,.08,.082,0],[.4,.084,.084,0],[.46,.082,.082,0],[.49,.068,.068,0],[.505,.02,.02,0],[.515,.002,.002,0]],
    wing:{st:[[0,.09,-.15],[.2,.075,-.12],[.4,.05,-.08],[.5,.035,-.06],[.56,.02,-.05],[.58,.0,-.045]],z:-.045,k:.04},
    tail:{st:[[0,-.37,-.47],[.1,-.395,-.485],[.2,-.42,-.5],[.23,-.43,-.5]],z:.03,k:0},
    fin:{pts:[[-.32,.04],[-.38,.12],[-.44,.19],[-.485,.2],[-.505,.16],[-.5,.04]]},
    cano:[{s:[[-.14,.014,.01,.08],[-.07,.034,.05,.082],[.02,.044,.06,.082],[.1,.032,.04,.082],[.13,.01,.004,.08]]}],
    props:[{x:.505,y:0,z:0,R:.19,b:3}],wells:[.28],
    paint:{top:'#5c6a58',camo:'#4b5648',under:'#a7bcc7',nose:'#5c6a58',tip:'#d8c22a',noseX:9,tipX:.47},
    marks:{type:'cross',wing:[-.02,.37,.052],fus:[-.18,.016,.042]},edge:'rgba(18,30,25,.75)'},
  zero:{id:'zero',
    fus:[[-.5,.004,.008,.03],[-.46,.01,.02,.026],[-.36,.026,.044,.02],[-.24,.044,.062,.01],[-.1,.058,.074,.004],[.04,.064,.078,0],[.16,.066,.074,0],[.28,.066,.07,0],[.38,.068,.07,0],[.44,.068,.068,0],[.48,.056,.056,0],[.505,.018,.018,0],[.515,.002,.002,0]],
    wing:{st:[[0,.09,-.15],[.2,.08,-.12],[.45,.06,-.08],[.58,.045,-.05],[.65,.03,-.04],[.66,.0,-.03]],z:-.03,k:.05},
    tail:{st:[[0,-.38,-.47],[.1,-.4,-.48],[.2,-.43,-.5],[.23,-.45,-.5]],z:.03,k:0},
    fin:{pts:[[-.3,.04],[-.37,.11],[-.43,.18],[-.47,.2],[-.505,.16],[-.5,.04]]},
    cano:[{s:[[-.13,.014,.01,.08],[-.06,.032,.044,.084],[.03,.04,.056,.084],[.1,.03,.04,.084],[.13,.01,.004,.08]]}],
    props:[{x:.505,y:0,z:0,R:.19,b:3}],wells:[.3],
    paint:{top:'#9ba58a',camo:'#9ba58a',under:'#b9bfa8',nose:'#262a2c',tip:'#262a2c',noseX:.43,tipX:.43},noBodyCamo:true,noWingCamo:true,
    marks:{type:'sun',wing:[-.01,.4,.062],fus:[-.19,.044,.036]},edge:'rgba(40,45,30,.7)'},
  me262:{id:'me262',
    fus:[[-.5,.004,.008,.02],[-.46,.012,.02,.018],[-.36,.03,.04,.01],[-.22,.05,.055,.0],[-.06,.062,.062,-.004],[.1,.066,.064,-.004],[.24,.06,.06,-.004],[.36,.05,.05,-.006],[.44,.034,.036,-.008],[.49,.014,.016,-.01],[.51,.002,.002,-.01]],
    wing:{st:[[0,.1,-.18],[.2,.06,-.17],[.4,.0,-.15],[.55,-.05,-.14],[.6,-.07,-.135]],z:-.045,k:.02},
    tail:{st:[[0,-.36,-.46],[.12,-.4,-.475],[.2,-.43,-.48],[.22,-.44,-.485]],z:.01,k:0},
    fin:{pts:[[-.3,.03],[-.38,.1],[-.44,.16],[-.48,.17],[-.505,.14],[-.5,.02]]},
    cano:[{s:[[.02,.01,.008,.058],[.1,.03,.04,.058],[.2,.03,.036,.058],[.27,.01,.004,.056]]}],
    nac:[{y:.2,z:-.065,s:[[.18,.012],[.2,.04],[.1,.052],[-.05,.054],[-.2,.04],[-.24,.012]].sort((a,b)=>a[0]-b[0]),col:'top'}],
    props:[{x:.2,y:.2,z:-.065,R:.04,b:0,jet:1},{x:.2,y:-.2,z:-.065,R:.04,b:0,jet:1}],wells:[],
    paint:{top:'#6a7068',camo:'#4d5648',under:'#a9b9c3',nose:'#6a7068',tip:'#6a7068'},
    marks:{type:'cross',wing:[-.02,.36,.048],fus:[-.12,.0,.04]},edge:'rgba(20,28,25,.75)'},
  bf110:{id:'bf110',
    fus:[[-.5,.004,.01,.03],[-.45,.014,.03,.028],[-.34,.03,.05,.02],[-.2,.046,.062,.008],[-.04,.06,.074,.002],[.1,.062,.072,0],[.24,.056,.064,0],[.36,.044,.05,0],[.45,.026,.03,-.004],[.5,.004,.006,-.006]],
    wing:{st:[[0,.1,-.16],[.2,.08,-.14],[.45,.04,-.1],[.62,.0,-.06],[.67,-.02,-.05]],z:-.03,k:.03},
    tail:{st:[[0,-.4,-.48],[.1,-.42,-.49],[.2,-.45,-.5],[.24,-.46,-.5]],z:.03,k:0},
    fin:{pts:[[-.4,.03],[-.43,.1],[-.46,.15],[-.495,.15],[-.505,.1],[-.5,.03]],ys:[.2,-.2]},
    cano:[{s:[[-.12,.012,.01,.075],[-.04,.036,.05,.078],[.06,.042,.058,.078],[.15,.032,.04,.074],[.2,.01,.004,.07]]}],
    nac:[{y:.17,z:-.035,s:[[-.3,.012],[-.2,.03],[-.05,.044],[.1,.046],[.2,.04],[.26,.026],[.28,.008]],col:'top'}],
    props:[{x:.28,y:.17,z:-.035,R:.15,b:3},{x:.28,y:-.17,z:-.035,R:.15,b:3}],wells:[],
    paint:{top:'#5a6657',camo:'#454f43',under:'#a2b9c4',nose:'#5a6657',tip:'#e8c21a',noseX:9,tipX:9},
    marks:{type:'cross',wing:[-.02,.45,.05],fus:[-.2,.03,.044]},edge:'rgba(18,30,25,.75)'},
  b17:{id:'b17',
    fus:[[-.5,.004,.01,.05],[-.46,.014,.03,.045],[-.38,.03,.05,.035],[-.26,.05,.07,.016],[-.1,.066,.082,.004],[.06,.074,.088,0],[.2,.074,.086,0],[.3,.066,.076,0],[.38,.05,.06,-.004],[.44,.034,.044,-.01],[.48,.018,.024,-.014],[.5,.004,.006,-.014]],
    wing:{st:[[0,.13,-.125],[.15,.11,-.115],[.35,.08,-.095],[.55,.04,-.07],[.69,.01,-.05],[.7,0,-.04]],z:-.05,k:.02},
    tail:{st:[[0,-.37,-.47],[.12,-.4,-.49],[.26,-.44,-.5],[.3,-.46,-.5]],z:.05,k:0},
    fin:{pts:[[-.3,.07],[-.36,.2],[-.43,.3],[-.49,.34],[-.51,.28],[-.5,.06]]},
    cano:[{s:[[.36,.02,.026,.04],[.4,.04,.05,.036],[.46,.03,.034,.024],[.495,.008,.01,.01]],full:1},{s:[[.1,.014,.014,.088],[.14,.03,.05,.09],[.2,.03,.05,.09],[.24,.012,.01,.088]]},{s:[[-.51,.014,.02,.078],[-.47,.026,.03,.075],[-.43,.016,.014,.07]],full:1},{s:[[.2,.012,.012,.065],[.245,.03,.036,.066],[.29,.03,.036,.066],[.33,.012,.01,.064]]}],
    nac:[{y:.26,z:-.03,s:[[-.14,.014],[-.06,.032],[.06,.044],[.2,.044],[.28,.036],[.31,.01]],col:'top'},{y:.46,z:-.03,s:[[-.1,.014],[-.02,.03],[.1,.042],[.22,.042],[.3,.034],[.33,.01]],col:'top'}],
    props:[{x:.31,y:.26,z:-.03,R:.17,b:3},{x:.31,y:-.26,z:-.03,R:.17,b:3},{x:.33,y:.46,z:-.03,R:.17,b:3},{x:.33,y:-.46,z:-.03,R:.17,b:3}],wells:[],
    paint:{top:'#6c7155',camo:'#5b6048',under:'#b6bcbd',nose:'#6c7155',tip:'#6c7155',noseX:9,tipX:9},noWingCamo:true,
    marks:{type:'usa',wing:[-.01,.52,.05],fus:[-.2,.07,.04]},belly:[[.02,.05,.04,-.088,'dark']],edge:'rgba(25,30,20,.75)'},
  lanc:{id:'lanc',
    fus:[[-.5,.004,.01,.05],[-.47,.012,.024,.046],[-.4,.026,.04,.04],[-.28,.044,.06,.025],[-.12,.06,.074,.01],[.04,.068,.082,.004],[.2,.07,.082,.004],[.32,.062,.072,0],[.42,.046,.054,-.004],[.48,.022,.03,-.008],[.5,.006,.01,-.008]],
    wing:{st:[[0,.1,-.16],[.2,.09,-.14],[.4,.075,-.1],[.6,.05,-.06],[.7,.03,-.04],[.735,.015,-.035]],z:.0,k:.015},
    tail:{st:[[0,-.4,-.49],[.14,-.42,-.495],[.24,-.45,-.5],[.27,-.47,-.5]],z:.03,k:0},
    fin:{pts:[[-.38,.03],[-.4,.12],[-.43,.2],[-.47,.22],[-.495,.17],[-.49,.03]],ys:[.27,-.27]},
    cano:[{s:[[.3,.012,.01,.075],[.34,.034,.05,.078],[.4,.034,.04,.07],[.44,.012,.01,.06]]},{s:[[.48,.012,.016,.0],[.46,.02,.026,.002],[.4,.03,.036,.0]],full:1},{s:[[-.28,.014,.014,.1],[-.24,.026,.03,.1],[-.2,.014,.012,.098]]},{s:[[-.505,.01,.016,.036],[-.47,.022,.026,.034],[-.44,.012,.012,.03]],full:1}],
    nac:[{y:.26,z:-.015,s:[[-.1,.012],[-.04,.028],[.06,.038],[.2,.04],[.3,.032],[.34,.008]],col:'top'},{y:.48,z:-.015,s:[[-.08,.012],[-.02,.028],[.08,.038],[.2,.04],[.3,.03],[.33,.008]],col:'top'}],
    props:[{x:.34,y:.26,z:-.015,R:.14,b:3},{x:.34,y:-.26,z:-.015,R:.14,b:3},{x:.33,y:.48,z:-.015,R:.14,b:3},{x:.33,y:-.48,z:-.015,R:.14,b:3}],wells:[],
    paint:{top:'#4b5a35',camo:'#6a573a',under:'#2d3033',nose:'#4b5a35',tip:'#4b5a35',noseX:9,tipX:9},noBodyCamo:false,
    marks:{type:'raf',wing:[-.01,.6,.06],fus:[-.15,.04,.045],ftype:'rafc'},belly:[[.0,.06,.04,-.082,'dark']],edge:'rgba(18,24,14,.8)'},
  he111:{id:'he111',
    fus:[[-.5,.004,.01,.03],[-.46,.014,.028,.026],[-.36,.03,.05,.018],[-.22,.05,.07,.006],[-.06,.064,.086,0],[.1,.07,.09,0],[.24,.07,.088,0],[.36,.062,.076,0],[.44,.046,.056,0],[.49,.022,.03,-.004],[.51,.004,.006,-.004]],
    wing:{st:[[0,.12,-.14],[.3,.1,-.12],[.55,.07,-.08],[.65,.04,-.04],[.69,.01,-.02]],z:-.04,k:.02},
    tail:{st:[[0,-.4,-.49],[.1,-.42,-.5],[.2,-.46,-.5],[.22,-.47,-.5]],z:.03,k:0},
    fin:{pts:[[-.36,.04],[-.4,.12],[-.44,.19],[-.48,.2],[-.505,.15],[-.5,.04]]},
    cano:[{s:[[.3,.03,.03,.04],[.4,.058,.074,.03],[.46,.04,.056,.02],[.5,.012,.02,.01]],full:1},{s:[[.2,.012,.012,.075],[.26,.034,.045,.076],[.32,.03,.04,.07],[.35,.012,.01,.06]]}],
    nac:[{y:.22,z:-.025,s:[[-.14,.012],[-.04,.04],[.1,.05],[.26,.048],[.34,.04],[.38,.014]],col:'top'}],
    props:[{x:.38,y:.22,z:-.025,R:.15,b:3},{x:.38,y:-.22,z:-.025,R:.15,b:3}],wells:[],
    paint:{top:'#505b48',camo:'#3d4639',under:'#9fb7c4',nose:'#505b48',tip:'#e8c21a',noseX:9,tipX:9},
    marks:{type:'cross',wing:[.0,.5,.052],fus:[-.18,.026,.046]},belly:[[.1,.06,.03,-.088,'dark']],edge:'rgba(20,30,22,.75)'},
  do17:{id:'do17',
    fus:[[-.5,.004,.008,.03],[-.46,.01,.02,.026],[-.36,.02,.034,.02],[-.2,.032,.05,.012],[-.04,.04,.06,.006],[.1,.044,.066,.004],[.24,.044,.07,.006],[.34,.04,.066,.01],[.42,.034,.056,.012],[.48,.018,.036,.01],[.51,.004,.008,.008]],
    wing:{st:[[0,.1,-.1],[.3,.09,-.09],[.45,.07,-.07],[.57,.05,-.04],[.575,.03,-.02]],z:.015,k:.0},
    tail:{st:[[0,-.4,-.48],[.1,-.42,-.49],[.2,-.45,-.5],[.22,-.46,-.5]],z:.04,k:0},
    fin:{pts:[[-.4,.05],[-.42,.12],[-.45,.18],[-.48,.19],[-.5,.14],[-.5,.05]],ys:[.2,-.2,0]},
    cano:[{s:[[.14,.012,.02,.078],[.26,.026,.046,.082],[.4,.032,.056,.078],[.47,.016,.04,.06],[.505,.004,.01,.04]],full:1}],
    nac:[{y:.17,z:-.02,s:[[-.12,.012],[-.04,.034],[.1,.044],[.22,.044],[.3,.036],[.34,.012]],col:'top'}],
    props:[{x:.34,y:.17,z:-.02,R:.13,b:3},{x:.34,y:-.17,z:-.02,R:.13,b:3}],wells:[],
    paint:{top:'#4e5a46',camo:'#3a4338',under:'#9fb7c4',nose:'#4e5a46',tip:'#e8c21a',noseX:9,tipX:9},
    marks:{type:'cross',wing:[.0,.4,.05],fus:[-.19,.026,.04]},edge:'rgba(20,30,22,.75)'},
  ju88:{id:'ju88',
    fus:[[-.5,.004,.008,.03],[-.46,.012,.024,.026],[-.36,.026,.042,.018],[-.2,.04,.06,.008],[-.04,.054,.074,.002],[.1,.058,.078,0],[.24,.056,.076,0],[.36,.05,.07,0],[.44,.038,.056,-.002],[.49,.02,.03,-.004],[.51,.004,.008,-.004]],
    wing:{st:[[0,.11,-.11],[.3,.09,-.09],[.55,.06,-.06],[.69,.03,-.03]],z:-.035,k:.03},
    tail:{st:[[0,-.4,-.48],[.1,-.42,-.49],[.2,-.45,-.5],[.22,-.46,-.5]],z:.03,k:0},
    fin:{pts:[[-.36,.04],[-.4,.12],[-.45,.19],[-.49,.2],[-.505,.15],[-.5,.04]]},
    cano:[{s:[[.18,.012,.012,.07],[.26,.036,.05,.074],[.36,.044,.06,.072],[.44,.03,.044,.05],[.5,.008,.012,.03]],full:1}],
    nac:[{y:.2,z:-.025,s:[[-.14,.012],[-.04,.036],[.1,.046],[.22,.046],[.3,.038],[.34,.012]],col:'top'}],
    props:[{x:.34,y:.2,z:-.025,R:.14,b:3},{x:.34,y:-.2,z:-.025,R:.14,b:3}],wells:[],
    paint:{top:'#4f5a49',camo:'#3b4438',under:'#9fb7c4',nose:'#4f5a49',tip:'#e8c21a',noseX:9,tipX:9},
    marks:{type:'cross',wing:[.0,.46,.05],fus:[-.2,.02,.044]},belly:[[.15,.06,.03,-.076,'dark']],edge:'rgba(20,30,22,.75)'},
  ju87:{id:'ju87',
    fus:[[-.5,.004,.01,.04],[-.46,.012,.028,.036],[-.36,.03,.05,.026],[-.2,.048,.07,.01],[-.04,.058,.084,.004],[.08,.06,.09,.002],[.2,.058,.08,.0],[.32,.054,.07,-.002],[.42,.048,.06,-.004],[.47,.036,.046,-.004],[.5,.01,.012,-.004],[.51,.002,.002,-.004]],
    wing:{st:[[0,.13,-.12,-.02],[.15,.11,-.11,-.03],[.3,.09,-.09,-.01],[.5,.06,-.06,.05],[.62,.04,-.04,.07]],z:-.03,k:.0},
    tail:{st:[[0,-.4,-.48],[.1,-.42,-.49],[.2,-.45,-.5],[.22,-.46,-.5]],z:.06,k:0},
    fin:{pts:[[-.4,.08],[-.42,.16],[-.45,.22],[-.48,.23],[-.505,.19],[-.5,.07]],ys:[0]},
    cano:[{s:[[-.12,.012,.02,.1],[-.04,.036,.056,.104],[.06,.044,.07,.104],[.14,.034,.05,.1],[.2,.014,.012,.09]]}],
    props:[{x:.5,y:0,z:0,R:.19,b:3}],wells:[.2,.45],
    paint:{top:'#4e5a45',camo:'#3a4437',under:'#9fb7c4',nose:'#4e5a45',tip:'#e8c21a',noseX:9,tipX:.46},
    marks:{type:'cross',wing:[.0,.4,.05],fus:[-.2,.03,.044]},edge:'rgba(20,30,22,.75)'},
  sbd:{id:'sbd',
    fus:[[-.5,.004,.01,.04],[-.46,.012,.026,.036],[-.36,.03,.05,.026],[-.22,.05,.07,.012],[-.06,.062,.082,.004],[.08,.064,.086,0],[.22,.064,.08,0],[.34,.068,.078,0],[.43,.07,.074,0],[.47,.06,.062,0],[.5,.02,.02,0],[.51,.002,.002,0]],
    wing:{st:[[0,.12,-.14],[.3,.1,-.12],[.5,.08,-.08],[.62,.05,-.05],[.63,.0,-.03]],z:-.025,k:.03},
    tail:{st:[[0,-.4,-.49],[.12,-.42,-.5],[.22,-.45,-.5],[.25,-.46,-.5]],z:.05,k:0},
    fin:{pts:[[-.36,.06],[-.4,.14],[-.44,.2],[-.485,.21],[-.505,.16],[-.5,.05]]},
    cano:[{s:[[-.1,.012,.012,.095],[-.02,.034,.05,.1],[.06,.04,.058,.1],[.14,.032,.04,.098],[.18,.01,.005,.09]]},{s:[[-.18,.012,.012,.094],[-.14,.03,.04,.098],[-.08,.03,.04,.096],[-.05,.01,.005,.09]]}],
    props:[{x:.5,y:0,z:0,R:.19,b:3}],wells:[.3],
    paint:{top:'#5d7288',camo:'#5d7288',under:'#c9cfd0',nose:'#5d7288',tip:'#5d7288'},noBodyCamo:true,noWingCamo:true,
    marks:{type:'usa',wing:[.0,.42,.055],fus:[-.18,.06,.04]},edge:'rgba(20,32,45,.75)'},
  mosq:{id:'mosq',
    fus:[[-.5,.004,.01,.03],[-.46,.012,.026,.026],[-.36,.026,.044,.018],[-.2,.04,.06,.008],[-.04,.048,.068,.002],[.1,.05,.07,0],[.24,.048,.066,0],[.36,.04,.056,-.004],[.44,.03,.044,-.008],[.49,.016,.026,-.01],[.51,.004,.006,-.01]],
    wing:{st:[[0,.11,-.14],[.25,.1,-.11],[.45,.07,-.07],[.62,.04,-.04],[.665,.01,-.03]],z:-.03,k:.03},
    tail:{st:[[0,-.4,-.48],[.1,-.42,-.49],[.2,-.45,-.5],[.24,-.46,-.5]],z:.03,k:0},
    fin:{pts:[[-.4,.03],[-.42,.1],[-.45,.16],[-.485,.17],[-.505,.13],[-.5,.03]]},
    cano:[{s:[[.3,.012,.012,.06],[.36,.028,.04,.062],[.43,.028,.038,.05],[.48,.012,.02,.03]],full:1}],
    nac:[{y:.19,z:-.03,s:[[-.2,.012],[-.1,.03],[0,.04],[.14,.042],[.24,.036],[.3,.012]],col:'top'}],
    props:[{x:.3,y:.19,z:-.03,R:.15,b:3},{x:.3,y:-.19,z:-.03,R:.15,b:3}],wells:[],
    paint:{top:'#5a6a3a',camo:'#7a6845',under:'#a9cb9d',nose:'#5a6a3a',tip:'#5a6a3a',noseX:9,tipX:9},
    marks:{type:'raf',wing:[-.01,.44,.058],fus:[-.15,.04,.034],ftype:'rafc'},edge:'rgba(25,38,18,.75)'},
  b25:{id:'b25',
    fus:[[-.5,.004,.01,.04],[-.46,.014,.028,.036],[-.36,.028,.046,.026],[-.2,.04,.06,.012],[-.04,.048,.07,.006],[.1,.05,.074,.004],[.24,.05,.074,.004],[.36,.046,.066,.002],[.44,.036,.052,0],[.49,.018,.03,-.004],[.51,.004,.008,-.004]],
    wing:{st:[[0,.12,-.1],[.2,.1,-.1],[.4,.07,-.08],[.5,.05,-.06],[.62,.02,-.04],[.64,.0,-.03]],z:.02,k:.02},
    tail:{st:[[0,-.4,-.47],[.1,-.42,-.485],[.2,-.45,-.5],[.24,-.46,-.5]],z:.04,k:0},
    fin:{pts:[[-.4,.04],[-.42,.12],[-.45,.2],[-.48,.22],[-.505,.18],[-.5,.04]],ys:[.2,-.2]},
    cano:[{s:[[.4,.014,.02,.04],[.44,.032,.044,.034],[.49,.022,.03,.024],[.51,.006,.01,.016]],full:1},{s:[[.06,.014,.014,.098],[.1,.032,.044,.1],[.15,.032,.044,.1],[.19,.012,.01,.096]]},{s:[[-.47,.012,.014,.036],[-.45,.02,.022,.034],[-.42,.01,.01,.03]],full:1}],
    nac:[{y:.17,z:-.01,s:[[-.16,.012],[-.08,.034],[.06,.046],[.2,.046],[.3,.038],[.34,.012]],col:'top'}],
    props:[{x:.34,y:.17,z:-.01,R:.14,b:3},{x:.34,y:-.17,z:-.01,R:.14,b:3}],wells:[],
    paint:{top:'#5b6240',camo:'#6e6a4a',under:'#a5aaa3',nose:'#5b6240',tip:'#5b6240',noseX:9,tipX:9},noWingCamo:true,
    marks:{type:'usa',wing:[.0,.47,.05],fus:[-.25,.04,.036]},belly:[[.1,.06,.03,-.074,'dark']],edge:'rgba(25,30,20,.75)'},
  p40b:{id:'p40b',
    fus:[[-.5,.004,.01,.03],[-.46,.012,.026,.026],[-.36,.03,.05,.018],[-.22,.05,.07,.008],[-.08,.064,.086,.002],[.06,.068,.09,0],[.2,.064,.084,0],[.34,.058,.074,0],[.44,.05,.064,0],[.495,.034,.044,0],[.515,.002,.002,0]],
    wing:{st:[[0,.1,-.13],[.22,.09,-.11],[.45,.065,-.08],[.58,.04,-.055],[.64,.0,-.04]],z:-.03,k:.02},
    tail:{st:[[0,-.37,-.5],[.12,-.4,-.5],[.22,-.43,-.5],[.25,-.44,-.5]],z:.04,k:0},
    fin:{pts:[[-.3,.07],[-.36,.14],[-.43,.2],[-.48,.21],[-.505,.17],[-.5,.05]]},
    cano:[{s:[[-.14,.014,.012,.09],[-.07,.032,.05,.094],[.01,.04,.06,.094],[.08,.03,.04,.092],[.11,.01,.004,.09]]}],
    props:[{x:.505,y:0,z:0,R:.18,b:3}],wells:[.26],
    paint:{top:'#5a6240',camo:'#5a6240',under:'#a8aeaa',nose:'#5a6240',tip:'#5a6240'},noBodyCamo:true,noWingCamo:true,
    marks:{type:'usa',wing:[.0,.42,.056],fus:[-.18,.06,.04]},edge:'rgba(22,30,18,.75)'},
  p40e:{id:'p40e',
    fus:[[-.5,.004,.01,.03],[-.46,.012,.026,.026],[-.36,.03,.05,.018],[-.22,.05,.07,.008],[-.08,.064,.086,.002],[.06,.068,.09,0],[.2,.064,.084,0],[.34,.058,.074,0],[.44,.05,.064,0],[.495,.034,.044,0],[.515,.002,.002,0]],
    wing:{st:[[0,.1,-.13],[.22,.09,-.11],[.45,.065,-.08],[.58,.04,-.055],[.64,.0,-.04]],z:-.03,k:.02},
    tail:{st:[[0,-.37,-.5],[.12,-.4,-.5],[.22,-.43,-.5],[.25,-.44,-.5]],z:.04,k:0},
    fin:{pts:[[-.3,.07],[-.36,.14],[-.43,.2],[-.48,.21],[-.505,.17],[-.5,.05]]},
    cano:[{s:[[-.14,.014,.012,.09],[-.07,.032,.05,.094],[.01,.04,.06,.094],[.08,.03,.04,.092],[.11,.01,.004,.09]]}],
    props:[{x:.505,y:0,z:0,R:.18,b:3}],wells:[.26],
    paint:{top:'#59603f',camo:'#59603f',under:'#a8aeaa',nose:'#59603f',tip:'#59603f'},noBodyCamo:true,noWingCamo:true,
    marks:{type:'usa',wing:[.0,.42,.056],fus:[-.18,.06,.04]},edge:'rgba(22,30,18,.75)'},
  kitty:{id:'kitty',
    fus:[[-.5,.004,.01,.03],[-.46,.012,.026,.026],[-.36,.03,.05,.018],[-.22,.05,.07,.008],[-.08,.064,.086,.002],[.06,.068,.09,0],[.2,.064,.084,0],[.34,.058,.074,0],[.44,.05,.064,0],[.495,.034,.044,0],[.515,.002,.002,0]],
    wing:{st:[[0,.1,-.13],[.22,.09,-.11],[.45,.065,-.08],[.58,.04,-.055],[.64,.0,-.04]],z:-.03,k:.02},
    tail:{st:[[0,-.37,-.5],[.12,-.4,-.5],[.22,-.43,-.5],[.25,-.44,-.5]],z:.04,k:0},
    fin:{pts:[[-.3,.07],[-.36,.14],[-.43,.2],[-.48,.21],[-.505,.17],[-.5,.05]]},
    cano:[{s:[[-.14,.014,.012,.09],[-.07,.032,.05,.094],[.01,.04,.06,.094],[.08,.03,.04,.092],[.11,.01,.004,.09]]}],
    props:[{x:.505,y:0,z:0,R:.18,b:3}],wells:[.26],
    paint:{top:'#5d6a3c',camo:'#5d6a3c',under:'#b9c1b6',nose:'#5d6a3c',tip:'#5d6a3c'},noBodyCamo:true,noWingCamo:true,
    marks:{type:'raf',wing:[-.01,.42,.056],fus:[-.17,.05,.036],ftype:'rafc'},edge:'rgba(25,35,18,.75)'},
  d3a:{id:'d3a',
    fus:[[-.5,.004,.01,.04],[-.46,.012,.026,.036],[-.36,.03,.05,.026],[-.22,.05,.07,.012],[-.06,.062,.082,.004],[.08,.064,.086,0],[.22,.064,.08,0],[.34,.066,.076,0],[.43,.064,.07,0],[.47,.054,.058,0],[.5,.02,.02,0],[.51,.002,.002,0]],
    wing:{st:[[0,.12,-.13],[.25,.11,-.115],[.45,.085,-.09],[.6,.05,-.05],[.64,.0,-.03]],z:-.025,k:.02},
    tail:{st:[[0,-.4,-.49],[.12,-.42,-.5],[.22,-.45,-.5],[.25,-.46,-.5]],z:.05,k:0},
    fin:{pts:[[-.36,.06],[-.4,.14],[-.44,.2],[-.485,.21],[-.505,.16],[-.5,.05]]},
    cano:[{s:[[-.1,.012,.012,.095],[-.02,.034,.05,.1],[.06,.04,.058,.1],[.14,.032,.04,.098],[.18,.01,.005,.09]]},{s:[[-.18,.012,.012,.094],[-.14,.03,.04,.098],[-.08,.03,.04,.096],[-.05,.01,.005,.09]]}],
    props:[{x:.5,y:0,z:0,R:.19,b:3}],wells:[.2,.45],
    paint:{top:'#5f7348',camo:'#4d6039',under:'#b7bfa6',nose:'#262a2c',tip:'#5f7348',noseX:.44,tipX:9},
    marks:{type:'sun',wing:[-.01,.4,.06],fus:[-.19,.05,.036]},edge:'rgba(28,38,22,.75)'},
  b5n:{id:'b5n',
    fus:[[-.5,.004,.01,.04],[-.46,.012,.028,.036],[-.36,.03,.05,.026],[-.22,.05,.07,.012],[-.06,.062,.086,.004],[.08,.064,.09,.002],[.22,.062,.082,0],[.34,.062,.074,0],[.43,.06,.068,0],[.47,.05,.056,0],[.5,.02,.02,0],[.51,.002,.002,0]],
    wing:{st:[[0,.12,-.14],[.25,.11,-.12],[.5,.085,-.09],[.62,.045,-.05],[.66,.0,-.03]],z:-.03,k:.01},
    tail:{st:[[0,-.4,-.49],[.12,-.42,-.5],[.22,-.45,-.5],[.25,-.46,-.5]],z:.05,k:0},
    fin:{pts:[[-.36,.06],[-.4,.14],[-.44,.2],[-.485,.21],[-.505,.16],[-.5,.05]]},
    cano:[{s:[[-.2,.012,.014,.1],[-.12,.03,.044,.104],[-.02,.036,.052,.104],[.08,.03,.04,.102],[.14,.012,.008,.095]]}],
    props:[{x:.5,y:0,z:0,R:.19,b:3}],wells:[.3],
    paint:{top:'#8a9a78',camo:'#7b8b69',under:'#c0c4b4',nose:'#262a2c',tip:'#8a9a78',noseX:.45,tipX:9},
    marks:{type:'sun',wing:[-.01,.42,.06],fus:[-.2,.05,.036]},edge:'rgba(35,45,28,.7)'},
  g4m:{id:'g4m',
    fus:[[-.5,.004,.01,.04],[-.46,.012,.028,.036],[-.36,.03,.05,.03],[-.2,.046,.064,.018],[-.04,.056,.074,.008],[.1,.058,.078,.006],[.24,.056,.076,.006],[.36,.05,.066,.004],[.44,.038,.052,0],[.49,.02,.03,-.004],[.51,.004,.008,-.004]],
    wing:{st:[[0,.13,-.09],[.25,.11,-.08],[.45,.08,-.06],[.6,.04,-.04],[.66,.0,-.03]],z:-.01,k:.02},
    tail:{st:[[0,-.4,-.47],[.1,-.42,-.485],[.2,-.45,-.5],[.24,-.46,-.5]],z:.04,k:0},
    fin:{pts:[[-.4,.04],[-.42,.12],[-.45,.2],[-.48,.22],[-.505,.18],[-.5,.04]],ys:[0]},
    cano:[{s:[[.4,.014,.02,.04],[.44,.032,.044,.034],[.49,.022,.03,.024],[.51,.006,.01,.016]],full:1},{s:[[.06,.014,.014,.098],[.1,.032,.044,.1],[.15,.032,.044,.1],[.19,.012,.01,.096]]},{s:[[-.47,.012,.014,.036],[-.45,.02,.022,.034],[-.42,.01,.01,.03]],full:1}],
    nac:[{y:.19,z:-.01,s:[[-.16,.012],[-.08,.034],[.06,.046],[.2,.046],[.3,.038],[.34,.012]],col:'top'}],
    props:[{x:.34,y:.19,z:-.01,R:.13,b:3},{x:.34,y:-.19,z:-.01,R:.13,b:3}],wells:[],
    paint:{top:'#5a7140',camo:'#4a5f34',under:'#b9c2ae',nose:'#5a7140',tip:'#5a7140',noseX:9,tipX:9},noWingCamo:true,
    marks:{type:'sun',wing:[.0,.46,.052],fus:[-.22,.04,.036]},edge:'rgba(25,35,20,.75)'}
};
const MODELS_NEW={};
for(const k in MODEL_DEFS)MODELS[k]=MODELS_NEW[k]=buildAircraft(MODEL_DEFS[k]);
MODELS.bf110n=buildAircraft(Object.assign({},MODEL_DEFS.bf110,{id:'bf110n',paint:{top:'#2a3036',camo:'#1f252a',under:'#20262b',nose:'#2a3036',tip:'#2a3036'},edge:'rgba(5,8,10,.8)'}));
// spans for the originals (the unit-length models are one length wide)
MODELS.raf.span=1;MODELS.lw.span=1;


/* Draw one aircraft.
   B     attitude {f,l,u} in world axes        S      length in world units
   proj  world offset from the aircraft's centre -> [screen x, screen y, nearness]
   view  world offset -> vector from that point toward the viewer
   o     {px: on-screen length, dead, flash, prop: propeller angle, wire: line colour} */
function renderPlane(g,team,B,S,proj,view,o){
  const M=MODELS[team]||MODELS.raf,{f,l,u}=B,px=o.px;
  const dir=n=>[f[0]*n[0]+l[0]*n[1]+u[0]*n[2],f[1]*n[0]+l[1]*n[1]+u[1]*n[2],f[2]*n[0]+l[2]*n[1]+u[2]*n[2]];
  const off=p=>V.mul(dir(p),S);
  const P=p=>proj(off(p));
  const trace=(pts,open)=>{g.beginPath();pts.forEach((p,i)=>{const q=P(p);i?g.lineTo(q[0],q[1]):g.moveTo(q[0],q[1])});if(!open)g.closePath()};
  if(o.wire){
    g.strokeStyle=o.wire;g.lineJoin='round';
    for(const part of [...M.wings,...M.tails,...M.fins,...M.plans.map(pts=>({pts})),{pts:M.profile}]){trace(part.pts);g.stroke()}
    return;
  }
  const facing=(n,mid)=>V.dot(n,V.norm(view(off(mid))));
  const col=(c,k)=>shade(o.dead?[48,48,44]:c,k);
  const poly=(pts,fill,seam)=>{trace(pts);g.fillStyle=fill;g.fill();if(seam){g.strokeStyle=fill;g.lineWidth=.7;g.stroke()}};
  const edge=()=>{g.strokeStyle=o.dead?'#111':M.edge;g.lineWidth=clamp(px*.012,.7,2);g.lineJoin='round';g.stroke()};
  const surface=(s,top)=>{
    let n=dir(s.n);if(!top)n=V.mul(n,-1);
    const k=light(n),base=top?M.C.top:M.C.under;
    poly(s.pts,col(base,k));
    const dec=top?s.top:s.bot;
    if(!o.dead&&dec.length&&px>11){g.save();trace(s.pts);g.clip();for(const d of dec)poly(d.pts,col(d.col,k));g.restore()}
    trace(s.pts,true);edge();        // outline left open along the root so no seam shows down the middle
  };
  const solid=faces=>{
    const list=[];
    for(const q of faces){
      const mid=V.mul(V.add(q.pts[0],q.pts[2]),.5);
      if(facing(dir(q.n),mid)>-.04)list.push([proj(off(mid))[2],q]);
    }
    list.sort((a,b)=>a[0]-b[0]);
    for(const [,q] of list){poly(q.pts,col(q.col,light(dir(q.n))),true);if(q.frame&&px>40){g.strokeStyle='rgba(20,30,35,.55)';g.lineWidth=px*.006;g.stroke()}}
  };
  const fuselage=()=>{
    solid(above?M.body.concat(M.pods):M.body);
    if(!o.dead&&px>18)for(const d of [...M.sideDecals,...M.bellyDecals]){
      const n=dir(d.n);if(facing(n,d.pts[0])>.2)poly(d.pts,col(d.col,light(n)));
    }
  };
  const fin=F=>()=>{
    let n=dir(F.n);if(facing(n,F.mid)<0)n=V.mul(n,-1);
    const k=light(n);poly(F.pts,col(M.C.top,k));
    if(!o.dead&&px>18)for(const d of F.dec)poly(d.pts,col(d.col,k));
    trace(F.pts,true);edge();
  };
  const glass=()=>{
    solid(M.canopy);
    if(!o.dead&&M.glint&&facing(u,M.glint.at)>.2){const a=P(M.glint.a),b=P(M.glint.b);g.strokeStyle='rgba(255,255,255,.75)';g.lineCap='round';g.lineWidth=Math.max(.8,px*.012);g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);g.stroke()}
  };
  const prop=()=>{
    if(o.dead)return;
    for(const E of M.props){
      const R=E.R,pt=(a,r)=>[E.x,E.y+Math.cos(a)*r,E.z+Math.sin(a)*r];
      trace(Array.from({length:20},(_,i)=>pt(i/20*6.2832,R)));
      if(E.jet){g.fillStyle='rgba(18,20,24,.9)';g.fill();g.strokeStyle='rgba(200,205,210,.5)';g.lineWidth=Math.max(.5,px*.006);g.stroke();continue}
      g.fillStyle='rgba(215,230,240,.13)';g.fill();
      g.strokeStyle='rgba(240,245,250,.28)';g.lineWidth=Math.max(.5,px*.005);g.stroke();
      const nb=E.b||3,ba=6.2832/nb,ph=(o.prop||0)*(E.y<0?-1:1);
      for(let b=0;b<nb;b++){const a=ph+b*ba;trace([pt(a,.015),pt(a-.11*(R/.15),R*.97),pt(a+.11*(R/.15),R*.97)]);g.fillStyle='rgba(20,24,28,.3)';g.fill()}
    }
  };
  // Draw order from the geometry: low wing, then fuselage, then fin and canopy on top, mirrored when seen from below.
  const above=facing(u,[0,0,0])>=0,ahead=facing(f,[.5,0,0])>=0;
  const flat=[...M.tails,...M.wings].map(s=>({s,top:facing(dir(s.n),s.mid)>=0,d:P(s.mid)[2]})).sort((a,b)=>a.d-b.d);
  const upper=[...M.fins.map(F=>[fin(F),P(F.mid)[2]]),[glass,P(M.glint?M.glint.at:[.02,0,.1])[2]]].sort((a,b)=>a[1]-b[1]);
  if(!ahead)prop();
  for(const w of flat)if(w.top)surface(w.s,true);
  if(!above)upper.forEach(x=>x[0]());
  fuselage();
  if(above)upper.forEach(x=>x[0]());
  for(const w of flat)if(!w.top)surface(w.s,false);
  if(!above&&M.pods.length)solid(M.pods);
  if(ahead)prop();
  if(o.flash){
    g.globalCompositeOperation='lighter';g.fillStyle='rgba(255,210,120,.9)';
    for(const m of MUZZLES){const q=P(m);g.beginPath();g.arc(q[0],q[1],Math.max(1,px*.04),0,6.283);g.fill()}
    g.globalCompositeOperation='source-over';
  }
}
// flat outline of the aircraft projected straight down, as one even-toned shadow
function shadowPlane(g,team,B,S,ground,alpha){
  const M=MODELS[team]||MODELS.raf,{f,l,u}=B;
  g.beginPath();
  for(const part of [...M.wings,...M.tails,...M.plans.map(pts=>({pts}))]){
    const q=part.pts.map(p=>ground([(f[0]*p[0]+l[0]*p[1]+u[0]*p[2])*S,(f[1]*p[0]+l[1]*p[1]+u[1]*p[2])*S,(f[2]*p[0]+l[2]*p[1]+u[2]*p[2])*S]));
    if(q.some(v=>!v))continue;
    let area=0;q.forEach((a,i)=>{const b=q[(i+1)%q.length];area+=a[0]*b[1]-b[0]*a[1]});
    if(area<0)q.reverse();            // same winding everywhere so overlaps don't cancel
    q.forEach((a,i)=>i?g.lineTo(a[0],a[1]):g.moveTo(a[0],a[1]));g.closePath();
  }
  g.fillStyle=`rgba(0,0,0,${alpha})`;g.fill();
}


/* ---------- three.js version of a model (1.22.0, used by the Dogfight in the 3D view) ----------
   toThree(THREE, key) -> Group in body axes (x forward, y left, z up, length 1). One merged, vertex-coloured, double-sided mesh per model
   (shading is baked in, so it does not depend on the scene's lights), shared between all planes of a type; props are small groups to spin. */
/* ---------- 3D helpers shared by the Dogfight and the Raids ----------
   altV(z) / visGam: aircraft heights are squeezed for the 3D camera (it looks across the ground, so a plane at 3 km would sit above the screen). The squeeze is tanh (scale 1200 m since 1.25.1; it was 300 m and made falls and dives above ~600 m look almost flat): nearly 1:1 near the ground
   (a dive or a crash looks like one) and flat up high; visGam is the climb/dive angle the squeezed path really has, so the nose never points steeper than the aircraft moves. */
const ALT_HS=1200,altV=z=>{z=Math.max(0,z);return ALT_HS*Math.tanh(z/ALT_HS)+.03*z};
const altD=z=>{const c=Math.cosh(Math.max(0,z)/ALT_HS);return 1/(c*c)+.03};
const visGam=(gam,z)=>Math.atan2(Math.sin(gam)*altD(z),Math.cos(gam));
/* softLayer(THREE, blending): round soft particles (colour, opacity and size per particle; the size shrinks with distance). layer.begin(uK) ... layer.add(world {x,y,z}, r,g,b, alpha, diameterInSceneUnits) ... layer.end().
   uK = viewHeightPx*devicePixelRatio/(2*tan(fov/2)). */
function softLayer(T,blending,cap){
  cap=cap||1600;
  const VS='#include <common>\n#include <logdepthbuf_pars_vertex>\nattribute vec3 pc; attribute vec2 pa; uniform float uK; varying vec3 vc; varying float va; void main(){ vc=pc; va=pa.x; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=clamp(pa.y*uK/max(1.0,-mv.z),2.0,170.0);\n#include <logdepthbuf_vertex>\n}';
  const FS='#include <common>\n#include <logdepthbuf_pars_fragment>\nvarying vec3 vc; varying float va; void main(){ float d=length(gl_PointCoord-vec2(.5))*2.0; float s=1.0-smoothstep(0.0,1.0,d); gl_FragColor=vec4(vc,va*s*s);\n#include <logdepthbuf_fragment>\n}';   // 1.25.3: the 3D view uses a logarithmic depth buffer; without these chunks every sprite lost the depth test to the ground (fire and blasts only showed against the sky)
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(new Float32Array(cap*3),3));g.setAttribute('pc',new T.BufferAttribute(new Float32Array(cap*3),3));g.setAttribute('pa',new T.BufferAttribute(new Float32Array(cap*2),2));g.setDrawRange(0,0);
  const uK={value:800},m=new T.ShaderMaterial({vertexShader:VS,fragmentShader:FS,uniforms:{uK},transparent:true,depthWrite:false,blending});
  const o=new T.Points(g,m);o.frustumCulled=false;
  const P=g.attributes.position.array,C=g.attributes.pc.array,A=g.attributes.pa.array;let n=0;
  return {o,begin(k){uK.value=k;n=0},add(w,r,gg,b,al,diam){if(n>=cap-1)return;P[n*3]=w.x;P[n*3+1]=w.y;P[n*3+2]=w.z;C[n*3]=r;C[n*3+1]=gg;C[n*3+2]=b;A[n*2]=al;A[n*2+1]=diam;n++},
    end(){g.setDrawRange(0,n);g.attributes.position.needsUpdate=g.attributes.pc.needsUpdate=g.attributes.pa.needsUpdate=true},count:()=>n};
}
const _geo={};
function toThree(THREE,key){
  const M=MODELS[key]||MODELS.raf;
  if(!_geo[key]){
    let pos=[],col=[];const dpos=[],dcol=[],bpos=pos,bcol=col;   // decals (roundels, camouflage, markings) go to a second mesh drawn on top without writing depth: coplanar rings fought each other (flicker) when they shared the depth buffer
    const put=(a,b,c,rgb)=>{for(const q of [a,b,c])pos.push(q[0],q[1],q[2]);for(let i=0;i<3;i++)col.push(rgb[0],rgb[1],rgb[2])};
    const decal=on=>{if(on){pos=dpos;col=dcol}else{pos=bpos;col=bcol}};
    let one=false;                                           // one=true: wing, tail and fin surfaces are drawn on their outward side only (a top and an underside at the same depth z-fought: tan patches on the wings)
    const tri=(a,b,c,rgb,nn)=>{const x=V.cross([b[0]-a[0],b[1]-a[1],b[2]-a[2]],[c[0]-a[0],c[1]-a[1],c[2]-a[2]]),front=V.dot(x,nn)>=0;
      if(one){front?put(a,b,c,rgb):put(a,c,b,rgb)}else{put(a,b,c,rgb);put(a,c,b,rgb)}};
    const poly=(pts,c,n,lift,kk)=>{
      if(!pts||pts.length<3)return;
      const nn=V.norm(n||[0,0,1]),k=light(nn)*(kk||1),rgb=c.map(v=>{v=clamp(v*k,0,255)/255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4)}),L=lift||0;
      const P=pts.map(q=>[q[0]+nn[0]*L,q[1]+nn[1]*L,q[2]+nn[2]*L]);
      const ax=Math.abs(nn[0])<.9?[1,0,0]:[0,1,0],a=V.norm(V.cross(nn,ax)),b=V.cross(nn,a);
      const c2=P.map(q=>new THREE.Vector2(V.dot(q,a),V.dot(q,b)));
      let idx; try{idx=THREE.ShapeUtils.triangulateShape(c2,[])}catch(e){idx=null}
      if(!idx||!idx.length){idx=[];for(let i=1;i<P.length-1;i++)idx.push([0,i,i+1])}
      for(const t of idx)tri(P[t[0]],P[t[1]],P[t[2]],rgb,nn);
    };
    // camouflage patches and roundels are drawn clipped to the wing / fin outline in 2D; in 3D they have to be cut to it (Sutherland-Hodgman against the outline, which is convex for every model) or they stick out as brown flaps
    const clipTo=(pts,outline,nn)=>{
      const ax=Math.abs(nn[0])<.9?[1,0,0]:[0,1,0],a=V.norm(V.cross(nn,ax)),b=V.cross(nn,a),pl=V.dot(outline[0],nn);
      const to2=q=>[V.dot(q,a),V.dot(q,b)],back=q=>[a[0]*q[0]+b[0]*q[1]+nn[0]*pl,a[1]*q[0]+b[1]*q[1]+nn[1]*pl,a[2]*q[0]+b[2]*q[1]+nn[2]*pl];
      let clip=outline.map(to2),area=0;for(let i=0;i<clip.length;i++){const p=clip[i],q=clip[(i+1)%clip.length];area+=p[0]*q[1]-q[0]*p[1]}
      if(area<0)clip=clip.reverse();
      let out=pts.map(to2);
      for(let i=0;i<clip.length&&out.length;i++){
        const A=clip[i],B=clip[(i+1)%clip.length],inside=p=>(B[0]-A[0])*(p[1]-A[1])-(B[1]-A[1])*(p[0]-A[0])>=-1e-9,inter=(p,q)=>{const dx=q[0]-p[0],dy=q[1]-p[1],ex=B[0]-A[0],ey=B[1]-A[1],den=dx*ey-dy*ex;if(Math.abs(den)<1e-12)return p;const t=((A[0]-p[0])*ey-(A[1]-p[1])*ex)/den;return[p[0]+dx*t,p[1]+dy*t]};
        const inp=out;out=[];
        for(let k=0;k<inp.length;k++){const p=inp[k],q=inp[(k+1)%inp.length],pi=inside(p),qi=inside(q);if(pi){out.push(p);if(!qi)out.push(inter(p,q))}else if(qi)out.push(inter(p,q))}
      }
      return out.length>=3?out.map(back):null;
    };
    const surf=(sf,top)=>{const sg=top?1:-1,nn=V.mul(sf.n,sg);poly(sf.pts,top?M.C.top:M.C.under,nn,.0022);let di=0;for(const d of (top?sf.top:sf.bot)||[]){const c=clipTo(d.pts,sf.pts,nn);if(c){decal(1);poly(c,d.col,nn,.0046+.0011*(di++));decal(0)}}};   // each decal sits a step above the one before it: the roundel's three rings are coplanar and flickered (z-fighting) when they shared one height
    one=true;for(const w of [...M.wings,...M.tails]){surf(w,true);surf(w,false)}one=false;
    for(const q of M.body)poly(q.pts,q.col,q.n);
    for(const q of M.pods||[])poly(q.pts,q.col,q.n);
    for(const q of M.canopy)poly(q.pts,q.col,q.n);
    decal(1);{let di=0;for(const d of [...M.sideDecals,...M.bellyDecals])poly(d.pts,d.col,d.n,.003+.0011*(di++%12))}decal(0);
    one=true;for(const F of M.fins){for(const sg of [1,-1]){poly(F.pts,M.C.top,V.mul(F.n,sg),.0022);let di=0;for(const d of F.dec||[]){const nf=V.mul(F.n,sg),c=clipTo(d.pts,F.pts,nf);if(c){decal(1);poly(c,d.col,nf,.0046+.0011*(di++));decal(0)}}}}one=false;
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(bpos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(bcol,3));
    const gd=new THREE.BufferGeometry();gd.setAttribute('position',new THREE.Float32BufferAttribute(dpos,3));gd.setAttribute('color',new THREE.Float32BufferAttribute(dcol,3));
    const po={polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,depthWrite:false};
    _geo[key]={g,gd,mat:new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.FrontSide}),dmat:new THREE.MeshBasicMaterial(Object.assign({vertexColors:true,side:THREE.FrontSide},po)),dd:new THREE.MeshBasicMaterial(Object.assign({vertexColors:true,side:THREE.FrontSide,color:new THREE.Color(.16,.15,.14)},po))};
  }
  if(!_geo[key].dark)_geo[key].dark=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.FrontSide,color:new THREE.Color(.16,.15,.14)});   // a shot-down aircraft: charred (the colour multiplies the baked vertex colours)
  const grp=new THREE.Group(),body=new THREE.Mesh(_geo[key].g,_geo[key].mat),dec=new THREE.Mesh(_geo[key].gd,_geo[key].dmat);dec.renderOrder=1;grp.add(body);grp.add(dec);grp.userData.props=[];grp.userData.dead=false;
  grp.userData.setDead=on=>{on=!!on;if(grp.userData.dead===on)return;grp.userData.dead=on;body.material=on?_geo[key].dark:_geo[key].mat;dec.material=on?_geo[key].dd:_geo[key].dmat};
  for(const E of M.props||[]){
    const pg=new THREE.Group();pg.position.set(E.x,E.y,E.z);
    if(E.jet){const d=new THREE.Mesh(new THREE.CircleGeometry(E.R*.8,12),new THREE.MeshBasicMaterial({color:0x14161a,side:THREE.DoubleSide}));d.rotation.y=Math.PI/2;pg.add(d)}
    else{
      const disc=new THREE.Mesh(new THREE.CircleGeometry(E.R,18),new THREE.MeshBasicMaterial({color:0xdfeaf2,transparent:true,opacity:.16,side:THREE.DoubleSide,depthWrite:false}));disc.rotation.y=Math.PI/2;pg.add(disc);
      const bl=new THREE.Group();for(let i=0;i<(E.b||3);i++){const b=new THREE.Mesh(new THREE.PlaneGeometry(E.R*.1,E.R*.97),new THREE.MeshBasicMaterial({color:0x14181c,side:THREE.DoubleSide}));b.rotation.y=Math.PI/2;b.position.z=0;const a=new THREE.Group();a.add(b);b.position.y=E.R*.5;a.rotation.x=i/(E.b||3)*6.2832;bl.add(a)}
      pg.add(bl);grp.userData.props.push(bl);
    }
    grp.add(pg);
  }
  return grp;
}

/* ---------- attitude on the map ---------- */
// The picture follows the flight model with a touch of easing, so snap inputs look like a real aircraft moving.
const HIST=[
 {g:'Battle of France and Britain, 1940',key:'dunkirk',ll:[51.05,2.37],name:'Dunkirk air cover',date:'27 May – 4 June 1940',place:'Dunkirk and the Channel',
  raf:{name:'RAF Fighter Command',label:'RAF fighters',list:[['spit',6],['hurricane',4]],alt:[2200,3300]},
  lw:{name:'Luftwaffe',label:'Luftwaffe Bf 109s',list:[['bf109',8]],alt:[2400,3300]},
  desc:'Fighter Command flies patrols from south-east England over the Dunkirk beaches at the edge of its range while the army is evacuated. Bf 109s try to clear the sky for the bombers.',
  out:'The evacuation succeeded: about 338,000 troops were taken off the beaches.',note:'The Bf 109E-4 stands in for the E-1/E-3 flown at the time.'},
 {g:'Battle of France and Britain, 1940',key:'bob15',ll:[51.2,0.9],name:'Eagle Day: "The Greatest Day"',date:'15 August 1940',place:'Southern and north-east England',
  raf:{name:'RAF Fighter Command',label:'RAF fighters',list:[['hurricane',6],['spit',6]],alt:[2200,3300]},
  lw:{name:'Luftwaffe',label:'Luftwaffe Bf 109s and 110s',list:[['bf109',6],['bf110',6]],alt:[2400,3300]},
  desc:'The Luftwaffe throws in its largest effort so far. Bf 110 "destroyers" escort the bombers, with Bf 109s flying top cover.',
  out:'The Luftwaffe lost heavily, above all in the Bf 110 and bomber units. Luftflotte 5, flying from Norway and Denmark, never attacked in daylight again.',note:'Both RAF types and both Luftwaffe types flew on the day.'},
 {g:'Battle of France and Britain, 1940',key:'bob18',ll:[51.12,0.45],name:'The Hardest Day',date:'18 August 1940',place:'Kent and Sussex',
  raf:{name:'RAF Fighter Command',label:'RAF fighters',list:[['hurricane',6],['spit',5]],alt:[2200,3300]},
  lw:{name:'Luftwaffe',label:'Luftwaffe Bf 109s and 110s',list:[['bf109',8],['bf110',2]],alt:[2500,3300]},
  desc:'Airfields in the south-east are attacked by Stukas and level bombers with fighter escort. The fighters fight to break up the escort.',
  out:'The heaviest losses of the battle for both sides in a single day. The Stuka was withdrawn from the daylight campaign soon afterwards.',note:'The bombers themselves are left out so the fighters fight each other.'},
 {g:'Battle of France and Britain, 1940',key:'bob_sep15',ll:[51.5,-0.12],name:'Battle of Britain Day',date:'15 September 1940',place:'London',
  raf:{name:'RAF Fighter Command',label:'RAF fighters',list:[['spit',6],['hurricane',6]],alt:[2400,3300]},
  lw:{name:'Luftwaffe',label:'Luftwaffe Bf 109s and 110s',list:[['bf109',8],['bf110',3]],alt:[2400,3300]},
  desc:'Two large formations head for London. Fighters from 11 Group and 12 Group\'s "Big Wing" meet them, so the escorts face fighters in strength.',
  out:'Both waves were broken up. Hitler postponed the invasion plan (Sea Lion) two days later.',note:'The bombers themselves are left out.'},
 {g:'Pacific and Australia, 1941–42',key:'pearl',ll:[21.45,-158.0],name:'Pearl Harbor: the few that got up',date:'7 December 1941',place:'Oahu, Hawaii',
  raf:{name:'US Army Air Forces',label:'USAAF P-40Bs',list:[['p40b',4]],alt:[1500,2600]},
  lw:{name:'Imperial Japanese Navy',label:'IJN Zeros',list:[['zero',9]],alt:[2200,3300]},
  desc:'Only a handful of American fighters get airborne through the smoke. Zeros from six carriers are already over the island.',
  out:'Lts George Welch and Kenneth Taylor, flying P-40Bs from Haleiwa, were among the few American pilots to shoot down Japanese aircraft.',note:'P-36 Hawks also flew that morning; they are not in the roster.'},
 {g:'Pacific and Australia, 1941–42',key:'philippines',ll:[15.18,120.56],name:'Clark and Iba Fields',date:'8–10 December 1941',place:'Luzon, Philippines',
  raf:{name:'US Army Air Forces',label:'USAAF P-40Bs',list:[['p40b',6]],alt:[1500,2800]},
  lw:{name:'Imperial Japanese Navy',label:'IJN Zeros',list:[['zero',9]],alt:[2200,3300]},
  desc:'Long-range Zeros from Formosa escort the bombers. The P-40Bs are good in a dive but cannot turn with a Zero.',
  out:'Most of the American air force in the Philippines was destroyed in the first days of the war.',note:'Some P-40Es were also present; the P-40B is used here.'},
 {g:'Pacific and Australia, 1941–42',key:'darwin',ll:[-12.46,130.84],name:'Darwin',date:'19 February 1942',place:'Darwin, Northern Territory',
  raf:{name:'USAAF 33rd Pursuit Squadron',label:'USAAF P-40Es',list:[['p40e',8]],alt:[1500,2800]},
  lw:{name:'Imperial Japanese Navy',label:'IJN Zeros',list:[['zero',9]],alt:[2800,3400]},
  desc:'P-40Es heading for Java had turned back and are low on fuel and height when carrier Zeros escorting the raid arrive over Darwin.',
  out:'Most of the P-40Es were shot down or crashed. The raid killed more than 200 people and sank several ships. It was the largest single attack on Australia.',note:'Ten P-40Es were in the air; eight are flown here.'},
 {g:'Pacific and Australia, 1941–42',key:'moresby',ll:[-9.44,147.18],name:'Port Moresby: No. 75 Squadron RAAF',date:'April 1942',place:'Port Moresby, New Guinea',
  raf:{name:'Royal Australian Air Force',label:'RAAF Kittyhawks',list:[['kitty',8]],alt:[1800,3000]},
  lw:{name:'Imperial Japanese Navy',label:'IJN Zeros',list:[['zero',10]],alt:[2800,3400]},
  desc:'Pilots with little time on the Kittyhawk climb to meet Zeros of the Tainan Air Group escorting bombers from Rabaul.',
  out:'No. 75 Squadron bought time for Port Moresby but was reduced to a handful of aircraft within weeks.',note:'The Kittyhawk Ia is the RAAF name for the P-40E.'},
 {g:'Pacific and Australia, 1941–42',key:'midway',ll:[28.21,-177.38],name:'Midway: Wildcats and the Zero patrol',date:'4 June 1942',place:'Midway Atoll',
  raf:{name:'US Navy and Marines',label:'US Wildcats',list:[['f4f',6]],alt:[1500,2800]},
  lw:{name:'Imperial Japanese Navy',label:'IJN Zeros',list:[['zero',9]],alt:[2200,3300]},
  desc:'Wildcats escort the strike groups against the Japanese carriers. The Zeros of the combat air patrol meet them.',
  out:'The Zero patrol shot down most of the American torpedo bombers. The Dauntlesses that arrived later sank Akagi, Kaga and Soryu.',note:'VF-3, VF-6 and VMF-221 flew a mix of F4F-3 and F4F-4.'},
 {g:'Pacific and Australia, 1941–42',key:'guadalcanal',ll:[-9.43,160.05],name:'Guadalcanal: the Cactus Air Force',date:'August 1942',place:'Henderson Field, Guadalcanal',
  raf:{name:'US Marines and Navy (Cactus Air Force)',label:'US Wildcats',list:[['f4f',8]],alt:[1800,3200]},
  lw:{name:'Imperial Japanese Navy',label:'IJN Zeros',list:[['zero',10]],alt:[2800,3400]},
  desc:'Wildcats scramble from Henderson Field to meet Zeros escorting bombers from Rabaul on a 1,000 km round trip.',
  out:'The Cactus Air Force held the airfield through the autumn of 1942, which decided the campaign.',note:'The F4F-4 is the model used.'},
 {g:'Western Front and Germany, 1944–45',key:'normandy',ll:[49.35,-0.5],name:'Over Normandy',date:'June 1944',place:'Normandy, France',
  raf:{name:'US Army Air Forces',label:'USAAF Thunderbolts and Mustangs',list:[['p47',6],['p51',4]],alt:[2400,3300]},
  lw:{name:'Luftwaffe',label:'Luftwaffe Fw 190s',list:[['fw190',8]],alt:[2400,3300]},
  desc:'Fw 190s of JG 2 and JG 26 are thrown into Normandy against overwhelming Allied air cover.',
  out:'The Allies held air superiority over the beachhead; the Luftwaffe never seriously challenged the landings.',note:'The roster\'s Fw 190A-8 and P-51D are the closest models.'},
 {g:'Western Front and Germany, 1944–45',key:'bodenplatte',ll:[50.85,4.35],name:'Operation Bodenplatte',date:'1 January 1945',place:'Belgium and the Netherlands',
  raf:{name:'US Army Air Forces',label:'USAAF Thunderbolts',list:[['p47',6]],alt:[1800,3000]},
  lw:{name:'Luftwaffe',label:'Luftwaffe Fw 190s',list:[['fw190',10]],alt:[1500,2800]},
  desc:'The Luftwaffe flies a low-level strike on Allied airfields and meets Thunderbolts on the way home.',
  out:'Nearly 300 German aircraft were lost, many with their pilots. Allied airfields were damaged but soon recovered.',note:'Spitfires and Typhoons also took part; they are not modelled.'},
 {g:'Western Front and Germany, 1944–45',key:'berlin45',ll:[52.52,13.4],name:'Me 262s against the Eighth Air Force',date:'18 March 1945',place:'Berlin',
  raf:{name:'US Army Air Forces',label:'USAAF Mustangs',list:[['p51',8]],alt:[2800,3400]},
  lw:{name:'Luftwaffe (JG 7)',label:'Luftwaffe Me 262s',list:[['me262',5]],alt:[2600,3400]},
  desc:'A few dozen Me 262s of JG 7 go for a bomber stream of more than a thousand aircraft, with Mustangs on escort.',
  out:'The jets shot down a number of bombers and could outrun any escort, but there were far too few of them.',note:'The bombers themselves are left out.'}
];
const HIST_BY={};HIST.forEach(h=>HIST_BY[h.key]=h);
window.SkyModels={AC,FIGHTERS,BOMBERS,HIST,HIST_BY,MODELS,V,basisOf,squareUp,hex,shade,light,renderPlane,shadowPlane,MUZZLES,SPRITE_M,clamp,toThree,altV,altD,visGam,softLayer};
})();
