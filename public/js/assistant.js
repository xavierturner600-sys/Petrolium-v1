"use strict";
(() => {
  const root=document.createElement("section");
  root.className="voice-assistant";
  root.innerHTML=`
    <button class="va-launch" type="button" aria-label="Open voice assistant"><span aria-hidden="true">✦</span><span>Voice Assistant</span></button>
    <section class="va-panel hidden" role="dialog" aria-label="Voice-only business assistant">
      <header class="va-head"><div><strong>Business Voice Assistant</strong><small>آپ بولیں، میں سنوں گا اور جواب دوں گا</small></div><button class="va-close" type="button" aria-label="Close">×</button></header>
      <div class="va-stage">
        <div class="va-orb" aria-hidden="true"><span>✦</span></div>
        <strong class="va-status" aria-live="polite">مائیک شروع کرنے کے لیے بٹن دبائیں</strong>
        <p class="va-hint">اپنا سوال اردو یا انگریزی میں بولیں۔ جواب آواز میں دیا جائے گا۔</p>
        <div class="va-transcript" aria-live="polite"></div>
        <button class="va-mic" type="button" aria-label="Start listening"><span class="va-mic-icon">🎙</span><span class="va-mic-label">بات شروع کریں</span></button>
        <button class="va-stop" type="button">بات چیت روکیں</button>
      </div>
    </section>`;
  document.body.appendChild(root);
  const $=s=>root.querySelector(s);
  const panel=$(".va-panel"),status=$(".va-status"),hint=$(".va-hint"),transcript=$(".va-transcript"),mic=$(".va-mic"),stop=$(".va-stop"),orb=$(".va-orb");
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  let recognition=null, listening=false, busy=false, shouldContinue=false, audio=null, restartTimer=null, audioContext=null;
  const setState=(name,message)=>{
    panel.dataset.state=name;status.textContent=message;orb.classList.toggle("active",name==="listening"||name==="speaking");
    mic.classList.toggle("listening",name==="listening");
  };
  const showText=(kind,value,dir)=>{
    const el=document.createElement("div");el.className="va-line "+kind;el.textContent=value;if(dir)el.dir=dir;transcript.appendChild(el);transcript.scrollTop=transcript.scrollHeight;
  };
  function stopAudio(){if(audio){audio.pause();audio.src="";audio=null;}}
  function stopListening(){
    shouldContinue=false;listening=false;clearTimeout(restartTimer);
    if(recognition){try{recognition.onend=null;recognition.stop();}catch{} recognition=null;}
    mic.classList.remove("listening");setState("idle","مائیک بند ہے");
    $(".va-mic-label").textContent="دوبارہ بات کریں";
  }
  async function requestMicrophonePermission(){
    if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)throw new Error("اس موبائل براؤزر میں مائیک کی اجازت دستیاب نہیں۔ HTTPS پر Chrome یا Safari استعمال کریں۔");
    const stream=await navigator.mediaDevices.getUserMedia({audio:true});
    stream.getTracks().forEach(track=>track.stop());
  }
  function startListening(){
    if(!SR){setState("error","اس براؤزر میں وائس ان پٹ دستیاب نہیں");hint.textContent="براہِ کرم Chrome استعمال کریں اور مائیک کی اجازت دیں۔";return;}
    if(busy)return;
    stopAudio();shouldContinue=true;
    try{
      recognition=new SR();recognition.lang="ur-PK";recognition.continuous=false;recognition.interimResults=true;recognition.maxAlternatives=1;
      let finalText="";
      recognition.onstart=()=>{listening=true;setState("listening","میں سن رہا ہوں…");$(".va-mic-label").textContent="سن رہا ہوں…";};
      recognition.onresult=e=>{
        let interim="";
        for(let i=e.resultIndex;i<e.results.length;i++){const t=e.results[i][0].transcript;if(e.results[i].isFinal)finalText+=t;else interim+=t;}
        const current=(finalText+interim).trim();if(current)hint.textContent="آپ: "+current;
      };
      recognition.onerror=e=>{
        if(e.error==="not-allowed"||e.error==="service-not-allowed"){shouldContinue=false;setState("error","مائیک کی اجازت درکار ہے");hint.textContent="Browser settings میں اس ویب سائٹ کے لیے Microphone کو Allow کریں۔";}
        else if(e.error!=="no-speech"&&e.error!=="aborted"){hint.textContent="آواز واضح نہیں تھی۔ دوبارہ کوشش کریں۔";}
      };
      recognition.onend=()=>{
        listening=false;recognition=null;
        const q=finalText.trim();
        if(q&&shouldContinue){answer(q);return;}
        if(shouldContinue&&!busy){restartTimer=setTimeout(startListening,450);}
        else if(!busy)setState("idle","سننا روک دیا گیا ہے");
      };
      recognition.start();
    }catch(e){listening=false;recognition=null;setState("error","مائیک شروع نہیں ہو سکا");hint.textContent="مائیک کی اجازت اور براؤزر چیک کریں۔";}
  }
  function ensureAudioContext(){
    const Ctx=window.AudioContext||window.webkitAudioContext;
    if(!Ctx)throw new Error("اس براؤزر میں آڈیو سپورٹ دستیاب نہیں");
    if(!audioContext)audioContext=new Ctx();
    if(audioContext.state==="suspended")return audioContext.resume();
    return Promise.resolve();
  }
  function speechText(value){
    return String(value||"")
      .replace(/\*\*(.*?)\*\*/gs,"$1").replace(/\*(.*?)\*/gs,"$1")
      .replace(/__(.*?)__/gs,"$1").replace(/_(.*?)_/gs,"$1")
      .replace(/^\s*[-•]\s*/gm,"")
      .replace(/^\s*#+\s*/gm,"")
      .replace(/\((.*?)\)/g,"$1")
      .replace(/\b(cash_credit_received|cash_received|bank_received)\b/gi,"")
      .replace(/[{}\[\]_*#|<>]/g," ")
      .replace(/\s{2,}/g," ").trim();
  }
  async function speak(text){
    const cleanText=speechText(text);
    const r=await fetch("/api/assistant/voice",{method:"POST",headers:{"Content-Type":"application/json","X-Requested-With":"fetch"},body:JSON.stringify({text:cleanText})});
    const j=await r.json();
    if(!r.ok){
      const message=j.error||"Voice response failed";
      // If Gemini TTS is rate-limited, use a device voice only when an Urdu voice is installed.
      if(r.status===429&&"speechSynthesis" in window&&"SpeechSynthesisUtterance" in window){
        const isUrdu=/[؀-ۿ]/.test(cleanText);
        const voices=window.speechSynthesis.getVoices();
        const voice=isUrdu?voices.find(v=>/^ur(-|_)/i.test(v.lang)||/urdu/i.test(v.name)):voices.find(v=>/^en(-|_)/i.test(v.lang));
        if(!voice)throw new Error(isUrdu?"Gemini voice limit reached, and this device has no Urdu voice installed. Please try again shortly.":message);
        setState("speaking","Gemini voice is busy. Using device voice…");
        await new Promise((resolve,reject)=>{
          window.speechSynthesis.cancel();
          const utterance=new SpeechSynthesisUtterance(cleanText);
          utterance.lang=voice.lang;utterance.voice=voice;
          utterance.rate=0.88;utterance.pitch=0.95;
          utterance.onend=resolve;utterance.onerror=()=>reject(new Error("Device voice could not play"));
          window.speechSynthesis.speak(utterance);
        });
        return;
      }
      throw new Error(message);
    }
    if(!j.audio)throw new Error("آواز موصول نہیں ہوئی");
    setState("speaking","میں جواب دے رہا ہوں…");await ensureAudioContext();
    const raw=atob(j.audio),bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
    const mime=String(j.mimeType||"").toLowerCase();
    let buffer=null;
    // First try native decoding for WAV, MP3 and other browser-supported audio containers.
    if(!mime.includes("l16")&&!mime.includes("pcm")){
      try{buffer=await audioContext.decodeAudioData(bytes.buffer.slice(0));}catch{}
    }
    // Gemini can also return headerless 16-bit PCM, which cannot be played by HTML Audio.
    if(!buffer){
      const m=mime.match(/rate=(\d+)/),rate=m?Number(m[1]):24000;
      const bigEndian=mime.includes("l16");
      const count=Math.floor(bytes.length/2);
      if(!count)throw new Error("آڈیو خالی موصول ہوئی");
      buffer=audioContext.createBuffer(1,count,rate);
      const channel=buffer.getChannelData(0);
      const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
      for(let i=0;i<count;i++)channel[i]=view.getInt16(i*2,bigEndian)/32768;
    }
    await new Promise((resolve,reject)=>{
      const source=audioContext.createBufferSource();source.buffer=buffer;source.connect(audioContext.destination);
      source.onended=resolve;source.onerror=()=>reject(new Error("آڈیو چل نہیں سکی"));
      try{source.start(0);}catch(e){reject(e);}
    });
  }
  async function answer(question){
    busy=true;stopAudio();setState("thinking","آپ کا سوال سمجھ رہا ہوں…");
    showText("va-question",question,/^[\u0600-\u06ff]/.test(question)?"rtl":null);
    try{
      const r=await fetch("/api/assistant",{method:"POST",headers:{"Content-Type":"application/json","X-Requested-With":"fetch"},body:JSON.stringify({question})});
      const j=await r.json();if(!r.ok)throw new Error(j.error||"جواب حاصل نہیں ہو سکا");
      showText("va-answer",j.answer,/^[\s\S]*[\u0600-\u06ff]/.test(j.answer)?"rtl":null);
      setState("speaking","آپ کا جواب تیار ہے…");
      await speak(j.answer);
    }catch(e){showText("va-error","معذرت، "+e.message);setState("error","جواب مکمل نہیں ہو سکا");}
    finally{busy=false;if(shouldContinue&& !panel.classList.contains("hidden")){setState("listening","اب آپ بول سکتے ہیں…");restartTimer=setTimeout(startListening,650);}else{setState("idle","بات چیت ختم");}}
  }
  $(".va-launch").addEventListener("click",()=>{panel.classList.remove("hidden");shouldContinue=false;setState("idle","مائیک شروع کرنے کے لیے بٹن دبائیں");});
  $(".va-close").addEventListener("click",()=>{stopListening();stopAudio();panel.classList.add("hidden");});
  mic.addEventListener("click",()=>{if(listening||shouldContinue){stopListening();}else{
    setState("thinking","مائیک کی اجازت مانگی جا رہی ہے…");
    ensureAudioContext().then(requestMicrophonePermission).then(startListening).catch(e=>{
      const denied=e&& (e.name==="NotAllowedError"||e.name==="PermissionDeniedError"||e.name==="SecurityError");
      shouldContinue=false;setState("error",denied?"مائیک کی اجازت نہیں ملی":"مائیک شروع نہیں ہو سکا");
      hint.textContent=denied?"آپ کے موبائل پر مائیک کی اجازت بند ہے۔ فون کی Settings میں اس ویب سائٹ یا براؤزر کے Microphone permission کو Allow کریں، پھر دوبارہ کوشش کریں۔":(e.message||"مائیک کی اجازت چیک کریں۔");
    });
  }});
  stop.addEventListener("click",()=>{stopListening();stopAudio();});
  if(!SR){mic.disabled=true;$(".va-mic-label").textContent="Chrome درکار ہے";hint.textContent="اس براؤزر میں آواز سننے کی سہولت دستیاب نہیں۔ Chrome استعمال کریں۔";}
})();