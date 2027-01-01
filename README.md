# FRONTLINE — 50 v 50 first-person battlezone

A browser-based first-person army shooter. Team up with friends in a party, queue for **Capture the Flag** or **Warzone**, and fight in 50 v 50 battles. Empty slots are always filled by bots, so a match starts even when nobody else is searching. Earn coins every match and spend them in the **Armory** on better guns.

## Modes
- **Capture the Flag:** grab the enemy flag by running over it and bring it to your own flag. Your flag has to be at home to score. Touch your dropped flag to return it; otherwise it returns on its own after 20 seconds. First to 3 captures, or the most captures after 5 minutes.
- **Warzone:** an all-out charge. Every elimination scores a point. First team to 300, or the most after 5 minutes. Destroying an enemy tank is worth at least 250 points on the scoreboard (planes and ships at least 200); bigger vehicles are worth more: +25 points for every extra 200 HP of armor, up to 775 for an Aircraft Carrier.
- **D-Day:** storm a defended beach. **150 defenders** hold bunkers, trenches, nests and a village. The beach sand hides **40 landmines** (a small disc poking out of the sand): step on one and it blows, killing you and hurting anyone right next to you. The lanes up the beach are mostly clear. When they're all down, the battle freezes and everyone watches transport planes drop **150 paratroopers**, so there are 300 defenders to beat. The attackers have **300 soldiers**, landing by boat in waves (about 50 on the beach at once). Each bot has one life and **you have 3**. **Spectate:** when you're out of lives, or any time you're dead (press **👁 Spectate the battle** on the deploy screen), you can watch **any soldier on either side**: ◀ ▶ buttons, A/D, the arrow keys or clicking switch between them, and Space (or the Deploy button) takes you back to the deploy screen. Auto-deploy waits while you watch. **To win, the attackers reach the flag at the far end of the village and stand in the ring around it for 30 seconds** (a defender in the ring pauses the capture; an empty ring slowly drains back), or eliminate all 300 defenders. The attack fails if all 300 attackers fall or the 15-minute clock runs out. Every life starts with a **landing-craft cinematic** (click or tap to skip). Roles are Assault, Sniper, Medic, **Driver** and **Pilot**. **Tanks and planes:** the attackers bring about 5 tanks and 3 planes, the defenders 2 tanks, 1 plane and 4 flak guns by the village, all crewed by bots, and destroyed ones are replaced every few seconds while the attack lasts. Pick Driver or Pilot to take one yourself: attacker tanks roll off a landing craft onto the beach (no boat cinematic) and planes fly in from the sea, while the defenders' tanks start in the village and their planes fly in from behind it. Your own vehicle counts toward your side's total. Pick **Attack** or **Defend** on the deploy screen, next to your role; defenders hold the bunkers with unlimited lives. The landing cinematic has machine guns raking the boats from the bunkers.
- **Choosing a side:** pick your side on the deploy screen, right above the roles (Blue / Red, or Attack / Defend in D-Day). Everyone picks for themselves, so party members can fight on opposite sides. Not in 1v1.
- **1v1 Commander:** duel another player, or an AI commander if nobody else is searching (within about 6 seconds). Command points build up over time and from kills (40 each, 150 for the enemy commander, 120 for a vehicle). Spend them to recruit:

  | Key | Recruit | Cost |
  |---|---|---|
  | 4 | Rifleman | 100 |
  | 5 | Sniper | 160 |
  | 6 | Heavy Gunner | 200 |
  | 7 | Rocket Trooper | 260 |
  | 8 | Tank + crew | 650 |
  | 9 | Bomber + pilot | 850 |

  Up to 12 recruits; they don't respawn. `G` cycles orders: **Follow** you, **Attack**, or **Defend** the base. Commanders wear heavy armor (half damage). Eliminate the enemy commander 5 times to win (or lead after 5 minutes). A party of two queuing 1v1 duels each other.
- **Training:** any mode offline against bots. No server needed.

## Maps
Pick one in the Play menu, or **Any land map** for a random land map. Ships only appear on **Ocean Front**, which you have to pick on purpose; *Any* never sends you there. All maps are huge (360–500 m across; D-Day keeps its original size): bots also spawn at the forward outposts, and each team has a **trench line** in front of its outposts. Stand to shoot over the berm, crouch to hide, and use the gaps at each lane to cross.
- **Green Farm:** farmland with red barns, a silo, hay bales, fences and crop fields. Burned-out tanks, a crashed plane and rubble are scattered around as cover.
- **Desert Flats:** a huge, completely flat desert with no cover at all. Tanks, planes and snipers rule here.
- **Ocean Front:** two coasts with open ocean between them. Soldiers and tanks cross on two causeways while **warships** fight in the water: Patrol Boats, Destroyers, Battleships and Aircraft Carriers. Ships fire shells at each other and at the coast, and the bigger ones carry flak. **Any role** can captain a ship: pick one on the deploy screen (it launches from your side of the sea), or walk to the shore next to one of your team's ships and press **E** to take the wheel (a bot captain hops out). W/S sail, A/D steer, aim with the mouse, left click fires the main guns and right click the machine gun or flak; E jumps you off to the nearest shore, and Pilots can **launch planes off your team's carrier**. Buy ships in the Armory's **Ships** tab.
- **Ladder Addition:** a mountain-top plateau with sheer cliffs at both ends. Your first deploy opens with a cinematic: ladders drop over the cliff edge, your squad climbs up from the valley, and the camera drops into your soldier as you reach the summit. No air base.
- **Mountain Pass:** snowy cliffs and ridges split the lanes, boulders and wrecks provide cover, and a mountain range surrounds the pass. Planes that fly into a cliff crash.
- **Ruined City:** a bombed-out city. The lanes are streets between blocks of broken buildings, with concrete barriers, burned-out tanks and rubble for cover and a tall tower in the middle.
- **Jungle Ridge:** thick jungle full of big trees you can hide behind, huts, mossy boulders, a crashed plane and an overgrown temple ruin in the middle. Shorter sight lines than any other map.
- **Red Canyon:** red-rock towers and a huge central mesa at sunset, surrounded by tall mesas. Planes that fly into the rock crash.
- **Dusk Shipyard:** rows of stacked shipping containers and warehouses in the evening light, with gantry cranes and lamp posts around the yard.

## Roles
Picked on the deploy screen before every life.
| Role | Perks |
|---|---|
| Assault | 120 health |
| Sniper | Headshots ×2.3, steadier and more zoomed scopes, and bots only spot you within 45 m unless you've just fired |
| Medic | Heals nearby teammates (8 HP/s within 6 m); your own health starts coming back after 2.5 s instead of 5 s |
| Driver | The only role that can drive tanks. Your tank takes 20% less damage and repairs itself when not under fire |
| Pilot | The only role that can fly planes. Your own plane has 25% more armor, and bombs and rockets reload 30% faster |
| Grenadier | Unlimited hand grenades (`F`, or NADE on phones) with a 1.2 s cooldown, plus your normal gun and a pistol. Some bots play Grenadier too |
| Flak Gunner | Deploys straight into a flak cannon (4 per team: 2 by the HQ, 1 behind each outpost). Anyone can also man one with `E`. Flak hits instantly and bursts near planes (7 m), so aim right at them. It also hurts **tanks** it hits directly (60% damage, no proximity burst), but not soldiers or ships. Bots never target flak cannons, so you're safe from bots while manning one |

The **Sniper** role automatically spawns with your sniper rifle (any Sniper-class gun, including the Longbow .50 and Goliath AMR from the Primary tab). Buy them in the Armory's **Sniper** tab: Recon Sniper (free), Ghost SR (2,500, silent, so it doesn't reveal you), Hunter .338 (4,200), Vulture Semi-Auto (6,000, 8-round semi-auto), Wraith Silenced .338 (7,500, silent and 120 damage) and Longshot X-12 (9,000, 9× scope, hurts vehicles). More sniper rifles:

| Rifle | Price | What it's good at |
|---|---|---|
| Marlin Lever-Action | 1,200 | Cheap, 7 rounds, fast lever (82 damage) |
| Pilgrim Bolt-Action | 1,800 | Classic bolt-action, 100 damage |
| Falcon Compact Sniper | 2,200 | Light and quick to move with, 3× scope |
| Frostbite Arctic | 3,200 | 108 damage, 5× scope |
| Duet Double Rifle | 4,800 | Two 125-damage shots back to back, then a long reload |
| Mirage Suppressed SR | 5,200 | Silent, 7 rounds |
| Tempo Rapid Marksman | 6,800 | Very fast semi-auto: 62 damage, 12 rounds |
| **Blitz Auto-Sniper** | 8,000 | **Full-auto sniper**: about 7 shots a second, 40 damage, 20 rounds |
| Titan .50 BMG | 10,000 | 210 damage, 10× scope, 500 m range, hurts vehicles, 2 rounds |

## Vehicles
On the 50v50 maps, each team has **4 tanks** at its base, **6 planes** at its air base and **4 flak cannons**. They respawn 30–40 s after being destroyed. Bots drive and fly them when nobody else does. Bots fight armor too: rocket and grenade troops hunt tanks (especially player-driven ones), and riflemen shoot at tanks that get close. Shot-down planes catch fire, spiral down and explode where they crash, damaging enemies underneath (the kill counts for whoever shot it down). Walk up and press `E`; if a bot is driving, it hops out for you.
- **Tank** (1,400 HP): `W/S` drive, `A/D` turn, the mouse aims the turret, left click fires the cannon (splash), right click fires the coaxial machine gun.
- **Fighter-bomber** (520 HP): starts on the air base runway, and take-off is automatic. **Throttle:** `W`/`S` (▲/▼ SPD on phones) set your speed, and it stays where you leave it. The mouse steers, `W/S` sets the throttle, left click fires the wing guns, and right click or `Space` drops a bomb. Press `E` to bail out with a parachute. Hitting the ground or a building wrecks the plane.
- Rifles barely scratch armor. The **Thumper RPG**, tank cannons and bombs do real damage to vehicles.

## Home screen
Laid out like Rocket League's garage menu: big menu on the left (Play, Armory, Field Manual, Settings), your soldier and your party's soldiers on platforms, the party panel on the right, and the matchmaking bar at the bottom.

- **Name:** you pick a callsign on your first visit. Click your name in the top bar (or open Settings) to change it.
- **Party:** press *Create party* and share the 5-letter code. Friends enter it and press *Join* (max 5). The leader presses *Play*, and everyone lands on the same team. In battle, party members have a gold ★ name tag above their heads, visible at any distance, and gold dots on the minimap. Other teammates' names show up close.
- **Matchmaking:** a search lasts about 2.5 seconds. You join a running match of that mode with room on one team, or a new match starts. Players always replace bots, and bots take over when a player leaves.

## Armory
**Primary**
| Gun | Price | Notes |
|---|---|---|
| Recruit Carbine | free | Starter full-auto rifle |
| Viper SMG | 800 | Very fast fire rate, short range, faster movement |
| Breacher 12G | 1,000 | 9-pellet pump shotgun |
| Scout Carbine | 1,200 | Hard-hitting semi-auto, 1.8× zoom |
| Ranger AR | 1,500 | Accurate full-auto rifle |
| Marksman DMR | 2,200 | Semi-auto, 2.4× zoom |
| Tempest Burst | 2,600 | 3-round burst per trigger pull |
| Longbow .50 | 3,000 | Scoped bolt-action sniper, one-shot body hits |
| Hammer LMG | 3,500 | 100-round belt, slower movement |
| Reaper Auto-12 | 4,000 | Full-auto shotgun |
| Bulldog Launcher | 4,500 | Lobbed grenades that arc and explode; hurts vehicles |
| Thumper RPG | 5,000 | Rocket with splash; best anti-vehicle weapon |
| Thunder Minigun | 6,500 | 200 rounds, spins up before firing, very slow movement |
| Goliath AMR | 7,500 | 6× scoped anti-materiel rifle; damages vehicles |
| Hornet PDW | 1,800 | 40-round SMG, fastest movement |
| Twin Fang Double | 1,900 | Double-barrel shotgun: two huge blasts, then reload |
| Jackal Bullpup | 2,000 | Fast, accurate full-auto rifle |
| Sledge Slug Gun | 2,400 | Shotgun that fires one heavy slug (78 damage) out to 60 m |
| Warden Battle Rifle | 3,200 | Full-auto, 38 damage per shot, 1.8× zoom |
| Bulwark HMG | 5,500 | Heavy machine gun: 30 damage, scratches vehicles, slow movement |
| Stormcaller Rockets | 6,000 | 4 quick-fire rockets per load; hurts vehicles |
| Lancer Rail Rifle | 8,000 | 95-damage marksman shot that cracks armor |
| Talon Carbine | 1,200 | Cheap, steady full-auto carbine |
| Wasp Compact SMG | 2,300 | Fastest-firing gun in the game, fastest movement |
| Kite Marksman | 2,800 | Quick semi-auto marksman rifle, 2.6× zoom |
| Brute Heavy AR | 3,800 | Hard-hitting full-auto rifle (31 damage) |
| Buzzsaw LMG | 4,800 | 150-round belt, fast fire |
| Mauler Drum Shotgun | 5,000 | Full-auto drum shotgun, 20 shells |
| Spear AT Launcher | 7,000 | Tank-killer rocket: 170 damage, the most anti-armor of any gun |

**Secondary**
| Gun | Price | Notes |
|---|---|---|
| M9 Sidearm | free | Reliable semi-auto pistol |
| Magnum .44 | 900 | 6-shot revolver, 55 damage per shot |
| Stinger MP | 1,100 | Full-auto machine pistol |
| Kestrel Burst Pistol | 1,400 | 3-round burst pistol |
| Stub Sawn-Off | 1,700 | 2-shot sawn-off shotgun, deadly up close |
| Riot Auto Pistol | 1,600 | Full-auto pistol, 18 rounds |
| Desert Hawk .50 | 2,200 | 68-damage hand cannon, 7 rounds |

**Tanks and planes** (Tanks / Planes tabs)
| Vehicle | Price | Notes |
|---|---|---|
| Battle Tank | free | All-round: 1,400 HP, cannon + machine gun |
| Scorpion Tank Destroyer | 4,500 | Very long cannon that cracks armor, 1,100 HP |
| Hornet AA Tank | 5,000 | Mobile flak: twin anti-air guns |
| Jackal Light Tank | 3,000 | Fast (47 km/h), quick-firing light cannon, 850 HP |
| Mammoth Heavy Tank | 6,000 | 2,400 HP, huge cannon, slow |
| Badger Armored Car | 2,000 | Wheeled, fastest ground vehicle, rapid autocannon, 700 HP |
| Hailstorm Rocket Tank | 5,500 | Fires a rack of 4 rockets at once |
| Thunder Artillery | 6,500 | Long-range howitzer with a huge blast, slow reload |
| Behemoth Super-Heavy | 9,500 | 3,400 HP, twin siege cannons, very slow |
| Fighter-Bomber | free | Wing guns + one bomb at a time |
| Hawk Trainer | 1,500 | Cheap, nimble and fast, with light bombs |
| Warthog Gunship | 5,500 | 900 HP, huge Avenger cannon + rockets |
| Dragonfly Biplane | 800 | Cheap, slow and very nimble |
| Mosquito Twin | 3,500 | Fast twin-engine fighter-bomber, drops bombs in pairs |
| Vulture Dive Bomber | 4,500 | One huge bomb |
| Night Raven Stealth | 8,000 | Fastest plane; bot flak only spots it within 120 m |
| Kestrel Fighter | 2,500 | Nimble dogfighter, four fast wing guns + rockets |
| Albatross Seaplane | 2,200 | Floatplane; torpedoes wreck ships and armor |
| Comet Rocket Plane | 6,500 | Fastest thing in the sky, only 340 HP |
| Titan Gunship | 8,500 | 1,600 HP flying fortress, huge cannon + heavy bombs |
| Colossus Bomber | 10,000 | Four engines, carpet-bombs 5 bombs at once |
| Mustang Escort | 3,000 | Fast prop fighter, four guns + light bomb |
| Corsair Navy Fighter | 4,200 | Gull wings, 620 HP, rockets |
| Raptor Strike Jet | 9,000 | Twin-tail jet, rotary nose gun, paired bombs |
| Zephyr Jet Bomber | 11,000 | 1,300 HP fast jet bomber, salvo of three bombs |

**Ships** (Ships tab, Ocean Front only)
| Ship | Price | Notes |
|---|---|---|
| Patrol Boat | free | Fast, deck gun + machine gun |
| Destroyer | 3,500 | Naval gun + flak |
| Battleship | 7,500 | 4,200 HP, huge main battery + flak |
| Aircraft Carrier | 9,000 | 5,200 HP, flak; your team's planes can launch off its deck |
| Corvette | 2,000 | Quick small warship, deck gun + flak |
| Heavy Cruiser | 6,000 | 3,200 HP, two gun turrets + flak |
| Missile Frigate | 8,000 | Fires missiles in pairs at long range, flak |
| Falcon Interceptor | 4,000 | Very fast, cannon pods, air-to-ground rockets |
| Thunderbolt Bomber | 7,000 | 1,100 HP, drops a salvo of three bombs |

## Deploy screen
When a match starts and after every death, you choose how to go in: **on foot**, or in **one of your own tanks or planes**. Then tap the **spawn map** to choose where: **HQ**, one of two forward **outposts**, or next to a **party friend** (if they're not under fire). Planes always start on your team's **air base**. Your personal vehicle is ready again 45 s after it's destroyed. You auto-deploy after 20 s if you don't choose. Bases also keep their shared tanks and planes (a random mix of all the models) for anyone to grab with `E`.

## Air bases
Each team has an air base behind its wall, with a runway, hangars and a control tower. Planes (your own and the shared ones) start there. Take-off is automatic: the plane rolls down the runway and lifts off once it's fast enough. Hold `S` to brake. Bot pilots take off from there too.

## Mobile
Phones and tablets get lighter graphics by default (no shadows, normal resolution), which you can change in Settings. Green on-screen markers show friendly tanks and planes you can take, and red markers show enemy armor and aircraft. In a vehicle, the buttons switch to FIRE (main gun), ALT (hold for the machine gun, bombs or rockets) and EXIT. In a tank the stick drives and dragging aims. In a plane the stick flies (left/right turn, up/down climb/dive), dragging steers too, and throttle is automatic. Double-tap zoom, pinch zoom and the long-press magnifier are blocked on the game controls, so rapid taps on FIRE no longer zoom the page.

## Shop (cosmetics)
Spend coins on looks. Everyone in your matches sees them, and you can try items on before buying.
- **Hats:** Combat Helmet (free), Field Cap, Beanie, Beret, Bandana, Ushanka, Pilot Cap, Cowboy Hat, Santa Hat, Top Hat, Pirate Hat, Viking Helmet, Gold Helmet, Golden Crown (6,000)
- **Faces:** War Paint, Sunglasses, Mustache, Balaclava, Eyepatch, Beard, Aviator Goggles, Monocle, Gas Mask, Skull Mask, Night Vision
- **Camo:** Woodland, Desert, Jungle, Urban, Arctic, Navy Blue, Night Ops, Crimson, Tiger Stripe, Gold Plated (8,000), Diamond (12,000). Your vest and armband always stay team-coloured so teams are easy to tell apart.
- **Gun skins:** Olive Drab, Sand, Carbon Black, Chrome, Ruby, Neon, Ice, Lava, Gold, Diamond
- **Accessories:** Scarf, Bandolier, Field Radio, Medals, Officer Cape, Pet Parrot, Jetpack (looks only, 5,000)

Every soldier now has a face (eyes, eyebrows, nose, mouth), and bots wear random hats and faces.

## In-match extras
- **Team leaderboard:** the top 5 on your team (and your own place) are shown live on the right.
- **Killcam:** when you're eliminated, the camera follows the player who got you for a few seconds.
- **Podium:** the end screen shows 1st, 2nd and 3rd for the whole match; 1st is the **MVP**.

## Coins, quests and rewards
Coins, XP, owned guns, quests and career stats are saved in the browser.
- **Daily login bonus:** 100 coins, plus 50 for each day in a row (up to 400).
- **Daily quests:** 5 a day from a pool of 39 (eliminations, headshots, wins, flag steals/returns/captures, planes shot down, tanks destroyed, flak kills, kills from tanks or planes, kills with a gun class or as a role, wins on a map or mode, grenade and pistol kills, supply crates, killstreaks, long shots, best score or kills in one match, coins earned, vehicle deploys, outpost and friend spawns, party matches, 1v1 wins and more). Rewards are 100–700 coins, with one free reroll a day.
- **Weekly quests:** 4 a week from a pool of 16 bigger goals (for example 100–200 eliminations, 5–8 wins or 5–10 planes shot down), worth 400–1,500 coins. They reset every Monday, with one free reroll a week.
- **Milestones:** 17 permanent tiered goals (eliminations, victories, headshots, captures, flag steals, vehicles, planes, tanks, grenade kills, long shots, best killstreak, commanders, vehicle deploys, matches, crates, recruits, coins earned), worth up to 10,000 coins per tier.
- **In a match:**

  | Source | Coins |
  |---|---|
  | Elimination | 10 |
  | Headshot | +5 |
  | Killstreak of 5 / 10 / 15 | +25 / 75 / 150 |
  | Vehicle destroyed | 45–240, bigger is worth more (biplane 45, Battle Tank 85, Behemoth 165, Battleship 200, Carrier 240) |
  | Vehicle assist (you damaged it, someone else finished it) | a third of the vehicle's reward |
  | Assist (you hit an enemy who died within 10 s) | 5 |
  | Real player eliminated (not a bot) | +15 |
  | First blood (your first kill of the match) | +25 |
  | Double / triple / multi kill (within 4 s) | +15 / 30 / 50 |
  | Revenge (kill whoever last killed you) | +20 |
  | Long shot (60 m or more) | +10 |
  | Medic: every 100 HP healed on teammates | 15 (and 25 points) |
  | Flag taken | 10 |
  | Flag capture | 60 |
  | Flag return | 15 |
  | Enemy commander (1v1) | 60 |
  | **Supply crate** | 50 + full heal and ammo |

  Supply crates drop around the middle of the map about every 45 seconds. Look for the gold light beam.
- **At the end of a match:**

  | Source | Coins |
  |---|---|
  | Win / draw / loss | 150 / 90 / 60 |
  | First win of the day | +250 |
  | MVP (top score in the match) | +100 |
  | Each level gained | +250 |

  If you leave early, you keep what you'd earned so far.

## Controls

Mouse + keyboard and touch both work, and the game switches between them automatically: move or click a mouse/trackpad and the touch controls hide; touch the screen and they come straight back; use the movement keys on a tablet and just the joystick hides. On desktop browsers the cursor is captured (Pointer Lock) for unlimited turning; click to start, Esc to release. On an **iPad with a Bluetooth mouse or trackpad** (no Pointer Lock in Safari) the game uses free look instead: the cursor is hidden, moving it turns the camera, and resting it against a screen edge keeps turning that way. With a mouse, **right click toggles the scope** (aim around with just the mouse, right click again to stop); switch to hold-to-scope in Settings. On an iPad with a mouse or trackpad, moving the mouse over the game takes control of the view straight away, no click needed. Mouse sensitivity is in Settings.

Every key can be changed in **Settings → Controls** (click an action, then press a key). `Z` zooms: on foot it aims down sights; in tanks, flak and planes it zooms the view (ZOOM button on phones).

`E` enter/exit vehicle · `WASD` move · `Shift` sprint · `C` duck (hold; duck while sprinting to slide) · `Space` jump · `Left click` fire · `Right click` aim · `R` reload · `1`/`2`/`Q`/scroll switch gun · `Tab` scoreboard · `Esc` pause.
Phones and tablets get on-screen controls (move stick, drag to look, fire/aim/jump/duck/run/reload/swap).

Ducking shrinks your hitbox and tightens your aim. Bots with marksman rifles and snipers duck while they shoot.

## Run it
```bash
npm install
npm start
```
Open `http://localhost:3000`. Friends on the same Wi-Fi use `http://<your-computer's-LAN-IP>:3000`.
To play over the internet, deploy this folder to any Node host with WebSockets (Render, Railway, Fly.io). Build command `npm install`, start command `npm start`.

## Meshy AI models
Vehicles can use 3D models generated by [Meshy AI](https://www.meshy.ai) instead of the built-in blocky ones. Anything without a generated model keeps its normal look, so you can add them one at a time.
```bash
echo 'MESHY_API_KEY=msy_...' > .env   # from https://www.meshy.ai/developers/keys (Meshy Pro plan or higher); .env is gitignored
python3 tools/meshy.py --list             # what's generated and what's left
python3 tools/meshy.py --dry tank         # show the request without spending credits
python3 tools/meshy.py tank tank.turret   # generate just these
python3 tools/meshy.py                    # generate everything that's missing (44 models, ~30 credits each)
```
- Prompts are in `meshy/prompts.json`. Each key is a vehicle type. Tanks have two parts: the hull (`tank`) and the turret (`tank.turret`), which goes on the turret so it still turns when you aim. Ships, planes and the flak cannon are one piece each.
- GLBs are saved to `public/models/` and listed in `public/models/index.json`. You can also drop in a GLB by hand (named `<type>.glb`, or `<type>.turret.glb`) and run `python3 tools/meshy.py --list` to add it to the index.
- Each model is scaled to fit the space the built-in model took up and tinted toward its team color. Tweak a model in `index.json` without generating it again: `rotY` turns it (radians, default `-1.5708`, which suits Meshy models; add `3.14159` if one faces backwards), `scale`, `y` (lift), `tint` (0–1), `fit` (`contain`, `length` or `width`; turrets default to `width`).
- **Guns** use keys like `gun.carbine` (any weapon id from `shared.js`). They show up in first person and in soldiers' hands, matched to the built-in gun's length, and gun skins still recolor them.
- **The commando** (`soldier`) is generated in an A-pose, auto-rigged by Meshy and given four library animations (rifle aim, walk while shooting, rifle charge, cautious crouch walk), listed under `rig` in `prompts.json`. Soldiers within 35 m use it; farther ones keep the blocky body so big battles stay smooth. Hats and accessories carry over; face cosmetics and camo only show on the blocky body.
- Hitboxes and physics don't change. Only the look does.
- Add `?meshy=0` to the URL to play with the built-in models.
- If a run gets interrupted, run it again. It picks up the same Meshy tasks (`meshy/tasks.json`), so you don't pay twice.

## Graphics
Settings → *Sharp graphics* (on by default) renders at 1.5× or more. That's supersampling on regular screens and full resolution on Retina. Turn it off if the frame rate drops on older machines. Textures are drawn at 2× resolution.

## Code
- `public/shared.js`: map, guns, physics/collision, raycasts, and the match simulation including the bot AI. The server runs it for online matches, and the browser runs it for Training.
- `server.js`: Express + socket.io parties, matchmaking, and a 20 Hz loop for each match.
- `public/main.js`: Three.js rendering, home screen, armory, first-person controls, shooting, netcode interpolation, HUD and sound.
- `public/index.html`: UI layout and styles.
- `public/meshy.js`: loads the Meshy GLBs and swaps them into vehicles. `tools/meshy.py` generates them (Python 3, no installs).

Netcode: each client moves its own soldier and decides its own hits. The server checks fire rate, range and team, then applies the damage. It runs bots, flags, rockets and scoring itself. This is built for friendly matches, so there is no anti-cheat.
