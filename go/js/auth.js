const cfg=window.SUPABASE_CONFIG||{};
const configured=cfg.url&&!cfg.url.includes("PASTE_")&&cfg.anonKey&&!cfg.anonKey.includes("PASTE_");
const msg=document.getElementById("auth-msg");
function show(text,ok){if(!msg)return;msg.textContent=text;msg.className="notice"+(ok?" success":"");msg.classList.remove("hidden");}
let supabase=null;
async function client(){
  if(supabase)return supabase;
  const m=await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
  supabase=m.createClient(cfg.url,cfg.anonKey);return supabase;
}
function toEmail(username){return username.trim().toLowerCase()+"@"+cfg.usernameDomain;}
async function handle(mode,form){
  if(!configured){show("نظام الحسابات لسه مش متفعل: لازم يتربط بقاعدة بيانات Supabase الأول (شوف ملف README).");return;}
  const d=new FormData(form);
  const username=String(d.get("username")||"").trim();
  const password=String(d.get("password")||"");
  const gmail=String(d.get("gmail")||"").trim();
  if(!/^[a-zA-Z0-9_.-]{3,30}$/.test(username)){show("اليوزر لازم يكون 3-30 حرف إنجليزي أو أرقام أو _ . -");return;}
  if(password.length<8){show("الباسورد لازم يكون 8 حروف على الأقل.");return;}
  try{
    const sb=await client();
    if(mode==="register"){
      const{data,error}=await sb.auth.signUp({email:toEmail(username),password,options:{data:{username,gmail:gmail||null}}});
      if(error)throw error;
      if(data.user){await sb.from("profiles").upsert({id:data.user.id,username,gmail:gmail||null});}
      show("اتعمل حسابك يا "+username+" ✅ دلوقتي سجل دخولك.",true);
    }else{
      const{data,error}=await sb.auth.signInWithPassword({email:toEmail(username),password});
      if(error)throw error;
      const{data:profile}=await sb.from("profiles").select("username,role").eq("id",data.user.id).single();
      show("أهلًا بيك يا "+(profile?.username||username)+" ✅",true);setTimeout(()=>location.href="choices.html",600);
    }
  }catch(err){show("حصلت مشكلة: "+(err.message||err));}
}
document.addEventListener("DOMContentLoaded",()=>{
  if(!configured)show("تنبيه: نظام الحسابات هيتفعل بعد ربط قاعدة البيانات (Supabase). الشكل جاهز، والتفعيل خطواته في ملف README.");
  const reg=document.getElementById("register-form"),log=document.getElementById("login-form");
  reg?.addEventListener("submit",e=>{e.preventDefault();handle("register",reg);});
  log?.addEventListener("submit",e=>{e.preventDefault();handle("login",log);});
  const tabs=document.querySelectorAll("[data-tab]");
  tabs.forEach(t=>t.addEventListener("click",()=>{
    tabs.forEach(x=>x.classList.remove("red"));t.classList.add("red");
    reg.classList.toggle("hidden",t.dataset.tab!=="register");
    log.classList.toggle("hidden",t.dataset.tab!=="login");
  }));
});
