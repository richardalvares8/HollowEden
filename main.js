// Hollow Eden — Outpost Strategy (browser MVP)
// Vanilla JS; no frameworks. Simple 2D canvas map with UI panels.
// Map: 200x200 tiles (lazy-rendered via camera). Construction 10s; upgrades instant.
// Buildings have 4 abilities; player may activate 2. Upgrading building level requires both chosen abilities to be at or above that level.
// Illegal buildings must be cleared to upgrade Outposts/HQ.

(() => {
  const MAP_W = 200, MAP_H = 200, TILE = 24;
  const VIEW_W = 960, VIEW_H = 600;
  const TICK_MS = 1000;
  const CONSTRUCT_TIME_MS = 10000;

  // Resources
  const RES = {
    vials: 100,       // currency
    biomass: 30,
    power: 0,
    powerCap: 0,
  };

  const HQ = {
    level: 1,
    illegalRemaining: 0,
  };

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const hud = {
    vials: document.getElementById('vials'),
    biomass: document.getElementById('biomass'),
    power: document.getElementById('power'),
    powerCap: document.getElementById('powerCap'),
    hqLevel: document.getElementById('hqLevel'),
    outposts: document.getElementById('outposts'),
  };

  const logBox = document.getElementById('log');
  function log(msg){ const t = new Date().toLocaleTimeString(); logBox.innerHTML = `[${t}] ${msg}<br>` + logBox.innerHTML; }

  // Camera
  const camera = { x: 0, y: 0 };
  canvas.addEventListener('wheel', (e)=>{
    // simple pan with wheel
    camera.x = Math.max(0, Math.min(MAP_W*TILE - VIEW_W, camera.x + (e.deltaY>0? 64:-64)));
  });
  canvas.addEventListener('mousedown', (e)=>{
    dragging = true; dragStart = {x: e.clientX, y: e.clientY, camX: camera.x, camY: camera.y};
  });
  let dragging=false, dragStart=null;
  window.addEventListener('mouseup', ()=> dragging=false);
  window.addEventListener('mousemove', (e)=>{
    if(!dragging) return;
    camera.x = Math.max(0, Math.min(MAP_W*TILE - VIEW_W, dragStart.camX - (e.clientX - dragStart.x)));
    camera.y = Math.max(0, Math.min(MAP_H*TILE - VIEW_H, dragStart.camY - (e.clientY - dragStart.y)));
  });

  // Map generation (seeded-ish)
  function rng(seed){ let s=seed%2147483647; return ()=> (s = s*48271 % 2147483647)/2147483647; }
  const rnd = rng(1337);

  const TileType = { WASTE:0, RUIN:1, GROWTH:2 };
  const tiles = new Array(MAP_W*MAP_H).fill(0).map((_,i)=>{
    const x=i%MAP_W, y=(i/MAP_W)|0;
    let type = (rnd()<0.1)? TileType.GROWTH : (rnd()<0.35? TileType.RUIN: TileType.WASTE);
    return { x, y, type, revealed: (x<30 && y<20), buildingId: null, illegal: false, hazard: null, outpostId: null };
  });

  // Place outposts (10) roughly equally spaced
  const outposts = [];
  (function placeOutposts(){
    const spots = [
      [10,10],[40,18],[80,22],[120,16],[160,12],
      [20,80],[60,90],[100,85],[140,88],[180,70]
    ];
    for(let i=0;i<spots.length;i++){
      const [tx,ty]=spots[i];
      const id=i;
      outposts.push({ id, x:tx, y:ty, level:1, connected:false, illegalRemaining:0 });
      tile(tx,ty).outpostId = id;
      tile(tx,ty).revealed = true;
    }
  })();

  // Illegal buildings clusters
  const illegalSites = [];
  function addIllegal(x,y){
    const t = tile(x,y);
    if(!t) return;
    t.illegal = true;
    illegalSites.push({x,y, cleared:false});
  }
  for(let i=0;i<35;i++){
    addIllegal((rnd()*MAP_W)|0, (rnd()*MAP_H)|0);
  }
  HQ.illegalRemaining = illegalSites.length;

  // Hazards: 3 solar flare zones (rectangles for MVP)
  const flareZones = [
    {x:30,y:30,w:40,h:20},
    {x:110,y:10,w:30,h:30},
    {x:150,y:60,w:45,h:20},
  ];

  // Buildings catalog
  const Buildings = {
    HQ: {
      key:'HQ', name:'HQ', power: 2, cost:{vials:50,biomass:10}, abilities:['Pulse','Link','Overmind','Vault']
    },
    OUTPOST: {
      key:'OUTPOST', name:'Outpost', power:1, cost:{vials:20,biomass:5}, abilities:['Radius','Relay','Repair','Scan']
    },
    WATCHTOWER: {
      key:'WATCHTOWER', name:'Watchtower', power:1, cost:{vials:8,biomass:2},
      abilities:['Flare','Track','Snipe','Jam']
    },
    REPAIR: {
      key:'REPAIR', name:'Repair Bay', power:1, cost:{vials:10,biomass:4},
      abilities:['Speed','Radius','Auto','Self']
    },
    TURRET: {
      key:'TURRET', name:'Defense Turret', power:1, cost:{vials:12,biomass:4},
      abilities:['Damage','Rate','Range','Eff']
    },
    POWER: {
      key:'POWER', name:'Power Plant', power:-4, cost:{vials:12,biomass:6},
      abilities:['Output','Eff','Storage','Shield']
    },
    SYNTH: {
      key:'SYNTH', name:'Synthetic Farm', power:1, cost:{vials:10,biomass:3},
      abilities:['Output','Growth','Eff','Pest']
    },
    NAT: {
      key:'NAT', name:'Natural Farm (Illegal)', power:1, cost:{vials:8,biomass:2},
      abilities:['Output','Growth','Spoil','Covert']
    },
    PROC: {
      key:'PROC', name:'Processing Plant', power:1, cost:{vials:14,biomass:6},
      abilities:['Speed','Yield','Eff','Waste']
    },
    DRONE: {
      key:'DRONE', name:'Drone Factory', power:2, cost:{vials:16,biomass:6},
      abilities:['Speed','Cap','Auto','Armor']
    },
    STORAGE: {
      key:'STORAGE', name:'Storage Vault', power:1, cost:{vials:10,biomass:4},
      abilities:['Stack','Secure','Feed','Trade']
    },
  };

  const buildOrder = ['WATCHTOWER','REPAIR','TURRET','POWER','SYNTH','NAT','PROC','DRONE','STORAGE'];

  const buildListEl = document.getElementById('buildList');
  function renderBuildList(){
    buildListEl.innerHTML = '';
    buildOrder.forEach(key=>{
      const b = Buildings[key];
      const div = document.createElement('button');
      div.className='build-btn';
      div.innerHTML = `<strong>${b.name}</strong><small>Power ${b.power>=0?'+':''}${b.power} • Cost ${b.cost.vials}V/${b.cost.biomass}B</small>`;
      div.onclick = ()=> setPlacing(b.key);
      buildListEl.appendChild(div);
    });
  }

  // Game state
  const buildings = []; // {id,x,y,type,level,abilities:{a:true}, chosen:[...] , constructingUntil:ms}
  let nextBuildingId = 1;
  let placingKey = null;
  function setPlacing(key){ placingKey = key; log(`Placing: ${Buildings[key].name}. Click a revealed tile.`); }

  function tile(x,y){
    if(x<0||y<0||x>=MAP_W||y>=MAP_H) return null;
    return tiles[y*MAP_W + x];
  }

  // Spawn initial HQ and one Outpost
  function placeInitial(){
    placeBuilding(MAP_W/2|0, MAP_H/2|0, 'HQ', true);
    outposts[0].connected=true;
    placeBuilding(outposts[0].x, outposts[0].y, 'OUTPOST', true);
  }

  function canAfford(cost){
    return RES.vials>=cost.vials && RES.biomass>=cost.biomass;
  }

  function pay(cost){
    RES.vials-=cost.vials; RES.biomass-=cost.biomass;
  }

  function placeBuilding(tx,ty,key,free=false){
    const bdef = Buildings[key];
    const t = tile(tx,ty);
    if(!t || !t.revealed || t.buildingId) { log('Invalid placement. Reveal tile first.'); return false; }
    if(!free && !canAfford(bdef.cost)) { log('Not enough resources.'); return false; }
    if(!free) pay(bdef.cost);
    const id = nextBuildingId++;
    const constructingUntil = Date.now() + CONSTRUCT_TIME_MS;
    const b = { id, x:tx, y:ty, key, name:bdef.name, level:0, chosen:[], abilities:{}, constructingUntil };
    buildings.push(b);
    t.buildingId = id;
    log(`Constructing ${bdef.name} (10s)...`);
    return true;
  }

  // Ability selection: 4 abilities listed; player can toggle pick up to 2 per building
  function pickAbility(b, ab){
    const bdef = Buildings[b.key];
    if(!bdef.abilities.includes(ab)) return;
    const has = b.chosen.includes(ab);
    if(has){
      b.chosen = b.chosen.filter(x=>x!==ab);
    }else{
      if(b.chosen.length>=2){ log('You can only select 2 abilities.'); return; }
      b.chosen.push(ab);
    }
    renderSelected(b);
  }

  function upgradeBuilding(b){
    // Can upgrade instantly if has 2 abilities selected at >= current level (we abstract levels per building for MVP)
    if(b.chosen.length<2){ log('Choose 2 abilities before upgrading.'); return; }
    b.level++;
    log(`${b.name} upgraded to Lv${b.level}.`);
    // Effects: apply generic stat bumps
    applyBuildingEffects();
  }

  function destroyBuilding(b){
    const t = tile(b.x,b.y);
    t.buildingId = null;
    const idx = buildings.findIndex(x=>x.id===b.id);
    if(idx>=0) buildings.splice(idx,1);
    log(`${b.name} destroyed. Abilities reset.`);
  }

  // Power calc: POWER building has negative power = generates capacity; others consume.
  function recalcPower(){
    let cap = 0, used = 0;
    for(const b of buildings){
      if(Date.now() < b.constructingUntil) continue;
      const p = Buildings[b.key].power;
      if(p<0) cap += (-p);
      else used += p;
    }
    RES.powerCap = cap;
    RES.power = Math.max(0, cap - used);
  }

  // Simple resource tick
  function tick(){
    // Reveal slowly around outposts
    for(const o of outposts){
      if(!o.connected) continue;
      const rad = 6 + o.level*2;
      for(let dy=-rad; dy<=rad; dy++){
        for(let dx=-rad; dx<=rad; dx++){
          const t = tile(o.x+dx, o.y+dy);
          if(t) t.revealed = true;
        }
      }
    }

    // Add resources from farms & processing
    let biomassGain = 0, vialGain = 0;
    let synthActive = true, dronesActive = true;
    // Solar flare events: every 120s for 10s
    const timeSec = Math.floor(Date.now()/1000);
    const flare = (timeSec % 120) < 10;
    if(flare){
      synthActive = false;
      dronesActive = false;
    }
    for(const b of buildings){
      if(Date.now() < b.constructingUntil) continue;
      switch(b.key){
        case 'SYNTH':
          if(synthActive) biomassGain += 1 + b.level; // simple
          break;
        case 'NAT':
          biomassGain += 5 + b.level*2;
          break;
        case 'PROC':
          // Convert biomass -> vials: natural 5->20, synthetic 1->4 approximated by rate
          const convert = Math.min(RES.biomass, 2 + b.level);
          RES.biomass -= convert;
          vialGain += convert * 4; // average rate
          break;
      }
    }
    RES.biomass += biomassGain;
    RES.vials += vialGain;

    recalcPower();
    renderHUD();
    render();
  }

  // UI selection
  let selected = null;
  canvas.addEventListener('click', (e)=>{
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left + camera.x;
    const my = e.clientY - rect.top + camera.y;
    const tx = Math.floor(mx / TILE);
    const ty = Math.floor(my / TILE);
    const t = tile(tx,ty);
    if(!t) return;
    if(placingKey){
      placeBuilding(tx,ty,placingKey);
      return;
    }
    if(t.buildingId){
      selected = buildings.find(b=>b.id===t.buildingId) || null;
    }else{
      selected = null;
    }
    renderSelected(selected);
  });

  function renderSelected(b){
    const el = document.getElementById('selectedInfo');
    if(!b){ el.innerHTML = 'None'; return; }
    const bdef = Buildings[b.key];
    const done = Date.now() >= b.constructingUntil;
    let abilities = '';
    for(const ab of bdef.abilities){
      const picked = b.chosen.includes(ab);
      abilities += `<div class="ability"><span>${ab}</span><span class="badge">${picked?'Picked':'—'}</span><button data-ab="${ab}">${picked?'Unpick':'Pick'}</button></div>`;
    }
    el.innerHTML = `
      <div><strong>${b.name}</strong> <span class="badge">Lv ${b.level}</span> ${!done?'<span class="badge">Constructing…</span>':''}</div>
      <div>Abilities (choose 2):</div>
      ${abilities}
      <div style="margin-top:8px;display:flex;gap:8px">
        <button id="upgradeBtn">Upgrade</button>
        <button id="destroyBtn">Destroy</button>
      </div>
    `;
    el.querySelectorAll('button[data-ab]').forEach(btn=>{
      btn.onclick = ()=> { pickAbility(b, btn.getAttribute('data-ab')); };
    });
    el.querySelector('#upgradeBtn').onclick = ()=> upgradeBuilding(b);
    el.querySelector('#destroyBtn').onclick = ()=> destroyBuilding(b);
  }

  function renderHUD(){
    hud.vials.textContent = RES.vials|0;
    hud.biomass.textContent = RES.biomass|0;
    hud.power.textContent = RES.power|0;
    hud.powerCap.textContent = RES.powerCap|0;
    hud.hqLevel.textContent = HQ.level;
    hud.outposts.textContent = outposts.filter(o=>o.connected).length;
  }

  function render(){
    ctx.clearRect(0,0,canvas.width,canvas.height);
    const startX = Math.floor(camera.x / TILE);
    const startY = Math.floor(camera.y / TILE);
    const visX = Math.ceil(canvas.width / TILE)+2;
    const visY = Math.ceil(canvas.height / TILE)+2;

    for(let y=0;y<visY;y++){
      for(let x=0;x<visX;x++){
        const tx = startX + x, ty = startY + y;
        const t = tile(tx,ty);
        if(!t) continue;
        const px = tx*TILE - camera.x, py = ty*TILE - camera.y;
        if(!t.revealed){
          ctx.fillStyle = '#0a0f14';
        }else{
          if(t.type===0) ctx.fillStyle = '#10171e';
          else if(t.type===1) ctx.fillStyle = '#131e28';
          else ctx.fillStyle = '#14242e';
        }
        ctx.fillRect(px,py,TILE-1,TILE-1);
        if(t.illegal && t.revealed){
          ctx.fillStyle = 'rgba(255,80,80,0.6)';
          ctx.fillRect(px+6,py+6,12,12);
        }
      }
    }

    // Draw flare zones
    ctx.strokeStyle = 'rgba(255,210,80,0.35)';
    flareZones.forEach(z=>{
      const px = z.x*TILE - camera.x, py = z.y*TILE - camera.y;
      ctx.strokeRect(px,py,z.w*TILE,z.h*TILE);
    });

    // Draw buildings
    for(const b of buildings){
      const done = Date.now() >= b.constructingUntil;
      const px = b.x*TILE - camera.x, py = b.y*TILE - camera.y;
      ctx.fillStyle = done ? '#70a0ff' : '#55739e';
      ctx.fillRect(px+2,py+2,TILE-4,TILE-4);
      ctx.fillStyle = '#0b0f14';
      ctx.fillText(b.key.substring(0,2), px+4, py+16);
    }

    // Draw outposts
    for(const o of outposts){
      const px = o.x*TILE - camera.x, py = o.y*TILE - camera.y;
      ctx.strokeStyle = o.connected? '#5de28a' : '#888';
      ctx.strokeRect(px+4,py+4,TILE-8,TILE-8);
    }
  }

  function applyBuildingEffects(){
    // Simplified: storage boosts, etc. (placeholder to wire later)
  }

  // Save/Load
  document.getElementById('saveBtn').onclick = ()=>{
    const state = {RES,HQ,buildings,outposts,tiles: tiles.map(t=>({revealed:t.revealed, illegal:t.illegal}))};
    localStorage.setItem('hollowEdenSave', JSON.stringify(state));
    log('Saved.');
  };
  document.getElementById('loadBtn').onclick = ()=>{
    const s = localStorage.getItem('hollowEdenSave');
    if(!s){ log('No save found.'); return; }
    const state = JSON.parse(s);
    Object.assign(RES, state.RES);
    Object.assign(HQ, state.HQ);
    // restore buildings shallow
    buildings.length=0;
    for(const b of state.buildings){
      buildings.push(b);
      tile(b.x,b.y).buildingId = b.id;
    }
    // restore tiles revealed/illegal only
    state.tiles.forEach((st,i)=>{
      tiles[i].revealed = st.revealed;
      tiles[i].illegal = st.illegal;
    });
    renderHUD(); renderSelected(null); log('Loaded.');
  };
  document.getElementById('resetBtn').onclick = ()=>{
    localStorage.removeItem('hollowEdenSave'); location.reload();
  };

  // Upgrade HQ button (requires all illegal cleared within radius of HQ + all outposts for MVP we require zero illegal left globally)
  document.getElementById('upgradeHQBtn').onclick = ()=>{
    const remaining = tiles.filter(t=>t.illegal).length;
    if(remaining>0){ log(`Cannot upgrade HQ. Illegal sites remaining: ${remaining}`); return; }
    HQ.level++;
    log(`HQ upgraded to Lv${HQ.level}. Global difficulty increased.`);
  };

  renderBuildList();
  placeInitial();
  renderHUD();
  renderSelected(null);
  render();

  setInterval(tick, TICK_MS);
})();