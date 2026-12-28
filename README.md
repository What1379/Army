# FRONTLINE — 15 v 15 first-person battlezone

A browser-based first-person army shooter. Team up with friends in a party, queue for **Capture the Flag** or **Warzone**, and fight in 15 v 15 battles. Empty slots are always filled by bots, so a match starts even when nobody else is searching. Earn coins every match and spend them in the **Armory** on better guns.

## Modes
- **Capture the Flag:** grab the enemy flag by running over it and bring it to your own flag. Your flag has to be at home to score. Touch your dropped flag to return it; otherwise it returns on its own after 20 seconds. First to 3 captures, or the most captures after 10 minutes.
- **Warzone:** an all-out charge. Every elimination scores a point. First team to 150, or the most after 8 minutes.
- **1v1 Commander:** duel another player, or an AI commander if nobody else is searching (within about 6 seconds). Command points build up over time and from kills (40 each, 150 for the enemy commander, 120 for a vehicle). Spend them to recruit:

  | Key | Recruit | Cost |
  |---|---|---|
  | 4 | Rifleman | 100 |
  | 5 | Sniper | 160 |
  | 6 | Heavy Gunner | 200 |
  | 7 | Rocket Trooper | 260 |
  | 8 | Tank + crew | 650 |
  | 9 | Bomber + pilot | 850 |

  Up to 12 recruits; they don't respawn. `G` cycles orders: **Follow** you, **Attack**, or **Defend** the base. Commanders wear heavy armor (half damage). Eliminate the enemy commander 5 times to win. A party of two queuing 1v1 duels each other.
- **Training:** any mode offline against bots. No server needed.

## Maps
Pick one in the Play menu, or **Any** for a random map.
- **Green Fields:** the original grassland with containers, crates and a central ruin.
- **Desert Outpost:** a large, open desert with sandstone rocks. Good for tanks and bombers.
- **Ruined Town:** a snowy town with tall buildings and narrow streets.

## Vehicles
On the 15v15 maps, each base has **2 tanks and 1 fighter-bomber** on pads. They respawn 30–40 s after being destroyed. Bots drive and fly them when nobody else does. Walk up and press `E`; if a bot is driving, it hops out for you.
- **Tank** (1,400 HP): `W/S` drive, `A/D` turn, the mouse aims the turret, left click fires the cannon (splash), right click fires the coaxial machine gun.
- **Fighter-bomber** (520 HP): hold `W` to roll down the pad and pull back to take off. The mouse steers, `W/S` sets the throttle, left click fires the wing guns, and right click or `Space` drops a bomb. Press `E` to bail out with a parachute. Hitting the ground or a building wrecks the plane.
- Rifles barely scratch armor. The **Thumper RPG**, tank cannons and bombs do real damage to vehicles.

## Home screen
Laid out like Rocket League's garage menu: big menu on the left (Play, Armory, Field Manual, Settings), your soldier and your party's soldiers on platforms, the party panel on the right, and the matchmaking bar at the bottom.

- **Name:** you pick a callsign on your first visit. Click your name in the top bar (or open Settings) to change it.
- **Party:** press *Create party* and share the 5-letter code. Friends enter it and press *Join* (max 5). The leader presses *Play*, and everyone lands on the same team. In battle, party members have a gold ★ name tag above their heads, visible at any distance, and gold dots on the minimap. Other teammates' names show up close.
- **Matchmaking:** a search lasts about 2.5 seconds. You join a running match of that mode with room on one team, or a new match starts. Players always replace bots, and bots take over when a player leaves.

## Armory
| Gun | Price | Notes |
|---|---|---|
| Recruit Carbine | free | Starter full-auto rifle |
| M9 Sidearm | free | Always your secondary |
| Viper SMG | 800 | Very fast fire rate, short range, faster movement |
| Breacher 12G | 1,000 | 9-pellet shotgun |
| Ranger AR | 1,500 | Accurate full-auto rifle |
| Marksman DMR | 2,200 | Semi-auto, 2.4× zoom |
| Longbow .50 | 3,000 | Scoped bolt-action sniper, one-shot body hits |
| Hammer LMG | 3,500 | 100-round belt, slower movement |
| Thumper RPG | 5,000 | Rocket with splash damage |

Coins: 10 per elimination, 50 per flag capture, plus 150 for a win (90 draw, 60 loss). Coins, XP, level and owned guns are saved in the browser.

## Controls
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

## Graphics
Settings → *Sharp graphics* (on by default) renders at 1.5× or more. That's supersampling on regular screens and full resolution on Retina. Turn it off if the frame rate drops on older machines. Textures are drawn at 2× resolution.

## Code
- `public/shared.js`: map, guns, physics/collision, raycasts, and the match simulation including the bot AI. The server runs it for online matches, and the browser runs it for Training.
- `server.js`: Express + socket.io parties, matchmaking, and a 20 Hz loop for each match.
- `public/main.js`: Three.js rendering, home screen, armory, first-person controls, shooting, netcode interpolation, HUD and sound.
- `public/index.html`: UI layout and styles.

Netcode: each client moves its own soldier and decides its own hits. The server checks fire rate, range and team, then applies the damage. It runs bots, flags, rockets and scoring itself. This is built for friendly matches, so there is no anti-cheat.
