# FRONTLINE — tactical army battler

Buy troops, deploy them on your half of the battlefield, then watch them fight it out. Play against the CPU, or create a room and battle a friend 1v1.

## How a match works
- Each side has **2 bunkers and 1 HQ**. Destroy the enemy HQ to win. After 7 rounds, whoever destroyed more buildings wins (then whoever has more building HP left).
- **Deploy phase** (60s first round, 45s after): pick a troop in the shop, then tap your zone to buy and place it. Drag to move, right-click or drag it off your zone to pull it back into reserve. Troops left in reserve don't fight.
- When both players press **Ready** (or the timer runs out), the **battle** plays out automatically. Watch at 1×, 2× or 4×, or skip.
- Building damage carries over between rounds. **Surviving troops come back** for the next round.
- **Coins every round:** base pay (rises each round), 40% of the value of enemy troops you killed, and a bonus for building damage.

## Getting better troops
- **Tech II** (150) and **Tech III** (320) unlock stronger troops.
- **Training** raises a troop type to Lv2 (+25%) and Lv3 (+55%) HP and damage, for every troop of that type you own.
- You can have 16 troops at most. Selling one refunds half its price.

| Troop | Tech | Cost | Role |
|---|---|---|---|
| Rifleman | I | 30 | Cheap all-rounder, hits aircraft |
| Shotgunner | I | 45 | Fast close-range brawler |
| Field Medic | I | 55 | Heals nearby friendly units |
| Machine Gunner | I | 75 | High fire rate, hits aircraft |
| Sniper | II | 90 | Very long range, fragile |
| Grenadier | II | 95 | Splash damage |
| Bazooka Trooper | II | 100 | Wrecks armor and bunkers |
| Flamethrower | II | 110 | Short-range splash |
| Demolition Expert | II | 120 | Ignores troops, rushes buildings |
| Recon Jeep | II | 130 | Fast armored car |
| Flak Cannon | III | 150 | Triple damage against aircraft |
| Howitzer | III | 230 | Long-range splash, can't fire up close |
| Battle Tank | III | 260 | Heavy armor, big cannon |
| Gunship | III | 300 | Flies over the river; only anti-air hits it |

Small-arms fire does reduced damage to armor (vehicles and buildings). Bazookas do bonus damage to it.

## Run it
```bash
npm install
npm start
```
Then open `http://localhost:3000`. For a friend on the same Wi-Fi, give them `http://<your-computer's-LAN-IP>:3000`. You make a room, they enter the 5-letter code (or open the invite link), and you press **Start battle**.

To play over the internet, deploy this folder to any Node host that supports WebSockets (Render, Railway, Fly.io). Build command `npm install`, start command `npm start`. It uses the `PORT` the host provides.

Opening `public/index.html` straight from your files works for CPU battles only.

## Code
- `public/game.js`: rules, troop stats, the battle simulation, match flow and the CPU commander. Shared by the browser and the server.
- `server.js`: Express + socket.io rooms. The server runs each battle's simulation itself to decide the result. Clients replay the same deterministic simulation to animate it.
- `public/client.js`: menus, deployment UI, rendering, effects and sound.
