// Deterministic stereo sound design. Run with node tools/render-startup.cjs.
const fs = require('node:fs');
const path = require('node:path');
const rate = 44100, tau = Math.PI * 2;
let seed = 3917;
const random = () => ((seed = Math.imul(seed,1664525)+1013904223 >>> 0) / 4294967296);
const channels = [new Float32Array(rate*6),new Float32Array(rate*6)];
function sound(start, duration, gain, pan, fn) {
  const offset=Math.round(start*rate);
  for(let i=0;i<duration*rate && i+offset<channels[0].length;i++) {
    const t=i/rate, u=t/duration, p=typeof pan==='function'?pan(u):pan;
    const val=fn(t,u)*gain*Math.min(1,t*2700,(duration-t)*120);
    channels[0][i+offset]+=val*Math.sqrt((1-p)/2);
    channels[1][i+offset]+=val*Math.sqrt((1+p)/2);
  }
}
function glass(start,hz,gain,tail,pan) {
  for(const [ratio,level,decay] of [[1,1,1],[2.01,.18,.45],[3.76,.09,.28],[5.2,.035,.17]]) {
    sound(start,tail*decay,gain*level,pan,(t,u)=>Math.sin(tau*t*hz*ratio)*Math.exp(-5*u)*(1-Math.exp(-800*t)));
  }
}
function relay(start,amp,pan,freq) {
  let low=0;
  sound(start,.068,amp,pan,(t,u)=>{
    low+=.46*(random()*2-1-low);
    return (low*1.7+Math.sin(tau*freq*t)*.55+Math.sin(tau*freq*2.67*t)*.33)*Math.exp(-10*u);
  });
}
function air(start,duration,gain,pan) {
  let a=0,b=0;
  sound(start,duration,gain,pan,(t,u)=>{
    const noise=random()*2-1;
    a+=(noise-a)*(.035+.35*u*u);
    b+=(a-b)*.031;
    return (a-b)*Math.sin(Math.PI*u)**2;
  });
}
// Power relay and soft low-frequency impulse.
relay(.045,.53,-.12,620);relay(.084,.27,.12,410);
sound(.07,.78,.46,0,(t,u)=>Math.sin(tau*(57*t+2.8*(1-Math.exp(-28*t))))*Math.exp(-5*u));
air(.09,.65,.40,u=>u*1.4-.7);
sound(.15,3.49,.048,0,(t,u)=>(Math.sin(tau*110*t)+.44*Math.sin(tau*165*t))*Math.sin(Math.PI*u));
glass(.67,880,.21,.56,-.32);glass(1.08,1320,.18,.53,.32);
relay(1.55,.37,0,840);glass(1.57,1760,.105,.71,0);
// 40 contacts, one per six lamellae. Mechanical impulses accelerate into the twist.
for(let i=0;i<40;i++){
  const u=i/39,t=1.63+1.88*(1-Math.pow(1-u,1.45));
  const pan=.66*Math.sin(tau*(u-.25));
  relay(t,.095+.12*random(),pan,610+random()*490);
  if(i%5===0)glass(t,1320*(1+i%3*.5),.056,.23,pan);
}
air(1.82,1.82,.31,u=>u*1.6-.8);
sound(2.06,1.58,.091,u=>u*1.3-.65,(t,u)=>Math.sin(tau*(93*t+49*t*t))*Math.sin(Math.PI*u)**2);
// The second file starts only after the archive has loaded.
relay(3.665,.54,0,362);relay(3.704,.31,.1,614);
sound(3.66,.46,.44,0,(t,u)=>Math.sin(tau*75*t)*Math.exp(-5*u));
glass(3.708,659.255,.24,.72,-.18);
glass(3.84,987.767,.19,.7,.16);
glass(3.987,1318.51,.135,.83,0);
air(4.82,.92,.12,u=>.6-u*1.2);
relay(5.31,.12,-.7,760);relay(5.445,.12,.7,760);
function wav(name,from,to) {
  const start=Math.round(rate*from), frames=Math.round(rate*to)-start;
  const buffer=Buffer.alloc(44+frames*4);
  buffer.write('RIFF');buffer.writeUInt32LE(36+frames*4,4);buffer.write('WAVEfmt ',8);
  buffer.writeUInt32LE(16,16);buffer.writeUInt16LE(1,20);buffer.writeUInt16LE(2,22);
  buffer.writeUInt32LE(rate,24);buffer.writeUInt32LE(rate*4,28);buffer.writeUInt16LE(4,32);
  buffer.writeUInt16LE(16,34);buffer.write('data',36);buffer.writeUInt32LE(frames*4,40);
  let peak=0;
  for(let i=0;i<frames;i++)for(let c=0;c<2;c++){
    const v=Math.tanh(channels[c][i+start]*1.5);
    peak=Math.max(peak,Math.abs(v));
    buffer.writeInt16LE(Math.round(32767*v),44+4*i+2*c);
  }
  fs.writeFileSync(path.join(__dirname,'../web/audio',name+'.wav'),buffer);
  console.log(name,frames,peak);
}
wav('startup_power',0,3.65);
wav('startup_access',3.65,6);
