'use strict';
// Run with Playwright installed. The live LAN protocol is exercised over loopback.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {launch}=require('../lan.cjs');

async function run(){
 const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM_PATH||undefined,
  args:[process.env.SOFTWARE_RENDER?'--disable-webgl':'--enable-unsafe-swiftshader']
 });
 const errors=[];
 async function open(url){
  const page=await browser.newPage({viewport:{width:800,height:540}});
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
   localStorage.setItem('offClockSilent','yes');
   // Step the simulation explicitly, without relying on render speed.
   const raf=window.requestAnimationFrame;
   window.requestAnimationFrame=cb=>cb===window.frame?0:raf.call(window,cb);
   HTMLCanvasElement.prototype.requestPointerLock=()=>{};
  });
  await page.goto(url,{timeout:90000});
  return page
 }
 let servers=[];
 try{
  const lan=await launch({ip:'127.0.0.2',mask:'255.0.0.0'},15871);
  servers=lan.servers;
  const solo=await open(lan.home);
  await solo.evaluate(()=>$('partyClose').click());
  const check=await solo.evaluate(()=>{
   const verify=(value,label)=>{if(!value)throw Error(label)};
   $('timed').click();elapsed=38;simulate(.01);
   verify(!raids[0]&&nextBossAt===Infinity&&$('lifeMeter').hidden,'timed mode');
   pauseGame();verify($('bossSelect').hidden,'timed invite');
   back();
   zones.forEach((_,i)=>{
    zone=i;start(false);
    verify(nextBossAt>=10&&nextBossAt<=19,'free delay');
    elapsed=nextBossAt;simulate(.01);hud();
    verify(raids.length>=2&&raids.length<=3&&new Set(raids.map(v=>v.type)).size===raids.length,'group size in zone '+i);
    verify(raids[0]?.phase==='warn'&&!$('bossCard').hidden,'warning in zone '+i);
    verify(raids[0].s===(zones[i].air?10:1),'scale '+i);
    verify(!bossBox(raids[0]),'not targetable during warning');
    back();verify(!raids[0],'back to menu')
   });
   zone=2;start(false);pauseGame();$('invitePick').value='ye';$('inviteBoss').click();simulate(.01);
   verify(raids[0].type==='ye'&&raids.length>=2,'pause choice');
   // Isolate the original boss to measure each skill and hit independently.
   raids.length=1;
   const soloYe=()=>{preferredBoss='ye';startWave(0,bossPlayers()[0],1)};
   const tick=t=>{elapsed=t;advanceBoss(t);hud()};
   tick(raids[0].at+.1);
   verify(raids[0].hp===6600,'health');
   const lock=()=>{
    const d=sub(bossBox(raids[0]).p,player);
    yaw=Math.atan2(d[0],-d[2]);pitch=Math.asin(d[1]/hypot(...d))
   };
   lock();
   verify(aim()?.boss,'aim');
   for(let w of [SURGE,ZOOM,COMET,SLICE]){
    if(w===SLICE)player[2]=raids[0].foot[2]+1.44;
    equip(w,true);lock();const hp=raids[0].hp;hit();
    if(w===COMET)advanceComets(.1);
    verify(hp-raids[0].hp===[22,160,275,48][w],'one hit per item '+w)
   }
   power=100;let hp=raids[0].hp;blast();
   verify(raids[0].hp===hp-390&&power===0,'shockwave');
   // Use a fresh, intact lobby to check damage and attribution.
   start(false);soloYe();tick(0);tick(4);tick(6.3);
   verify(raids[0].cast.kind==='punch'&&broken===0,'punch telegraph');
   const impact=raids[0].cast.at;tick(impact+.01);
   verify(broken>0&&score===0&&bossPenalty?.kind==='punch','collateral damage');
   const n=broken;tick(impact+.12);verify(broken===n,'one impact');
   raids[0].hp=2900;tick(raids[0].next+.01);verify(raids[0].cast.kind==='photo','photo');
   verify(raids[0].cast.at-raids[0].cast.start<bossSkills.photo.wind,'faster second phase');
   tick(raids[0].cast.at);verify(raids[0].hp===3164&&applyBossPenalty(.05)<1,'photo heal and slow');
   tick(raids[0].next+.01);verify(raids[0].cast.kind==='wave','wave');
   power=100;tick(raids[0].cast.at+.85);tick(raids[0].cast.at+1.1);
   verify(power===65,'wave drains only once');
   // Dodge all three in turn. Moving after the telegraph must not move the mark.
   tick(raids[0].next+.01);player[0]=3.7;tick(raids[0].cast.at);
   verify(!raids[0].cast.hit.length,'dodge fist');
   tick(raids[0].next+.01);player[0]=.42;tick(raids[0].cast.at);
   verify(!raids[0].cast.hit.length&&raids[0].hp===3164,'dodge photo');
   tick(raids[0].next+.01);player[1]=2.42;tick(raids[0].cast.at+1.65);
   verify(power===65&&!raids[0].cast.hit.length,'jump over ring');
   const end=raids[0].end;relocate(6);tick(elapsed+.5);tick(elapsed+3.5);
   verify(raids[0].s===10&&raids[0].hp===3164&&raids[0].end===end,'follow between zones');
   tick(end+.01);verify(raids[0].phase==='left','timeout');
   tick(raids[0].at+.02);verify(!raids[0]&&nextBossAt>elapsed,'cooldown');
   start(false);soloYe();tick(0);tick(4.5);lock();equip(SURGE,true);
   const rng=Math.random;Math.random=()=>.95;
   raids[0].hp=1;hit();Math.random=rng;verify(raids[0].phase==='won'&&score===3001&&!bossBox(raids[0]),'victory');
   tick(raids[0].at+.02);tick(nextBossAt+.01);verify(raids[0].phase==='warn','respawn');
   // A ground strike near a tower should remove floors without awarding points.
   zone=6;start(false);soloYe();tick(0);tick(4);tick(6.3);
   const tower=skyBlocks[0];
   raids[0].cast.marks=[[tower.x+tower.w/2+.5,streetY,tower.z]];
   tick(raids[0].cast.at);
   verify(tower.left<tower.n&&broken>0&&score===0,'city destruction');
   // Exercise the real city spawn, at the flight ceiling and above the street.
   const fly=()=>{
    zone=1;start(false);player[1]=27.5;soloYe();tick(0);tick(4.1);
    verify(inBossArena(player,raids[0]),'open air spawn');
    power=100;raids[0].hp=4800
   };
   const launchAir=kind=>{
    tick(raids[0].next+.001);const c=raids[0].cast;
    verify(c.kind===kind&&!c.hit.length,'air telegraph '+kind);
    const dir=sub(bossBox(raids[0]).p,player);
    yaw=Math.atan2(dir[0],-dir[2]);pitch=Math.asin(dir[1]/hypot(...dir));
    return c
   };
   fly();
   for(const [kind,expected] of [['planes',75],['halo',35],['bubbles',35]]){
    const c=launchAir(kind);
    tick(c.at+.38);drawPlay(elapsed);
    verify(!gl||gl.getError()===0,'render '+kind);
    const end=c.at+bossSkills[kind].duration;
    for(let t=elapsed+.05;t<end;t+=.05)tick(t);
    tick(end+.01);
    verify(c.hit.length===1&&power===expected,'air hit '+kind+' '+JSON.stringify({c,player,power,foot:raids[0].foot,phase:raids[0].phase,near:inBossArena(player,raids[0])}));
    if(kind==='bubbles')verify(raids[0].hp===4932,'bubble heal');
   }
   fly();
   // A clear stretch of road for the moving evasion check.
   player=[-45,27.5,19];raids[0].foot=[-45,streetY,0];
   let c=launchAir('planes');
   player[1]-=9;tick(c.at+1.48);
   verify(!c.hit.length&&power===100,'dodge planes');
   c=launchAir('halo');player[1]-=6;tick(c.at+1.94);
   verify(!c.hit.length&&power===100,'change altitude to dodge halo');
   c=launchAir('bubbles');
   const startBubble=c.marks[0].slice();
   for(let i=0;i<70;i++){
    player[1]=min(27.5,player[1]+.5);
    player[2]+=.6;
    tick(c.at+i*.05)
   }
   verify(!c.hit.length&&hypot(...sub(c.marks[0],startBubble))>1,'outrun moving bubble');
   relocate(6);inviteBoss(elapsed,bossPlayers()[0],'ye',raids[0]);tick(raids[0].at+.1);tick(raids[0].next+.01);
   verify(raids[0].cast.kind==='punch','return to ground skills');
   return {objectsBroken:n,zones:zones.length,airSkills:3}
  });
  console.log('Free and timed modes passed',check);
  const rumble=await solo.evaluate(()=>{
   const check=(ok,why)=>{if(!ok)throw Error(why)};
   const rng=Math.random,tick=t=>{elapsed=t;advanceBoss(t);hud()};
   const skills=new Set();
   for(const air of [false,true])for(const type of ['wang','yang','zhang','lu']){
    zone=air?1:2;start(false);
    if(air)player[1]=27.5;
    preferredBoss=type;startWave(0,bossPlayers()[0],1);tick(4.1);
    const b=raids[0],users=bossPlayers();
    if(air){
     // Clear road above the city, no cover.
     player[0]=-45;player[2]=19;b.foot=[-45,streetY,0]
    }
    for(const kind of bossRoster[type].skills){
     const t=elapsed+3;startBossCast(b,t,users);
     const c=b.cast;check(c.kind===kind&&validBoss(b),'cast '+kind);
     elapsed=c.at-.25;resolveBossCast(b,elapsed,users);
     check(!c.hit.length,'wind-up '+kind);
     if(!air)drawPlay(elapsed);
     check(!gl||gl.getError()===0,'render '+kind);
     const end=c.at+(bossSkills[kind].duration||0);
     if(type!=='lu'){
      const safe=kind==='meeting'?c.marks[0]:add(player,[0,18,25]);
      check(!guestDanger(b,c,safe,end,c.at),'dodge '+kind);
      skills.add(kind)
     }
     const before=soloLife.life;
     power=100;b.hp=4200;
     if(kind==='heart'){
      const copy=structuredClone(c);
      resolveBossCast(b,end,[]);
      check(b.hp===4596,'unclaimed heart heals');
      b.hp=4200;b.cast=copy;b.cast.marks[0]=player.slice()
     }
     for(elapsed=c.at;elapsed<end;elapsed+=.06)resolveBossCast(b,elapsed,users);
     elapsed=end;resolveBossCast(b,end,users);
     check(b.cast.hit.length===1&&b.cast.finished,'contact '+kind+' air '+air);
     check(power===100-(bossSkills[kind].drain||0),'one hit '+kind);
     check(soloLife.life===before-bossDamage[kind],'life loss '+kind);
     if(kind==='heart')check(b.hp===4200,'interception')
    }
   }
   check(skills.size===12,'four unique abilities each');
   zone=2;Math.random=()=>.65;
   back();$('rumble').click();document.querySelector('#bossGrid [data-type="wang"]').click();
   check(raids[0].type==='wang'&&raids.length===3,'choose leader');
   tick(4.5);
   check($('bossRows').children.length===3,'three health bars');
   const boxes=bossBoxes();
   check(new Set([...boxes,...bossBoxes()]).size===3,'stable direct and area targets');
   resolveImpact(COMET,new Set(boxes),boxes[0]);
   check(raids.every(v=>v.hp===6325)&&score===825,'separate splash damage');
   // Force a rivalry on a clear lane without any player credit.
   start(false);preferredBoss='zhang';startWave(0,bossPlayers()[0],2);
   tick(4.1);
   const [attacker,victim]=raids;
   attacker.foot=[0,0,3.9];victim.foot=[2,0,3.9];
   attacker.next=victim.next=20;
   tick(7.8);check(attacker.duel?.target===victim.id,'rival targeting');
   victim.hp=1;Math.random=()=>.1;
   tick(9);Math.random=rng;
   check(victim.phase==='won'&&score===0&&raids.length===3,'rival KO without free points');
   const replacement=raids[2];
   check(replacement.type===victim.avenger&&new Set(raids.map(v=>v.type)).size===3,'replacement');
   check($('bossNews').textContent===bossRoster[victim.type].name+'被击倒，'+bossRoster[replacement.type].name+'前来复仇','KO text');
   tick(13.1);check(raids.length===2&&raids.every(bossActive),'revenge arrival');
   const snapshot=structuredClone(raids);snapshot[1].foot=null;
   readBossFrame(snapshot);check(raids[1]===replacement,'invalid frame rejected');
   return {skills:skills.size,duel:true,revenge:true}
  });
  console.log('Rumble passed',rumble);
  await solo.evaluate(()=>{
   const check=(ok,why)=>{if(!ok)throw Error(why)};
   const tick=t=>{elapsed=t;advanceBoss(t);hud()};
   zone=2;start(false,'wang');raids.length=1;
   check(soloLife.life===100&&!$('lifeMeter').hidden,'life on start');
   check(Object.keys(bossSkills).every(k=>Number.isFinite(bossDamage[k])),'every skill has an explicit value');
   const b=raids[0];
   tick(4.1);tick(b.next+.02);
   const at=b.cast.at;
   tick(at-.1);check(soloLife.life===100,'no damage in wind-up');
   tick(at);tick(at+.09);
   check(soloLife.life===88&&$('lifeValue').textContent==='88','paw damage once');
   const hit={skill:'punch',ids:[0],dead:[],source:b.id,p:player.slice()};
   commitBossImpact(hit,b,at+.2);
   check(soloLife.life===88,'grace after simultaneous hit');
   commitBossImpact(hit,b,at+1);
   check(soloLife.life===69,'protection expires');
   relocate(2);check(soloLife.life===69,'no heal by relocating');
   soloLife.life=5;b.cast=null;b.turn=0;tick(b.next+.01);tick(b.cast.at+.01);
   check(state==='end'&&soloLife.life===0&&$('title').textContent==='游戏失败','zero life ends run');
   check($('details').textContent.includes('猫爪三连拍'),'last skill on defeat');
   $('primary').click();
   check(state==='play'&&raids[0].type==='wang'&&soloLife.life===100&&!lastWound,'restart with chosen leader');
   back()
  });
  console.log('Life, grace, defeat and restart passed');
  await solo.close();
  const waitFor=(page,test)=>page.waitForFunction(test,null,{polling:30,timeout:5500});
  const [host,guest]=await Promise.all([open(lan.home),open(lan.base)]);
  await host.evaluate(()=>$('createParty').click());
  const link=await waitFor(host,()=>$('shareUrl').value||false);
  await guest.evaluate(url=>{$('partyCode').value=url;$('joinParty').click()},await link.jsonValue());
  await waitFor(guest,()=>room?.members.length===2);
  for(const page of [guest,host])await page.evaluate(()=>clearInterval(room.background));
  for(const pk of [false,true]){
   if(pk){
    await host.evaluate(()=>document.querySelector('[data-kind="pk"]').click());
    await waitFor(guest,()=>room?.mode==='pk')
   }
   await host.evaluate(()=>{
    for(let i=0;i<bossOptions.length&&room.bossType!=='ye';i++)$('roomBoss').click()
   });
   await waitFor(guest,()=>room.bossType==='ye');
   await guest.evaluate(()=>$('roomAction').click());
   await waitFor(host,()=>canStart());
   await host.evaluate(()=>$('roomAction').click());
   await waitFor(guest,()=>!!battle);
   async function step(time){
    await host.evaluate(t=>{
     battle.clock=performance.now()-t*1000;
     battle.lastPulse=-1000;stepNetwork(performance.now())
    },time);
   }
   await host.evaluate(()=>{window.savedRng=Math.random;Math.random=()=>.6});
   await step(12.1);
   await host.evaluate(()=>{Math.random=window.savedRng});
   await waitFor(guest,()=>raids[0]?.phase==='warn');
   const initial=await guest.evaluate(()=>raids[0].total);
   assert.equal(initial,9900);
   assert.deepEqual(await guest.evaluate(()=>room.members.map(u=>u.life)),[100,100]);
   const lineup=()=>raids.map(b=>[b.id,b.type,b.foot,b.phase,b.hp,b.avenger,b.duel?.target,b.cast?.kind]);
   const first=await host.evaluate(lineup);
   assert.ok(first.length>=2&&first.length<=3);
   assert.deepEqual(await guest.evaluate(lineup),first);
   await step(16.2);
   await waitFor(guest,()=>raids[0]?.phase==='active');
   await guest.evaluate(()=>{
    battle.time=16.2;
    const d=sub(bossBox(raids[0]).p,player);
    yaw=Math.atan2(d[0],-d[2]);pitch=Math.asin(d[1]/hypot(...d));
    equip(SURGE,true);localMove()
   });
   await waitFor(host,()=>raids[0].hp<raids[0].total);
   await step(18.5);
   await waitFor(guest,()=>raids[0]?.cast?.kind==='punch');
   assert.equal(await guest.evaluate(()=>raids[0].hp),initial-22);
   await step(20.6);
   await waitFor(guest,()=>raids[0]?.cast?.finished);
   const summary=()=>({life:room.members.map(u=>u.life),hp:raids[0].hp,dead:things.flatMap((o,i)=>o.alive?[]:[i]),work:battle.work,teams:battle.points});
   const result=await host.evaluate(summary);
   assert.deepEqual(await guest.evaluate(summary),result);
   assert.equal(result.work,0);
   assert.deepEqual(result.teams,[0,0]);
   if(!pk)assert.ok(result.dead.length>0);
   assert.ok(result.life.some(life=>life===81));
   // Complete the encounter with a host hit, then end the round.
   await host.evaluate(()=>{
    const rng=Math.random;Math.random=()=>.12;raids[0].hp=1;
    const d=sub(bossBox(raids[0]).p,player);
    yaw=Math.atan2(d[0],-d[2]);pitch=Math.asin(d[1]/hypot(...d));
    equip(SURGE,true);localMove();Math.random=rng
   });
   await step(21);
   await waitFor(guest,()=>raids[0]?.phase==='won');
   assert.deepEqual(await guest.evaluate(()=>room.members.map(u=>u.points)),[3001,3022]);
   assert.deepEqual(await guest.evaluate(lineup),await host.evaluate(lineup));
   assert.ok(await guest.evaluate(()=>{
    hud();return raids[0].avenger&&raids.some(b=>b.type===raids[0].avenger&&b.phase==='warn')&&$('bossNews').textContent.includes('被击倒，')&&$('bossNews').textContent.includes('前来复仇')
   }));
   await step(24.9);
   await waitFor(guest,()=>raids.every(b=>b.phase==='active'));
   assert.deepEqual(await guest.evaluate(lineup),await host.evaluate(lineup));
   // Check that a host-simulated duel, including its damage, reaches the guest.
   await host.evaluate(()=>{
    for(const [i,b] of raids.entries()){
     b.foot=[i*1.7-1.3,0,3.9];b.cast=b.duel=null;b.next=36;b.versusAt=i?36:25
    }
   });
   await step(25.2);
   await waitFor(guest,()=>!!raids[0].duel);
   const opponent=await guest.evaluate(()=>rivalBoss(raids[0]).id);
   await step(26.5);
   await waitFor(guest,()=>!raids[0].duel&&raids.some(b=>b.hp<b.total));
   assert.ok(await guest.evaluate(id=>raids.find(b=>b.id===id).hp<9900,opponent));
   assert.deepEqual(await guest.evaluate(lineup),await host.evaluate(lineup));
   if(!pk){
    await guest.evaluate(()=>{relocate(1);player[1]=27.5;battle.time=27;sendHost({t:'pose',round:battle.id,pose:packPose()})});
    await waitFor(host,()=>room.members[1].p[1]===27.5);
    await host.evaluate(()=>{
     relocate(1);player[1]=27.5;moveMember(myself(),packPose());
     raids=[];inviteBoss(27,myself(),'ye');room.members.forEach(u=>u.power=100)
    });
    await step(31.1);await step(33.4);
    await waitFor(guest,()=>raids[0]?.cast?.kind==='planes');
    assert.deepEqual(await guest.evaluate(()=>raids[0].cast.marks),await host.evaluate(()=>raids[0].cast.marks));
    await step(35.9);
    await waitFor(guest,()=>myself().power===75);
    await step(38.35);
    await waitFor(guest,()=>raids[0]?.cast?.kind==='halo');
    await step(41.8);
    await waitFor(guest,()=>myself().power===35);
    await step(43.4);await step(45.2);
    await waitFor(guest,()=>raids[0]?.cast?.kind==='bubbles'&&raids[0].cast.updated>=45);
    assert.deepEqual(await guest.evaluate(()=>raids[0].cast.marks),await host.evaluate(()=>raids[0].cast.marks));
    console.log('Shared flight paths, energy and bubble positions passed')
   }
   // The host can be knocked out without disconnecting a surviving guest.
   const knockout=id=>host.evaluate(id=>{
    const b=raids[0],u=room.members.find(v=>v.id===id);
    for(const v of raids){v.next=v.versusAt=120;v.cast=v.duel=null}
    u.life=3;u.safeUntil=u.shield=0;
    commitBossImpact({t:'bossImpact',round:battle.id,skill:'paw',ids:[id],dead:[],p:u.p,source:b.id},b,battle.time)
   },id);
   if(!pk){
    await knockout(0);await step(46);
    await waitFor(guest,()=>room.members[0].life===0);
    await step(50);
    assert.ok(await host.evaluate(()=>{
     simulate(.01);hud();
     return !livePlayer()&&myself().life===0&&myself().hp===0&&battle.watching===1&&$('matchPrompt').textContent.includes('游戏失败')
    }));
    assert.ok(await guest.evaluate(()=>livePlayer()&&myself().life>0));
   }
   await knockout(1);
   await step(pk?28:51);
   await waitFor(guest,()=>!battle&&!raids[0]);
   assert.equal(await guest.evaluate(()=>$('title').textContent),'游戏失败');
   assert.equal(await host.evaluate(()=>$('title').textContent),pk?'我方获胜！':'游戏失败');
   for(const page of [guest,host])await page.evaluate(()=>$('primary').click());
   console.log(pk?'PK passed':'Co-op passed',result)
  }
  assert.deepEqual(errors,[])
 }finally{
  await browser.close();
  for(const s of servers)s.close()
 }
}
run().catch(e=>{console.error(e);process.exitCode=1});
