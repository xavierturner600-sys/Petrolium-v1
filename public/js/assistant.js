"use strict";
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const root = document.createElement("section");
  root.className = "voice-assistant";
  root.innerHTML = '<button class="va-launch" type="button" aria-label="Open voice assistant" title="Ask about your business"> <span aria-hidden="true">✦</span><span>Ask Assistant</span></button><div class="va-panel hidden" role="dialog" aria-label="Business voice assistant"><header class="va-head"><div><strong>Business Assistant</strong><small>English · اردو</small></div><button class="va-close" type="button" aria-label="Close">×</button></header><div class="va-messages" aria-live="polite"><div class="va-msg assistant">Hello! Ask me about sales, purchases, cash received or credit balances. You can type or use your voice.<br><span dir="rtl">السلام علیکم! سیل، خریداری، وصول شدہ رقم یا کریڈٹ بیلنس کے بارے میں پوچھیں۔</span></div></div><form class="va-form"><select class="va-lang" aria-label="Voice input language"><option value="en-PK">English</option><option value="ur-PK">اردو</option></select><input class="va-input" maxlength="300" placeholder="Ask a question…" autocomplete="off" aria-label="Your question"><button class="va-mic" type="button" title="Speak" aria-label="Start voice input">🎙</button><button class="va-send" type="submit">Send</button></form><p class="va-note">Answers use figures saved in your website. Voice support depends on your browser.</p></div>';
  document.body.appendChild(root);
  const panel=$(".va-panel",root), messages=$(".va-messages",root), input=$(".va-input",root), mic=$(".va-mic",root), lang=$(".va-lang",root);
  const add=(who,txt)=>{const el=document.createElement("div");el.className="va-msg "+who;el.textContent=txt;messages.appendChild(el);messages.scrollTop=messages.scrollHeight;};
  const speak=(txt)=>{if(!("speechSynthesis" in window))return;window.speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(txt);const ur=/[\u0600-\u06ff]/.test(txt);u.lang=ur?"ur-PK":"en-PK";const voices=window.speechSynthesis.getVoices();const v=voices.find(x=>ur?/^ur/i.test(x.lang):/^en/i.test(x.lang));if(v)u.voice=v;window.speechSynthesis.speak(u);};
  $(".va-launch",root).addEventListener("click",()=>{panel.classList.toggle("hidden");if(!panel.classList.contains("hidden"))input.focus();});
  $(".va-close",root).addEventListener("click",()=>panel.classList.add("hidden"));
  async function ask(q){add("user",q);input.value="";const wait=document.createElement("div");wait.className="va-msg assistant va-wait";wait.textContent="Checking your records…";messages.appendChild(wait);messages.scrollTop=messages.scrollHeight;
    try{const r=await fetch("/api/assistant",{method:"POST",headers:{"Content-Type":"application/json","X-Requested-With":"fetch"},body:JSON.stringify({question:q})});const j=await r.json();if(!r.ok)throw new Error(j.error||"Could not answer");wait.textContent=j.answer;if(j.speak) speak(j.answer);}
    catch(e){wait.textContent="Sorry, I could not check that. "+e.message;}
  }
  $(".va-form",root).addEventListener("submit",e=>{e.preventDefault();const q=input.value.trim();if(q)ask(q);});
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){mic.disabled=true;mic.title="Voice input is not supported in this browser. You can type your question.";}
  else{mic.addEventListener("click",()=>{const rec=new SR();rec.lang=lang.value;rec.interimResults=false;rec.maxAlternatives=1;mic.classList.add("listening");rec.onresult=e=>{input.value=e.results[0][0].transcript;ask(input.value);};rec.onerror=()=>add("assistant","Voice input was unavailable. Please check microphone permission or type your question.");rec.onend=()=>mic.classList.remove("listening");try{rec.start();}catch{mic.classList.remove("listening");}});}
})();