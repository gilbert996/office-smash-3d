'use strict';
// Run with Playwright installed. The live LAN protocol is exercised over loopback.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {launch}=require('../lan.cjs');

async function run(){
 const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM_PATH||undefined,
  args:['--enable-unsafe-swiftshader']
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
  await page.goto(url);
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
   verify(!raid&&nextBossAt===Infinity,'timed mode');
   pauseGame();verify($('inviteBoss').hidden,'timed invite');
   back();
   zones.forEach((_,i)=>{
    zone=i;start(false);
    verify(nextBossAt>=10&&nextBossAt<=19,'free delay');
    elapsed=nextBossAt;simulate(.01);hud();
    verify(raid?.phase==='warn'&&!$('bossCard').hidden,'warning in zone '+i);
    verify(raid.s===(zones[i].air?10:1),'scale '+i);
    verify(!bossBox(),'not targetable during warning');
    back();verify(!raid,'back to menu')
   });
   zone=2;start(false);pauseGame();$('inviteBoss').click();simulate(.01);
   const tick=t=>{elapsed=t;advanceBoss(t);hud()};
   tick(raid.at+.1);
   verify(raid.hp===6600,'health');
   const lock=()=>{
    const d=sub(bossBox().p,player);
    yaw=Math.atan2(d[0],-d[2]);pitch=Math.asin(d[1]/hypot(...d))
   };
   lock();
   verify(aim()?.boss,'aim');
   for(let w of [SURGE,ZOOM,COMET,SLICE]){
    if(w===SLICE)player[2]=raid.foot[2]+1.44;
    equip(w,true);lock();const hp=raid.hp;hit();
    if(w===COMET)advanceComets(.1);
    verify(hp-raid.hp===[22,160,275,48][w],'one hit per item '+w)
   }
   power=100;let hp=raid.hp;blast();
   verify(raid.hp===hp-390&&power===0,'shockwave');
   // Use a fresh, intact lobby to check damage and attribution.
   start(false);nextBossAt=0;tick(0);tick(4);tick(6.3);
   verify(raid.cast.kind==='punch'&&broken===0,'punch telegraph');
   const impact=raid.cast.at;tick(impact+.01);
   verify(broken>0&&score===0&&bossPenalty?.kind==='punch','collateral damage');
   const n=broken;tick(impact+.12);verify(broken===n,'one impact');
   raid.hp=2900;tick(raid.next+.01);verify(raid.cast.kind==='photo','photo');
   verify(raid.cast.at-raid.cast.start<bossSkills.photo.wind,'faster second phase');
   tick(raid.cast.at);verify(raid.hp===3164&&applyBossPenalty(.05)<1,'photo heal and slow');
   tick(raid.next+.01);verify(raid.cast.kind==='wave','wave');
   power=100;tick(raid.cast.at+.85);tick(raid.cast.at+1.1);
   verify(power===65,'wave drains only once');
   // Dodge all three in turn. Moving after the telegraph must not move the mark.
   tick(raid.next+.01);player[0]=3.7;tick(raid.cast.at);
   verify(!raid.cast.hit.length,'dodge fist');
   tick(raid.next+.01);player[0]=.42;tick(raid.cast.at);
   verify(!raid.cast.hit.length&&raid.hp===3164,'dodge photo');
   tick(raid.next+.01);player[1]=2.42;tick(raid.cast.at+1.65);
   verify(power===65&&!raid.cast.hit.length,'jump over ring');
   const end=raid.end;relocate(6);tick(elapsed+.5);tick(elapsed+3.5);
   verify(raid.s===10&&raid.hp===3164&&raid.end===end,'follow between zones');
   tick(end+.01);verify(raid.phase==='left','timeout');
   tick(raid.at+.02);verify(!raid&&nextBossAt>elapsed,'cooldown');
   start(false);nextBossAt=0;tick(0);tick(4.5);lock();equip(SURGE,true);
   raid.hp=1;hit();verify(raid.phase==='won'&&score===3001&&!bossBox(),'victory');
   tick(raid.at+.02);tick(nextBossAt+.01);verify(raid.phase==='warn','respawn');
   // A ground strike near a tower should remove floors without awarding points.
   zone=6;start(false);nextBossAt=0;tick(0);tick(4);tick(6.3);
   const tower=skyBlocks[0];
   raid.cast.marks=[[tower.x+tower.w/2+.5,streetY,tower.z]];
   tick(raid.cast.at);
   verify(tower.left<tower.n&&broken>0&&score===0,'city destruction');
   // Exercise the real city spawn, at the flight ceiling and above the street.
   const fly=()=>{
    zone=1;start(false);player[1]=27.5;nextBossAt=0;tick(0);tick(4.1);
    verify(inBossArena(player,raid),'open air spawn');
    power=100;raid.hp=4800
   };
   const launchAir=kind=>{
    tick(raid.next+.001);const c=raid.cast;
    verify(c.kind===kind&&!c.hit.length,'air telegraph '+kind);
    const dir=sub(bossBox().p,player);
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
    verify(c.hit.length===1&&power===expected,'air hit '+kind+' '+JSON.stringify({c,player,power,foot:raid.foot,phase:raid.phase,near:inBossArena(player,raid)}));
    if(kind==='bubbles')verify(raid.hp===4932,'bubble heal');
   }
   fly();
   // A clear stretch of road for the moving evasion check.
   player=[-45,27.5,19];raid.foot=[-45,streetY,0];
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
   relocate(6);inviteBoss(elapsed,bossPlayers()[0]);tick(raid.at+.1);tick(raid.next+.01);
   verify(raid.cast.kind==='punch','return to ground skills');
   return {objectsBroken:n,zones:zones.length,airSkills:3}
  });
  console.log('Free and timed modes passed',check);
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
   await step(12.1);
   await waitFor(guest,()=>raid?.phase==='warn');
   const initial=await guest.evaluate(()=>raid.total);
   assert.equal(initial,9900);
   await step(16.2);
   await waitFor(guest,()=>raid?.phase==='active');
   await guest.evaluate(()=>{
    battle.time=16.2;
    const d=sub(bossBox().p,player);
    yaw=Math.atan2(d[0],-d[2]);pitch=Math.asin(d[1]/hypot(...d));
    equip(SURGE,true);localMove()
   });
   await waitFor(host,()=>raid.hp<raid.total);
   await step(18.5);
   await waitFor(guest,()=>raid?.cast?.kind==='punch');
   assert.equal(await guest.evaluate(()=>raid.hp),initial-22);
   await step(20.6);
   await waitFor(guest,()=>raid?.cast?.finished);
   const summary=()=>({hp:raid.hp,dead:things.flatMap((o,i)=>o.alive?[]:[i]),work:battle.work,teams:battle.points});
   const result=await host.evaluate(summary);
   assert.deepEqual(await guest.evaluate(summary),result);
   assert.equal(result.work,0);
   assert.deepEqual(result.teams,[0,0]);
   if(!pk)assert.ok(result.dead.length>0);
   // Complete the encounter with a host hit, then end the round.
   await host.evaluate(()=>{
    raid.hp=1;
    const d=sub(bossBox().p,player);
    yaw=Math.atan2(d[0],-d[2]);pitch=Math.asin(d[1]/hypot(...d));
    equip(SURGE,true);localMove()
   });
   await step(21);
   await waitFor(guest,()=>raid?.phase==='won');
   assert.deepEqual(await guest.evaluate(()=>room.members.map(u=>u.points)),[3001,3022]);
   if(!pk){
    await guest.evaluate(()=>{relocate(1);player[1]=27.5;battle.time=27;sendHost({t:'pose',round:battle.id,pose:packPose()})});
    await waitFor(host,()=>room.members[1].p[1]===27.5);
    await host.evaluate(()=>{
     relocate(1);player[1]=27.5;moveMember(myself(),packPose());
     inviteBoss(27,myself());room.members.forEach(u=>u.power=100)
    });
    await step(31.1);await step(33.4);
    await waitFor(guest,()=>raid?.cast?.kind==='planes');
    assert.deepEqual(await guest.evaluate(()=>raid.cast.marks),await host.evaluate(()=>raid.cast.marks));
    await step(35.9);
    await waitFor(guest,()=>myself().power===75);
    await step(38.35);
    await waitFor(guest,()=>raid?.cast?.kind==='halo');
    await step(41.8);
    await waitFor(guest,()=>myself().power===35);
    await step(43.4);await step(45.2);
    await waitFor(guest,()=>raid?.cast?.kind==='bubbles'&&raid.cast.updated>=45);
    assert.deepEqual(await guest.evaluate(()=>raid.cast.marks),await host.evaluate(()=>raid.cast.marks));
    console.log('Shared flight paths, energy and bubble positions passed')
   }
   await step(121);
   await waitFor(guest,()=>!battle&&!raid);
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
