"use strict";
/* English / Urdu interface translations. Business data and user-entered names are not translated. */
(function () {
  const KEY = "petrolium-language";
  const root = document.documentElement;
  const translations = {
    "Bismillah Mustafa Petroleum":"بسم اللہ مصطفیٰ پیٹرولیم","Menu":"مینو","Hide":"چھپائیں","Show":"دکھائیں","Overview":"جائزہ","Sales":"فروخت","Purchases":"خریداری",
    "Profit":"منافع","Renovation":"تعمیر و مرمت","Dip stock":"ڈِپ اسٹاک","Add entry":"اندراج شامل کریں",
    "Credit billing":"ادھار بلنگ","Credit overview":"ادھار کا خلاصہ","Clients":"گاہک","Credit entry":"ادھار اندراج",
    "Generate bill":"بل بنائیں","Bill history":"بلوں کی تاریخ","Excel files":"ایکسل فائلیں",
    "Daily sale register":"روزانہ فروخت رجسٹر","Credit clients":"ادھار والے گاہک","Admin":"ایڈمن",
    "Users":"صارفین","Activity log":"سرگرمیوں کا ریکارڈ","My account":"میرا اکاؤنٹ","Settings":"ترتیبات",
    "Your first name":"آپ کا پہلا نام","Petrol tank capacity (litres)":"پیٹرول ٹینک کی گنجائش (لیٹر)",
    "Diesel tank capacity (litres)":"ڈیزل ٹینک کی گنجائش (لیٹر)","Appearance":"ظاہری شکل",
    "Auto":"خودکار","Light":"لائٹ","Dark":"ڈارک","Cancel":"منسوخ کریں","Save changes":"تبدیلیاں محفوظ کریں",
    "Good morning":"صبح بخیر","Good afternoon":"دوپہر بخیر","Good evening":"شام بخیر",
    "litres from dip estimate":"ڈِپ کے اندازے کے مطابق لیٹر","litres (book stock)":"ریکارڈ کے مطابق لیٹر",
    "Estimated Dip Stock":"اندازاً ڈِپ اسٹاک","Estimated dip from liters":"لیٹر کے حساب سے اندازاً ڈِپ",
    "Dip stock value":"ڈِپ اسٹاک کی مالیت","Stock in tank (dip)":"ڈِپ کے مطابق ٹینک میں اسٹاک",
    "estimate, not in profit":"اندازہ، منافع میں شامل نہیں","Estimated sale value":"فروخت کی اندازاً مالیت",
    "Estimated profit when sold":"فروخت ہونے پر اندازاً منافع","Latest pump rate":"پمپ کا تازہ ترین ریٹ",
    "Opening":"ابتدائی اسٹاک","Purchased":"خریدا گیا","Sold":"فروخت شدہ","days left at":"دن باقی، روزانہ استعمال کے حساب سے",
    "Share of fuel sale":"ایندھن کی فروخت کا تناسب","Fuel sale":"ایندھن کی فروخت",
    "Petrol sale":"پیٹرول کی فروخت","Diesel sale":"ڈیزل کی فروخت","Dip taken":"ڈِپ لیا گیا",
    "today":"آج","yesterday":"گزشتہ روز","days ago":"دن پہلے","Latest":"تازہ ترین",
    "Stock is negative – check entries":"اسٹاک منفی ہے، اندراجات چیک کریں",
    "Above the capacity you set":"آپ کی مقرر کردہ گنجائش سے زیادہ",
    "Mustafa":"مصطفیٰ","Bismillah":"بسم اللہ","Petroleum":"پیٹرولیم",
    "Petrol sale":"پیٹرول کی فروخت","Diesel sale":"ڈیزل کی فروخت","Fuel sale":"ایندھن کی فروخت",
    "Litres sold":"فروخت شدہ لیٹر","Days":"دن","Fuel purchases":"ایندھن کی خریداری",
    "Petrol bought":"خریدا گیا پیٹرول","Diesel bought":"خریدا گیا ڈیزل","Purchase cost":"خریداری کی لاگت",
    "Paid":"ادا شدہ","Balance due":"بقایا رقم","Last delivery":"آخری سپلائی",
    "Cash flow":"نقد رقم کا بہاؤ","Cash received":"وصول شدہ رقم","Received in cash":"نقد وصولی",
    "Received in account":"اکاؤنٹ میں وصولی","Cash Credit":"کیش کریڈٹ","Given out or on credit":"دی گئی رقم یا ادھار",
    "Expenses":"اخراجات","Credit sale":"ادھار فروخت","Owner vehicles":"مالک کی گاڑیاں",
    "Company account":"کمپنی اکاؤنٹ","Other sales":"دیگر آمدنی","Oil sale (lubricants)":"آئل کی فروخت (لبریکنٹس)",
    "Service Station Income":"سروس اسٹیشن کی آمدنی","Date":"تاریخ","Petrol L":"پیٹرول لیٹر",
    "Diesel L":"ڈیزل لیٹر","Total L":"کل لیٹر","Petrol Rs":"پیٹرول روپے","Diesel Rs":"ڈیزل روپے",
    "Total sale":"کل فروخت","Owner veh.":"مالک کی گاڑیاں","Company acc.":"کمپنی اکاؤنٹ",
    "Oil sale":"آئل کی فروخت","Cash recd":"وصول شدہ نقد","Fuel sale Rs":"ایندھن کی فروخت (روپے)",
    "Purchased L":"خریدے گئے لیٹر","Purchase cost Rs":"خریداری کی لاگت (روپے)",
    "Daily":"روزانہ","Monthly":"ماہانہ","Fuel":"ایندھن","Supplier":"سپلائر","Litres":"لیٹر",
    "Rate":"ریٹ","Total cost":"کل لاگت","Balance":"بقایا","Remarks":"تفصیل","Source":"ماخذ",
    "Added here":"یہاں شامل کیا گیا","Excel":"ایکسل","Timing":"وقت","Petrol dip":"پیٹرول ڈِپ",
    "Petrol stock L":"پیٹرول اسٹاک لیٹر","Diesel dip":"ڈیزل ڈِپ","Diesel stock L":"ڈیزل اسٹاک لیٹر",
    "No dip readings yet. Use Add dip reading, or upload your Daily Sale Register Excel.":"ابھی تک ڈِپ ریڈنگ موجود نہیں۔ ڈِپ ریڈنگ شامل کریں یا روزانہ فروخت رجسٹر کی ایکسل فائل اپ لوڈ کریں۔",
    "Add dip reading":"ڈِپ ریڈنگ شامل کریں","Critical – reorder":"فوری آرڈر درکار","Getting low":"اسٹاک کم ہو رہا ہے",
    "Stock OK":"اسٹاک درست ہے","Dip taken":"ڈِپ لیا گیا","– time to update":"– اپ ڈیٹ کرنے کا وقت",
    "Date range":"تاریخ کی حد","From":"سے","To":"تک","Apply":"لاگو کریں","Clear":"صاف کریں",
    "Search":"تلاش کریں","Search client or phone":"گاہک یا فون تلاش کریں","Client":"گاہک",
    "Phone":"فون","Opening balance":"ابتدائی بقایا","Current balance":"موجودہ بقایا",
    "Closing balance":"اختتامی بقایا","Total Fuel":"کل ایندھن","Total Paid":"کل ادائیگی",
    "Active":"فعال","Hidden (inactive)":"پوشیدہ (غیر فعال)","Add client":"گاہک شامل کریں",
    "Fuel on credit / payment received":"ادھار ایندھن / وصول شدہ ادائیگی","Fuel on credit":"ادھار ایندھن",
    "Payment received":"وصول شدہ ادائیگی","Description":"تفصیل","Amount":"رقم","Save":"محفوظ کریں",
    "Generate official PDF bill":"آفیشل پی ڈی ایف بل بنائیں","Bill date":"بل کی تاریخ",
    "Bill date (printed)":"بل پر درج تاریخ","Period end":"مدت کا اختتام","Previous balance":"پچھلا بقایا",
    "Worked out automatically. Change only if it was settled outside the system.":"خودکار حساب۔ صرف اسی صورت تبدیل کریں جب ادائیگی سسٹم سے باہر ہوئی ہو۔",
    "Download again":"دوبارہ ڈاؤن لوڈ کریں","Share (WhatsApp…)":"واٹس ایپ پر شیئر کریں",
    "No entries in this period. You can still generate a balance-reminder bill.":"اس مدت میں کوئی اندراج نہیں۔ آپ پھر بھی بقایا یاددہانی کا بل بنا سکتے ہیں۔",
    "No clients yet.":"ابھی کوئی گاہک موجود نہیں۔","No bills generated yet.":"ابھی کوئی بل نہیں بنایا گیا۔",
    "Change password":"پاس ورڈ تبدیل کریں","Current password":"موجودہ پاس ورڈ","New password":"نیا پاس ورڈ",
    "Repeat new password":"نیا پاس ورڈ دوبارہ درج کریں","10+ characters with letters and numbers.":"کم از کم 10 حروف، جن میں حروف اور اعداد شامل ہوں۔",
    "Choose a new password":"نیا پاس ورڈ منتخب کریں","You are using a temporary password. Set your own to continue.":"آپ عارضی پاس ورڈ استعمال کر رہے ہیں۔ جاری رکھنے کے لیے اپنا پاس ورڈ مقرر کریں۔",
    "Signed in as":"لاگ اِن صارف","Username":"صارف نام","Role":"کردار","Name":"نام",
    "My dashboard tabs":"میرے ڈیش بورڈ کے ٹیبز","Control what you see in your own account":"اپنے اکاؤنٹ میں دکھائی دینے والے حصوں کو کنٹرول کریں",
    "Visible in your panel":"آپ کے پینل میں نظر آ رہا ہے","Hidden from your panel":"آپ کے پینل سے پوشیدہ",
    "These switches affect only your own navigation. They do not change your admin permissions or what other users can see.":"یہ سوئچ صرف آپ کے اپنے مینو پر اثر انداز ہوتے ہیں۔ یہ ایڈمن اختیارات یا دوسرے صارفین کی رسائی تبدیل نہیں کرتے۔",
    "Last 300 events":"آخری 300 سرگرمیاں","sign-ins (including failed), edits, bills, Excel uploads":"لاگ اِن (ناکام کوششوں سمیت)، تبدیلیاں، بل اور ایکسل اپ لوڈز",
    "When (UTC)":"وقت (UTC)","User":"صارف","Action":"عمل","Detail":"تفصیل",
    "Upload Daily Sale Register workbook":"روزانہ فروخت رجسٹر کی ایکسل فائل اپ لوڈ کریں",
    "Upload Credit_Clients.xlsx":"Credit_Clients.xlsx اپ لوڈ کریں","Download":"ڈاؤن لوڈ",
    "Upload log":"اپ لوڈ ریکارڈ","Reading file…":"فائل پڑھی جا رہی ہے…",
    "No client sheets found in this file.":"اس فائل میں گاہکوں کی شیٹس نہیں ملیں۔",
    "Choose your client workbook (one sheet per client).":"اپنی گاہکوں والی ورک بک منتخب کریں (ہر گاہک کے لیے ایک شیٹ)۔",
    "Check the comparison with the cloud, client by client.":"ہر گاہک کے لیے کلاؤڈ کے ساتھ موازنہ چیک کریں۔",
    "Tick the confirmation and apply. Nothing changes before that.":"تصدیق پر نشان لگائیں اور لاگو کریں۔ اس سے پہلے کچھ تبدیل نہیں ہوگا۔",
    "Apply to cloud":"کلاؤڈ پر لاگو کریں","Apply balances safely":"بقایا محفوظ طریقے سے لاگو کریں",
    "Full backup (JSON)":"مکمل بیک اپ (JSON)","Download Excel (Credit_Clients_export.xlsx)":"ایکسل ڈاؤن لوڈ کریں (Credit_Clients_export.xlsx)",
    "Match":"مطابقت","Difference":"فرق","New client":"نیا گاہک","Not in Excel":"ایکسل میں موجود نہیں",
    "Excel balance":"ایکسل بقایا","Cloud balance":"کلاؤڈ بقایا","Rows to add":"شامل کرنے والی قطاریں",
    "Rows only in cloud":"صرف کلاؤڈ میں موجود قطاریں","Status":"حالت","I checked the differences and want to apply this upload":"میں نے فرق چیک کر لیا ہے اور یہ اپ لوڈ لاگو کرنا چاہتا ہوں",
    "I confirm these are the 23 active clients and these are their correct balances":"میں تصدیق کرتا ہوں کہ یہ 23 فعال گاہک اور ان کے درست بقایا جات ہیں",
    "Client balances updated; transaction history preserved":"گاہکوں کے بقایا جات اپ ڈیٹ ہو گئے؛ لین دین کی تاریخ محفوظ ہے",
    "Client added":"گاہک شامل ہو گیا","Entry saved":"اندراج محفوظ ہو گیا","Entry deleted":"اندراج حذف ہو گیا",
    "User deleted":"صارف حذف ہو گیا","Saved":"محفوظ ہو گیا","Refreshed":"تازہ کر دیا گیا",
    "Settings saved":"ترتیبات محفوظ ہو گئیں","Bill created":"بل بن گیا","Bill history":"بلوں کی تاریخ",
    "Delete this entry? This cannot be undone.":"یہ اندراج حذف کریں؟ اسے واپس نہیں لایا جا سکے گا۔",
    "Delete this bill record?":"یہ بل ریکارڈ حذف کریں؟","Delete user ":"صارف حذف کریں ",
    "The new passwords do not match":"نئے پاس ورڈ ایک جیسے نہیں ہیں","Password changed":"پاس ورڈ تبدیل ہو گیا",
    "Your dashboard preferences are saved":"آپ کے ڈیش بورڈ کی ترجیحات محفوظ ہو گئیں",
    "Your tab settings are saved":"آپ کے ٹیبز کی ترتیبات محفوظ ہو گئیں",
    "Access updated. The selected user must sign in again.":"رسائی اپ ڈیٹ ہو گئی۔ منتخب صارف کو دوبارہ لاگ اِن کرنا ہوگا۔",
    "Can’t reach the server":"سرور سے رابطہ نہیں ہو سکا","Problem":"مسئلہ","Loading…":"لوڈ ہو رہا ہے…",
    "PDF":"پی ڈی ایف","Delete":"حذف کریں","Edit":"ترمیم کریں","Refresh now":"ابھی تازہ کریں",
    "Overview":"جائزہ","Cash received":"وصول شدہ رقم","Other income":"دیگر آمدنی",
    "Petrol":"پیٹرول","Diesel":"ڈیزل","No data":"کوئی ڈیٹا نہیں","Total":"کل",
    "Previous":"پچھلا","Next":"اگلا","Show all":"سب دکھائیں","Show latest 45 days only":"صرف تازہ ترین 45 دن دکھائیں",
    "This month":"اس ماہ","All time":"تمام مدت","Custom":"اپنی مرضی",
    "Data:":"ڈیٹا:","Please wait…":"براہِ کرم انتظار کریں…"
  };
  const reverse = Object.fromEntries(Object.entries(translations).map(([en, ur]) => [ur, en]));
  const prefixes = [
    ["Good morning, ","صبح بخیر، "],["Good afternoon, ","دوپہر بخیر، "],["Good evening, ","شام بخیر، "],
    ["Applying ","لاگو کیا جا رہا ہے "],["Delete user ","صارف حذف کریں "]
  ];
  let language = "en";
  const urduName = name => {
    const clean = name.trim();
    const known = { mustafa:"مصطفیٰ", xavier:"زیویئر", ahmad:"احمد", ahmed:"احمد", ali:"علی", riaz:"ریاض", muhammad:"محمد", mohammed:"محمد", hassan:"حسن", hussain:"حسین", usman:"عثمان", imran:"عمران", bilal:"بلال", abdullah:"عبداللہ" };
    return known[clean.toLowerCase()] || clean;
  };
  const textValue = (value, toUrdu) => {
    const trimmed = value.trim();
    const dict = toUrdu ? translations : reverse;
    if (dict[trimmed]) return value.replace(trimmed, dict[trimmed]);
    for (const [en, ur] of prefixes) {
      const from = toUrdu ? en : ur, to = toUrdu ? ur : en;
      if (trimmed.startsWith(from)) {
        const rest = trimmed.slice(from.length);
        return value.replace(trimmed, to + (toUrdu ? urduName(rest) : rest));
      }
    }
    return value;
  };
  function translateElement(el, toUrdu) {
    if (!el || el.nodeType !== 1 || /^(SCRIPT|STYLE|SVG|PATH|USE)$/i.test(el.tagName)) return;
    ["placeholder","title","aria-label"].forEach(attr => {
      if (el.hasAttribute(attr)) {
        const val = el.getAttribute(attr), dict = toUrdu ? translations : reverse;
        if (dict[val]) el.setAttribute(attr, dict[val]);
      }
    });
    if (el.childNodes) [...el.childNodes].forEach(n => translateNode(n, toUrdu));
  }
  function translateNode(node, toUrdu) {
    if (node.nodeType === 3) {
      if (toUrdu && node.parentElement && node.parentElement.closest(".urdu-ltr")) return;
      const next = textValue(node.nodeValue, toUrdu);
      if (next !== node.nodeValue) node.nodeValue = next;
      if (toUrdu && node.parentNode && node.nodeValue && /[A-Za-z]/.test(node.nodeValue)) {
        const value = node.nodeValue, re = /[A-Za-z][A-Za-z0-9._/+&-]*/g;
        if (re.test(value)) {
          re.lastIndex = 0;
          const fragment = document.createDocumentFragment(); let last = 0, match;
          while ((match = re.exec(value))) {
            if (match.index > last) fragment.appendChild(document.createTextNode(value.slice(last, match.index)));
            const span = document.createElement("span");
            span.className = "urdu-ltr"; span.dir = "ltr"; span.textContent = match[0];
            fragment.appendChild(span); last = re.lastIndex;
          }
          if (last < value.length) fragment.appendChild(document.createTextNode(value.slice(last)));
          node.parentNode.replaceChild(fragment, node);
        }
      }
      return;
    }
    if (node.nodeType === 1 && !node.classList.contains("urdu-ltr")) translateElement(node, toUrdu);
  }
  function apply(toUrdu) {
    language = toUrdu ? "ur" : "en";
    root.lang = language;
    root.dir = toUrdu ? "rtl" : "ltr";
    document.body.classList.toggle("language-urdu", toUrdu);
    translateElement(document.body, toUrdu);
    const btn = document.getElementById("btnLanguage");
    if (btn) {
      btn.textContent = toUrdu ? "EN" : "اردو";
      btn.setAttribute("aria-label", toUrdu ? "Switch to English" : "Switch to Urdu");
      btn.title = toUrdu ? "Switch to English" : "Switch to Urdu";
    }
    try { localStorage.setItem(KEY, language); } catch (e) {}
    document.dispatchEvent(new CustomEvent("languagechange", { detail: { language } }));
  }
  const btn = document.getElementById("btnLanguage");
  if (btn) btn.addEventListener("click", () => apply(language !== "ur"));
  const saved = (() => { try { return localStorage.getItem(KEY) === "ur"; } catch (e) { return false; } })();
  if (saved) apply(true);
  const observer = new MutationObserver(records => {
    if (language !== "ur") return;
    for (const record of records) {
      if (record.type === "characterData") translateNode(record.target, true);
      record.addedNodes && record.addedNodes.forEach(n => translateNode(n, true));
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true });
  window.PetroliumLanguage = { get: () => language, set: value => apply(value === "ur") };
})();