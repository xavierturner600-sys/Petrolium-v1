"use strict";
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const root = document.createElement("section");
  root.className = "voice-assistant";
  root.innerHTML = '<button class="va-launch" type="button" aria-label="Open voice assistant" title="Talk to your business assistant"><span aria-hidden="true">✦</span><span>Talk to Assistant</span></button><div class="va-panel hidden" role="dialog" aria-label="Gemini voice assistant"><header class="va-head"><div><strong>Gemini Business Assistant</strong><small>قدرتی اردو آواز · English</small></div><button class="va-close" type="button" aria-label="Close">×</button></header><div class="va-messages" aria-live="polite"><div class="va-msg assistant" dir="rtl">السلام علیکم! میں آپ کا بزنس اسسٹنٹ ہوں۔ مائیک دبائیں اور اپنے پیٹرول پمپ کے بارے میں سوال پوچھیں۔ میں آپ کو اردو میں جواب دوں گا۔</div></div><form class="va-form"><select class="va-lang" aria-label="Voice input language"><option value="ur-PK" selected>اردو</option><option value="en-PK">English</option></select><input class="va-input" maxlength="300" placeholder="اپنا سوال لکھیں یا مائیک دبائیں…" autocomplete="off" aria-label="Your question"><button class="va-mic" type="button" title="Speak in Urdu" aria-label="Start voice input">🎙</button><button class="va-send" type="submit">Send</button></form><p class="va-note">Gemini answers using your permitted business records and speaks the reply aloud. Microphone access is required.</p></div>';
  document.body.appendChild(root);
  const panel=$(".va-panel",root), messages=$(".va-messages",root), input=$(".va-input",root), mic=$(".va-mic",root), lang=$(".va-lang",root), send=$(".va-send",root);
  let activeAudio=null, recognition=null;
  const add=(who,txt,dir)=>{const el=document.createElement("div");el.className="va-msg "+who;el.textContent=txt;if(dir)el.dir=dir;messages.appendChild(el);messages.scrollTop=messages.scrollHeight;return el;};
  function stopAudio(){if(activeAudio){activeAudio.pause();activeAudio=null;}}
  async function speak(text,button,auto=false){
    stopAudio();
    if(button)button.textContent="Generating voice…";
    try{
      const r=await fetch("/api/assistant/voice",{method:"POST",headers:{"Content-Type":"application/json","X-Requested-With":"fetch"},body:JSON.stringify({text})});
      const j=await r.json();if(!r.ok)throw new Error(j.error||"Voice generation failed");
      const audio=new Audio("data:"+j.mimeType+";base64,"+j.audio);activeAudio=audio;
      audio.onended=()=>{if(button)button.textContent="▶ دوبارہ سنیں";if(activeAudio===audio)activeAudio=null;};
      audio.onerror=()=>{if(button)button.textContent="آواز دوبارہ چلائیں";};
      if(button)button.textContent="▶ چلائیں";
      try{await audio.play();if(button)button.textContent="آواز چل رہی ہے…";}
      catch(e){if(button)button.textContent="▶ جواب سنیں";}
    }catch(e){if(button)button.textContent="آواز دستیاب نہیں";if(auto)add("assistant","جواب آ گیا ہے، لیکن اس وقت آواز تیار نہیں ہو سکی۔ "+e.message);}
  }
  $(".va-launch",root).addEventListener("click",()=>{panel.classList.toggle("hidden");if(!panel.classList.contains("hidden"))input.focus();});
  $(".va-close",root).addEventListener("click",()=>{panel.classList.add("hidden");stopAudio();if(recognition){try{recognition.stop();}catch{}}});
  async function ask(q){
    add("user",q,/^[\u0600-\u06ff]/.test(q)?"rtl":null);input.value="";send.disabled=true;mic.disabled=true;
    const wait=add("assistant",lang.value==="ur-PK"?"آپ کے ریکارڈ چیک کر رہا ہوں…":"Checking your records…");
    try{
      const r=await fetch("/api/assistant",{method:"POST",headers:{"Content-Type":"application/json","X-Requested-With":"fetch"},body:JSON.stringify({question:q})});
      const j=await r.json();if(!r.ok)throw new Error(j.error||"Could not answer");
      wait.textContent=j.answer;wait.dir=/[\u0600-\u06ff]/.test(j.answer)?"rtl":"auto";
      const listen=document.createElement("button");listen.type="button";listen.className="va-listen";listen.textContent="آواز تیار کریں…";listen.setAttribute("aria-label","Listen to answer");listen.addEventListener("click",()=>speak(j.answer,listen));wait.appendChild(listen);
      messages.scrollTop=messages.scrollHeight;
      await speak(j.answer,listen,true);
    }catch(e){wait.textContent="معذرت، جواب حاصل نہیں ہو سکا: "+e.message;}
    finally{send.disabled=false;mic.disabled=false;input.focus();}
  }
  $(".va-form",root).addEventListener("submit",e=>{e.preventDefault();const q=input.value.trim();if(q)ask(q);});
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){mic.disabled=true;mic.title="اس براؤزر میں وائس اِن پٹ دستیاب نہیں۔ Chrome میں مائیک کی اجازت چیک کریں۔";}
  else{
    mic.addEventListener("click",()=>{
      if(recognition){try{recognition.stop();}catch{}}
      recognition=new SR();recognition.lang=lang.value;recognition.interimResults=true;recognition.maxAlternatives=1;
      mic.classList.add("listening");mic.textContent="سن رہا ہوں…";mic.setAttribute("aria-label","Listening");
      let finalText="";
      recognition.onresult=e=>{let interim="";for(let i=e.resultIndex;i<e.results.length;i++){const part=e.results[i][0].transcript;if(e.results[i].isFinal)finalText+=part;else interim+=part;}input.value=(finalText+interim).trim();};
      recognition.onerror=e=>{add("assistant",e.error==="not-allowed"?"مائیک استعمال کرنے کی اجازت دیں۔":"آواز سمجھ نہیں آئی، دوبارہ کوشش کریں۔");};
      recognition.onend=()=>{mic.classList.remove("listening");mic.textContent="🎙";mic.setAttribute("aria-label","Start voice input");const q=(finalText||input.value).trim();if(q)ask(q);};
      try{recognition.start();}catch{mic.classList.remove("listening");mic.textContent="🎙";}
    });
  }
})();
