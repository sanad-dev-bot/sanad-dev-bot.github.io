function copyText(btn,text){navigator.clipboard.writeText(text).then(()=>{const o=btn.textContent;btn.textContent="اتنسخ ✅";setTimeout(()=>btn.textContent=o,1600);}).catch(()=>{btn.textContent="انسخ يدويًا";});}
document.addEventListener("click",e=>{const b=e.target.closest("[data-copy]");if(b)copyText(b,b.getAttribute("data-copy"));});
function renderPrompts(){
 const box=document.getElementById("prompts");if(!box)return;
 const q=(document.getElementById("search")?.value||"").trim();
 const cat=document.querySelector(".chip.active")?.dataset.cat||"الكل";
 const list=PROMPTS.filter(p=>(cat==="الكل"||p.cat===cat)&&(!q||p.title.includes(q)||p.text.includes(q)||p.cat.includes(q)));
 box.innerHTML=list.length?list.map(p=>`<article class="card"><span class="tag">${p.cat}</span><h3>${p.title}</h3><div class="prompt" dir="rtl">${p.text}</div><p><button class="btn small" data-copy="${p.text.replace(/"/g,"&quot;")}">نسخ البرومبت</button></p></article>`).join(""):'<p class="notice">مفيش نتائج مطابقة، جرّب كلمة تانية.</p>';
 const c=document.getElementById("count");if(c)c.textContent=list.length+" برومبت";
}
function initLibrary(){
 const chips=document.getElementById("chips");if(!chips)return;
 const cats=["الكل",...new Set(PROMPTS.map(p=>p.cat))];
 chips.innerHTML=cats.map((c,i)=>`<button class="chip${i===0?" active":""}" data-cat="${c}">${c}</button>`).join("");
 chips.addEventListener("click",e=>{const b=e.target.closest(".chip");if(!b)return;document.querySelectorAll(".chip").forEach(x=>x.classList.remove("active"));b.classList.add("active");renderPrompts();});
 document.getElementById("search").addEventListener("input",renderPrompts);
 renderPrompts();
}
document.addEventListener("DOMContentLoaded",initLibrary);
