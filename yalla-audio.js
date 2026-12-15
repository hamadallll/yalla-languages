(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const accent = () => byId('voiceAccent')?.value || 'en-US';
  const currentPage = () => document.querySelector('.page.active');
  let playing = null;
  let listening = null;
  let voiceRun = 0;

  function report(el, text) {
    if (el) el.textContent = text;
  }

  function stopPlayback() {
    const old = playing;
    playing = null;
    if (old) window.speechSynthesis?.cancel();
  }

  function speakText(text, lang = yallaSpeechLocale(), status, finished, failed) {
    const phrase = String(text || '').trim();
    if (!phrase) { report(status, 'اكتب كلمة أو جملة عشان تسمع النطق.'); failed?.(); return; }
    stopPlayback();
    const synth = window.speechSynthesis;
    if (!synth || !window.SpeechSynthesisUtterance) {
      report(status, 'المتصفح ده ما بيدعمش تشغيل النطق. جرّب Chrome أو Safari أو Edge.');
      failed?.();
      return;
    }
    let timer;
    const utterance = new SpeechSynthesisUtterance(phrase);
    function end(message, success = false) {
      if (playing !== utterance) return;
      clearTimeout(timer);
      playing = null;
      report(status, message);
      if (success) finished?.();
      else failed?.();
    }
    playing = utterance;
    try {
      utterance.lang = lang;
      utterance.rate = 0.88;
      const voices = synth.getVoices();
      const base = lang.toLowerCase().split('-')[0];
      const matches = voices.filter(voice => voice.lang.toLowerCase().split(/[-_]/)[0] === base);
      const preferred = matches.find(v => v.lang.toLowerCase() === lang.toLowerCase() && v.localService)
        || matches.find(v => v.lang.toLowerCase() === lang.toLowerCase())
        || matches.find(v => v.localService) || matches[0];
      if (preferred) utterance.voice = preferred;
      utterance.onstart = () => {
        clearTimeout(timer);
        if (playing === utterance) report(status, '🔊 النطق شغّال…');
      };
      utterance.onend = () => end('انتهى تشغيل النطق.', true);
      utterance.onerror = event => end(['voice-unavailable', 'language-unavailable', 'synthesis-unavailable'].includes(event.error)
        ? 'مفيش صوت متاح للغة دي. نزّل صوت اللغة من إعدادات الجهاز أو جرّب متصفح تاني.'
        : 'تعذّر تشغيل النطق. تأكّد إن صوت الجهاز والمتصفح مش مكتومين وجرب تاني.');
      playing = utterance;
      report(status, 'جاري تجهيز النطق…');
      timer = setTimeout(() => {
        if (playing !== utterance) return;
        end('النطق ما بدأش. تأكّد من إعدادات الصوت وجرّب الزر مرة تانية.');
        synth.cancel();
      }, 6000);
      if (synth.paused) synth.resume();
      synth.speak(utterance);
    } catch (error) {
      end('تعذّر بدء تشغيل النطق في المتصفح.');
    }
  }

  const micErrors = {
    'not-allowed': 'إذن المايك مرفوض. افتح إعدادات الموقع وخلّي الميكروفون «سماح»، وبعدها جرّب تاني.',
    'service-not-allowed': 'المتصفح مش سامح بخدمة التعرّف على الكلام. جرّب أحدث إصدار من Chrome وافتح الصفحة مباشرة.',
    'audio-capture': 'مفيش مايك متاح. اتأكد إن المايك متوصل ومختار في إعدادات الجهاز.',
    'no-speech': 'ما التقطناش كلام. اتكلم بعد ظهور «اتكلم دلوقتي» وجرّب تاني.',
    network: 'خدمة التعرّف على الكلام ما ردّتش. اتأكد من الإنترنت وجرّب تاني.',
    'language-not-supported': 'خدمة التعرّف على الكلام مش بتدعم اللغة دي في متصفحك.',
    aborted: 'التسجيل اتوقف.'
  };
  function stopRecognition() {
    if (!listening) return;
    const old = listening;
    listening = null;
    clearTimeout(old.timer);
    try { old.recognition.abort(); } catch (error) { /* الجلسة اتقفلت قبل الإلغاء */ }
  }

  function recognize({ lang, status, onResult, onFailure }) {
    const fail = message => { report(status, message); onFailure?.(); };
    const policy = document.permissionsPolicy || document.featurePolicy;
    if (!window.isSecureContext) { fail('المايك محتاج رابط HTTPS. افتح التطبيق من رابط آمن.'); return; }
    if (window.self !== window.top && policy?.allowsFeature('microphone') === false) {
      fail('المعاينة المدمجة مانعة المايك. افتح المعاينة في تبويب مستقل واسمح باستخدامه.'); return;
    }
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) { fail('المتصفح ده ما بيدعمش تحويل الكلام لنص. جرّب Chrome أو استخدم زر «فحص الميكروفون».'); return; }
    stopPlayback();
    stopRecognition();
    try {
      const recognition = new Recognition();
      const session = { recognition, heard: '', error: null, timer: null };
      const isCurrent = () => listening === session;
      recognition.lang = lang;
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onstart = () => { if (isCurrent()) report(status, '🎙️ اتكلم دلوقتي…'); };
      recognition.onresult = event => {
        if (isCurrent()) session.heard = event.results?.[event.resultIndex || 0]?.[0]?.transcript?.trim() || '';
      };
      recognition.onerror = event => {
        if (!isCurrent()) return;
        clearTimeout(session.timer);
        listening = null;
        const frameHint = window.self !== window.top && event.error === 'not-allowed' ? ' لو أنت في المعاينة، افتحها في تبويب مستقل.' : '';
        fail((micErrors[event.error] || 'تعذّر استخدام المايك. جرّب فحص الميكروفون.') + frameHint);
      };
      recognition.onend = () => {
        if (!isCurrent()) return;
        listening = null;
        clearTimeout(session.timer);
        if (session.heard) onResult(session.heard);
        else fail(micErrors['no-speech']);
      };
      listening = session;
      report(status, 'جاري تشغيل المايك… لو ظهر طلب إذن اضغط «سماح».');
      recognition.start();
      session.timer = setTimeout(() => {
        if (!isCurrent()) return;
        stopRecognition();
        fail('محاولة الاستماع انتهت. راجع إذن المايك واضغط الزر تاني.');
      }, 30000);
    } catch (error) {
      stopRecognition();
      fail(error.name === 'NotAllowedError' ? micErrors['not-allowed'] : 'تعذّر بدء المايك. جرّب زر «فحص الميكروفون».');
    }
  }

  function compare(target, heard) {
    const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const words = value => normalize(value).match(/[\p{L}\p{N}]+/gu) || [];
    const a = words(target), b = words(heard);
    if (!a.length || !b.length) return 0;
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    a.forEach((word, i) => {
      const prev = row;
      row = [i + 1];
      b.forEach((token, j) => { row.push(Math.min(row[j] + 1, prev[j + 1] + 1, prev[j] + Number(word !== token))); });
    });
    return Math.round(100 * (1 - row[b.length] / Math.max(a.length, b.length)));
  }

  function audioStatus() {
    const page = currentPage();
    if (!page) return byId('speakStatus');
    let node = page.querySelector('[data-yalla-audio-status]');
    if (!node) {
      node = document.createElement('div');
      node.dataset.yallaAudioStatus = '';
      node.className = 'muted';
      node.setAttribute('role', 'status');
      page.prepend(node);
    }
    return node;
  }

  window.speakWordText = value => speakText(value, yallaSpeechLocale(), audioStatus());
  window.speakWord = index => window.speakWordText(state.words[index]?.word);
  window.speak = () => speakText(byId('speakText')?.value, accent(), byId('speakStatus'));
  window.speakPronunciationTarget = () => speakText(byId('pronunciationTarget')?.value, yallaSpeechLocale(), byId('pronunciationHeard'));
  window.listen = () => recognize({ lang: accent(), status: byId('speechResult'), onResult(heard) {
    report(byId('speechResult'), `سمعت: ${heard}`);
    yallaLogEvent('تدريب التحدث', 'تم التعرّف على الكلام');
  } });
  window.recordWordPronunciation = word => {
    const lesson = activeLesson;
    const status = byId('lessonAnswerFeedback');
    recognize({ lang: yallaSpeechLocale(), status, onResult(heard) {
      if (activeLesson !== lesson) return;
      const score = compare(word, heard);
      if (score >= 70 && lesson) lesson.pronunciationPassed = true;
      report(status, `سمعت: ${heard} — درجة المطابقة ${score}%. ${score >= 70 ? 'ممتاز، تم تسجيل نطق الدرس.' : 'حاول مرة تانية ببطء.'}`);
      yallaLogEvent('نطق في الدرس', `${score}%`);
    } });
  };
  window.startPronunciationTest = () => {
    const target = byId('pronunciationTarget')?.value.trim();
    const status = byId('pronunciationScore');
    if (!target) { report(status, 'اكتب كلمة أو جملة الأول.'); return; }
    report(byId('pronunciationHeard'), '');
    recognize({ lang: yallaSpeechLocale(), status, onResult(heard) {
      const score = compare(target, heard);
      report(status, `درجة المطابقة: ${score}%`);
      report(byId('pronunciationHeard'), `المتصفح سمع: ${heard}`);
      yallaLogEvent('اختبار النطق', `${score}%`);
    } });
  };

  const getPrompts = () => yallaVoicePrompts[yallaVoiceScenario] || yallaVoicePrompts.daily;
  function finishConversation(message) {
    voiceRun++;
    window.yallaVoiceActive = false;
    report(byId('voiceStartBtn'), '🎙️ ابدأ الرد بالصوت');
    if (message) report(byId('voiceConversationStatus'), message);
  }
  window.yallaStopAudio = () => { stopRecognition(); stopPlayback(); finishConversation(); };
  window.resetVoiceConversation = () => {
    window.yallaStopAudio();
    yallaVoiceIndex = 0;
    yallaVoiceScenario = byId('voiceScenario')?.value || 'daily';
    report(byId('voiceChatLog'), `Teacher: ${getPrompts()[0]}`);
    report(byId('voiceConversationStatus'), 'المحادثة جاهزة. اضغط ابدأ الرد بالصوت.');
  };
  byId('voiceScenario')?.addEventListener('change', window.resetVoiceConversation);
  window.speakVoicePrompt = () => {
    window.yallaStopAudio();
    speakText(getPrompts()[yallaVoiceIndex], accent(), byId('voiceConversationStatus'));
  };
  window.startVoiceConversation = () => {
    if (window.yallaVoiceActive) {
      window.yallaStopAudio();
      report(byId('voiceConversationStatus'), 'المحادثة اتوقفت.');
      return;
    }
    const run = ++voiceRun;
    const status = byId('voiceConversationStatus');
    window.yallaVoiceActive = true;
    report(byId('voiceStartBtn'), '⏹️ إيقاف المحادثة');
    function step() {
      if (voiceRun !== run) return;
      recognize({ lang: accent(), status, onFailure: () => finishConversation(), onResult(heard) {
        const log = byId('voiceChatLog');
        const prompts = getPrompts();
        yallaVoiceIndex = (yallaVoiceIndex + 1) % prompts.length;
        const reply = prompts[yallaVoiceIndex];
        for (const line of [`You: ${heard}`, `Teacher: ${reply}`]) {
          const entry = document.createElement('p');
          entry.textContent = line;
          log?.appendChild(entry);
        }
        if (log) log.scrollTop = log.scrollHeight;
        yallaLogEvent('محادثة صوتية', 'تم تسجيل محاولة');
        const auto = byId('voiceAuto')?.checked;
        if (auto) {
          // ابدأ الاستماع التالي بعد انتهاء تشغيل السؤال، مش أثناءه.
          speakText(reply, accent(), status, () => {
            if (voiceRun !== run) return;
            if (byId('voiceAuto')?.checked) step();
            else finishConversation('تم التقاط إجابتك.');
          }, () => { if (voiceRun === run) finishConversation(); });
        } else {
          finishConversation('تم التقاط إجابتك.');
          speakText(reply, accent(), status);
        }
      } });
    }
    step();
  };
  window.addEventListener('pagehide', window.yallaStopAudio);
  document.addEventListener('click', event => {
    if (event.target.closest('nav button[data-page]')) window.yallaStopAudio();
  });
})();
