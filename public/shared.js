// FRONTLINE — shared rules: maps, guns, vehicles, physics helpers, and the authoritative match simulation (incl. bots).
// Used by server.js (require) and by the browser (window.FL) for offline training.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FL = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TEAM_SIZE = 50;
  const TICK = 1 / 20;
  const PHYS = { walk: 6, sprint: 9.2, ads: 3.4, crouch: 3.2, gravity: 24, jump: 8, eye: 1.62, crouchEye: 1.05, radius: 0.4, height: 1.85, step: 0.5, chute: 4 };
  const HEADSHOT = 1.8;

  const MODES = {
    ctf: { name: 'Capture the Flag', short: 'CTF', time: 300, capsToWin: 3, respawn: 5, desc: 'Steal the enemy flag and bring it home. First to 3 captures.' },
    warzone: { name: 'Warzone', short: 'WARZONE', time: 300, killsToWin: 300, respawn: 3, desc: 'Charge the enemy lines. First team to 300 eliminations.' },
    dday: { name: 'D-Day', short: 'D-DAY', time: 900, killsToWin: 300, capTime: 30, respawn: 4, defenders: 150, paras: 150, attackers: 300, onField: 50, lives: 3, map: 'dday', roles: ['assault', 'sniper', 'medic', 'driver', 'pilot'], vehKinds: ['tank', 'plane'], desc: 'Storm the beach with tanks and planes: 150 defenders, then 150 paratroopers. 300 attackers, 3 lives.' },
    duel: { name: '1v1 Commander', short: '1V1', time: 300, killsToWin: 5, respawn: 4, desc: 'Recruit bots, tanks and planes. First to eliminate the enemy commander 5 times.' },
  };

  // ---------- Guns ----------
  // spread: radians of random cone (hip). range: full damage distance; beyond it damage is 60%.
  // av: damage multiplier against vehicles (default 0.12: small arms barely scratch armor).
  const WEAPONS = {
    pistol:  { name: 'M9 Sidearm',      cls: 'Pistol',  slot: 'secondary', price: 0, dmg: 26,  rate: 0.2,  auto: false, mag: 12,  reload: 1.3, spread: 0.014, range: 60,  zoom: 1.25, recoil: 0.02,  sound: 'pistol' },
    revolver: { name: 'Magnum .44',     cls: 'Pistol',  slot: 'secondary', price: 900, dmg: 55, rate: 0.42, auto: false, mag: 6, reload: 2.0, spread: 0.01, range: 70, zoom: 1.3, recoil: 0.06, sound: 'dmr' },
    mpistol: { name: 'Stinger MP',      cls: 'Pistol',  slot: 'secondary', price: 1100, dmg: 13, rate: 0.055, auto: true, mag: 20, reload: 1.4, spread: 0.035, range: 35, zoom: 1.2, recoil: 0.01, sound: 'smg', fast: 1.05 },
    bpistol: { name: 'Kestrel Burst Pistol', cls: 'Pistol', slot: 'secondary', price: 1400, dmg: 21, rate: 0.05, burst: 3, burstDelay: 0.3, auto: false, mag: 18, reload: 1.5, spread: 0.012, range: 55, zoom: 1.25, recoil: 0.015, sound: 'pistol' },
    sawnoff: { name: 'Stub Sawn-Off',   cls: 'Shotgun', slot: 'secondary', price: 1700, dmg: 12, pellets: 8, rate: 0.3, auto: false, mag: 2, reload: 1.8, spread: 0.1, range: 14, zoom: 1.15, recoil: 0.07, sound: 'shotgun' },
    hawk50:  { name: 'Desert Hawk .50', cls: 'Pistol',  slot: 'secondary', price: 2200, dmg: 68, rate: 0.5, auto: false, mag: 7, reload: 1.9, spread: 0.009, range: 75, zoom: 1.3, recoil: 0.08, sound: 'dmr' },
    apistol: { name: 'Riot Auto Pistol', cls: 'Pistol', slot: 'secondary', price: 1600, dmg: 15, rate: 0.07, auto: true, mag: 18, reload: 1.4, spread: 0.03, range: 40, zoom: 1.2, recoil: 0.012, sound: 'pistol', fast: 1.05 },
    carbine: { name: 'Recruit Carbine', cls: 'Rifle',   price: 0,    dmg: 20,  rate: 0.12, auto: true,  mag: 25,  reload: 1.8, spread: 0.022, range: 80,  zoom: 1.45, recoil: 0.012, sound: 'rifle' },
    smg:     { name: 'Viper SMG',       cls: 'SMG',     price: 800,  dmg: 15,  rate: 0.065, auto: true, mag: 32,  reload: 1.6, spread: 0.032, range: 45,  zoom: 1.3,  recoil: 0.009, sound: 'smg', fast: 1.08 },
    scout:   { name: 'Scout Carbine',   cls: 'Marksman', price: 1200, dmg: 38, rate: 0.2, auto: false, mag: 15, reload: 1.9, spread: 0.01, range: 110, zoom: 1.8, recoil: 0.03, sound: 'dmr' },
    shotgun: { name: 'Breacher 12G',    cls: 'Shotgun', price: 1000, dmg: 13,  pellets: 9, rate: 0.8, auto: false, mag: 6, reload: 2.4, spread: 0.075, range: 22, zoom: 1.2, recoil: 0.06, sound: 'shotgun' },
    rifle:   { name: 'Ranger AR',       cls: 'Rifle',   price: 1500, dmg: 24,  rate: 0.1,  auto: true,  mag: 30,  reload: 2.0, spread: 0.015, range: 100, zoom: 1.6,  recoil: 0.013, sound: 'rifle' },
    burst:   { name: 'Tempest Burst',   cls: 'Rifle',   price: 2600, dmg: 28, rate: 0.06, burst: 3, burstDelay: 0.32, auto: false, mag: 24, reload: 2.0, spread: 0.011, range: 110, zoom: 1.7, recoil: 0.012, sound: 'rifle' },
    dmr:     { name: 'Marksman DMR',    cls: 'Marksman', price: 2200, dmg: 50, rate: 0.32, auto: false, mag: 12,  reload: 2.2, spread: 0.007, range: 150, zoom: 2.4,  recoil: 0.035, sound: 'dmr', av: 0.2 },
    sniper:  { name: 'Longbow .50',     cls: 'Sniper',  price: 3000, dmg: 115, rate: 1.25, auto: false, mag: 5,   reload: 3.0, spread: 0.003, range: 250, zoom: 5,    recoil: 0.09,  sound: 'sniper', scope: true, hipPenalty: 3, av: 0.3 },
    lmg:     { name: 'Hammer LMG',      cls: 'LMG',     price: 3500, dmg: 22,  rate: 0.08, auto: true,  mag: 100, reload: 4.2, spread: 0.028, range: 100, zoom: 1.45, recoil: 0.011, sound: 'lmg', fast: 0.86 },
    auto12:  { name: 'Reaper Auto-12',  cls: 'Shotgun', price: 4000, dmg: 11, pellets: 7, rate: 0.28, auto: true, mag: 12, reload: 3.0, spread: 0.08, range: 20, zoom: 1.2, recoil: 0.04, sound: 'shotgun' },
    gl:      { name: 'Bulldog Launcher', cls: 'Launcher', price: 4500, dmg: 110, splash: 4.5, rate: 0.75, auto: false, mag: 6, reload: 3.2, spread: 0.004, range: 120, zoom: 1.3, recoil: 0.05, sound: 'gl', projectile: 42, grav: 14, av: 1.2, fast: 0.92 },
    rocket:  { name: 'Thumper RPG',     cls: 'Launcher', price: 5000, dmg: 135, splash: 5.5, rate: 1.4, auto: false, mag: 1, reload: 2.6, spread: 0.004, range: 200, zoom: 1.3, recoil: 0.08, sound: 'rocket', projectile: 55, fast: 0.88, av: 2 },
    minigun: { name: 'Thunder Minigun', cls: 'LMG',     price: 6500, dmg: 16, rate: 0.045, auto: true, spin: 0.5, mag: 200, reload: 5.0, spread: 0.035, range: 80, zoom: 1.2, recoil: 0.006, sound: 'lmg', fast: 0.72 },
    pdw:     { name: 'Hornet PDW',      cls: 'SMG',     price: 1800, dmg: 14, rate: 0.05, auto: true, mag: 40, reload: 1.7, spread: 0.028, range: 42, zoom: 1.3, recoil: 0.008, sound: 'smg', fast: 1.1 },
    dbarrel: { name: 'Twin Fang Double', cls: 'Shotgun', price: 1900, dmg: 15, pellets: 10, rate: 0.22, auto: false, mag: 2, reload: 2.2, spread: 0.09, range: 18, zoom: 1.2, recoil: 0.08, sound: 'shotgun' },
    bullpup: { name: 'Jackal Bullpup',  cls: 'Rifle',   price: 2000, dmg: 25, rate: 0.09, auto: true, mag: 30, reload: 1.9, spread: 0.013, range: 95, zoom: 1.6, recoil: 0.012, sound: 'rifle', fast: 1.03 },
    slug:    { name: 'Sledge Slug Gun', cls: 'Shotgun', price: 2400, dmg: 78, rate: 0.75, auto: false, mag: 5, reload: 2.6, spread: 0.006, range: 60, zoom: 1.4, recoil: 0.07, sound: 'shotgun' },
    battle:  { name: 'Warden Battle Rifle', cls: 'Rifle', price: 3200, dmg: 38, rate: 0.15, auto: true, mag: 20, reload: 2.3, spread: 0.012, range: 120, zoom: 1.8, recoil: 0.024, sound: 'dmr' },
    hmg:     { name: 'Bulwark HMG',     cls: 'LMG',     price: 5500, dmg: 30, rate: 0.1, auto: true, mag: 80, reload: 4.8, spread: 0.03, range: 110, zoom: 1.4, recoil: 0.016, sound: 'lmg', fast: 0.78, av: 0.4 },
    mrl:     { name: 'Stormcaller Rockets', cls: 'Launcher', price: 6000, dmg: 80, splash: 4, rate: 0.35, auto: false, mag: 4, reload: 4.0, spread: 0.012, range: 180, zoom: 1.3, recoil: 0.05, sound: 'rocket', projectile: 50, fast: 0.88, av: 1.5 },
    rail:    { name: 'Lancer Rail Rifle', cls: 'Marksman', price: 8000, dmg: 95, rate: 0.9, auto: false, mag: 5, reload: 3.0, spread: 0.002, range: 260, zoom: 3, recoil: 0.07, sound: 'sniper', av: 1.5, fast: 0.9 },
    amr:     { name: 'Goliath AMR',     cls: 'Sniper',  price: 7500, dmg: 140, rate: 1.6, auto: false, mag: 4, reload: 3.6, spread: 0.002, range: 300, zoom: 6, recoil: 0.12, sound: 'sniper', scope: true, hipPenalty: 3, av: 1.1, fast: 0.85 },
    talon:   { name: 'Talon Carbine',   cls: 'Rifle',   price: 1200, dmg: 22, rate: 0.11, auto: true, mag: 30, reload: 1.8, spread: 0.018, range: 90, zoom: 1.5, recoil: 0.012, sound: 'rifle', fast: 1.04 },
    wasp:    { name: 'Wasp Compact SMG', cls: 'SMG',    price: 2300, dmg: 12, rate: 0.042, auto: true, mag: 35, reload: 1.5, spread: 0.036, range: 38, zoom: 1.25, recoil: 0.008, sound: 'smg', fast: 1.12 },
    kite:    { name: 'Kite Marksman',   cls: 'Marksman', price: 2800, dmg: 44, rate: 0.24, auto: false, mag: 16, reload: 2.1, spread: 0.006, range: 140, zoom: 2.6, recoil: 0.03, sound: 'dmr' },
    brute:   { name: 'Brute Heavy AR',  cls: 'Rifle',   price: 3800, dmg: 31, rate: 0.12, auto: true, mag: 30, reload: 2.2, spread: 0.016, range: 105, zoom: 1.6, recoil: 0.02, sound: 'dmr' },
    saw:     { name: 'Buzzsaw LMG',     cls: 'LMG',     price: 4800, dmg: 19, rate: 0.06, auto: true, mag: 150, reload: 4.5, spread: 0.03, range: 95, zoom: 1.4, recoil: 0.009, sound: 'lmg', fast: 0.82 },
    mauler:  { name: 'Mauler Drum Shotgun', cls: 'Shotgun', price: 5000, dmg: 10, pellets: 8, rate: 0.2, auto: true, mag: 20, reload: 3.4, spread: 0.085, range: 20, zoom: 1.2, recoil: 0.035, sound: 'shotgun', fast: 0.95 },
    spear:   { name: 'Spear AT Launcher', cls: 'Launcher', price: 7000, dmg: 170, splash: 3.5, rate: 2.2, auto: false, mag: 1, reload: 3.2, spread: 0.003, range: 250, zoom: 1.6, recoil: 0.08, sound: 'rocket', projectile: 75, fast: 0.85, av: 3 },
    // Sniper-role rifles: only usable by the Sniper role (bought in the Armory's Sniper tab).
    srecruit: { name: 'Recon Sniper',   cls: 'Sniper', role: 'sniper', price: 0,    dmg: 70,  rate: 0.9,  auto: false, mag: 6,  reload: 2.4, spread: 0.004,  range: 200, zoom: 4, recoil: 0.06, sound: 'sniper', scope: true, hipPenalty: 3 },
    ghost:    { name: 'Ghost SR',       cls: 'Sniper', role: 'sniper', price: 2500, dmg: 72,  rate: 0.42, auto: false, mag: 10, reload: 2.4, spread: 0.004,  range: 200, zoom: 4, recoil: 0.04, sound: 'dmr', scope: true, hipPenalty: 2, silent: true },
    hunter:   { name: 'Hunter .338',    cls: 'Sniper', role: 'sniper', price: 4200, dmg: 135, rate: 1.1,  auto: false, mag: 6,  reload: 3.0, spread: 0.002,  range: 300, zoom: 6, recoil: 0.09, sound: 'sniper', scope: true, hipPenalty: 3 },
    vulture:  { name: 'Vulture Semi-Auto', cls: 'Sniper', role: 'sniper', price: 6000, dmg: 92, rate: 0.55, auto: false, mag: 8, reload: 2.8, spread: 0.003, range: 260, zoom: 5, recoil: 0.07, sound: 'sniper', scope: true, hipPenalty: 3 },
    longshot: { name: 'Longshot X-12',  cls: 'Sniper', role: 'sniper', price: 9000, dmg: 175, rate: 1.8,  auto: false, mag: 3,  reload: 3.6, spread: 0.0015, range: 450, zoom: 9, recoil: 0.12, sound: 'sniper', scope: true, hipPenalty: 3, av: 1.2, fast: 0.85 },
    wraith:   { name: 'Wraith Silenced .338', cls: 'Sniper', role: 'sniper', price: 7500, dmg: 120, rate: 1.0, auto: false, mag: 5, reload: 2.8, spread: 0.002, range: 320, zoom: 7, recoil: 0.09, sound: 'dmr', scope: true, hipPenalty: 3, silent: true },
    marlin:   { name: 'Marlin Lever-Action', cls: 'Sniper', role: 'sniper', price: 1200, dmg: 82, rate: 0.6, auto: false, mag: 7, reload: 2.6, spread: 0.004, range: 190, zoom: 3.5, recoil: 0.06, sound: 'sniper', scope: true, hipPenalty: 2.5 },
    pilgrim:  { name: 'Pilgrim Bolt-Action', cls: 'Sniper', role: 'sniper', price: 1800, dmg: 100, rate: 1.3, auto: false, mag: 5, reload: 2.8, spread: 0.003, range: 230, zoom: 4.5, recoil: 0.08, sound: 'sniper', scope: true, hipPenalty: 3 },
    falcon:   { name: 'Falcon Compact Sniper', cls: 'Sniper', role: 'sniper', price: 2200, dmg: 76, rate: 0.75, auto: false, mag: 8, reload: 2.2, spread: 0.004, range: 170, zoom: 3, recoil: 0.05, sound: 'sniper', scope: true, hipPenalty: 2, fast: 1.05 },
    frost:    { name: 'Frostbite Arctic', cls: 'Sniper', role: 'sniper', price: 3200, dmg: 108, rate: 1.2, auto: false, mag: 5, reload: 2.9, spread: 0.0025, range: 260, zoom: 5, recoil: 0.085, sound: 'sniper', scope: true, hipPenalty: 3 },
    duet:     { name: 'Duet Double Rifle', cls: 'Sniper', role: 'sniper', price: 4800, dmg: 125, rate: 0.3, auto: false, mag: 2, reload: 3.2, spread: 0.004, range: 180, zoom: 3.5, recoil: 0.11, sound: 'sniper', scope: true, hipPenalty: 3 },
    mirage:   { name: 'Mirage Suppressed SR', cls: 'Sniper', role: 'sniper', price: 5200, dmg: 88, rate: 0.7, auto: false, mag: 7, reload: 2.6, spread: 0.003, range: 240, zoom: 5, recoil: 0.06, sound: 'dmr', scope: true, hipPenalty: 2.5, silent: true },
    blitz:    { name: 'Blitz Auto-Sniper', cls: 'Sniper', role: 'sniper', price: 8000, dmg: 40, rate: 0.14, auto: true, mag: 20, reload: 2.6, spread: 0.005, range: 220, zoom: 4, recoil: 0.03, sound: 'dmr', scope: true, hipPenalty: 2.5 },
    tempo:    { name: 'Tempo Rapid Marksman', cls: 'Sniper', role: 'sniper', price: 6800, dmg: 62, rate: 0.22, auto: false, mag: 12, reload: 2.4, spread: 0.004, range: 230, zoom: 4.5, recoil: 0.045, sound: 'sniper', scope: true, hipPenalty: 2.5 },
    titan:    { name: 'Titan .50 BMG', cls: 'Sniper', role: 'sniper', price: 10000, dmg: 210, rate: 2.2, auto: false, mag: 2, reload: 3.8, spread: 0.0012, range: 500, zoom: 10, recoil: 0.14, sound: 'sniper', scope: true, hipPenalty: 3, av: 1.6, fast: 0.8 },
    // Grenadier hand grenade: thrown in an arc, unlimited, short cooldown.
    grenade: { name: 'Frag Grenade', hidden: true, thrown: true, dmg: 115, splash: 5, rate: 1.2, mag: 1, projectile: 24, grav: 16, av: 0.6, sound: 'gl', range: 60 },
    // Vehicle weapons (not sold in the shop).
    flak:    { name: 'Flak Cannon', hidden: true, dmg: 15, rate: 0.14, auto: true, mag: 999, spread: 0.01, range: 320, sound: 'flak', av: 1, prox: 7 },
    tdcannon: { name: 'Long Cannon', hidden: true, dmg: 200, splash: 2.5, rate: 3, mag: 1, projectile: 140, av: 1.5, sound: 'cannon', range: 300 },
    gattling: { name: 'Avenger Cannon', hidden: true, dmg: 22, rate: 0.05, auto: true, mag: 999, spread: 0.02, range: 150, sound: 'lmg', av: 0.8 },
    sgun:    { name: 'Deck Gun',     hidden: true, dmg: 90, splash: 2.5, rate: 1.2, mag: 1, projectile: 120, av: 1.2, sound: 'cannon', range: 220 },
    navalgun: { name: 'Naval Gun',   hidden: true, dmg: 170, splash: 4, rate: 2.2, mag: 1, projectile: 130, av: 1.3, sound: 'cannon', range: 300 },
    bigguns: { name: 'Main Battery', hidden: true, dmg: 300, splash: 7, rate: 4, mag: 1, projectile: 120, av: 1.4, sound: 'cannon', range: 380 },
    quadmg:  { name: 'Quad Wing Guns', hidden: true, dmg: 14, rate: 0.04, auto: true, mag: 999, spread: 0.02, range: 130, sound: 'smg', av: 0.3 },
    torp:    { name: 'Torpedo',      hidden: true, vel: true, dmg: 260, splash: 4, rate: 2, mag: 1, projectile: 1, grav: 22, av: 2.2, sound: 'bomb', range: 0 },
    carpet:  { name: 'Carpet Bombs', hidden: true, vel: true, salvo: 5, dmg: 170, splash: 6, rate: 4, mag: 1, projectile: 1, grav: 22, av: 1.1, sound: 'bomb', range: 0 },
    mine:    { name: 'Landmine',     hidden: true, dmg: 175, splash: 3, rate: 1, mag: 1, range: 0, av: 1 },
    hbomb:   { name: 'Heavy Bomb', hidden: true, vel: true, dmg: 330, splash: 9.5, rate: 2.4, mag: 1, projectile: 1, grav: 22, av: 1.3, sound: 'bomb', range: 0 },
    pbomb:   { name: 'Bomb Pair', hidden: true, vel: true, salvo: 2, dmg: 190, splash: 6.5, rate: 1.6, mag: 1, projectile: 1, grav: 22, av: 1.2, sound: 'bomb', range: 0 },
    lbomb:   { name: 'Light Bomb', hidden: true, vel: true, dmg: 150, splash: 5.5, rate: 0.9, mag: 1, projectile: 1, grav: 22, av: 1.1, sound: 'bomb', range: 0 },
    vcannon: { name: 'Tank Cannon', hidden: true, dmg: 150, splash: 3, rate: 2.6, mag: 1, projectile: 95, av: 1.2, sound: 'cannon', range: 250 },
    lcannon: { name: 'Light Cannon', hidden: true, dmg: 100, splash: 2.5, rate: 1.4, mag: 1, projectile: 110, av: 1.2, sound: 'cannon', range: 220 },
    hcannon: { name: 'Heavy Cannon', hidden: true, dmg: 230, splash: 4, rate: 3.6, mag: 1, projectile: 85, av: 1.3, sound: 'cannon', range: 260 },
    jmg:     { name: 'Cannon Pods',  hidden: true, dmg: 18, rate: 0.05, auto: true, mag: 999, spread: 0.02, range: 150, sound: 'smg', av: 0.4 },
    procket: { name: 'Air Rockets',  hidden: true, dmg: 120, splash: 3.5, rate: 0.7, mag: 1, projectile: 90, av: 1.4, sound: 'rocket', range: 200 },
    salvo:   { name: 'Bomb Salvo',   hidden: true, vel: true, salvo: 3, dmg: 200, splash: 7, rate: 2.4, mag: 1, projectile: 1, grav: 22, av: 1.2, sound: 'bomb', range: 0 },
    acannon: { name: 'Autocannon',    hidden: true, dmg: 45, splash: 1.5, rate: 0.3, mag: 1, projectile: 130, av: 1, sound: 'cannon', range: 200 },
    trockets: { name: 'Rocket Rack',  hidden: true, salvo: 4, dmg: 90, splash: 4.5, rate: 2.5, mag: 1, projectile: 70, av: 1.3, sound: 'rocket', range: 260 },
    howitzer: { name: 'Howitzer',     hidden: true, dmg: 280, splash: 7, rate: 5, mag: 1, projectile: 80, av: 1.4, sound: 'cannon', range: 380 },
    scannon: { name: 'Siege Cannon',  hidden: true, dmg: 280, splash: 5, rate: 4.2, mag: 1, projectile: 80, av: 1.4, sound: 'cannon', range: 260 },
    smissile: { name: 'Ship Missiles', hidden: true, salvo: 2, dmg: 160, splash: 5, rate: 1.6, mag: 1, projectile: 85, av: 1.5, sound: 'rocket', range: 300 },
    rmg:     { name: 'Rotary Nose Guns', hidden: true, dmg: 13, rate: 0.035, auto: true, mag: 999, spread: 0.024, range: 140, sound: 'smg', av: 0.35 },
    vmg:     { name: 'Coaxial MG',  hidden: true, dmg: 13, rate: 0.09, auto: true, mag: 999, spread: 0.02, range: 90, sound: 'lmg', av: 0.1 },
    pmg:     { name: 'Wing Guns',   hidden: true, dmg: 16, rate: 0.06, auto: true, mag: 999, spread: 0.022, range: 140, sound: 'smg', av: 0.35 },
    bomb:    { name: 'Bomb',        hidden: true, vel: true, dmg: 230, splash: 7.5, rate: 1.1, mag: 1, projectile: 1, grav: 22, av: 1.2, sound: 'bomb', range: 0 },
  };
  const WEAPON_IDS = Object.keys(WEAPONS);
  const PRIMARIES = WEAPON_IDS.filter((w) => !WEAPONS[w].hidden && WEAPONS[w].slot !== 'secondary' && !WEAPONS[w].role);
  const SNIPER_GUNS = WEAPON_IDS.filter((w) => WEAPONS[w].role === 'sniper' || (!WEAPONS[w].hidden && WEAPONS[w].cls === 'Sniper'));
  const SECONDARIES = WEAPON_IDS.filter((w) => WEAPONS[w].slot === 'secondary');

  // ---------- Vehicles ----------
  // kind: 'tank' or 'plane'. price 0 = everyone has it. Shop vehicles are bought with coins and picked on the deploy screen.
  const VEHICLES = {
    tank:   { kind: 'tank',  name: 'Battle Tank',        price: 0,    hp: 1400, speed: 8.5, turn: 1.3,  radius: 2.1, scale: 1,    respawn: 30, main: 'vcannon', alt: 'vmg', desc: 'All-round main battle tank.' },
    ltank:  { kind: 'tank',  name: 'Jackal Light Tank',  price: 3000, hp: 850,  speed: 13,  turn: 1.9,  radius: 1.8, scale: 0.82, respawn: 30, main: 'lcannon', alt: 'vmg', desc: 'Fast flanker with a quick-firing cannon. Thin armor.' },
    htank:  { kind: 'tank',  name: 'Mammoth Heavy Tank', price: 6000, hp: 2400, speed: 5.5, turn: 0.85, radius: 2.5, scale: 1.22, respawn: 30, main: 'hcannon', alt: 'vmg', desc: 'Slow fortress with a huge cannon and the thickest armor.' },
    plane:  { kind: 'plane', name: 'Fighter-Bomber',     price: 0,    hp: 520,  minSpeed: 24, maxSpeed: 55, radius: 3.4, respawn: 40, main: 'pmg', alt: 'bomb', ceiling: 110, desc: 'Wing guns plus one bomb at a time.' },
    jet:    { kind: 'plane', name: 'Falcon Interceptor', price: 4000, hp: 420,  minSpeed: 32, maxSpeed: 72, radius: 3.2, respawn: 40, main: 'jmg', alt: 'procket', ceiling: 120, desc: 'Very fast. Heavy cannon pods and air-to-ground rockets.' },
    td:     { kind: 'tank',  name: 'Scorpion Tank Destroyer', price: 4500, hp: 1100, speed: 10, turn: 1.5, radius: 2, scale: 0.95, respawn: 30, main: 'tdcannon', alt: 'vmg', desc: 'Long-range cannon that cracks armor. Lighter hull.' },
    aatank: { kind: 'tank',  name: 'Hornet AA Tank',     price: 5000, hp: 1200, speed: 9, turn: 1.4, radius: 2.1, scale: 1, respawn: 30, main: 'flak', alt: 'vmg', desc: 'Mobile flak: a tank whose twin guns shred aircraft.' },
    hawk:   { kind: 'plane', name: 'Hawk Trainer',       price: 1500, hp: 380, minSpeed: 22, maxSpeed: 60, radius: 3, respawn: 40, main: 'pmg', alt: 'lbomb', ceiling: 110, desc: 'Cheap, nimble and fast. Light bombs reload quickly.' },
    warthog: { kind: 'plane', name: 'Warthog Gunship',   price: 5500, hp: 900, minSpeed: 24, maxSpeed: 46, radius: 4, respawn: 40, main: 'gattling', alt: 'procket', ceiling: 100, desc: 'Armored ground-attack plane with a huge cannon and rockets.' },
    biplane: { kind: 'plane', name: 'Dragonfly Biplane', price: 800, hp: 320, minSpeed: 18, maxSpeed: 42, radius: 3, respawn: 40, main: 'pmg', alt: 'lbomb', ceiling: 90, desc: 'Cheap, slow and very nimble. A classic.' },
    twin:   { kind: 'plane', name: 'Mosquito Twin',      price: 3500, hp: 560, minSpeed: 26, maxSpeed: 64, radius: 3.6, respawn: 40, main: 'jmg', alt: 'pbomb', ceiling: 115, desc: 'Fast twin-engine fighter-bomber that drops bombs in pairs.' },
    dive:   { kind: 'plane', name: 'Vulture Dive Bomber', price: 4500, hp: 640, minSpeed: 22, maxSpeed: 50, radius: 3.6, respawn: 40, main: 'pmg', alt: 'hbomb', ceiling: 100, desc: 'Carries one huge bomb. Dive on armor and let go.' },
    stealth: { kind: 'plane', name: 'Night Raven Stealth', price: 8000, hp: 460, minSpeed: 32, maxSpeed: 78, radius: 3.4, respawn: 40, main: 'jmg', alt: 'procket', ceiling: 120, stealth: true, desc: 'The fastest plane. Bot flak only spots it within 120 m.' },
    gunboat: { kind: 'ship', name: 'Patrol Boat',       price: 0,    hp: 700,  speed: 16, turn: 1.2,  radius: 4,  len: 10, respawn: 40,  main: 'sgun', alt: 'vmg', desc: 'Fast little boat with a deck gun and a machine gun.' },
    destroyer: { kind: 'ship', name: 'Destroyer',       price: 3500, hp: 2200, speed: 11, turn: 0.7,  radius: 7,  len: 20, respawn: 60,  main: 'navalgun', alt: 'flak', desc: 'Naval gun plus flak: hunts boats and swats planes.' },
    battleship: { kind: 'ship', name: 'Battleship',     price: 7500, hp: 4200, speed: 7,  turn: 0.45, radius: 10, len: 30, respawn: 90,  main: 'bigguns', alt: 'flak', desc: 'Huge main battery that shells ships and the coast from far away.' },
    carrier: { kind: 'ship', name: 'Aircraft Carrier',  price: 9000, hp: 5200, speed: 6,  turn: 0.35, radius: 11, len: 34, respawn: 120, main: 'flak', alt: 'flak', carrier: true, desc: 'Floating air base: your team can launch planes off its deck.' },
    kestrel: { kind: 'plane', name: 'Kestrel Fighter',   price: 2500, hp: 480, minSpeed: 24, maxSpeed: 66, radius: 3.2, respawn: 40, main: 'quadmg', alt: 'procket', ceiling: 115, desc: 'Nimble dogfighter with four fast wing guns and rockets.' },
    albatross: { kind: 'plane', name: 'Albatross Seaplane', price: 2200, hp: 600, minSpeed: 20, maxSpeed: 46, radius: 3.8, respawn: 40, main: 'pmg', alt: 'torp', ceiling: 95, desc: 'Floatplane that drops torpedoes: wrecks ships and armor.' },
    comet:  { kind: 'plane', name: 'Comet Rocket Plane',  price: 6500, hp: 340, minSpeed: 40, maxSpeed: 92, radius: 3, respawn: 40, main: 'jmg', alt: 'procket', ceiling: 130, desc: 'The fastest thing in the sky. Fragile.' },
    titan:  { kind: 'plane', name: 'Titan Gunship',       price: 8500, hp: 1600, minSpeed: 18, maxSpeed: 34, radius: 5, respawn: 45, main: 'gattling', alt: 'hbomb', ceiling: 90, desc: 'Slow flying fortress: huge cannon and heavy bombs.' },
    colossus: { kind: 'plane', name: 'Colossus Bomber',   price: 10000, hp: 1800, minSpeed: 18, maxSpeed: 36, radius: 5.5, respawn: 50, main: 'pmg', alt: 'carpet', ceiling: 100, desc: 'Four-engine bomber that carpet-bombs 5 bombs at once.' },
    flak:   { kind: 'aa',    name: 'Flak Cannon',        price: 0,    hp: 1400,  radius: 1.8, scale: 1, respawn: 45, main: 'flak', alt: 'flak', desc: 'Fixed anti-aircraft gun. Shells burst near planes.' },
    apc:    { kind: 'tank',  name: 'Badger Armored Car', price: 2000, hp: 700, speed: 15, turn: 2.1, radius: 1.7, scale: 0.78, respawn: 30, main: 'acannon', alt: 'vmg', desc: 'Fastest thing on wheels. Rapid autocannon, light armor.' },
    rtank:  { kind: 'tank',  name: 'Hailstorm Rocket Tank', price: 5500, hp: 1100, speed: 9, turn: 1.3, radius: 2.1, scale: 1, respawn: 30, main: 'trockets', alt: 'vmg', desc: 'Fires a rack of four rockets at once. Wrecks groups.' },
    arty:   { kind: 'tank',  name: 'Thunder Artillery',  price: 6500, hp: 1000, speed: 6.5, turn: 1, radius: 2.2, scale: 1.05, respawn: 30, main: 'howitzer', alt: 'vmg', desc: 'Huge long-range shells with a massive blast. Slow to reload.' },
    behemoth: { kind: 'tank', name: 'Behemoth Super-Heavy', price: 9500, hp: 3400, speed: 4.2, turn: 0.6, radius: 2.9, scale: 1.4, respawn: 35, main: 'scannon', alt: 'vmg', desc: 'A walking fortress: twin siege cannons and the most armor in the game.' },
    mustang: { kind: 'plane', name: 'Mustang Escort',     price: 3000, hp: 500, minSpeed: 24, maxSpeed: 68, radius: 3.2, respawn: 40, main: 'quadmg', alt: 'lbomb', ceiling: 115, desc: 'Long-range prop fighter: four guns and a light bomb.' },
    corsair: { kind: 'plane', name: 'Corsair Navy Fighter', price: 4200, hp: 620, minSpeed: 22, maxSpeed: 60, radius: 3.6, respawn: 40, main: 'pmg', alt: 'procket', ceiling: 110, desc: 'Bent gull wings, a tough airframe and rockets for ships and armor.' },
    raptor: { kind: 'plane', name: 'Raptor Strike Jet',   price: 9000, hp: 600, minSpeed: 34, maxSpeed: 82, radius: 3.4, respawn: 40, main: 'rmg', alt: 'pbomb', ceiling: 125, desc: 'Twin-tail jet with a rotary nose gun and paired bombs.' },
    zephyr: { kind: 'plane', name: 'Zephyr Jet Bomber',   price: 11000, hp: 1300, minSpeed: 28, maxSpeed: 60, radius: 5, respawn: 50, main: 'jmg', alt: 'salvo', ceiling: 120, desc: 'Big, fast jet bomber that drops a salvo of three bombs.' },
    corvette: { kind: 'ship', name: 'Corvette',           price: 2000, hp: 1300, speed: 14, turn: 1, radius: 5, len: 14, respawn: 45, main: 'sgun', alt: 'flak', desc: 'Quick little warship with a deck gun and flak.' },
    cruiser: { kind: 'ship', name: 'Heavy Cruiser',       price: 6000, hp: 3200, speed: 9, turn: 0.55, radius: 8.5, len: 25, respawn: 75, main: 'navalgun', alt: 'flak', desc: 'Two gun turrets and thick armor. Between a destroyer and a battleship.' },
    frigate: { kind: 'ship', name: 'Missile Frigate',     price: 8000, hp: 2600, speed: 10, turn: 0.6, radius: 7.5, len: 22, respawn: 70, main: 'smissile', alt: 'flak', desc: 'Fires missiles in pairs that hit hard at long range.' },
    bomber: { kind: 'plane', name: 'Thunderbolt Bomber', price: 7000, hp: 1100, minSpeed: 20, maxSpeed: 40, radius: 4.2, respawn: 40, main: 'pmg', alt: 'salvo', ceiling: 100, desc: 'Slow and tough. Drops a salvo of three bombs.' },
  };
  const kindOf = (v) => VEHICLES[v.type].kind;
  // Bigger vehicles are worth more. A Battle Tank is 250 points; every extra 200 HP of armor adds 25.
  // Coins scale the same way (a biplane ~45, a carrier ~240).
  function vehReward(type) {
    const V = VEHICLES[type], base = V.kind === 'tank' ? 250 : 200, from = V.kind === 'tank' ? 1400 : 600;
    return { pts: base + Math.max(0, Math.round((V.hp - from) / 200)) * 25, coins: Math.round((30 + V.hp / 25) / 5) * 5 };
  }
  const PERSONAL_COOLDOWN = 45;
  const VEH_IDS = Object.keys(VEHICLES);

  // ---------- Cosmetics ----------
  // Bought with coins in the Shop. Everyone in the match sees them.
  const COSMETICS = {
    hat: {
      helmet: { name: 'Combat Helmet', price: 0 }, beret: { name: 'Beret', price: 400 }, cap: { name: 'Field Cap', price: 300 },
      bandana: { name: 'Bandana', price: 500 }, cowboy: { name: 'Cowboy Hat', price: 1200 }, tophat: { name: 'Top Hat', price: 2000 },
      viking: { name: 'Viking Helmet', price: 2500 }, crown: { name: 'Golden Crown', price: 6000 },
      beanie: { name: 'Beanie', price: 350 }, ushanka: { name: 'Ushanka', price: 900 }, pilot: { name: 'Pilot Cap', price: 1100 },
      santa: { name: 'Santa Hat', price: 1500 }, pirate: { name: 'Pirate Hat', price: 2200 }, goldhelm: { name: 'Gold Helmet', price: 4500 },
    },
    face: {
      none: { name: 'Clean', price: 0 }, paint: { name: 'War Paint', price: 300 }, shades: { name: 'Sunglasses', price: 500 },
      mustache: { name: 'Mustache', price: 600 }, beard: { name: 'Beard', price: 900 }, gasmask: { name: 'Gas Mask', price: 1500 },
      skull: { name: 'Skull Mask', price: 2500 }, eyepatch: { name: 'Eyepatch', price: 800 },
      balaclava: { name: 'Balaclava', price: 700 }, goggles: { name: 'Aviator Goggles', price: 1000 }, monocle: { name: 'Monocle', price: 1200 },
      nvg: { name: 'Night Vision', price: 3000 },
    },
    camo: {
      team: { name: 'Team Colors', price: 0 }, woodland: { name: 'Woodland', price: 800 }, desert: { name: 'Desert', price: 800 },
      urban: { name: 'Urban', price: 1000 }, arctic: { name: 'Arctic', price: 1000 }, tiger: { name: 'Tiger Stripe', price: 2500 },
      gold: { name: 'Gold Plated', price: 8000 },
      jungle: { name: 'Jungle', price: 900 }, navy: { name: 'Navy Blue', price: 1200 }, night: { name: 'Night Ops', price: 1500 },
      crimson: { name: 'Crimson', price: 2000 }, diamond: { name: 'Diamond', price: 12000 },
    },
    gun: {
      standard: { name: 'Factory', price: 0 }, olive: { name: 'Olive Drab', price: 300 }, sand: { name: 'Sand', price: 300 },
      chrome: { name: 'Chrome', price: 2000 }, gold: { name: 'Gold', price: 5000 }, neon: { name: 'Neon', price: 3000 },
      carbon: { name: 'Carbon Black', price: 800 }, ruby: { name: 'Ruby', price: 2500 }, ice: { name: 'Ice', price: 3000 },
      lava: { name: 'Lava', price: 3500 }, diamond: { name: 'Diamond', price: 7000 },
    },
    // Accessories worn on the body.
    gear: {
      none: { name: 'Nothing', price: 0 }, scarf: { name: 'Scarf', price: 400 }, bandolier: { name: 'Bandolier', price: 600 },
      radio: { name: 'Field Radio', price: 900 }, medals: { name: 'Medals', price: 1200 }, cape: { name: 'Officer Cape', price: 2000 },
      parrot: { name: 'Pet Parrot', price: 3500 }, jetpack: { name: 'Jetpack (looks only)', price: 5000 },
    },
  };
  const COS_SLOTS = Object.keys(COSMETICS);
  function cleanCos(c) {
    const out = {};
    for (const slot of COS_SLOTS) out[slot] = c && COSMETICS[slot][c[slot]] ? c[slot] : Object.keys(COSMETICS[slot])[0];
    return out;
  }
  function randomCos(rnd) {
    const pick = (slot, chance) => { const ids = Object.keys(COSMETICS[slot]); return rnd() < chance ? ids[1 + ((rnd() * (ids.length - 1)) | 0)] : ids[0]; };
    return { hat: pick('hat', 0.3), face: pick('face', 0.45), camo: 'team', gun: pick('gun', 0.2), gear: pick('gear', 0.25) };
  }

  // ---------- Roles ----------
  // Picked on the deploy screen. Only Drivers drive tanks and only Pilots fly planes.
  const ROLES = {
    assault: { name: 'Assault', icon: '⚔', hp: 120, desc: '120 health. Built for the front line.' },
    sniper:  { name: 'Sniper',  icon: '◎', hp: 100, desc: 'Headshots ×2.3, steadier scope. Bots only spot you up close unless you fire.' },
    medic:   { name: 'Medic',   icon: '✚', hp: 100, desc: 'Heals nearby teammates. Your own health comes back faster.' },
    driver:  { name: 'Driver',  icon: '▣', hp: 100, desc: 'Can drive tanks and ships. Your tank takes 20% less damage and repairs itself.' },
    pilot:   { name: 'Pilot',   icon: '✈', hp: 100, desc: 'Can fly planes. Your plane has 25% more armor and faster bombs.' },
    grenadier: { name: 'Grenadier', icon: '◉', hp: 100, desc: 'Unlimited hand grenades (F) plus your gun and a pistol.' },
    flak:    { name: 'Flak Gunner', icon: '✷', hp: 100, desc: 'Mans flak cannons near your HQ and outposts to shoot down enemy planes.' },
  };
  const ROLE_IDS = Object.keys(ROLES);
  const roleFor = (kind) => (kind === 'plane' ? 'pilot' : kind === 'aa' ? 'flak' : 'driver'); // Drivers drive tanks and ships
  const anyRole = (kind) => kind === 'aa' || kind === 'ship'; // anyone can man a flak gun or captain a ship
  // How close you have to be to climb in: big ships can be boarded from the shore.
  const enterRange = (type) => { const V = VEHICLES[type]; return V.kind === 'plane' ? 7 : V.kind === 'ship' ? V.radius + 20 : 5.5; };

  // ---------- 1v1 recruits ----------
  const RECRUITS = {
    rifleman:  { name: 'Rifleman',       cost: 100, gun: 'rifle' },
    sniper:    { name: 'Sniper',         cost: 160, gun: 'sniper' },
    gunner:    { name: 'Heavy Gunner',   cost: 200, gun: 'lmg' },
    rocketeer: { name: 'Rocket Trooper', cost: 260, gun: 'rocket' },
    tank:      { name: 'Tank + crew',    cost: 650, veh: 'tank' },
    plane:     { name: 'Bomber + pilot', cost: 850, veh: 'plane' },
  };
  const RECRUIT_IDS = Object.keys(RECRUITS);
  const MAX_RECRUITS = 12;
  const ORDERS = ['follow', 'attack', 'defend'];

  // ---------- Maps ----------
  // Ground is y = 0. Team 0 (blue) on -x, team 1 (red) on +x. Boxes: [x, z, w (x size), d (z size), h, kind].
  // `quarter` boxes sit at x < 0, z < 0 and are mirrored over both axes; `center` boxes are mirrored over z only.
  const MAP_DEFS = {
    fields: {
      name: 'Green Farm', theme: 'grass', hx: 100, hz: 55, flagX: 72, spawn: [82, 96, 24],
      lanes: [-32, 0, 32], laneXs: [-75, -50, -25, 0, 25, 50, 75],
      quarter: [
        [-78, -10, 2, 8, 2.2, 'hay'], [-52, -16, 3, 3, 9, 'silo'], [-58, -16, 3, 2, 1.4, 'hay'], [-40, -20, 10, 8, 5, 'barn'],
        [-65, -5, 2, 2, 1.4, 'hay'], [-70, -28, 2, 2, 2.2, 'hay'], [-48, -38, 2.5, 2.5, 1.4, 'hay'],
        [-62, -37, 6, 0.3, 1.1, 'fence'], [-20, -6, 2, 2, 1.4, 'hay'], [-28, -12, 0.3, 6, 1.1, 'fence'],
        [-30, -46, 10, 2, 1.4, 'hay'], [-88, -40, 8, 8, 4.5, 'barn'], [-12, -24, 4, 4, 2.2, 'hay'],
        [-85, -26, 0.3, 6, 1.1, 'fence'], [-60, -48, 3, 3, 2.2, 'hay'],
        [-45, -8, 6, 3.5, 2.4, 'wreck'], [-75, -45, 3, 3, 1, 'rubble'], [-20, -40, 7, 4, 1.4, 'pwreck'],
      ],
      center: [[0, -14, 6, 4, 2.4, 'wreck'], [0, -4, 2, 2, 1.4, 'hay'], [0, -44, 7, 4, 1.4, 'pwreck'], [8, -22, 3, 3, 1, 'rubble']],
      pads: [['tank', -91, -31], ['tank', -91, 31], ['tank', -78, -46], ['tank', -78, 46]],
    },
    desert: {
      // Wide open sand: no cover at all.
      name: 'Desert Flats', theme: 'sand', hx: 125, hz: 70, flagX: 92, spawn: [104, 120, 28],
      lanes: [-38, 0, 38], laneXs: [-100, -75, -50, -25, 0, 25, 50, 75, 100],
      quarter: [],
      center: [],
      pads: [['tank', -112, -33], ['tank', -112, 33], ['tank', -112, -50], ['tank', -112, 50]],
    },
    coast: {
      // Two coasts with open ocean between them; soldiers and tanks cross on two causeways, ships fight in the water.
      name: 'Ocean Front', theme: 'ocean', hx: 120, hz: 80, flagX: 90, spawn: [100, 116, 28],
      lanes: [-45, 45], laneXs: [-90, -70, -45, -20, 0, 20, 45, 70, 90],
      water: { x: 50, bridge: 6 },
      quarter: [
        [-78, -10, 2, 8, 3, 'concrete'], [-62, -30, 6, 1, 1.1, 'sandbag'], [-64, -8, 1, 6, 1.1, 'sandbag'], [-70, -55, 10, 8, 5, 'building'],
        [-85, -35, 3, 3, 2.2, 'crate'], [-95, -60, 8, 8, 4.5, 'building'], [-66, -20, 2.5, 2.5, 1.4, 'crate'], [-74, -66, 6, 3.5, 2.4, 'wreck'],
      ],
      center: [],
      pads: [['tank', -105, -40], ['tank', -105, 40]],
      ships: [['gunboat', -42, -24], ['gunboat', -42, 24], ['destroyer', -40, 0], ['battleship', -30, -32], ['carrier', -30, -66]],
    },
    dday: {
      // Beach landing: sea on the west, a beach full of obstacles, a seawall, then bunkers, trenches and a village.
      // Only used by the D-Day mode. `center` boxes are mirrored over z only, so the layout runs west to east.
      name: 'D-Day Beach', theme: 'beach', modeOnly: 'dday', noAir: true, noTrench: true, hx: 110, hz: 70, flagX: 90, spawn: [68, 74, 58],
      lanes: [-40, 0, 40], laneXs: [-70, -50, -30, -10, 10, 30, 50, 70, 90],
      scale: 1.4, sea: { x0: -110, x1: -75 }, mines: 40, seawallX: -40, capture: 7,
      quarter: [],
      center: [
        // beach obstacles
        [-68, -12, 1.6, 1.6, 1.4, 'hedgehog'], [-64, -28, 1.6, 1.6, 1.4, 'hedgehog'], [-60, -6, 1.6, 1.6, 1.4, 'hedgehog'], [-56, -20, 1.6, 1.6, 1.4, 'hedgehog'],
        [-52, -33, 1.6, 1.6, 1.4, 'hedgehog'], [-66, -50, 1.6, 1.6, 1.4, 'hedgehog'], [-58, -57, 1.6, 1.6, 1.4, 'hedgehog'], [-70, -30, 1.6, 1.6, 1.4, 'hedgehog'],
        [-62, -64, 1.6, 1.6, 1.4, 'hedgehog'], [-48, -16, 1.6, 1.6, 1.4, 'hedgehog'], [-72, -60, 1.6, 1.6, 1.4, 'hedgehog'], [-54, -46, 1.6, 1.6, 1.4, 'hedgehog'],
        [-50, -10, 0.6, 8, 0.9, 'wire'], [-50, -24, 0.6, 8, 0.9, 'wire'], [-50, -55, 0.6, 10, 0.9, 'wire'], [-46, -64, 0.6, 6, 0.9, 'wire'],
        [-58, -46, 6, 3.5, 2.4, 'wreck'], [-66, -20, 7, 4, 1.4, 'pwreck'],
        // seawall with gaps at the lanes
        [-40, -57, 2, 26, 2.2, 'concrete'], [-40, -20, 2, 32, 2.2, 'concrete'],
        // bluff: bunkers, trenches, nests
        [-25, -15, 6, 6, 3, 'pillbox'], [-25, -54, 6, 6, 3, 'pillbox'], [2, -28, 6, 6, 3, 'pillbox'], [25, -12, 6, 6, 3, 'pillbox'], [30, -56, 6, 6, 3, 'pillbox'],
        [-13.7, -20, 0.9, 32, 1.3, 'trench'], [-10.3, -20, 0.9, 32, 1.3, 'trench'], [-13.7, -57, 0.9, 26, 1.3, 'trench'], [-10.3, -57, 0.9, 26, 1.3, 'trench'],
        [16.3, -20, 0.9, 32, 1.3, 'trench'], [19.7, -20, 0.9, 32, 1.3, 'trench'], [16.3, -57, 0.9, 26, 1.3, 'trench'], [19.7, -57, 0.9, 26, 1.3, 'trench'],
        [40, -22, 1, 5, 1.1, 'sandbag'], [46, -46, 5, 1, 1.1, 'sandbag'], [8, -8, 5, 1, 1.1, 'sandbag'], [55, -28, 1, 5, 1.1, 'sandbag'], [-35, -30, 3, 3, 1, 'rubble'],
        // village
        [72, -15, 10, 8, 6, 'building'], [86, -32, 12, 10, 7, 'building'], [70, -52, 8, 8, 5, 'building'], [98, -14, 8, 10, 6, 'building'], [92, -58, 10, 8, 6, 'building'],
      ],
      pads: [],
    },
    ladder: {
      // A mountain-top plateau with sheer cliffs at both ends: each team climbs up on ladders at the start.
      name: 'Ladder Addition', theme: 'snow', cliffs: 30, noAir: true, hx: 95, hz: 60, flagX: 70, spawn: [86, 91, 48],
      lanes: [-30, 0, 30], laneXs: [-70, -50, -30, -10, 10, 30, 50, 70],
      quarter: [
        [-55, -20, 12, 8, 9, 'cliff'], [-30, -46, 16, 10, 12, 'cliff'], [-76, -42, 10, 8, 8, 'cliff'], [-12, -36, 8, 6, 6, 'cliff'],
        [-45, -5, 2.5, 2.5, 1.8, 'boulder'], [-20, -22, 2.5, 2, 1.5, 'boulder'], [-66, -30, 2, 2, 1.4, 'boulder'],
        [-62, -8, 1, 6, 1.1, 'sandbag'], [-36, -30, 6, 1, 1.1, 'sandbag'], [-16, -52, 3, 3, 1, 'rubble'], [-80, -18, 6, 3.5, 2.4, 'wreck'],
      ],
      center: [
        // a ruined fort on the summit, open at both ends
        [0, -12, 14, 1.2, 3.5, 'concrete'], [-7, -8.5, 1.2, 6, 3.5, 'concrete'], [7, -8.5, 1.2, 6, 3.5, 'concrete'],
        [0, -26, 3, 3, 1, 'rubble'], [0, -48, 10, 8, 10, 'cliff'],
      ],
      pads: [['tank', -82, -30], ['tank', -82, 30]],
    },
    town: {
      name: 'Mountain Pass', theme: 'snow', hx: 90, hz: 60, flagX: 68, spawn: [76, 86, 22],
      lanes: [-30, 0, 30], laneXs: [-60, -40, -20, 0, 20, 40, 60],
      quarter: [
        [-55, -15, 14, 8, 14, 'cliff'], [-25, -16, 12, 6, 10, 'cliff'], [-50, -50, 24, 12, 22, 'cliff'], [-15, -50, 14, 10, 16, 'cliff'],
        [-80, -46, 10, 10, 12, 'cliff'], [-38, -24, 2.5, 2.5, 1.8, 'boulder'], [-65, -4, 2.5, 2, 1.5, 'boulder'], [-20, -5, 2, 2, 1.4, 'boulder'],
        [-75, -12, 2, 8, 1.1, 'sandbag'], [-40, -38, 6, 3.5, 2.4, 'wreck'], [-62, -36, 7, 4, 1.4, 'pwreck'], [-70, -24, 3, 3, 1, 'rubble'],
      ],
      center: [[0, -14, 10, 8, 12, 'cliff'], [0, -48, 16, 10, 20, 'cliff'], [0, -5, 2, 2, 1, 'rubble'], [-6, -26, 3, 2.5, 1.8, 'boulder']],
      pads: [['tank', -84, -29], ['tank', -84, 29], ['tank', -70, -42], ['tank', -70, 42]],
    },
    city: {
      // Bombed-out city: the lanes are streets between blocks of ruined buildings, with a tall tower in the middle.
      name: 'Ruined City', theme: 'city', hx: 100, hz: 60, flagX: 74, spawn: [84, 96, 24],
      lanes: [-34, 0, 34], laneXs: [-75, -50, -25, 0, 25, 50, 75],
      quarter: [
        [-68, -17, 14, 12, 10, 'building'], [-45, -17, 12, 14, 7, 'building'], [-22, -17, 10, 10, 12, 'building'],
        [-62, -50, 16, 12, 9, 'building'], [-32, -52, 12, 10, 14, 'building'], [-10, -48, 8, 8, 6, 'building'],
        [-55, -27, 4, 1, 1.2, 'concrete'], [-35, -6, 1, 4, 1.2, 'concrete'], [-12, -28, 6, 2.6, 2.6, 'container'], [-80, -7, 2, 2, 1.4, 'crate'],
        [-42, -42, 6, 3.5, 2.4, 'wreck'], [-72, -42, 3, 3, 1, 'rubble'], [-25, -29, 3, 3, 1, 'rubble'], [-52, -6, 1, 4, 1.1, 'sandbag'],
        [-82, -50, 3, 3, 1, 'rubble'], [-58, -38, 2, 2, 1.4, 'crate'], [-18, -6, 4, 1, 1.2, 'concrete'],
      ],
      center: [[0, -17, 12, 12, 16, 'building'], [0, -50, 10, 10, 8, 'building'], [0, -6, 2.6, 6, 2.6, 'container'], [6, -28, 3, 3, 1, 'rubble']],
      pads: [['tank', -92, -44], ['tank', -92, 44], ['tank', -80, -46], ['tank', -80, 46]],
    },
    jungle: {
      // Thick jungle: big trees everywhere, huts, a crashed plane and an overgrown temple in the middle.
      name: 'Jungle Ridge', theme: 'jungle', hx: 105, hz: 60, flagX: 78, spawn: [88, 100, 24],
      lanes: [-32, 0, 32], laneXs: [-80, -60, -40, -20, 0, 20, 40, 60, 80],
      quarter: [
        [-75, -14, 1.4, 1.4, 9, 'jtree'], [-66, -22, 1.6, 1.6, 10, 'jtree'], [-58, -10, 1.4, 1.4, 8, 'jtree'], [-48, -20, 1.8, 1.8, 11, 'jtree'],
        [-40, -12, 1.4, 1.4, 9, 'jtree'], [-30, -22, 1.6, 1.6, 10, 'jtree'], [-20, -12, 1.4, 1.4, 8, 'jtree'], [-12, -22, 1.6, 1.6, 9, 'jtree'],
        [-78, -44, 1.6, 1.6, 10, 'jtree'], [-62, -52, 1.8, 1.8, 11, 'jtree'], [-50, -42, 1.4, 1.4, 9, 'jtree'], [-36, -50, 1.6, 1.6, 10, 'jtree'],
        [-22, -44, 1.4, 1.4, 8, 'jtree'], [-10, -52, 1.6, 1.6, 10, 'jtree'], [-84, -24, 1.4, 1.4, 9, 'jtree'],
        [-60, -40, 8, 7, 4, 'building'], [-28, -54, 7, 6, 3.5, 'building'], [-70, -38, 2.5, 2.5, 1.8, 'boulder'], [-44, -6, 2.5, 2, 1.5, 'boulder'],
        [-22, -27, 7, 4, 1.4, 'pwreck'], [-55, -27, 6, 1, 1.1, 'sandbag'], [-16, -36, 2.5, 2.5, 1.6, 'boulder'], [-86, -8, 2, 2, 1.4, 'crate'],
      ],
      center: [
        // overgrown temple ruin, open at both ends
        [0, -12, 14, 1.2, 3.5, 'concrete'], [-7, -8.5, 1.2, 6, 3.5, 'concrete'], [7, -8.5, 1.2, 6, 3.5, 'concrete'],
        [0, -48, 10, 10, 6, 'concrete'], [0, -26, 1.6, 1.6, 10, 'jtree'], [8, -40, 1.6, 1.6, 10, 'jtree'], [-6, -20, 3, 3, 1, 'rubble'],
      ],
      pads: [['tank', -96, -30], ['tank', -96, 30]],
    },
    canyon: {
      // Red-rock canyon at sunset: rock towers break up the lines of sight, and a big mesa sits in the middle.
      name: 'Red Canyon', theme: 'canyon', hx: 110, hz: 60, flagX: 80, spawn: [90, 104, 24],
      lanes: [-30, 0, 30], laneXs: [-80, -60, -40, -20, 0, 20, 40, 60, 80],
      quarter: [
        [-60, -16, 12, 8, 12, 'cliff'], [-35, -48, 22, 12, 20, 'cliff'], [-12, -16, 8, 6, 8, 'cliff'], [-80, -48, 14, 10, 16, 'cliff'],
        [-48, -6, 2.5, 2.5, 1.8, 'boulder'], [-25, -38, 3, 2.5, 2, 'boulder'], [-70, -34, 2, 2, 1.4, 'boulder'], [-46, -22, 6, 3.5, 2.4, 'wreck'],
        [-75, -12, 2, 8, 1.1, 'sandbag'], [-58, -52, 3, 3, 1, 'rubble'], [-20, -54, 7, 4, 1.4, 'pwreck'], [-28, -8, 2.5, 2, 1.5, 'boulder'],
      ],
      center: [[0, -15, 8, 10, 10, 'cliff'], [0, -46, 18, 12, 22, 'cliff'], [5, -5, 2, 2, 1, 'rubble'], [-6, -24, 3, 2.5, 1.8, 'boulder']],
      pads: [['tank', -98, -30], ['tank', -98, 30], ['tank', -86, -42], ['tank', -86, 42]],
    },
    docks: {
      // Shipyard at dusk: rows of stacked shipping containers and warehouses.
      name: 'Dusk Shipyard', theme: 'docks', hx: 100, hz: 60, flagX: 74, spawn: [84, 96, 24],
      lanes: [-34, 0, 34], laneXs: [-75, -50, -25, 0, 25, 50, 75],
      quarter: [
        [-70, -14, 12, 2.6, 2.6, 'container'], [-70, -20, 6, 2.6, 5.2, 'container'], [-50, -18, 2.6, 12, 2.6, 'container'], [-30, -12, 12, 2.6, 5.2, 'container'],
        [-30, -22, 6, 2.6, 2.6, 'container'], [-14, -18, 2.6, 6, 2.6, 'container'], [-60, -48, 12, 2.6, 7.8, 'container'], [-60, -54, 12, 2.6, 5.2, 'container'],
        [-36, -48, 2.6, 12, 2.6, 'container'], [-15, -50, 12, 2.6, 5.2, 'container'], [-85, -48, 16, 12, 8, 'building'],
        [-45, -29, 2, 2, 1.4, 'crate'], [-22, -42, 2, 2, 1.4, 'crate'], [-80, -8, 2, 2, 1.4, 'crate'], [-40, -6, 4, 1, 1.2, 'concrete'], [-62, -28, 1, 5, 1.1, 'sandbag'],
      ],
      center: [[0, -16, 2.6, 12, 5.2, 'container'], [0, -50, 20, 10, 9, 'building'], [6, -28, 2, 2, 1.4, 'crate'], [-5, -40, 6, 2.6, 2.6, 'container']],
      pads: [['tank', -91, -31], ['tank', -91, 31]],
    },
  };

  // Every map is laid out on a base grid and scaled up (positions only; objects keep their size).
  // A map can keep its own scale (D-Day is balanced for its original size).
  const MAP_SCALE = 2;
  function scaleDef(d0) {
    const S = d0.scale || MAP_SCALE, sc = (a) => a.map(([x, z, ...r]) => [x * S, z * S, ...r]);
    return Object.assign({}, d0, {
      scale: S, hx: d0.hx * S, hz: d0.hz * S, flagX: d0.flagX * S, spawn: [d0.spawn[0] * S, d0.spawn[1] * S, d0.spawn[2] * S],
      lanes: d0.lanes.map((z) => z * S), laneXs: d0.laneXs.map((x) => x * S),
      quarter: sc(d0.quarter), center: sc(d0.center), pads: d0.pads.map(([t, x, z]) => [t, x * S, z * S]),
      water: d0.water ? { x: d0.water.x * S, bridge: d0.water.bridge } : null, sea: d0.sea ? { x0: d0.sea.x0 * S, x1: d0.sea.x1 * S } : null, ships: (d0.ships || []).map(([t, x, z]) => [t, x * S, z * S]),
    });
  }

  function compileMap(id) {
    const d = scaleDef(MAP_DEFS[id]);
    const boxes = [];
    const add = (x, z, w, dd, h, kind) => boxes.push({ x, z, w, d: dd, h, kind });
    add(0, -d.hz - 1, d.hx * 2 + 4, 2, 7, 'wall');
    add(0, d.hz + 1, d.hx * 2 + 4, 2, 7, 'wall');
    add(-d.hx - 1, 0, 2, d.hz * 2, 7, 'wall');
    add(d.hx + 1, 0, 2, d.hz * 2, 7, 'wall');
    for (const [x, z, w, dd, h, k] of d.quarter) { add(x, z, w, dd, h, k); add(x, -z, w, dd, h, k); add(-x, z, w, dd, h, k); add(-x, -z, w, dd, h, k); }
    for (const [x, z, w, dd, h, k] of d.center) { add(x, z, w, dd, h, k); add(x, -z, w, dd, h, k); }
    for (const b of boxes) {
      b.minx = b.x - b.w / 2; b.maxx = b.x + b.w / 2;
      b.minz = b.z - b.d / 2; b.maxz = b.z + b.d / 2;
      b.miny = 0; b.maxy = b.h;
    }
    // Trench lines: two low parallel walls in front of each team's outposts, with gaps at every lane.
    const trenches = [];
    const lanesSorted = d.lanes.slice().sort((a, b) => a - b);
    const edges = [-d.hz + 4, ...lanesSorted.flatMap((l) => [l - 5, l + 5]), d.hz - 4];
    const probe = { boxes: boxes.slice() };
    for (const sx of d.noTrench ? [] : [-1, 1]) {
      const tx = sx * (d.water ? d.water.x + 6 : d.flagX * 0.3); // on the shore when there's an ocean
      for (let i = 0; i < edges.length; i += 2) {
        const z0 = edges[i], z1 = edges[i + 1];
        if (z1 - z0 < 4) continue;
        // Split the line into clear runs so it bends around barns, cliffs and wrecks.
        let runStart = null;
        for (let z = z0; z <= z1 + 1; z += 1) {
          const ok = z <= z1 && !blocked(probe, tx, z, 2.2);
          if (ok && runStart === null) runStart = z;
          if (!ok && runStart !== null) {
            const a0 = runStart, a1 = z - 1;
            if (a1 - a0 >= 4) {
              trenches.push({ x: tx, z0: a0, z1: a1 });
              for (const off of [-1.7, 1.7]) {
                const b = { x: tx + off, z: (a0 + a1) / 2, w: 0.9, d: a1 - a0, h: 1.3, kind: 'trench' };
                b.minx = b.x - b.w / 2; b.maxx = b.x + b.w / 2; b.minz = b.z - b.d / 2; b.maxz = b.z + b.d / 2; b.miny = 0; b.maxy = b.h;
                boxes.push(b);
              }
            }
            runStart = null;
          }
        }
      }
    }
    // Air base: a runway behind each team's wall (outside the battlefield). Planes park at its south end, facing north.
    const air = [0, 1].map((t) => ({ x: (t ? 1 : -1) * (d.hx + 45), z0: -(d.hz - 6), z1: d.hz - 6 }));
    const pads = [0, 1].map((t) => [
      ...d.pads.filter(([type]) => type === 'tank').map(([type, x, z]) => ({ type, x: t ? -x : x, z, yaw: t ? Math.PI / 2 : -Math.PI / 2 })),
      ...(d.noAir ? [] : [0, 24, 42].flatMap((dz) => [
        { type: 'plane', x: air[t].x, z: air[t].z0 + 6 + dz, yaw: Math.PI, air: true },
        { type: 'plane', x: air[t].x + (t ? 1 : -1) * 14, z: air[t].z0 + 6 + dz, yaw: Math.PI, air: true },
      ])),
    ]);
    for (let t = 0; t < 2; t++) for (const [type, x, z] of d.ships) pads[t].push({ type, x: t ? -x : x, z, yaw: t ? Math.PI / 2 : -Math.PI / 2, ship: true });
    const compiled = Object.assign({}, d, { id, boxes, base: [{ x: -d.flagX, z: 0 }, { x: d.flagX, z: 0 }], pads, air, trenches });
    if (d.water) compiled.water = { x0: -d.water.x, x1: d.water.x, bridges: d.lanes.slice(), bw: d.water.bridge };
    if (d.sea) compiled.water = { x0: d.sea.x0, x1: d.sea.x1, bridges: [], bw: 0 }; // one-sided sea (D-Day)
    // D-Day objective: a flag at the far end of the village with a capture ring around it.
    if (d.capture) compiled.capture = { x: d.flagX, z: 0, r: d.capture };
    // Landmines buried in the beach sand, the same for everyone (seeded). The lanes up the beach are mostly clear.
    compiled.mines = [];
    if (d.mines) {
      let seed = 1337; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
      const x0 = d.sea.x1 + 7, x1 = d.seawallX * d.scale - 5;
      for (let i = 0; i < d.mines * 30 && compiled.mines.length < d.mines; i++) {
        const x = x0 + rnd() * (x1 - x0), z = (rnd() - 0.5) * 2 * (d.hz - 3);
        if (d.lanes.some((l) => Math.abs(z - l) < 5) && rnd() < 0.85) continue;
        if (blocked(compiled, x, z, 1.2) || compiled.mines.some((m) => Math.hypot(m.x - x, m.z - z) < 4)) continue;
        compiled.mines.push({ x, z });
      }
    }
    // Forward outposts: two spawn points per team, halfway to the middle on the outer lanes.
    compiled.outposts = [0, 1].map((t) => [d.lanes[0], d.lanes[d.lanes.length - 1]].map((lz) => {
      const sx = t ? 1 : -1;
      for (let r = 0; r < 30; r += 1.5) for (let a = 0; a < 6.28; a += 0.7) {
        const ox = d.water ? Math.max(d.flagX * 0.45, d.water.x + 12) : d.flagX * 0.45; // outposts stay on land
        const x = sx * ox + Math.cos(a) * r, z = lz * 0.8 + Math.sin(a) * r;
        if (!blocked(compiled, x, z, 2.5) && !inWater(compiled, x, z)) return { x, z };
      }
      return { x: sx * d.flagX * 0.45, z: lz };
    }));
    // Flak sites: two by the HQ, one behind each outpost.
    for (let t = 0; t < 2; t++) {
      const sx = t ? 1 : -1;
      const spots = [[sx * (d.spawn[0] - 6), -d.spawn[2] * 0.6], [sx * (d.spawn[0] - 6), d.spawn[2] * 0.6], ...compiled.outposts[t].map((o) => [o.x + sx * 8, o.z])];
      for (const [x, z] of spots) {
        let px = x, pz = z;
        for (let k = 0; k < 20 && blocked(compiled, px, pz, 2.5); k++) { px += sx * 2; pz += (k % 2 ? 2 : -2); }
        pads[t].push({ type: 'aa', x: px, z: pz, yaw: t ? Math.PI / 2 : -Math.PI / 2 });
      }
    }
    compiled.aa = pads.map((list) => list.filter((p) => p.type === 'aa'));
    return compiled;
  }
  const MAPS = {};
  for (const id of Object.keys(MAP_DEFS)) MAPS[id] = compileMap(id);
  const MAP_IDS = Object.keys(MAPS);
  // Normal (land) maps. Ocean Front, with its ships, is only played when someone picks it.
  const LAND_MAP_IDS = MAP_IDS.filter((id) => !MAPS[id].water && !MAPS[id].modeOnly);

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  function blocked(map, x, z, r) {
    for (const b of map.boxes) if (x > b.minx - r && x < b.maxx + r && z > b.minz - r && z < b.maxz + r) return true;
    return false;
  }

  // Highest surface under a body's footprint that it can stand on (within a step of its feet).
  function groundHeight(map, x, z, y, r) {
    let g = 0;
    for (const b of map.boxes) {
      if (x + r <= b.minx || x - r >= b.maxx || z + r <= b.minz || z - r >= b.maxz) continue;
      if (b.maxy <= y + PHYS.step && b.maxy > g) g = b.maxy;
    }
    return g;
  }

  // ---------- Water ----------
  const onCauseway = (map, z) => map.water.bridges.some((bz) => Math.abs(z - bz) < map.water.bw);
  function inWater(map, x, z) { return !!map.water && x > map.water.x0 && x < map.water.x1 && !onCauseway(map, z); }
  // Keep a ship on the water, within the band between causeways it's in (ships can't sail through them).
  function clampShip(map, p, r) {
    const W = map.water;
    p.x = clamp(p.x, W.x0 + r * 0.6, W.x1 - r * 0.6);
    const edges = [-map.hz, ...W.bridges.slice().sort((a, b) => a - b), map.hz];
    for (let i = 0; i < edges.length - 1; i++) {
      const lo = edges[i] + (i ? W.bw : 0) + r * 0.5, hi = edges[i + 1] - (i < edges.length - 2 ? W.bw : 0) - r * 0.5;
      if (p.z >= edges[i] && p.z <= edges[i + 1]) { p.z = clamp(p.z, lo, hi); return; }
    }
  }

  // Push a body (feet at p.y) out of any box it intersects horizontally.
  function collide(map, p, r) {
    for (const b of map.boxes) {
      if (p.y >= b.maxy - PHYS.step + 0.01 || p.y + PHYS.height <= b.miny) continue;
      const cx = clamp(p.x, b.minx, b.maxx), cz = clamp(p.z, b.minz, b.maxz);
      const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        p.x = cx + (dx / d) * r; p.z = cz + (dz / d) * r;
      } else {
        // Centre is inside the box: leave by the nearest face.
        const opts = [[p.x - b.minx, -1, 0], [b.maxx - p.x, 1, 0], [p.z - b.minz, 0, -1], [b.maxz - p.z, 0, 1]];
        opts.sort((a, c) => a[0] - c[0]);
        const [, ox, oz] = opts[0];
        if (ox) p.x = ox < 0 ? b.minx - r : b.maxx + r;
        else p.z = oz < 0 ? b.minz - r : b.maxz + r;
      }
    }
    p.x = clamp(p.x, -map.hx + r, map.hx - r);
    p.z = clamp(p.z, -map.hz + r, map.hz - r);
    // People and tanks can't walk into the sea: step back to the nearest shore or causeway.
    if (inWater(map, p.x, p.z)) {
      const W = map.water, opts = [[p.x - W.x0, () => (p.x = W.x0 - r)], [W.x1 - p.x, () => (p.x = W.x1 + r)]];
      for (const bz of W.bridges) opts.push([Math.abs(p.z - bz) - W.bw, () => (p.z = bz + Math.sign(p.z - bz) * (W.bw - r))]);
      opts.sort((a, c) => a[0] - c[0]);
      opts[0][1]();
    }
  }

  // True if a point is inside solid geometry (used for plane crashes).
  function solidAt(map, x, y, z) {
    if (y <= 0) return true;
    for (const b of map.boxes) if (x > b.minx && x < b.maxx && z > b.minz && z < b.maxz && y < b.maxy) return true;
    return false;
  }

  function rayBox(ox, oy, oz, dx, dy, dz, minx, miny, minz, maxx, maxy, maxz) {
    let tmin = 0, tmax = Infinity;
    const ax = [[ox, dx, minx, maxx], [oy, dy, miny, maxy], [oz, dz, minz, maxz]];
    for (const [o, d, lo, hi] of ax) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return Infinity; continue; }
      let t1 = (lo - o) / d, t2 = (hi - o) / d;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return Infinity;
    }
    return tmin;
  }

  // Distance along a normalised ray to the first wall/ground, capped at max.
  function raycastWorld(map, o, d, max) {
    let t = max;
    if (d[1] < -1e-6) { const tg = -o[1] / d[1]; if (tg < t) t = tg; }
    for (const b of map.boxes) {
      const tb = rayBox(o[0], o[1], o[2], d[0], d[1], d[2], b.minx, b.miny, b.minz, b.maxx, b.maxy, b.maxz);
      if (tb < t) t = tb;
    }
    return t;
  }

  // Hitbox of a soldier with feet at (x, y, z): body + head. Crouching lowers both.
  function rayPlayer(o, d, x, y, z, max, crouch) {
    const neck = crouch ? 0.95 : 1.42;
    const tb = rayBox(o[0], o[1], o[2], d[0], d[1], d[2], x - 0.36, y, z - 0.36, x + 0.36, y + neck, z + 0.36);
    const th = rayBox(o[0], o[1], o[2], d[0], d[1], d[2], x - 0.24, y + neck, z - 0.24, x + 0.24, y + neck + 0.48, z + 0.24);
    if (th <= max && th <= tb) return { t: th, head: true };
    if (tb <= max) return { t: tb, head: false };
    return null;
  }

  // Rough hitbox for a vehicle (axis-aligned box around it).
  function rayVehicle(o, d, v, max, pad = 0) {
    const V = VEHICLES[v.type], plane = V.kind === 'plane', r = (plane ? V.radius * 0.95 : V.radius) + pad, lo = plane ? v.y - 0.6 : v.y, hi = plane ? v.y + 1.4 : V.kind === 'ship' ? v.y + 4 + V.len * 0.12 : v.y + 2.5 * (V.scale || 1);
    const t = rayBox(o[0], o[1], o[2], d[0], d[1], d[2], v.x - r, lo - pad, v.z - r, v.x + r, hi + pad, v.z + r);
    return t <= max ? t : null;
  }

  function dirFrom(yaw, pitch) {
    const c = Math.cos(pitch);
    return [-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c];
  }

  function randomSpawn(map, team, rnd) {
    const sx = team === 0 ? -1 : 1, [x0, x1, zr] = map.spawn;
    for (let i = 0; i < 60; i++) {
      const x = sx * (x0 + rnd() * (x1 - x0)), z = (rnd() - 0.5) * 2 * zr;
      if (!blocked(map, x, z, 0.8)) return { x, y: 0, z, yaw: team === 0 ? -Math.PI / 2 : Math.PI / 2 };
    }
    return { x: sx * x1, y: 0, z: 0, yaw: team === 0 ? -Math.PI / 2 : Math.PI / 2 };
  }

  const BOT_NAMES = ['Hawk', 'Viper', 'Ghost', 'Bulldog', 'Rook', 'Maverick', 'Dutch', 'Sarge', 'Tank', 'Echo', 'Kilo', 'Bravo', 'Nomad', 'Spike', 'Rex',
    'Fox', 'Brick', 'Diesel', 'Ace', 'Hammer', 'Jinx', 'Rocco', 'Patch', 'Scout', 'Moose', 'Cobra', 'Blaze', 'Grit', 'Ranger', 'Duke', 'Mako', 'Wolf', 'Ozzy', 'Flint',
    'Bishop', 'Raven', 'Tex', 'Gunner', 'Dozer', 'Sparks', 'Junior', 'Mac', 'Hollywood', 'Lucky', 'Doc', 'Shadow', 'Chief', 'Ziggy', 'Boomer', 'Rhino'];
  const BOT_GUNS = ['carbine', 'carbine', 'smg', 'rifle', 'rifle', 'shotgun', 'dmr', 'sniper', 'lmg', 'smg', 'rifle', 'scout', 'rocket', 'gl', 'bullpup', 'pdw', 'battle', 'dbarrel', 'hmg', 'talon', 'brute', 'wasp', 'saw'];

  const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

  // ---------- Match ----------
  class Match {
    // opts: { mode, map, broadcast(type, data), send(cid, type, data), rnd? }
    constructor(opts) {
      this.mode = opts.mode in MODES ? opts.mode : 'ctf';
      this.cfg = MODES[this.mode];
      this.rnd = opts.rnd || Math.random;
      this.map = this.cfg.map ? MAPS[this.cfg.map] : MAPS[opts.map] && !MAPS[opts.map].modeOnly ? MAPS[opts.map] : MAPS[LAND_MAP_IDS[(this.rnd() * LAND_MAP_IDS.length) | 0]];
      this.broadcast = opts.broadcast;
      this.sendTo = opts.send;
      this.ents = [];
      this.vehicles = [];
      this.nextId = 1;
      this.time = 0;
      this.score = [0, 0];
      this.events = [];
      this.projectiles = [];
      this.over = false;
      this.winner = null;
      this.tickN = 0;
      this.rosterDirty = true;
      this.usedNames = new Set();
      this.cp = [300, 300];
      this.orders = ['attack', 'attack'];
      this.aiRecruitT = 0;
      this.assignT = 0;
      this.crates = [];
      this.crateT = 20;
      const B = this.map.base;
      this.flags = [0, 1].map((t) => ({ team: t, state: 0, x: B[t].x, z: B[t].z, carrier: 0, dropT: 0 }));
      if (this.mode === 'duel') {
        for (let t = 0; t < 2; t++) this.addBot(t, { commander: true, gun: 'rifle', name: 'Cmdr. ' + this.botName() });
      } else if (this.mode === 'dday') {
        // Attackers land on the beach and respawn; 150 defenders hold their posts and never come back.
        this.pool = this.cfg.attackers; this.paraPhase = 0; this.waveT = 12;
        this.minesGone = [];
        this.cap = { p: 0, st: 0 }; // seconds held, state: 0 idle, 1 capturing, 2 contested
        for (let i = 0; i < this.cfg.onField; i++) { const b = this.addBot(0); b.oneLife = true; b.skill = Math.min(0.9, b.skill + 0.12); this.pool--; }
        const guns = ['rifle', 'rifle', 'lmg', 'lmg', 'carbine', 'dmr', 'sniper', 'smg'];
        for (const post of this.ddayPosts(this.cfg.defenders)) {
          const b = this.addBot(1, { recruited: true, gun: guns[(this.rnd() * guns.length) | 0], name: 'Defender ' + this.nextId });
          Object.assign(b, { x: post.x, z: post.z, post, yaw: Math.PI / 2, prot: 0, cos: {}, skill: 0.15 + this.rnd() * 0.25 }); // dug in, but not sharpshooters // plain uniforms keep 150 soldiers cheap to draw
        }
        for (const p of this.map.aa[1]) this.spawnVehicle('flak', 1, p.x, p.z, p.yaw, { pad: p }); // the defenders' flak, manned by nearby defenders
        this.ddVehT = 6;
      } else {
        for (let t = 0; t < 2; t++) for (let i = 0; i < TEAM_SIZE; i++) this.addBot(t);
        for (let t = 0; t < 2; t++) for (const p of this.map.pads[t]) this.spawnVehicle(this.padVariant(p), t, p.x, p.z, p.yaw, { pad: p });
      }
    }

    // D-Day: boat waves from the attackers' pool, and the paratrooper drop once the first 150 defenders fall.
    // Returns true while the battle is frozen for the paratrooper cutscene.
    ddayDirector(dt) {
      const c = this.cfg;
      if (this.paraPhase === 1) {
        // Everyone holds still while the paratroopers float down.
        const k = 1 - (this.freezeUntil - this.time) / 9;
        for (const e of this.ents) if (e.para) e.y = e.alive ? Math.max(0, 70 * (1 - Math.min(1, k / 0.92))) : 0;
        this.extraTime = (this.extraTime || 0) + dt;
        if (this.time >= this.freezeUntil) { this.paraPhase = 2; for (const e of this.ents) if (e.para) { e.y = 0; e.prot = this.time + 1.5; } }
        return true;
      }
      if (this.paraPhase === 0 && this.score[0] >= c.defenders) {
        this.paraPhase = 1; this.freezeUntil = this.time + 9;
        const guns = ['rifle', 'carbine', 'smg', 'lmg', 'rifle', 'dmr'];
        for (const post of this.ddayPosts(c.paras)) {
          const b = this.addBot(1, { recruited: true, gun: guns[(this.rnd() * guns.length) | 0], name: 'Para ' + this.nextId });
          Object.assign(b, { x: post.x, z: post.z, y: 70, post, para: true, yaw: Math.PI / 2, prot: this.time + 12, cos: { hat: 'beret' }, skill: 0.15 + this.rnd() * 0.25 });
        }
        this.rosterDirty = true;
        this.events.push({ k: 'para' });
        return true;
      }
      this.checkMines();
      this.updateCapture(dt);
      this.ddayVehicles(dt);
      // Boat waves: top the beach back up to 50 attackers while the pool lasts.
      this.waveT -= dt;
      if (this.waveT <= 0 && this.pool > 0) {
        this.waveT = 12;
        const on = this.ents.filter((e) => e.team === 0 && e.alive).length;
        const n = Math.min(this.pool, Math.max(0, c.onField - on));
        for (let i = 0; i < n; i++) { const b = this.addBot(0); b.oneLife = true; b.skill = Math.min(0.9, b.skill + 0.12); b.prot = this.time + 3; this.pool--; }
        if (n) { this.rosterDirty = true; this.events.push({ k: 'wave', n }); }
      }
      return false;
    }
    // Armor and air support: each side keeps a few tanks and planes in the fight (players' own count too), crewed by bots.
    // Attacker tanks roll off landing craft onto the beach and their planes fly in from the sea; the defenders' come from behind the village.
    ddayVehicles(dt) {
      this.ddVehT -= dt;
      if (this.ddVehT > 0) return;
      this.ddVehT = 8;
      const M = this.map, want = { tank: [5, 2], plane: [3, 1] }; // [attackers, defenders]: the invasion brings most of the armor and air power
      for (let t = 0; t < 2; t++) for (const kind of ['tank', 'plane']) {
        const have = this.vehicles.filter((v) => (v.alive || v.falling) && v.team === t && kindOf(v) === kind).length;
        if (have >= want[kind][t] || (t === 0 && this.pool <= 0)) continue; // no more attacker support once the boats run out
        const type = t && kind === 'tank' ? ['tank', 'ltank', 'htank'][(this.rnd() * 3) | 0] : this.padVariant({ type: kind }); // the defenders' armor is ordinary tanks
        const V = VEHICLES[type], sx = t ? 1 : -1;
        const z = kind === 'tank' ? M.lanes[(this.rnd() * M.lanes.length) | 0] + (this.rnd() - 0.5) * 8 : (this.rnd() - 0.5) * M.hz;
        const x = kind === 'plane' ? sx * (M.hx - 10) : t ? sx * (M.spawn[0] + M.spawn[1]) / 2 : M.water.x1 + 5;
        const v = this.spawnVehicle(type, t, x, z, t ? Math.PI / 2 : -Math.PI / 2, { recruited: true });
        if (kind === 'plane') { v.y = 45; v.speed = (V.minSpeed + V.maxSpeed) / 2; }
        else { const p = { x: v.x, y: 0, z: v.z }; collide(M, p, V.radius); v.x = p.x; v.z = p.z; }
        const b = this.addBot(t, { recruited: true, name: (kind === 'plane' ? 'Lt. ' : 'Sgt. ') + this.botName() });
        b.kit = roleFor(kind); b.veh = v.id; v.driver = b.id; b.x = v.x; b.y = v.y; b.z = v.z; b.prot = 0;
        this.rosterDirty = true;
      }
      // Flak crews of their own (posted defenders stay put, so the defender count can always be finished off).
      for (const v of this.vehicles) {
        if (!v.alive || v.driver || kindOf(v) !== 'aa') continue;
        const b = this.addBot(v.team, { recruited: true, name: 'Cpl. ' + this.botName() });
        b.kit = 'flak'; b.veh = v.id; v.driver = b.id; b.x = v.x; b.y = 0; b.z = v.z; b.prot = 0;
        this.rosterDirty = true;
      }
    }
    // Attackers win by holding the ring around the flag for capTime seconds. A defender inside pauses it;
    // an empty ring slowly drains back.
    updateCapture(dt) {
      const C = this.map.capture, cap = this.cap;
      let att = 0, def = 0;
      for (const e of this.ents) {
        if (!e.alive || e.veh || Math.hypot(e.x - C.x, e.z - C.z) > C.r) continue;
        if (e.team === 0) att++; else def++;
      }
      const st = att && !def ? 1 : att && def ? 2 : 0;
      if (st === 1) cap.p += dt;
      else if (st === 0) cap.p = Math.max(0, cap.p - dt * 0.5);
      if (st !== cap.st) { if (st === 1 && cap.p < 1) this.events.push({ k: 'capst' }); cap.st = st; }
      cap.att = att;
      if (cap.p >= this.cfg.capTime) this.finish(0);
    }
    // Anyone who steps on a mine sets it off (not while still protected by the landing).
    checkMines() {
      const mines = this.map.mines, edge = this.map.water.x1;
      if (!mines.length) return;
      for (const e of this.ents) {
        if (!e.alive || e.veh || e.y > 0.5 || e.prot > this.time || e.x > edge + 60) continue;
        for (let i = 0; i < mines.length; i++) {
          const m = mines[i];
          if (this.minesGone.includes(i) || Math.abs(m.x - e.x) > 0.9 || Math.abs(m.z - e.z) > 0.9) continue;
          this.minesGone.push(i);
          this.events.push({ k: 'mine', i });
          this.explode({ wid: 'mine', owner: 0, team: -1 }, m.x, 0.2, m.z);
        }
      }
    }
    // The attack fails once the pool is empty, no attacker bot is left and every player is out of lives.
    attackersBeaten() {
      if (this.pool > 0) return false;
      return !this.ents.some((e) => e.team === 0 && (e.bot ? e.alive : e.alive || e.lives === undefined || e.lives > 0));
    }

    // Defender positions: trench lines, around bunkers and nests, and spread through the village.
    ddayPosts(n) {
      const M = this.map, out = [], S = M.scale;
      const zones = [
        { w: 0.3, x: () => (this.rnd() < 0.5 ? -12 : 18) * S, z: () => (this.rnd() - 0.5) * 2 * M.hz * 0.95 },
        { w: 0.25, x: () => (-30 + this.rnd() * 60) * S, z: () => (this.rnd() - 0.5) * 2 * M.hz * 0.9 },
        { w: 0.45, x: () => (30 + this.rnd() * 70) * S, z: () => (this.rnd() - 0.5) * 2 * M.hz * 0.9 },
      ];
      for (let i = 0; i < n * 40 && out.length < n; i++) {
        let r = this.rnd(), zn = zones[0];
        for (const z of zones) { if (r < z.w) { zn = z; break; } r -= z.w; }
        const x = zn.x(), z = zn.z();
        if (blocked(M, x, z, 0.9) || inWater(M, x, z)) continue;
        if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 2.2)) continue;
        out.push({ x, z });
      }
      return out;
    }

    padVariant(p) {
      if (p.type === 'aa') return 'flak';
      if (p.ship) return p.type;
      const opts = VEH_IDS.filter((id) => VEHICLES[id].kind === p.type);
      return this.rnd() < 0.5 ? p.type : opts[(this.rnd() * opts.length) | 0];
    }

    botName() {
      for (let i = 0; i < 80; i++) {
        const n = BOT_NAMES[(this.rnd() * BOT_NAMES.length) | 0];
        if (!this.usedNames.has(n)) { this.usedNames.add(n); return n; }
      }
      return 'Bot' + this.nextId;
    }

    makeEnt(team, extra) {
      const sp = randomSpawn(this.map, team, this.rnd);
      const e = Object.assign({
        id: this.nextId++, team, x: sp.x, y: 0, z: sp.z, yaw: sp.yaw, pitch: 0, vy: 0,
        hp: 100, maxHp: 100, kit: 'assault', alive: true, respawnT: 0, prot: this.time + 1.5, lastHit: -99, moving: false, crouch: false, veh: 0,
        kills: 0, deaths: 0, caps: 0, score: 0, primary: 'carbine', weapon: 'carbine', lastShot: {}, firedT: -99,
      }, extra);
      this.ents.push(e);
      this.rosterDirty = true;
      return e;
    }

    addBot(team, opts = {}) {
      const skill = 0.35 + this.rnd() * 0.45;
      const gun = opts.gun || BOT_GUNS[(this.rnd() * BOT_GUNS.length) | 0];
      const name = opts.name || (opts.recruited ? 'Pvt. ' : '') + this.botName();
      return this.makeEnt(team, {
        bot: true, name, primary: gun, weapon: gun, skill,
        kit: gun === 'sniper' || gun === 'dmr' || gun === 'scout' ? 'sniper' : this.rnd() < 0.25 ? 'medic' : this.rnd() < 0.3 ? 'grenadier' : 'assault',
        cos: randomCos(this.rnd), nadeT: 0, commander: !!opts.commander, recruited: !!opts.recruited,
        role: this.rnd() < 0.68 ? 'attack' : 'defend', lane: (this.rnd() * 3) | 0,
        scanT: 0, target: null, reactT: 0, nextFire: 0, mag: WEAPONS[gun].mag, reloadT: 0,
        strafeDir: 1, strafeT: 0, goal: null, goalT: 0, stuckT: 0, lastPos: null, unstuckT: 0, unstuckDir: 0,
        fOff: [(this.rnd() - 0.5) * 8, (this.rnd() - 0.5) * 8],
      });
    }

    spawnVehicle(type, team, x, z, yaw, extra = {}) {
      const V = VEHICLES[type];
      const v = Object.assign({
        id: this.nextId++, isVeh: true, type, team, x, y: 0, z, yaw, tyaw: yaw, tp: 0, roll: 0, speed: 0,
        hp: V.hp, maxHp: V.hp, driver: 0, alive: true, respawnT: 0, lastHit: -99, pad: null, recruited: false, moving: true,
        nextMain: 0, nextAlt: 0, mode: 'cruise', modeT: 0, lastBomb: 0, ptarget: null,
      }, extra);
      this.vehicles.push(v);
      return v;
    }

    bots(team) { return this.ents.filter((e) => e.bot && e.team === team); }
    humans() { return this.ents.filter((e) => !e.bot); }
    timeLeft() { return Math.max(0, this.cfg.time + (this.extraTime || 0) - this.time); } // the D-Day paratrooper cutscene doesn't eat the clock
    replaceable(team) {
      if (this.mode === 'duel') return this.bots(team).filter((b) => b.commander);
      return this.bots(team).filter((b) => !b.recruited).sort((a, b) => (a.veh ? 1 : 0) - (b.veh ? 1 : 0));
    }

    // Team with room for `n` humans (replacing bots), preferring the side with fewer humans.
    // Which team a group of n players joins. `side` (0/1) is the side they asked for: -1 if it has no room.
    teamFor(n, side) {
      const humansOn = (t) => this.ents.filter((e) => !e.bot && e.team === t).length;
      // D-Day defenders are extra players next to the 150 bots (up to 25 of them).
      const room = (t) => (this.mode === 'dday' && t === 1 ? humansOn(1) + n <= TEAM_SIZE : this.replaceable(t).length >= n);
      if (side === 0 || side === 1) return room(side) ? side : -1;
      const opts = (this.mode === 'dday' ? [0] : [0, 1]).filter(room);
      if (!opts.length) return -1;
      opts.sort((a, b) => humansOn(a) - humansOn(b) || this.rnd() - 0.5);
      return opts[0];
    }

    addHuman(cid, name, team, primary, party, secondary, cos) {
      const bot = this.replaceable(team)[0];
      if (!bot && !(this.mode === 'dday' && team === 1)) return null;
      if (bot) this.removeEnt(bot);
      const gun = PRIMARIES.includes(primary) ? primary : 'carbine';
      const e = this.makeEnt(team, { cid, name: String(name || 'Soldier').slice(0, 16), primary: gun, basePrimary: gun, weapon: gun, secondary: SECONDARIES.includes(secondary) ? secondary : 'pistol', baseSecondary: SECONDARIES.includes(secondary) ? secondary : 'pistol', cos: cleanCos(cos), party: party || null, commander: this.mode === 'duel', vehReadyT: 0 });
      e.alive = false; e.hp = 0; e.waitDeploy = true; e.respawnT = 0;
      if (this.mode === 'dday' && team === 0) e.lives = this.cfg.lives;
      this.sendTo(cid, 'deploy', { vehIn: 0, lives: e.lives });
      return e;
    }

    removeHuman(cid) {
      const e = this.ents.find((x) => x.cid === cid);
      if (!e) return;
      this.removeEnt(e);
      if (this.over) return;
      if (this.mode === 'duel') this.addBot(e.team, { commander: true, gun: 'rifle', name: 'Cmdr. ' + this.botName() });
      else this.addBot(e.team);
    }

    removeEnt(e) {
      this.dropFlag(e);
      this.leaveVehicle(e);
      for (const v of this.vehicles) if (v.owner === e.id && !v.driver) { v.alive = false; v.respawnT = 0; }
      this.ents = this.ents.filter((x) => x !== e);
      if (e.bot) this.usedNames.delete(e.name.replace(/^(Pvt\.|Cmdr\.) /, ''));
      for (const o of this.ents) if (o.target === e) o.target = null;
      this.rosterDirty = true;
    }

    byCid(cid) { return this.ents.find((e) => e.cid === cid); }
    byId(id) { return this.ents.find((e) => e.id === id); }
    vehById(id) { return this.vehicles.find((v) => v.id === id); }
    commanderOf(team) { return this.ents.find((e) => e.team === team && e.commander); }

    // ----- Human input -----
    input(cid, m) {
      const e = this.byCid(cid);
      if (!e || !e.alive || !m || this.frozen()) return;
      const num = (v) => typeof v === 'number' && isFinite(v);
      if (!num(m.x) || !num(m.y) || !num(m.z)) return;
      const M = this.map;
      e.x = clamp(m.x, -M.hx, M.hx); e.y = clamp(m.y, 0, 130); e.z = clamp(m.z, -M.hz, M.hz);
      if (num(m.yaw)) e.yaw = m.yaw;
      if (num(m.pitch)) e.pitch = clamp(m.pitch, -1.55, 1.55);
      e.moving = !!m.mv;
      e.crouch = !!m.cr;
      if (m.w === e.secondary || m.w === e.primary) e.weapon = m.w;
      const v = e.veh && this.vehById(e.veh);
      if (v && v.driver === e.id && m.v && num(m.v.x) && num(m.v.y) && num(m.v.z)) {
        v.x = clamp(m.v.x, -M.hx - 100, M.hx + 100); v.y = clamp(m.v.y, 0, 130); v.z = clamp(m.v.z, -M.hz - 70, M.hz + 70);
        for (const k of ['yaw', 'tyaw', 'tp', 'roll', 'speed']) if (num(m.v[k])) v[k] = m.v[k];
        e.x = v.x; e.y = v.y; e.z = v.z;
      }
    }

    enterVehicle(cid, vid) {
      const e = this.byCid(cid), v = this.vehById(vid);
      if (!e || !e.alive || e.veh || !v || !v.alive || v.team !== e.team) return;
      if (!anyRole(kindOf(v)) && e.kit !== roleFor(kindOf(v))) return this.sendTo(cid, 'note', `Only the ${ROLES[roleFor(kindOf(v))].name} role can use that`);
      if (Math.hypot(v.x - e.x, v.z - e.z) > enterRange(v.type) || Math.abs(v.y - e.y) > 4) return;
      if (v.driver) {
        const d = this.byId(v.driver);
        if (d && !d.bot) return;
        if (d) this.leaveVehicle(d); // a bot hops out and you take over
      }
      this.dropFlag(e);
      v.driver = e.id; e.veh = v.id; e.crouch = false;
      if (kindOf(v) === 'plane' && v.y < 1) { v.speed = 0; v.tp = 0; }
      this.events.push({ k: 've', id: e.id, v: v.id });
      this.sendTo(cid, 'veh', { id: v.id, type: v.type, x: v.x, y: v.y, z: v.z, yaw: v.yaw, tyaw: v.tyaw, tp: v.tp, speed: v.speed });
    }

    leaveVehicle(e) {
      const v = e.veh && this.vehById(e.veh);
      e.veh = 0;
      if (!v) return;
      if (v.driver === e.id) v.driver = 0;
      const side = kindOf(v) === 'plane' ? 0 : kindOf(v) === 'ship' ? VEHICLES[v.type].radius + 2 : 3.2;
      e.x = clamp(v.x + Math.cos(v.yaw) * side, -this.map.hx + 1, this.map.hx - 1);
      e.z = clamp(v.z - Math.sin(v.yaw) * side, -this.map.hz + 1, this.map.hz - 1);
      e.y = kindOf(v) === 'plane' ? v.y : 0;
      if (!e.bot) this.sendTo(e.cid, 'veh', { out: true, x: e.x, y: e.y, z: e.z });
    }

    exitVehicle(cid) { const e = this.byCid(cid); if (e && e.veh) this.leaveVehicle(e); }

    crash(cid) {
      const e = this.byCid(cid), v = e && e.veh && this.vehById(e.veh);
      if (v && v.driver === e.id) this.destroyVehicle(v, null, 'bomb', true);
    }

    frozen() { return this.time < (this.freezeUntil || 0); }
    shot(cid, m) {
      const e = this.byCid(cid);
      if (!e || !e.alive || !m || this.over || this.frozen()) return;
      const wid = m.w, w = WEAPONS[wid];
      if (!w) return;
      const v = e.veh && this.vehById(e.veh);
      if (wid === 'grenade') { if (e.kit !== 'grenadier' || v) return; }
      else if (v) {
        const V = VEHICLES[v.type];
        if (wid !== V.main && wid !== V.alt) return;
      } else if (wid !== e.secondary && wid !== e.primary) return;
      if (this.time - (e.lastShot[wid] || -99) < w.rate * 0.6) return;
      e.lastShot[wid] = this.time;
      if (!w.silent) e.firedT = this.time;
      const ok = (a) => Array.isArray(a) && a.length === 3 && a.every((x) => typeof x === 'number' && isFinite(x));
      if (w.projectile) {
        if (!ok(m.o) || !ok(m.d)) return;
        this.spawnProjectile(e, wid, m.o, m.d);
        return;
      }
      if (ok(m.e)) this.events.push({ k: 's', id: e.id, e: m.e.map(r2) });
      if (!Array.isArray(m.hits)) return;
      for (const h of m.hits.slice(0, w.pellets || 1)) {
        if (!h) continue;
        if (h.vid) {
          const tv = this.vehById(h.vid);
          if (w.prox && tv && kindOf(tv) !== 'plane' && kindOf(tv) !== 'tank') continue; // flak hurts aircraft and tanks only
          if (tv && tv.alive && tv.team !== e.team && Math.hypot(tv.x - e.x, tv.z - e.z) < (w.range || 100) * 2.5 + 20) this.damageVehicle(tv, w.prox && kindOf(tv) === 'tank' ? w.dmg * 0.6 : w.dmg, e, wid); // flak does 60% to armor
          continue;
        }
        const t = this.byId(h.id);
        if (!t || !t.alive || t.team === e.team || t.veh) continue;
        const dist = Math.hypot(t.x - e.x, t.z - e.z);
        if (dist > w.range * 2.2 + 8) continue;
        const dmg = w.dmg * (h.head ? (e.kit === 'sniper' ? 2.3 : HEADSHOT) : 1) * (dist > w.range ? 0.6 : 1);
        this.damage(t, dmg, e, wid, !!h.head);
      }
    }

    spawnProjectile(e, wid, o, d) {
      const w = WEAPONS[wid];
      let vx, vy, vz;
      if (w.vel) { vx = d[0]; vy = d[1]; vz = d[2]; } // bombs carry the plane's velocity
      else { const len = Math.hypot(d[0], d[1], d[2]) || 1; vx = d[0] / len * w.projectile; vy = d[1] / len * w.projectile; vz = d[2] / len * w.projectile; }
      const n = w.salvo || 1, hl = Math.hypot(vx, vz) || 1;
      for (let i = 0; i < n; i++) {
        const off = (i - (n - 1) / 2) * 3; // spread across the flight path
        this.projectiles.push({ id: this.nextId++, wid, owner: e.id, team: e.team, x: o[0] - (vz / hl) * off, y: o[1], z: o[2] + (vx / hl) * off, vx, vy, vz, grav: w.grav || 0, life: 6 });
      }
      this.events.push({ k: 'r', id: e.id, w: wid });
    }

    damage(t, amt, src, wid, head) {
      if (!t.alive || t.prot > this.time || this.over) return;
      if (t.veh) return; // inside a vehicle: the vehicle takes the hits
      if (t.commander) amt *= 0.5; // commanders wear heavy armor
      t.hp -= amt;
      t.lastHit = this.time;
      this.events.push({ k: 'd', v: t.id, a: src.id, n: Math.round(amt) });
      if (t.bot && src && src.id && src.isVeh !== true && (!t.target || this.rnd() < 0.5)) { const st = src.veh ? this.vehById(src.veh) : src; if (st) { t.target = st; t.reactT = Math.min(t.reactT, this.time + 0.25); } }
      if (t.hp <= 0) this.kill(t, src, wid, head);
    }

    damageVehicle(v, amt, src, wid) {
      if (!v.alive || this.over) return;
      if (kindOf(v) === 'aa' && src && src.bot) return; // bots can't hurt flak cannons (or whoever is manning them)
      const w = WEAPONS[wid] || {};
      let k = w.av === undefined ? 0.12 : w.av;
      if (w.av === undefined && kindOf(v) === 'plane') k *= 3;
      const dr = v.driver && this.byId(v.driver);
      if (dr && dr.kit === 'driver' && kindOf(v) === 'tank') k *= 0.8;
      v.hp -= amt * k;
      v.lastHit = this.time;
      this.events.push({ k: 'vd', v: v.id, a: src ? src.id : 0, n: Math.round(amt * k) });
      if (v.hp <= 0) this.destroyVehicle(v, src, wid);
    }

    destroyVehicle(v, src, wid, impact) {
      if (!v.alive) return;
      v.alive = false; v.hp = 0;
      // A plane shot down in the air catches fire and falls; it explodes when it hits something.
      const falls = !impact && kindOf(v) === 'plane' && v.y > 3;
      if (falls) { v.falling = true; v.vy = Math.sin(v.tp) * v.speed; v.fallSrc = src && src.id; }
      this.events.push({ k: 'vx', v: v.id, a: src ? src.id : 0, p: [r2(v.x), r2(v.y), r2(v.z)], fall: falls ? 1 : 0 });
      const d = v.driver && this.byId(v.driver);
      v.driver = 0;
      if (d) { d.veh = 0; d.x = v.x; d.y = v.y; d.z = v.z; this.kill(d, src && src.team !== d.team ? src : d, wid, false); }
      if (src && src.team !== v.team) { src.score += vehReward(v.type).pts; if (this.mode === 'duel') this.cp[src.team] += 120; }
      v.respawnT = this.time + VEHICLES[v.type].respawn;
      const owner = v.owner && this.byId(v.owner);
      if (owner) owner.vehReadyT = Math.max(owner.vehReadyT, this.time + PERSONAL_COOLDOWN);
    }

    kill(t, src, wid, head) {
      t.hp = 0; t.alive = false; t.deaths++;
      t.respawnT = this.time + this.cfg.respawn;
      this.dropFlag(t);
      if (t.veh) { const v = this.vehById(t.veh); if (v && v.driver === t.id) v.driver = 0; t.veh = 0; }
      if (this.mode === 'dday' && t.post) this.score[0]++; // every defender down counts, even to a mine
      if (src && src !== t && src.team !== t.team) {
        src.kills++; src.score += 100 + (head ? 25 : 0);
        if (this.mode === 'warzone') this.score[src.team]++;
        if (this.mode === 'duel') {
          this.cp[src.team] += 40;
          if (t.commander) { this.score[src.team]++; this.cp[src.team] += 150; src.score += 400; }
        }
      }
      this.events.push({ k: 'k', a: src ? src.id : 0, v: t.id, w: wid, h: head ? 1 : 0 });
    }

    respawn(e) {
      const sp = randomSpawn(this.map, e.team, this.rnd);
      e.maxHp = (ROLES[e.kit] || ROLES.assault).hp;
      Object.assign(e, { x: sp.x, y: 0, z: sp.z, yaw: sp.yaw, pitch: 0, hp: e.maxHp, alive: true, crouch: false, veh: 0, prot: this.time + 1.5, target: null, goal: null });
      if (e.bot) {
        e.mag = WEAPONS[e.primary].mag; e.reloadT = 0; e.lane = (this.rnd() * 3) | 0;
        // On these big maps bots often come back at a forward outpost.
        if (this.mode !== 'duel' && this.mode !== 'dday' && !e.commander && this.rnd() < 0.5) { const at = this.spawnPoint(e, this.rnd() < 0.5 ? 'op0' : 'op1'); if (at) { e.x = at.x; e.z = at.z; } }
      }
      else this.sendTo(e.cid, 'spawn', { x: e.x, y: 0, z: e.z, yaw: e.yaw });
    }

    // A waiting player deploys, on foot or in their own vehicle (if it's off cooldown).
    // Where a player can spawn: HQ, the two outposts, or next to a teammate who isn't under fire.
    spawnPoint(e, key) {
      const M = this.map;
      const near = (x, z) => {
        for (let i = 0; i < 40; i++) {
          const a = this.rnd() * 6.28, r = 2 + this.rnd() * 4, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
          if (!blocked(M, px, pz, 0.8) && Math.abs(px) < M.hx - 1 && Math.abs(pz) < M.hz - 1) return { x: px, z: pz };
        }
        return null;
      };
      if (key === 'op0' || key === 'op1') { const o = M.outposts[e.team][+key[2]]; return near(o.x, o.z); }
      if (typeof key === 'string' && key.startsWith('f:')) {
        const f = this.byId(+key.slice(2));
        if (f && f.alive && f.team === e.team && !f.veh && f !== e && this.time - f.lastHit > 5) return near(f.x, f.z);
      }
      return null; // HQ: the normal random spawn
    }

    // A waiting player swaps sides on the deploy screen. A bot takes their old place so teams stay full.
    setSide(cid, side) {
      const e = this.byCid(cid);
      if (!e || e.alive || !e.waitDeploy || this.over || this.mode === 'duel' || (side !== 0 && side !== 1) || side === e.team) return false;
      const dday = this.mode === 'dday', old = e.team;
      const humansOn = (t) => this.ents.filter((x) => !x.bot && x.team === t).length;
      const room = dday && side === 1 ? humansOn(1) < TEAM_SIZE : this.replaceable(side).length > 0;
      if (!room) { this.sendTo(cid, 'note', 'That side is full right now'); return false; }
      if (!(dday && side === 1)) this.removeEnt(this.replaceable(side)[0]);
      if (dday) { if (side === 0) this.pool++; } // the attacker you replaced goes back to the boats
      else { const b = this.addBot(old); b.alive = true; }
      e.team = side;
      if (dday) {
        if (side === 0) e.lives = e.savedLives !== undefined ? e.savedLives : this.cfg.lives;
        else { e.savedLives = e.lives; e.lives = undefined; }
      }
      this.rosterDirty = true;
      this.sendTo(cid, 'you', { id: e.id, team: side });
      this.sendTo(cid, 'deploy', { vehIn: Math.max(0, Math.ceil(e.vehReadyT - this.time)), lives: e.lives });
      return true;
    }

    deploy(cid, vtype, spawnKey, kit, gun) {
      const e = this.byCid(cid);
      if (!e || !e.waitDeploy || this.over) return;
      e.waitDeploy = false;
      if (ROLES[kit]) e.kit = kit;
      if (this.cfg.roles && !this.cfg.roles.includes(e.kit)) e.kit = 'assault';
      e.primary = e.kit === 'sniper' ? (SNIPER_GUNS.includes(gun) ? gun : 'srecruit') : e.basePrimary;
      e.secondary = e.kit === 'grenadier' ? 'pistol' : e.baseSecondary; // grenadiers carry a pistol
      e.weapon = e.primary;
      this.respawn(e);
      let V = VEHICLES[vtype];
      if (V && !anyRole(V.kind) && roleFor(V.kind) !== e.kit) V = null; // wrong role for that vehicle: go on foot
      if (this.mode === 'dday' && e.lives !== undefined) { if (e.lives <= 0) return; e.lives--; }
      if (this.map.cliffs && !e.climbed) { e.climbed = true; e.prot = this.time + 11; } // safe while the ladder-climb cinematic plays
      if (this.mode === 'dday') {
        if (V && (!this.cfg.vehKinds.includes(V.kind) || this.time < e.vehReadyT)) V = null; // tanks and planes only
        spawnKey = 'hq';
        if (e.team === 0 && !V) { e.prot = this.time + (e.landed ? 6 : 11); e.landed = true; } // landing craft: protected while the boat comes in
      }
      const at = !V || V.kind !== 'plane' ? this.spawnPoint(e, spawnKey) : null;
      if (at) { e.x = at.x; e.z = at.z; this.sendTo(cid, 'spawn', { x: e.x, y: 0, z: e.z, yaw: e.yaw }); }
      if (V && V.kind === 'aa') return this.manFlak(e, spawnKey);
      if (!V || this.time < e.vehReadyT) return;
      vtype = VEH_IDS.find((id) => VEHICLES[id] === V);
      // One personal vehicle at a time: an old empty one is scrapped.
      for (const o of this.vehicles) if (o.owner === e.id && o.alive && !o.driver) { o.alive = false; o.respawnT = 0; }
      const sx = e.team ? 1 : -1;
      let v;
      if (V.kind === 'plane') {
        const carrier = spawnKey === 'carrier' && this.vehicles.find((c) => c.alive && c.team === e.team && VEHICLES[c.type].carrier);
        if (this.mode === 'dday') {
          // D-Day has no runways: attackers fly in from the sea, defenders from behind the village.
          v = this.spawnVehicle(vtype, e.team, sx * (this.map.hx - 10), (this.rnd() - 0.5) * this.map.hz, e.team ? Math.PI / 2 : -Math.PI / 2, { owner: e.id });
          v.y = 45; v.speed = (V.minSpeed + V.maxSpeed) / 2;
        } else if (carrier) {
          // Catapult launch off the carrier deck.
          v = this.spawnVehicle(vtype, e.team, carrier.x, carrier.z, carrier.yaw, { owner: e.id });
          v.y = 9; v.speed = (V.minSpeed + V.maxSpeed) / 2; v.tp = 0.12;
        } else {
          // Planes start on the team's air base runway (take-off is automatic).
          const A = this.map.air[e.team];
          v = this.spawnVehicle(vtype, e.team, A.x + sx * 7, A.z0 + 4 + this.rnd() * 6, Math.PI, { owner: e.id });
        }
      } else if (V.kind === 'ship') {
        if (!this.map.water) return; // no sea on this map: on foot
        // Ships launch from your side of the water.
        const W = this.map.water, p = { x: (e.team ? W.x1 : W.x0) - sx * (V.radius + 6), y: 0, z: (this.rnd() - 0.5) * 30 };
        clampShip(this.map, p, V.radius);
        v = this.spawnVehicle(vtype, e.team, p.x, p.z, e.team ? Math.PI / 2 : -Math.PI / 2, { owner: e.id });
      } else {
        v = this.spawnVehicle(vtype, e.team, e.x, e.z, e.yaw, { owner: e.id });
        const p = { x: v.x, y: 0, z: v.z }; collide(this.map, p, V.radius); v.x = p.x; v.z = p.z;
      }
      if (e.kit === 'pilot' && V.kind === 'plane') { v.maxHp = v.hp = Math.round(V.hp * 1.25); }
      e.vehReadyT = this.time + 15;
      v.driver = e.id; e.veh = v.id; e.x = v.x; e.y = v.y; e.z = v.z;
      this.events.push({ k: 've', id: e.id, v: v.id });
      this.sendTo(cid, 'veh', { id: v.id, type: v.type, x: v.x, y: v.y, z: v.z, yaw: v.yaw, tyaw: v.tyaw, tp: v.tp, speed: v.speed });
    }

    medicHeal(m, dt) {
      for (const o of this.ents) {
        if (o === m || !o.alive || o.team !== m.team || o.veh || o.hp >= o.maxHp) continue;
        if (Math.hypot(o.x - m.x, o.z - m.z) < 6) {
          const add = Math.min(o.maxHp - o.hp, 8 * dt);
          o.hp += add;
          if (!m.bot && (m.healed = (m.healed || 0) + add) >= 100) { m.healed -= 100; m.score += 25; this.events.push({ k: 'heal', id: m.id }); } // medics get paid for healing
        }
      }
    }

    // Flak gunners deploy straight into an emplacement (the chosen one if it's free, otherwise any free one).
    manFlak(e, key) {
      const sites = this.vehicles.filter((v) => v.alive && v.team === e.team && kindOf(v) === 'aa' && (!v.driver || (this.byId(v.driver) || {}).bot));
      if (!sites.length) return;
      const want = typeof key === 'string' && key.startsWith('aa') ? this.map.aa[e.team][+key.slice(2)] : null;
      const v = sites.find((s) => s.pad === want) || sites[0];
      const old = v.driver && this.byId(v.driver);
      if (old) this.leaveVehicle(old);
      v.driver = e.id; e.veh = v.id; e.x = v.x; e.y = 0; e.z = v.z;
      this.events.push({ k: 've', id: e.id, v: v.id });
      this.sendTo(e.cid, 'spawn', { x: e.x, y: 0, z: e.z, yaw: e.yaw });
      this.sendTo(e.cid, 'veh', { id: v.id, type: v.type, x: v.x, y: v.y, z: v.z, yaw: v.yaw, tyaw: v.tyaw, tp: v.tp, speed: 0 });
    }

    // Bot on a flak gun: track the nearest enemy plane, lead it, and fire bursts.
    botFlak(b, v, dt) {
      b.x = v.x; b.y = 0; b.z = v.z; b.moving = false;
      this.aaAim(b, v, dt);
    }

    aaAim(b, v, dt) {
      b.aaScan = (b.aaScan || 0) - dt;
      if (b.aaScan > 0) return this.aaFire(b, v, dt);
      b.aaScan = 0.6;
      b.aaT = null;
      let bd = 260;
      for (const o of this.vehicles) {
        if (!o.alive || o.team === v.team || kindOf(o) !== 'plane' || o.y < 3) continue;
        if (o.driver && !(this.byId(o.driver) || {}).bot) continue; // bot flak never shoots at players' planes
        const d = Math.hypot(o.x - v.x, o.y - v.y, o.z - v.z);
        if (VEHICLES[o.type].stealth && d > 120) continue;
        if (d < bd && this.los(b, o)) { bd = d; b.aaT = o; }
      }
      this.aaFire(b, v, dt);
    }

    aaFire(b, v, dt) {
      const t = b.aaT;
      if (!t || !t.alive) { v.tp += (0.6 - v.tp) * dt; return; }
      const want = Math.atan2(-(t.x - v.x), -(t.z - v.z));
      v.tyaw += clamp(angDiff(v.tyaw, want), -1.4 * dt, 1.4 * dt);
      v.tp += clamp(Math.atan2(t.y - 2, Math.hypot(t.x - v.x, t.z - v.z)) - v.tp, -dt, dt);
      if (Math.abs(angDiff(v.tyaw, want)) < 0.1 && this.time >= v.nextMain) {
        v.nextMain = this.time + WEAPONS.flak.rate * 1.5;
        b.firedT = this.time;
        const human = t.driver && !(this.byId(t.driver) || {}).bot;
        if (!human && this.rnd() < 0.09 + b.skill * 0.06) this.damageVehicle(t, WEAPONS.flak.dmg, b, 'flak');
        this.events.push({ k: 's', id: b.id, e: [r2(t.x + (this.rnd() - 0.5) * 8), r2(t.y + (this.rnd() - 0.5) * 6), r2(t.z + (this.rnd() - 0.5) * 8)] });
      }
    }

    // Ship captain AI: sail around the water, shell anything in range, and fire flak at planes.
    botShip(b, v, dt) {
      const V = VEHICLES[v.type], M = this.map, W = M.water;
      if (!W) return;
      if (!b.goal || this.time > b.goalT || Math.hypot(b.goal.x - v.x, b.goal.z - v.z) < 12) {
        const p = { x: W.x0 + this.rnd() * (W.x1 - W.x0), z: v.z + (this.rnd() - 0.5) * 60 };
        clampShip(M, p, V.radius);
        b.goal = p; b.goalT = this.time + 15 + this.rnd() * 10;
      }
      const want = Math.atan2(-(b.goal.x - v.x), -(b.goal.z - v.z));
      v.yaw += clamp(angDiff(v.yaw, want), -V.turn * dt, V.turn * dt);
      v.speed = V.speed * (Math.abs(angDiff(v.yaw, want)) < 1 ? 0.8 : 0.4);
      v.x += -Math.sin(v.yaw) * v.speed * dt; v.z += -Math.cos(v.yaw) * v.speed * dt;
      clampShip(M, v, V.radius);
      b.x = v.x; b.y = 0; b.z = v.z; b.moving = true;
      // Planes nearby? Flak first.
      if (V.alt === 'flak' || V.main === 'flak') {
        const plane = this.vehicles.find((o) => o.alive && o.team !== v.team && kindOf(o) === 'plane' && o.y > 3 && Math.hypot(o.x - v.x, o.z - v.z) < 180);
        if (plane || V.main === 'flak') { this.aaAim(b, v, dt); if (plane || V.main === 'flak') return; }
      }
      b.scanT -= dt;
      if (b.scanT <= 0) { b.scanT = 0.8; b.target = this.findTarget(b, Math.min(WEAPONS[V.main].range, 240)); if (b.target) b.reactT = this.time + 0.8; }
      const t = b.target;
      if (!t || !t.alive) return;
      const dx = t.x - v.x, dz = t.z - v.z, d = Math.hypot(dx, dz) || 1;
      v.tyaw += clamp(angDiff(v.tyaw, Math.atan2(-dx, -dz)), -1.2 * dt, 1.2 * dt);
      v.tp = clamp(Math.atan2(t.y + 1 - 4, d), -0.1, 0.5);
      if (Math.abs(angDiff(v.tyaw, Math.atan2(-dx, -dz))) < 0.1 && this.time >= v.nextMain && this.time >= b.reactT) {
        v.nextMain = this.time + WEAPONS[V.main].rate + 1 + this.rnd() * 2;
        const err = 0.04 + (1 - b.skill) * 0.08, o = [v.x - Math.sin(v.tyaw) * 5, 5, v.z - Math.cos(v.tyaw) * 5];
        this.spawnProjectile(b, V.main, o, [t.x + (this.rnd() - 0.5) * d * err - o[0], t.y + 1 - o[1], t.z + (this.rnd() - 0.5) * d * err - o[2]]);
        b.firedT = this.time;
      }
    }

    // ----- 1v1 recruiting -----
    recruit(team, kind) {
      const R = RECRUITS[kind];
      if (this.mode !== 'duel' || !R || this.over) return 'Recruiting is only in 1v1 Commander';
      const n = this.ents.filter((e) => e.team === team && e.recruited).length;
      if (n >= MAX_RECRUITS) return 'Your army is full (' + MAX_RECRUITS + ')';
      if (this.cp[team] < R.cost) return 'Not enough command points';
      this.cp[team] -= R.cost;
      const sp = randomSpawn(this.map, team, this.rnd);
      let bot;
      if (R.veh) {
        const sx = team ? 1 : -1;
        const v = this.spawnVehicle(R.veh, team, sx * (this.map.spawn[0] - 4), (this.rnd() - 0.5) * 20, sp.yaw, { recruited: true });
        if (R.veh === 'plane') { v.y = 35; v.speed = 38; v.tp = 0; }
        bot = this.addBot(team, { recruited: true, gun: 'rifle' });
        bot.veh = v.id; v.driver = bot.id; bot.x = v.x; bot.y = v.y; bot.z = v.z;
      } else bot = this.addBot(team, { recruited: true, gun: R.gun });
      this.events.push({ k: 'rc', t: team, r: kind, id: bot.id });
      return null;
    }

    order(team, o) { if (ORDERS.includes(o)) { this.orders[team] = o; this.events.push({ k: 'or', t: team, o }); } }

    aiCommander(dt) {
      this.aiRecruitT -= dt;
      if (this.aiRecruitT > 0) return;
      this.aiRecruitT = 1.5;
      for (let t = 0; t < 2; t++) {
        const c = this.commanderOf(t);
        if (!c || !c.bot) continue;
        if (!c.wish || this.rnd() < 0.05) {
          const r = this.rnd();
          c.wish = r < 0.32 ? 'rifleman' : r < 0.52 ? 'gunner' : r < 0.67 ? 'sniper' : r < 0.82 ? 'rocketeer' : r < 0.94 ? 'tank' : 'plane';
        }
        if (this.cp[t] >= RECRUITS[c.wish].cost && !this.recruit(t, c.wish)) c.wish = null;
        const army = this.ents.filter((e) => e.team === t && e.recruited && e.alive).length;
        const want = army >= 6 ? 'attack' : army >= 3 ? 'follow' : 'defend';
        if (this.orders[t] !== want) this.order(t, want);
      }
    }

    // ----- Supply crates: dropped around the middle; touching one heals fully and pays the finder -----
    updateCrates(dt) {
      this.crateT -= dt;
      const M = this.map;
      if (this.crateT <= 0) {
        this.crateT = 35 + this.rnd() * 20;
        if (this.crates.length < 4) {
          for (let i = 0; i < 30; i++) {
            const x = (this.rnd() - 0.5) * M.flagX * 1.6, z = (this.rnd() - 0.5) * M.hz * 1.6;
            if (blocked(M, x, z, 1.5)) continue;
            const c = { id: this.nextId++, x, z };
            this.crates.push(c);
            this.events.push({ k: 'cs', c: c.id, p: [r2(x), r2(z)] });
            break;
          }
        }
      }
      for (const c of this.crates) {
        for (const e of this.ents) {
          if (!e.alive || e.veh || e.y > 3 || Math.hypot(e.x - c.x, e.z - c.z) > 1.8) continue;
          c.taken = true;
          e.hp = 100; e.score += 25;
          if (e.bot) e.mag = WEAPONS[e.primary].mag;
          this.events.push({ k: 'pk', id: e.id, c: c.id });
          break;
        }
      }
      this.crates = this.crates.filter((c) => !c.taken);
    }

    // ----- Flags -----
    dropFlag(e) {
      for (const f of this.flags) {
        if (f.state === 1 && f.carrier === e.id) {
          f.state = 2; f.x = e.x; f.z = e.z; f.carrier = 0; f.dropT = this.time;
          this.events.push({ k: 'f', t: f.team, a: 'drop', id: e.id });
        }
      }
    }

    updateFlags() {
      if (this.mode !== 'ctf') return;
      const B = this.map.base;
      for (const f of this.flags) {
        if (f.state === 1) {
          const c = this.byId(f.carrier);
          if (!c || !c.alive) { f.state = 0; f.x = B[f.team].x; f.z = B[f.team].z; f.carrier = 0; continue; }
          f.x = c.x; f.z = c.z;
          const home = this.flags[c.team];
          if (home.state === 0 && Math.hypot(c.x - B[c.team].x, c.z - B[c.team].z) < 3.2) {
            this.score[c.team]++;
            c.caps++; c.score += 500;
            f.state = 0; f.x = B[f.team].x; f.z = B[f.team].z; f.carrier = 0;
            this.events.push({ k: 'f', t: f.team, a: 'cap', id: c.id });
          }
          continue;
        }
        if (f.state === 2 && this.time - f.dropT > 20) {
          f.state = 0; f.x = B[f.team].x; f.z = B[f.team].z;
          this.events.push({ k: 'f', t: f.team, a: 'ret', id: 0 });
          continue;
        }
        for (const e of this.ents) {
          if (!e.alive || e.veh || Math.hypot(e.x - f.x, e.z - f.z) > 2 || e.y > 3) continue;
          if (e.team !== f.team) {
            f.state = 1; f.carrier = e.id; e.score += 50;
            this.events.push({ k: 'f', t: f.team, a: 'take', id: e.id });
            break;
          } else if (f.state === 2) {
            f.state = 0; f.x = B[f.team].x; f.z = B[f.team].z; e.score += 50;
            this.events.push({ k: 'f', t: f.team, a: 'ret', id: e.id });
            break;
          }
        }
      }
    }

    // ----- Projectiles -----
    updateProjectiles(dt) {
      for (const p of this.projectiles) {
        p.life -= dt;
        p.vy -= p.grav * dt;
        const sp = Math.hypot(p.vx, p.vy, p.vz) || 1, step = sp * dt;
        const d = [p.vx / sp, p.vy / sp, p.vz / sp], o = [p.x, p.y, p.z];
        let t = raycastWorld(this.map, o, d, step);
        for (const e of this.ents) {
          if (!e.alive || e.team === p.team || e.veh) continue;
          const h = rayPlayer(o, d, e.x, e.y, e.z, t, e.crouch);
          if (h && h.t < t) t = h.t;
        }
        for (const v of this.vehicles) {
          if (!v.alive || v.team === p.team) continue;
          const h = rayVehicle(o, d, v, t);
          if (h !== null && h < t) t = h;
        }
        if (t < step || p.life <= 0) {
          this.explode(p, o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t);
          p.dead = true;
        } else { p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; }
      }
      this.projectiles = this.projectiles.filter((p) => !p.dead);
    }

    explode(p, x, y, z) {
      const w = WEAPONS[p.wid], src = this.byId(p.owner) || { id: 0, team: p.team };
      this.events.push({ k: 'x', p: [r2(x), r2(y), r2(z)], r: w.splash });
      for (const e of this.ents) {
        if (!e.alive || e.team === p.team || e.veh) continue;
        const d = Math.hypot(e.x - x, e.y + 1 - y, e.z - z);
        if (d < w.splash) this.damage(e, w.dmg * (1 - (d / w.splash) * 0.7), src, p.wid, false);
      }
      for (const v of this.vehicles) {
        if (!v.alive || v.team === p.team) continue;
        const d = Math.max(0, Math.hypot(v.x - x, v.y + 1 - y, v.z - z) - VEHICLES[v.type].radius);
        if (d < w.splash) this.damageVehicle(v, w.dmg * (1 - (d / w.splash) * 0.6), src, p.wid);
      }
    }

    // ----- Bots -----
    los(a, b) {
      const o = [a.x, a.y + (a.veh ? 2 : PHYS.eye), a.z];
      const ty = b.isVeh ? b.y + 1.2 : b.y + (b.crouch ? 0.75 : 1.2);
      const dx = b.x - a.x, dy = ty - o[1], dz = b.z - a.z, d = Math.hypot(dx, dy, dz) || 1;
      return raycastWorld(this.map, o, [dx / d, dy / d, dz / d], d) >= d - (b.isVeh ? 2.5 : 0.1);
    }

    findTarget(b, maxD) {
      const cands = [];
      for (const e of this.ents) {
        if (!e.alive || e.team === b.team || e.veh) continue;
        const d = Math.hypot(e.x - b.x, e.z - b.z);
        if (e.kit === 'sniper' && d > 45 && this.time - e.firedT > 3) continue; // hidden sniper
        if (d < maxD) cands.push([d, e]);
      }
      const antiArmor = (WEAPONS[b.weapon].av || 0) >= 1 || b.veh;
      for (const v of this.vehicles) {
        if (!v.alive || v.team === b.team || !v.driver || kindOf(v) === 'aa') continue; // flak cannons are off-limits to bots
        const k = kindOf(v), flat = Math.hypot(v.x - b.x, v.z - b.z);
        // Planes are only worth shooting at when they are low and close.
        const d = flat + (k === 'plane' ? v.y : 0);
        if (d >= maxD) continue;
        if (k === 'plane') { cands.push([d * 1.2, v]); continue; }
        // Armor: rocket and grenade troops go after it from range; everyone else only when it's close.
        const human = !(this.byId(v.driver) || {}).bot;
        if (antiArmor) cands.push([d * (human ? 0.35 : 0.5), v]);
        else if (flat < 40) cands.push([d * (human ? 1.1 : 1.6), v]);
      }
      cands.sort((a, c) => a[0] - c[0]);
      for (let i = 0; i < Math.min(4, cands.length); i++) if (this.los(b, cands[i][1])) return cands[i][1];
      return null;
    }

    // Point the bot wants to reach, routed along its lane for long trips.
    route(b, tx, tz) {
      if (Math.abs(tx - b.x) < 14) return { x: tx, z: tz };
      const s = Math.sign(tx - b.x), lz = this.map.lanes[b.lane % this.map.lanes.length];
      const xs = s > 0 ? this.map.laneXs : this.map.laneXs.slice().reverse();
      for (const wx of xs) if ((wx - b.x) * s > 3 && (tx - wx) * s > 0) return { x: wx, z: lz };
      return { x: tx, z: tz };
    }

    roam(b, xMin, xMax) {
      if (!b.goal || this.time > b.goalT || Math.hypot(b.goal.x - b.x, b.goal.z - b.z) < 3) {
        for (let k = 0; k < 12; k++) { b.goal = { x: xMin + this.rnd() * (xMax - xMin), z: (this.rnd() - 0.5) * this.map.hz * 1.6 }; if (!inWater(this.map, b.goal.x, b.goal.z)) break; }
        b.goalT = this.time + 8 + this.rnd() * 8;
      }
      return this.route(b, b.goal.x, b.goal.z);
    }

    botGoal(b) {
      const enemy = 1 - b.team, sx = b.team === 0 ? 1 : -1, M = this.map, B = M.base;
      const C = this.map.capture;
      if (this.mode === 'dday' && C) {
        const dc = Math.hypot(C.x - b.x, C.z - b.z), into = () => this.route(b, C.x + ((b.id % 7) - 3) * C.r * 0.2, C.z + ((b.id % 5) - 2) * C.r * 0.25);
        if (b.team === 0 && (dc < 40 || (this.paraPhase === 2 && b.id % 3 === 0))) return into();
        if (b.team === 1 && this.cap.att > 0 && dc < 85) return into();
      }
      if (b.post && !(b.target && Math.hypot(b.target.x - b.x, b.target.z - b.z) < 12)) return this.route(b, b.post.x, b.post.z);
      if (this.mode === 'dday' && b.team === 0) {
        // Attackers push toward the nearest defender still standing (on foot: crews are hunted by the anti-tank troops and flak gunners can't be reached).
        let best = null, bd = 1e9;
        for (const e of this.ents) if (e.team === 1 && e.alive && !e.veh) { const d = Math.hypot(e.x - b.x, e.z - b.z); if (d < bd) { bd = d; best = e; } }
        if (best) return this.route(b, best.x - 6 + (b.id % 5), best.z + (b.id % 7) - 3);
      }
      if (this.mode === 'duel') {
        const my = this.commanderOf(b.team), foe = this.commanderOf(enemy);
        if (b.commander) {
          const army = this.ents.filter((e) => e.team === b.team && e.recruited && e.alive);
          if (army.length >= 6 && this.orders[b.team] === 'attack') {
            // Stay well behind the army.
            const cx = army.reduce((s, e) => s + e.x, 0) / army.length - sx * 25, cz = army.reduce((s, e) => s + e.z, 0) / army.length;
            return this.route(b, cx, cz);
          }
          return this.roam(b, sx * -M.flagX * 1.15, sx * -M.flagX * 0.7);
        }
        const o = this.orders[b.team];
        if (o === 'follow' && my && my.alive) return this.route(b, my.x + b.fOff[0] - sx * 3, my.z + b.fOff[1]);
        if (o === 'defend') return this.roam(b, sx * -M.flagX * 1.05, sx * -M.flagX * 0.45);
        if (foe && foe.alive && Math.hypot(foe.x - b.x, foe.z - b.z) < 70) return this.route(b, foe.x, foe.z);
        return this.roam(b, sx * -10, sx * M.flagX);
      }
      if (this.mode === 'ctf') {
        const myFlag = this.flags[b.team], theirFlag = this.flags[enemy];
        if (theirFlag.state === 1 && theirFlag.carrier === b.id) return this.route(b, B[b.team].x, B[b.team].z);
        if (myFlag.state !== 0) {
          const d = Math.hypot(myFlag.x - b.x, myFlag.z - b.z);
          if (b.role === 'defend' || d < 30) return this.route(b, myFlag.x, myFlag.z);
        }
        if (b.role === 'attack') {
          if (theirFlag.state === 1) {
            const c = this.byId(theirFlag.carrier);
            if (c) return this.route(b, c.x + (b.id % 5) - 2, c.z + (b.id % 3) - 1);
          }
          return this.route(b, theirFlag.x, theirFlag.z);
        }
        return this.roam(b, B[b.team].x + sx * 6, B[b.team].x + sx * 28);
      }
      // Warzone: charge into the enemy half, then roam it.
      return this.roam(b, sx * -15, sx * M.flagX);
    }

    updateBot(b, dt) {
      if (b.veh) { const v = this.vehById(b.veh); if (v && v.alive) { const k = kindOf(v); if (k === 'tank') this.botTank(b, v, dt); else if (k === 'aa') this.botFlak(b, v, dt); else if (k === 'ship') this.botShip(b, v, dt); else this.botPlane(b, v, dt); return; } b.veh = 0; }
      const w = WEAPONS[b.weapon], M = this.map;
      b.scanT -= dt;
      if (b.target && (!b.target.alive || (!b.target.isVeh && !this.ents.includes(b.target)) || (b.target.isVeh && !b.target.driver))) b.target = null;
      if (b.scanT <= 0) {
        b.scanT = 0.25 + this.rnd() * 0.2;
        const t = this.findTarget(b, Math.min(w.range * 1.3, 95));
        if (t !== b.target) {
          if (t && !b.target) b.reactT = this.time + 0.3 + this.rnd() * 0.5 * (1.2 - b.skill);
          b.target = t;
        }
      }
      const carrying = this.mode === 'ctf' && this.flags[1 - b.team].state === 1 && this.flags[1 - b.team].carrier === b.id;
      const goal = this.botGoal(b);
      let mx = goal.x - b.x, mz = goal.z - b.z;
      const gl = Math.hypot(mx, mz);
      if (gl > 0.01) { mx /= gl; mz /= gl; } else { mx = 0; mz = 0; }
      let speed = PHYS.walk * 0.88 * (w.fast || 1);
      const t = b.target;
      // Marksmen and snipers duck while they shoot.
      b.crouch = !!t && !carrying && (b.weapon === 'sniper' || b.weapon === 'dmr');
      if (b.crouch) speed *= 0.5;
      if (t) {
        const dx = t.x - b.x, dz = t.z - b.z, d = Math.hypot(dx, dz) || 1;
        const fx = dx / d, fz = dz / d;
        b.yaw = Math.atan2(-dx, -dz);
        b.pitch = Math.atan2(t.y + 1.2 - (b.y + PHYS.eye), d);
        b.strafeT -= dt;
        if (b.strafeT <= 0) { b.strafeDir = this.rnd() < 0.5 ? -1 : 1; b.strafeT = 0.5 + this.rnd() * 1.3; }
        if (!carrying) {
          const pref = Math.min(w.range * 0.55, 45);
          const adv = d > pref ? 0.7 : d < pref * 0.4 ? -0.5 : 0.1;
          // Attackers keep pushing toward the objective while they shoot.
          let push = this.mode === 'ctf' ? (b.role === 'attack' ? 0.9 : 0.3) : 0.55;
          let strafe = 0.7;
          // Close to the enemy flag, attackers stop trading shots and rush it.
          if (this.mode === 'ctf' && b.role === 'attack' && Math.hypot(this.flags[1 - b.team].x - b.x, this.flags[1 - b.team].z - b.z) < 40) { push = 1.6; strafe = 0.3; }
          const gx = mx, gz = mz;
          mx = fx * adv * Math.max(0, 1 - push * 0.5) - fz * b.strafeDir * strafe + gx * push;
          mz = fz * adv * Math.max(0, 1 - push * 0.5) + fx * b.strafeDir * strafe + gz * push;
          speed *= 0.8;
        }
        if (b.kit === 'grenadier' && !t.isVeh && d > 6 && d < 28 && this.time >= b.nadeT && this.time >= b.reactT) this.botGrenade(b, t, d);
        else if (this.time >= b.reactT && this.time >= b.nextFire && this.time >= b.reloadT && Math.hypot(d, t.y - b.y) <= w.range * 1.3) this.botFire(b, t, d);
      } else if (gl > 0.01) {
        b.yaw = Math.atan2(-mx, -mz);
        b.pitch *= 0.9;
      }
      // Keep a little space from teammates.
      for (const o of this.ents) {
        if (o === b || !o.alive || o.team !== b.team || o.veh) continue;
        const ox = b.x - o.x, oz = b.z - o.z, od = ox * ox + oz * oz;
        if (od < 2.2 && od > 1e-6) { const k = (2.2 - od) / 2.2 / Math.sqrt(od); mx += ox * k; mz += oz * k; }
      }
      if (b.unstuckT > 0) {
        b.unstuckT -= dt;
        const px = -mz * b.unstuckDir, pz = mx * b.unstuckDir;
        mx = px * 0.9 + mx * 0.3; mz = pz * 0.9 + mz * 0.3;
      }
      const ml = Math.hypot(mx, mz);
      b.moving = ml > 0.05;
      if (b.moving) {
        const sp = (speed * dt) / Math.max(1, ml);
        b.x += mx * sp; b.z += mz * sp;
        collide(M, b, PHYS.radius);
      }
      // Fall (e.g. after bailing out of a plane), otherwise stick to the ground.
      const gh = groundHeight(M, b.x, b.z, b.y, PHYS.radius * 0.9);
      b.y = b.y > gh + 0.1 ? Math.max(gh, b.y - PHYS.chute * dt) : gh;
      this.checkStuck(b, dt);
    }

    botGrenade(b, t, d) {
      b.nadeT = this.time + 4 + this.rnd() * 3;
      const o = [b.x, b.y + PHYS.eye, b.z], sp = WEAPONS.grenade.projectile, T = d / (sp * 0.9);
      // Aim high enough that gravity brings it down on the target, with some error.
      const err = (1 - b.skill) * 3;
      const dx = t.x + (this.rnd() - 0.5) * err - o[0], dz = t.z + (this.rnd() - 0.5) * err - o[2];
      const dy = t.y + 0.5 - o[1] + 0.5 * WEAPONS.grenade.grav * T * T;
      this.spawnProjectile(b, 'grenade', o, [dx, dy, dz]);
      b.firedT = this.time;
    }

    checkStuck(b, dt) {
      b.stuckT += dt;
      if (b.stuckT > 1) {
        if (b.lastPos && b.moving && Math.hypot(b.x - b.lastPos.x, b.z - b.lastPos.z) < 0.8) {
          b.unstuckT = 0.9 + this.rnd(); b.unstuckDir = this.rnd() < 0.5 ? -1 : 1;
          if (this.rnd() < 0.3) b.lane = (this.rnd() * 3) | 0;
        }
        b.lastPos = { x: b.x, z: b.z }; b.stuckT = 0;
      }
    }

    botFire(b, t, d) {
      const w = WEAPONS[b.weapon];
      b.nextFire = this.time + w.rate * (w.auto ? 1 + this.rnd() * 0.3 : 1.4 + this.rnd() * 0.8);
      if (w.auto && this.rnd() < 0.2) b.nextFire += 0.5 + this.rnd() * 0.7; // burst pauses
      b.firedT = this.time;
      if (--b.mag <= 0) { b.mag = w.mag; b.reloadT = this.time + w.reload + 0.3; }
      if (w.projectile) {
        const o = [b.x, b.y + PHYS.eye, b.z];
        const err = (1 - b.skill) * 0.08;
        const tx = t.x + (this.rnd() - 0.5) * d * err, ty = t.y + (t.isVeh ? 1 : 0.4), tz = t.z + (this.rnd() - 0.5) * d * err;
        this.spawnProjectile(b, b.weapon, o, [tx - o[0], ty - o[1], tz - o[2]]);
        return;
      }
      const distF = clamp(1.25 - d / (w.range * 1.1), 0.15, 1.15);
      const moveF = (t.moving ? 0.75 : 1) * (t.crouch ? 0.8 : 1) * (t.isVeh && kindOf(t) === 'plane' ? 0.5 : 1);
      const spreadF = clamp(1.15 - w.spread * 8, 0.5, 1.1);
      const chance = clamp((0.045 + 0.1 * b.skill) * distF * moveF * spreadF * (w.pellets ? 0.55 : 1) * (t.isVeh ? 3 : 1), 0.02, 0.85);
      let anyHit = false;
      for (let i = 0; i < (w.pellets || 1); i++) {
        if (this.rnd() < chance) {
          anyHit = true;
          if (t.isVeh) { this.damageVehicle(t, w.dmg, b, b.weapon); if (!t.alive) break; continue; }
          const head = this.rnd() < 0.12 + b.skill * 0.1;
          this.damage(t, w.dmg * (head ? HEADSHOT : 1) * (d > w.range ? 0.6 : 1), b, b.weapon, head);
          if (!t.alive) break;
        }
      }
      const miss = anyHit ? 0.15 : 1.2;
      this.events.push({ k: 's', id: b.id, e: [r2(t.x + (this.rnd() - 0.5) * miss), r2(t.y + 1.1 + (this.rnd() - 0.3) * miss), r2(t.z + (this.rnd() - 0.5) * miss)] });
    }

    // Tank driver AI: follow the bot's normal goal, turn the hull toward it, aim the turret at targets.
    botTank(b, v, dt) {
      const V = VEHICLES[v.type], M = this.map, CW = WEAPONS[V.main];
      b.scanT -= dt;
      if (b.target && (!b.target.alive || (b.target.isVeh && !b.target.driver))) b.target = null;
      if (b.scanT <= 0) { b.scanT = 0.5; const t = this.findTarget(b, 110); if (t && !b.target) b.reactT = this.time + 0.6; b.target = t; }
      const goal = this.botGoal(b), t = b.target;
      let want = Math.atan2(-(goal.x - v.x), -(goal.z - v.z));
      if (b.unstuckT > 0) { b.unstuckT -= dt; want += b.unstuckDir * 1.2; }
      const diff = angDiff(v.yaw, want);
      v.yaw += clamp(diff, -V.turn * dt, V.turn * dt);
      const far = Math.hypot(goal.x - v.x, goal.z - v.z) > 3;
      const hold = t && Math.hypot(t.x - v.x, t.z - v.z) < 45;
      v.speed = far && !hold ? V.speed * (Math.abs(diff) < 0.6 ? 1 : 0.25) : 0;
      v.x += -Math.sin(v.yaw) * v.speed * dt; v.z += -Math.cos(v.yaw) * v.speed * dt;
      const p = { x: v.x, y: 0, z: v.z }; collide(M, p, V.radius); v.x = p.x; v.z = p.z;
      b.x = v.x; b.y = v.y; b.z = v.z; b.moving = v.speed > 0.5;
      this.checkStuck(b, dt);
      if (V.main === 'flak') { this.aaAim(b, v, dt); return; }
      if (t) {
        const dx = t.x - v.x, dz = t.z - v.z, d = Math.hypot(dx, dz) || 1;
        v.tyaw += clamp(angDiff(v.tyaw, Math.atan2(-dx, -dz)), -1.5 * dt, 1.5 * dt);
        v.tp = clamp(Math.atan2(t.y + 1 - (v.y + 2.2), d), -0.15, 0.4);
        const aimed = Math.abs(angDiff(v.tyaw, Math.atan2(-dx, -dz))) < 0.08;
        if (aimed && this.time >= b.reactT && this.time >= v.nextMain && d < 120 && !(t.isVeh && kindOf(t) === 'plane')) {
          v.nextMain = this.time + CW.rate + 1.5 + this.rnd() * 2.5;
          const err = 0.03 + (1 - b.skill) * 0.1 + (t.isVeh ? 0 : 0.12);
          const o = [v.x - Math.sin(v.tyaw) * 3.4 * V.scale, v.y + 2.1 * V.scale, v.z - Math.cos(v.tyaw) * 3.4 * V.scale];
          this.spawnProjectile(b, V.main, o, [t.x + (this.rnd() - 0.5) * d * err - o[0], t.y + 0.8 - o[1], t.z + (this.rnd() - 0.5) * d * err - o[2]]);
          b.firedT = this.time;
        }
        if (!t.isVeh && d < 60 && this.time >= v.nextAlt && this.time >= b.reactT) {
          v.nextAlt = this.time + WEAPONS.vmg.rate * (1 + this.rnd());
          if (this.rnd() < 0.08) this.damage(t, WEAPONS.vmg.dmg, b, 'vmg', false);
          this.events.push({ k: 's', id: b.id, e: [r2(t.x + (this.rnd() - 0.5)), r2(t.y + 1), r2(t.z + (this.rnd() - 0.5))] });
        }
      } else v.tyaw += clamp(angDiff(v.tyaw, v.yaw), -dt, dt);
    }

    // Pilot AI: cruise at altitude, pick a ground target, dive on it with guns and bombs, then climb away.
    botPlane(b, v, dt) {
      const V = VEHICLES[v.type], M = this.map;
      if (v.y < 1 && v.speed < V.minSpeed) { v.speed += 14 * dt; v.tp = 0; } // take-off roll
      b.scanT -= dt;
      if (b.scanT <= 0) {
        b.scanT = 1.2;
        if (!v.ptarget || !v.ptarget.alive || this.rnd() < 0.2) {
          let best = null, bd = 260;
          for (const e of this.ents) {
            if (!e.alive || e.team === b.team || e.veh) continue;
            const d = Math.hypot(e.x - v.x, e.z - v.z) + this.rnd() * 40;
            if (d < bd) { bd = d; best = e; }
          }
          for (const o of this.vehicles) {
            if (!o.alive || o.team === b.team || kindOf(o) === 'plane' || kindOf(o) === 'aa') continue;
            const d = Math.hypot(o.x - v.x, o.z - v.z) * 0.7;
            if (d < bd) { bd = d; best = o; }
          }
          v.ptarget = best;
        }
      }
      const t = v.ptarget && v.ptarget.alive ? v.ptarget : null;
      let tx = 0, tz = 0, alt = 42;
      if (t) { tx = t.x; tz = t.z; }
      else { const a = this.time * 0.15 + b.id; tx = Math.cos(a) * M.hx * 0.5; tz = Math.sin(a) * M.hz * 0.5; }
      const hd = Math.hypot(tx - v.x, tz - v.z);
      if (v.mode === 'cruise' && t && hd < 150 && v.y > 25) v.mode = 'attack';
      if (v.mode === 'attack' && (!t || hd < 12 || v.y < 9)) { v.mode = 'climb'; v.modeT = this.time + 5; }
      if (v.mode === 'climb' && this.time > v.modeT) v.mode = 'cruise';
      let want = Math.atan2(-(tx - v.x), -(tz - v.z));
      if (v.mode === 'climb') { alt = 48; want = v.yaw; }
      if (Math.abs(v.x) > M.hx - 15 || Math.abs(v.z) > M.hz - 15) want = Math.atan2(v.x, v.z); // turn back toward the middle
      const diff = angDiff(v.yaw, want), turn = clamp(diff, -0.9 * dt, 0.9 * dt);
      v.yaw += turn;
      v.roll = clamp(-diff * 0.9, -0.8, 0.8);
      let pitchWant;
      if (v.mode === 'attack') pitchWant = clamp(Math.atan2((t ? t.y + 1 : 0) - v.y, hd), -0.6, 0.1);
      else pitchWant = clamp((alt - v.y) * 0.03, -0.3, 0.35);
      if (v.y < 1 && v.speed < V.minSpeed) pitchWant = 0;
      v.tp += clamp(pitchWant - v.tp, -0.8 * dt, 0.8 * dt);
      v.speed = Math.max(v.speed, v.y > 1 ? (V.minSpeed + V.maxSpeed) / 2 : v.speed);
      const c = Math.cos(v.tp);
      v.x += -Math.sin(v.yaw) * c * v.speed * dt; v.z += -Math.cos(v.yaw) * c * v.speed * dt; v.y += Math.sin(v.tp) * v.speed * dt;
      v.y = Math.max(v.y, 0);
      if (v.y > 0.5) v.y = Math.max(v.y, groundHeight(M, v.x, v.z, 99, 3) + 4);
      v.x = clamp(v.x, -M.hx - 100, M.hx + 100); v.z = clamp(v.z, -M.hz - 70, M.hz + 70);
      b.x = v.x; b.y = v.y; b.z = v.z; b.moving = true;
      if (t && v.mode === 'attack') {
        const aligned = Math.abs(diff) < 0.15 && hd < 110;
        if (aligned && this.time >= v.nextMain) {
          const MG = WEAPONS[V.main];
          v.nextMain = this.time + MG.rate * 2;
          if (this.rnd() < 0.05) { if (t.isVeh) this.damageVehicle(t, MG.dmg, b, V.main); else this.damage(t, MG.dmg, b, V.main, false); }
          this.events.push({ k: 's', id: b.id, e: [r2(t.x + (this.rnd() - 0.5) * 3), r2(t.y + 0.5), r2(t.z + (this.rnd() - 0.5) * 3)] });
          b.firedT = this.time;
        }
        // Release so the bomb's arc lands near the target.
        const fall = Math.sqrt((2 * Math.max(1, v.y)) / WEAPONS.bomb.grav), lead = v.speed * c * fall;
        if (WEAPONS[V.alt].vel) {
          if (Math.abs(hd - lead) < 10 && Math.abs(diff) < 0.3 && this.time - v.lastBomb > 7) {
            v.lastBomb = this.time;
            const vel = [-Math.sin(v.yaw) * c * v.speed, Math.sin(v.tp) * v.speed, -Math.cos(v.yaw) * c * v.speed];
            this.spawnProjectile(b, V.alt, [v.x, v.y - 1, v.z], vel);
          }
        } else if (aligned && hd < 90 && this.time - v.lastBomb > 3) {
          // Interceptors fire rockets on their dive.
          v.lastBomb = this.time;
          this.spawnProjectile(b, V.alt, [v.x, v.y - 1, v.z], [t.x - v.x, (t.y + 0.5) - (v.y - 1), t.z - v.z]);
        }
      }
    }

    // Bots climb into empty tanks and planes at their base now and then.
    assignDrivers(dt) {
      this.assignT -= dt;
      if (this.assignT > 0) return;
      this.assignT = 2;
      for (const v of this.vehicles) {
        if (!v.alive || v.driver || !v.pad || this.rnd() < 0.5) continue;
        let best = null, bd = 48;
        const sx = v.team ? 1 : -1, spawnX = sx * (this.map.spawn[0] + this.map.spawn[1]) / 2;
        for (const e of this.ents) {
          if (!e.bot || !e.alive || e.team !== v.team || e.veh || e.commander || e.post) continue; // D-Day defenders hold their posts
          if (this.mode === 'ctf' && this.flags[1 - e.team].carrier === e.id) continue;
          // Air base is behind the wall: pilots come from the spawn area and are flown in.
          const d = v.pad && (v.pad.air || v.pad.ship) ? Math.hypot(e.x - spawnX, e.z) : Math.hypot(e.x - v.x, e.z - v.z) * (kindOf(v) === 'aa' ? 0.5 : 1);
          if (d < bd) { bd = d; best = e; }
        }
        if (best) { best.kit = roleFor(kindOf(v)); best.veh = v.id; v.driver = best.id; best.x = v.x; best.y = v.y; best.z = v.z; v.mode = 'cruise'; }
      }
    }

    // A burning plane spirals down and blows up where it lands, hurting anyone nearby.
    updateFalling(v, dt) {
      v.vy -= 14 * dt;
      v.speed *= Math.pow(0.85, dt);
      v.tp = Math.max(-1.2, v.tp - 0.7 * dt);
      v.roll += 2.6 * dt;
      v.yaw += 0.5 * dt;
      v.x += -Math.sin(v.yaw) * v.speed * dt; v.z += -Math.cos(v.yaw) * v.speed * dt; v.y += v.vy * dt;
      if (v.y <= 0 || solidAt(this.map, v.x, v.y, v.z)) {
        v.falling = false; v.y = Math.max(0, v.y);
        this.events.push({ k: 'vx', v: v.id, a: 0, p: [r2(v.x), r2(v.y), r2(v.z)], impact: 1 });
        const src = this.byId(v.fallSrc) || { id: 0, team: 1 - v.team };
        for (const e of this.ents) {
          if (!e.alive || e.team === v.team || e.veh) continue;
          const d = Math.hypot(e.x - v.x, e.y - v.y, e.z - v.z);
          if (d < 8) this.damage(e, 160 * (1 - d / 8 * 0.6), src, 'bomb', false);
        }
      }
    }

    updateVehicles(dt) {
      for (const v of this.vehicles) {
        if (v.falling) { this.updateFalling(v, dt); continue; }
        if (!v.alive) {
          if (v.pad && this.time >= v.respawnT) {
            const type = this.padVariant(v.pad);
            Object.assign(v, { type, maxHp: VEHICLES[type].hp, alive: true, hp: VEHICLES[type].hp, x: v.pad.x, y: 0, z: v.pad.z, yaw: v.pad.yaw, tyaw: v.pad.yaw, tp: 0, roll: 0, speed: 0, driver: 0, ptarget: null, mode: 'cruise' });
          }
          continue;
        }
        const dr = v.driver && this.byId(v.driver);
        if (dr && dr.kit === 'driver' && v.hp < v.maxHp && this.time - v.lastHit > 4) v.hp = Math.min(v.maxHp, v.hp + 18 * dt);
        // Abandoned plane in the air: glides down and crashes.
        if (kindOf(v) === 'plane' && !v.driver && v.y > 0.5) {
          v.tp = Math.max(-0.5, v.tp - 0.3 * dt);
          const c = Math.cos(v.tp);
          v.x += -Math.sin(v.yaw) * c * v.speed * dt; v.z += -Math.cos(v.yaw) * c * v.speed * dt; v.y += Math.sin(v.tp) * v.speed * dt;
          if (solidAt(this.map, v.x, v.y, v.z)) this.destroyVehicle(v, null, 'bomb', true);
        }
      }
      // Recruited vehicles don't come back.
      this.vehicles = this.vehicles.filter((v) => v.alive || v.pad || v.falling || this.time < v.respawnT - VEHICLES[v.type].respawn + 3);
    }

    // ----- Tick -----
    tick(dt) {
      if (this.over) return;
      this.time += dt;
      this.tickN++;
      if (this.mode === 'duel') { this.cp[0] += 6 * dt; this.cp[1] += 6 * dt; this.aiCommander(dt); }
      if (this.mode === 'dday' && this.ddayDirector(dt)) return this.sendSnap();
      for (const e of this.ents.slice()) {
        if (!e.alive) {
          if (this.time >= e.respawnT) {
            if (e.recruited || e.oneLife) this.removeEnt(e);
            else if (e.bot) this.respawn(e);
            else if (e.lives !== undefined && e.lives <= 0) { if (!e.outSent) { e.outSent = true; this.sendTo(e.cid, 'outlives', {}); } }
            else if (!e.waitDeploy) { e.waitDeploy = true; this.sendTo(e.cid, 'deploy', { vehIn: Math.max(0, Math.ceil(e.vehReadyT - this.time)), lives: e.lives }); }
          }
          continue;
        }
        if (e.hp < e.maxHp && this.time - e.lastHit > (e.kit === 'medic' ? 2.5 : 5)) e.hp = Math.min(e.maxHp, e.hp + 20 * dt);
        if (e.kit === 'medic' && !e.veh) this.medicHeal(e, dt);
        if (e.bot) this.updateBot(e, dt);
      }
      this.assignDrivers(dt);
      this.updateCrates(dt);
      this.updateVehicles(dt);
      this.updateProjectiles(dt);
      this.updateFlags();

      const c = this.cfg;
      if (this.mode === 'ctf' && Math.max(...this.score) >= c.capsToWin) this.finish(this.score[0] > this.score[1] ? 0 : 1);
      else if (this.mode !== 'ctf' && Math.max(...this.score) >= c.killsToWin) this.finish(this.score[0] > this.score[1] ? 0 : 1);
      else if (this.mode === 'dday' && this.attackersBeaten()) this.finish(1);
      else if (this.timeLeft() <= 0) this.finish(this.mode === 'dday' ? 1 : this.score[0] === this.score[1] ? -1 : this.score[0] > this.score[1] ? 0 : 1); // D-Day: time up = the defenders held

      this.sendSnap();
    }

    sendSnap() {
      if (this.mode === 'dday' && this.tickN % 2) return; // half-rate updates for the big D-Day battle (events carry over)
      if (this.rosterDirty) {
        this.rosterDirty = false;
        this.broadcast('roster', this.ents.map((e) => ({ id: e.id, name: e.name, team: e.team, bot: !!e.bot, p: e.party || null, c: e.commander ? 1 : 0, r: e.recruited ? 1 : 0, cos: e.cos || null })));
      }
      const snap = {
        t: r2(this.time), tl: Math.ceil(this.timeLeft()), sc: this.score,
        e: this.ents.map((e) => [e.id, r2(e.x), r2(e.y), r2(e.z), r2(e.yaw), r2(e.pitch),
          (e.alive ? 1 : 0) | (e.moving ? 2 : 0) | (this.time - e.firedT < 0.15 ? 4 : 0) | (e.prot > this.time ? 8 : 0) | (e.crouch ? 16 : 0),
          WEAPON_IDS.indexOf(e.weapon), Math.ceil(e.hp), e.veh]),
        v: this.vehicles.map((v) => [v.id, VEH_IDS.indexOf(v.type), v.team, r2(v.x), r2(v.y), r2(v.z), r2(v.yaw), r2(v.tyaw), r2(v.tp), r2(v.roll), Math.ceil(v.hp), v.driver, v.alive ? 1 : 0, v.falling ? 1 : 0]),
        ev: this.events,
      };
      if (this.mode === 'ctf') snap.f = this.flags.map((f) => [f.state, r2(f.x), r2(f.z), f.carrier]);
      snap.cr = this.crates.map((c) => [c.id, r2(c.x), r2(c.z)]);
      if (this.mode === 'dday' && this.tickN % 40 === 0) snap.mx = this.minesGone;
      if (this.mode === 'dday') snap.dd = [this.pool + this.ents.filter((e) => e.team === 0 && e.bot && e.alive).length, this.paraPhase, Math.max(0, Math.ceil((this.freezeUntil || 0) - this.time)), r2(this.cap.p), this.cap.st];
      if (this.mode === 'duel') {
        snap.cp = this.cp.map((x) => Math.floor(x));
        snap.ord = this.orders;
        snap.rc = [0, 1].map((t) => this.ents.filter((e) => e.team === t && e.recruited && e.alive).length);
      }
      if (this.projectiles.length) snap.p = this.projectiles.map((p) => [p.id, r2(p.x), r2(p.y), r2(p.z), r2(p.vx), r2(p.vy), r2(p.vz), WEAPON_IDS.indexOf(p.wid)]);
      if (this.tickN % 10 === 0 || this.events.some((ev) => ev.k === 'k' || ev.k === 'f')) snap.st = this.stats();
      this.broadcast('snap', snap);
      this.events = [];
    }

    stats() { return this.ents.map((e) => [e.id, e.kills, e.deaths, e.caps, e.score]); }

    finish(winner) {
      this.over = true;
      this.winner = winner;
      this.broadcast('end', { winner, score: this.score, stats: this.stats(), mode: this.mode });
    }
  }

  function r2(v) { return Math.round(v * 100) / 100; }

  function levelFor(xp) { return Math.floor(Math.sqrt(xp / 120)) + 1; }

  return {
    vehReward, TEAM_SIZE, TICK, PHYS, HEADSHOT, MODES, COSMETICS, COS_SLOTS, cleanCos, SNIPER_GUNS, MAP_SCALE, ROLES, ROLE_IDS, roleFor, PERSONAL_COOLDOWN, kindOf, anyRole, enterRange, WEAPONS, WEAPON_IDS, PRIMARIES, SECONDARIES, VEHICLES, VEH_IDS, RECRUITS, RECRUIT_IDS, MAX_RECRUITS, ORDERS,
    MAPS, MAP_IDS, LAND_MAP_IDS,
    clamp, blocked, groundHeight, collide, inWater, clampShip, solidAt, raycastWorld, rayPlayer, rayVehicle, dirFrom, randomSpawn, levelFor, angDiff,
    Match,
  };
});
