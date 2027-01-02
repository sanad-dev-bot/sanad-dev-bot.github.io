(()=>{const c=document.getElementById('snow');if(!c)return;const x=c.getContext('2d');let w,h,flakes=[];const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
function resize(){w=c.width=innerWidth;h=c.height=innerHeight;flakes=Array.from({length:Math.min(90,w/14)},()=>({x:Math.random()*w,y:Math.random()*h,r:Math.random()*2.2+.6,s:Math.random()*.55+.2,d:Math.random()*1.4-.7,o:Math.random()*.55+.25}));draw();}
function draw(){x.clearRect(0,0,w,h);for(const f of flakes){x.beginPath();x.arc(f.x,f.y,f.r,0,7);x.fillStyle=`rgba(220,240,255,${f.o})`;x.fill();}}
function tick(){for(const f of flakes){f.y+=f.s;f.x+=f.d*.25;if(f.y>h+4){f.y=-4;f.x=Math.random()*w}if(f.x>w+4)f.x=-4;if(f.x<-4)f.x=w+4}draw();requestAnimationFrame(tick)}
addEventListener('resize',resize);resize();if(!reduced)tick();})();
