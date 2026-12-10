/**
 * DeepKamal EN / HI translations
 */
(function () {
  const STRINGS = {
    en: {
      langName: 'English',
      whoAreYou: 'Who are you?',
      pickPortal: 'Pick your portal. Sign in or register in the next step.',
      owner: 'Owner',
      ownerDesc: 'Full ops control',
      manager: 'Manager',
      managerDesc: 'Dispatch & crew',
      partner: 'Partner',
      partnerDesc: 'Field technician',
      customer: 'Customer',
      customerDesc: 'Book & track jobs',
      signIn: 'Sign in',
      signInEither: 'Sign in with password or OTP — pick one.',
      ownerSignIn: 'Owner sign in',
      managerSignIn: 'Manager sign in',
      partnerSignIn: 'Partner sign in',
      customerSignIn: 'Customer sign in',
      ownerSignInSub: 'Sign in with <strong>password</strong> or <strong>SMS OTP</strong> (email or mobile).',
      managerSignInSub: 'Sign in with <strong>password</strong> or <strong>SMS OTP</strong>.',
      partnerSignInSub: 'Sign in with <strong>password/PIN</strong> or <strong>SMS OTP</strong>.',
      customerSignInSub: 'Sign in with <strong>password</strong> or <strong>SMS OTP</strong>.',
      password: 'Password',
      passwordOrPin: 'Password / PIN',
      otp: 'OTP',
      emailOrMobile: 'Email or 10-digit mobile',
      sendOtp: 'Send OTP',
      continue: 'Continue',
      roles: '← Roles',
      backToSignIn: '← Sign in',
      newHere: 'New here?',
      createAccount: 'Create account',
      enterOtp: 'Enter OTP',
      otpFromSms: '6-digit OTP from SMS',
      verifyContinue: 'Verify & continue',
      resendSms: 'Resend SMS',
      otpSentMobile: 'We sent a 6-digit code by SMS to your mobile.',
      checkingDb: 'Checking database…',
      heroTitle: 'Electrical & fire-safety ops, from booking to dispatch',
      heroSub: 'One workspace for customers, partners, and the Borivali field team.',
      customerRegistration: 'Customer registration',
      customerRegSub: 'Create your booking profile. We’ll verify with OTP on your mobile.',
      partnerRegistration: 'Partner registration',
      partnerRegSub: 'Join as a field partner. OTP verifies your mobile; PIN is optional.',
      fullName: 'Full name',
      mobile10: '10-digit mobile',
      emailOptional: 'Email (optional)',
      serviceAddress: 'Service address',
      passwordMin6: 'Password (min 6)',
      createCustomerProfile: 'Create customer profile',
      createPartnerProfile: 'Create partner profile',
      workType: 'Work type',
      dailyWage: 'Daily wage',
      contract: 'Contract',
      pinOptional: 'PIN 4–6 digits (optional)',
      show: 'Show',
      hide: 'Hide',
      tryDemo: 'Try demo',
      overview: 'Overview',
      dispatch: 'Dispatch',
      tickets: 'Tickets',
      quotations: 'Quotations',
      invoices: 'Invoices',
      assets: 'Assets',
      amc: 'AMC',
      inventory: 'Inventory',
      procurement: 'Vendors / PO',
      costing: 'Job costing',
      works: 'Site works',
      people: 'Team',
      clients: 'Clients',
      services: 'Services',
      orders: 'Bookings',
      attendance: 'Attendance',
      approvals: 'Approvals',
      notifications: 'Alerts',
      banks: 'Banks',
      feedback: 'Feedback',
      complaints: 'Complaints',
      charts: 'Charts',
      database: 'Database',
      account: 'Account',
      home: 'Home',
      jobs: 'Jobs',
      quotes: 'Quotes',
      myBookings: 'My bookings',
      logOut: 'Log out',
      profile: 'Profile',
      changePassword: 'Change password',
      changePasswordHint: 'Update your login password',
      changePasswordOwnerHint: 'Owner password change requires SMS OTP',
      update: 'Update',
      language: 'Language',
      languageHint: 'App language for this device',
      offlineQueue: 'Offline queue',
      syncNow: 'Sync now',
      signOut: 'Sign out',
      clearSession: 'Clear this device session',
      currentPassword: 'Current password',
      newPassword: 'New password',
      confirmNewPassword: 'Confirm new password',
      sendOtpToChange: 'Send OTP',
      otpCode: 'OTP from SMS',
      savePassword: 'Save password',
      passwordUpdated: 'Password updated',
      otpRequiredOwner: 'Owner must verify with SMS OTP to change password',
      settings: 'Settings',
      cancel: 'Cancel',
      back: '← Back',
      save: 'Save',
      loading: 'Loading…',
      passwordChangeRequired: 'Password change required',
      passwordChangeRequiredHint: 'Set your own password before continuing field work',
      partnerPin: 'Partner PIN',
      partnerPinHint: '4–6 digits for fast field login',
      setPin: 'Set PIN',
      offlinePending: '{n} action(s) waiting to sync',
      action: 'Action',
      otpSentTo: 'SMS sent to {mask}',
      confirmMismatch: 'New passwords do not match',
      sendOtpFirst: 'Send OTP to your mobile first'
    },
    hi: {
      langName: 'हिन्दी',
      whoAreYou: 'आप कौन हैं?',
      pickPortal: 'अपना पोर्टल चुनें। अगले चरण में साइन इन या रजिस्टर करें।',
      owner: 'मालिक',
      ownerDesc: 'पूर्ण संचालन नियंत्रण',
      manager: 'मैनेजर',
      managerDesc: 'डिस्पैच और क्रू',
      partner: 'पार्टनर',
      partnerDesc: 'फील्ड तकनीशियन',
      customer: 'ग्राहक',
      customerDesc: 'बुकिंग और ट्रैक',
      signIn: 'साइन इन',
      signInEither: 'पासवर्ड या OTP से साइन इन करें — एक चुनें।',
      ownerSignIn: 'मालिक साइन इन',
      managerSignIn: 'मैनेजर साइन इन',
      partnerSignIn: 'पार्टनर साइन इन',
      customerSignIn: 'ग्राहक साइन इन',
      ownerSignInSub: '<strong>पासवर्ड</strong> या <strong>SMS OTP</strong> से साइन इन करें (ईमेल या मोबाइल)।',
      managerSignInSub: '<strong>पासवर्ड</strong> या <strong>SMS OTP</strong> से साइन इन करें।',
      partnerSignInSub: '<strong>पासवर्ड/PIN</strong> या <strong>SMS OTP</strong> से साइन इन करें।',
      customerSignInSub: '<strong>पासवर्ड</strong> या <strong>SMS OTP</strong> से साइन इन करें।',
      password: 'पासवर्ड',
      passwordOrPin: 'पासवर्ड / PIN',
      otp: 'OTP',
      emailOrMobile: 'ईमेल या 10 अंकों का मोबाइल',
      sendOtp: 'OTP भेजें',
      continue: 'जारी रखें',
      roles: '← भूमिकाएँ',
      backToSignIn: '← साइन इन',
      newHere: 'नए हैं?',
      createAccount: 'खाता बनाएँ',
      enterOtp: 'OTP दर्ज करें',
      otpFromSms: 'SMS से 6 अंकों का OTP',
      verifyContinue: 'सत्यापित करें और आगे बढ़ें',
      resendSms: 'SMS फिर भेजें',
      otpSentMobile: 'हमने आपके मोबाइल पर 6 अंकों का कोड SMS से भेजा है।',
      checkingDb: 'डेटाबेस जाँच हो रही है…',
      heroTitle: 'इलेक्ट्रिकल और फायर-सेफ्टी संचालन, बुकिंग से डिस्पैच तक',
      heroSub: 'ग्राहक, पार्टनर और बोरीवली फील्ड टीम के लिए एक वर्कस्पेस।',
      customerRegistration: 'ग्राहक पंजीकरण',
      customerRegSub: 'अपनी बुकिंग प्रोफ़ाइल बनाएँ। हम मोबाइल पर OTP से सत्यापित करेंगे।',
      partnerRegistration: 'पार्टनर पंजीकरण',
      partnerRegSub: 'फील्ड पार्टनर के रूप में जुड़ें। OTP मोबाइल सत्यापित करता है; PIN वैकल्पिक है।',
      fullName: 'पूरा नाम',
      mobile10: '10 अंकों का मोबाइल',
      emailOptional: 'ईमेल (वैकल्पिक)',
      serviceAddress: 'सेवा पता',
      passwordMin6: 'पासवर्ड (न्यूनतम 6)',
      createCustomerProfile: 'ग्राहक प्रोफ़ाइल बनाएँ',
      createPartnerProfile: 'पार्टनर प्रोफ़ाइल बनाएँ',
      workType: 'कार्य प्रकार',
      dailyWage: 'दैनिक मजदूरी',
      contract: 'कॉन्ट्रैक्ट',
      pinOptional: 'PIN 4–6 अंक (वैकल्पिक)',
      show: 'दिखाएँ',
      hide: 'छिपाएँ',
      tryDemo: 'डेमो आज़माएँ',
      overview: 'अवलोकन',
      dispatch: 'डिस्पैच',
      tickets: 'टिकट',
      quotations: 'कोटेशन',
      invoices: 'इनवॉइस',
      assets: 'एसेट्स',
      amc: 'AMC',
      inventory: 'इन्वेंटरी',
      procurement: 'वेंडर / PO',
      costing: 'जॉब कॉस्टिंग',
      works: 'साइट वर्क',
      people: 'टीम',
      clients: 'क्लाइंट',
      services: 'सेवाएँ',
      orders: 'बुकिंग',
      attendance: 'हाज़िरी',
      approvals: 'अनुमोदन',
      notifications: 'अलर्ट',
      banks: 'बैंक',
      feedback: 'फ़ीडबैक',
      complaints: 'शिकायतें',
      charts: 'चार्ट',
      database: 'डेटाबेस',
      account: 'खाता',
      home: 'होम',
      jobs: 'जॉब्स',
      quotes: 'कोट्स',
      myBookings: 'मेरी बुकिंग',
      logOut: 'लॉग आउट',
      profile: 'प्रोफ़ाइल',
      changePassword: 'पासवर्ड बदलें',
      changePasswordHint: 'अपना लॉगिन पासवर्ड अपडेट करें',
      changePasswordOwnerHint: 'मालिक पासवर्ड बदलने के लिए SMS OTP ज़रूरी है',
      update: 'अपडेट',
      language: 'भाषा',
      languageHint: 'इस डिवाइस के लिए ऐप भाषा',
      offlineQueue: 'ऑफ़लाइन कतार',
      syncNow: 'अभी सिंक करें',
      signOut: 'साइन आउट',
      clearSession: 'इस डिवाइस का सेशन साफ़ करें',
      currentPassword: 'वर्तमान पासवर्ड',
      newPassword: 'नया पासवर्ड',
      confirmNewPassword: 'नया पासवर्ड दोबारा',
      sendOtpToChange: 'OTP भेजें',
      otpCode: 'SMS से OTP',
      savePassword: 'पासवर्ड सेव करें',
      passwordUpdated: 'पासवर्ड अपडेट हो गया',
      otpRequiredOwner: 'पासवर्ड बदलने के लिए मालिक को SMS OTP से सत्यापन चाहिए',
      settings: 'सेटिंग्स',
      cancel: 'रद्द',
      back: '← वापस',
      save: 'सेव',
      loading: 'लोड हो रहा है…',
      passwordChangeRequired: 'पासवर्ड बदलना ज़रूरी है',
      passwordChangeRequiredHint: 'फील्ड काम जारी रखने से पहले अपना पासवर्ड सेट करें',
      partnerPin: 'पार्टनर PIN',
      partnerPinHint: 'तेज़ फील्ड लॉगिन के लिए 4–6 अंक',
      setPin: 'PIN सेट करें',
      offlinePending: '{n} क्रिया सिंक के लिए प्रतीक्षा में',
      action: 'कार्रवाई',
      otpSentTo: '{mask} पर SMS भेजा गया',
      confirmMismatch: 'नए पासवर्ड मेल नहीं खाते',
      sendOtpFirst: 'पहले अपने मोबाइल पर OTP भेजें'
    }
  };

  const NAV_KEYS = {
    home: 'home',
    Overview: 'overview',
    Dispatch: 'dispatch',
    Tickets: 'tickets',
    Quotations: 'quotations',
    Invoices: 'invoices',
    Assets: 'assets',
    AMC: 'amc',
    Inventory: 'inventory',
    'Vendors / PO': 'procurement',
    'Job costing': 'costing',
    'Site works': 'works',
    Team: 'people',
    Clients: 'clients',
    Services: 'services',
    Bookings: 'orders',
    Attendance: 'attendance',
    Approvals: 'approvals',
    Alerts: 'notifications',
    Banks: 'banks',
    Feedback: 'feedback',
    Complaints: 'complaints',
    Charts: 'charts',
    Database: 'database',
    Account: 'account',
    Jobs: 'jobs',
    Quotes: 'quotes',
    'My bookings': 'myBookings',
    Home: 'home'
  };

  function getLang() {
    const saved = localStorage.getItem('deepkamal.lang');
    if (saved === 'hi' || saved === 'en') return saved;
    return 'en';
  }

  function setLang(lang) {
    const next = lang === 'hi' ? 'hi' : 'en';
    localStorage.setItem('deepkamal.lang', next);
    document.documentElement.lang = next === 'hi' ? 'hi' : 'en';
    document.documentElement.dataset.lang = next;
    return next;
  }

  function t(key, fallback) {
    const lang = getLang();
    const table = STRINGS[lang] || STRINGS.en;
    if (table[key] != null) return table[key];
    if (STRINGS.en[key] != null) return STRINGS.en[key];
    return fallback != null ? fallback : key;
  }

  function navLabel(englishLabel) {
    const key = NAV_KEYS[englishLabel];
    return key ? t(key, englishLabel) : englishLabel;
  }

  function applyDom(root = document) {
    root.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (!key) return;
      const val = t(key);
      if (el.dataset.i18nAttr) {
        el.setAttribute(el.dataset.i18nAttr, val);
      } else {
        el.textContent = val;
      }
    });
    root.querySelectorAll('[data-i18n-html]').forEach((el) => {
      const key = el.getAttribute('data-i18n-html');
      if (key) el.innerHTML = t(key);
    });
    root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (key) el.setAttribute('placeholder', t(key));
    });
    updateLangButtons();
  }

  function updateLangButtons() {
    const lang = getLang();
    document.querySelectorAll('[data-set-lang]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.setLang === lang);
    });
  }

  function bindLangSwitchers(root = document) {
    root.querySelectorAll('[data-set-lang]').forEach((btn) => {
      if (btn.dataset.boundLang === '1') return;
      btn.dataset.boundLang = '1';
      btn.addEventListener('click', () => {
        setLang(btn.dataset.setLang);
        applyDom(document);
        if (typeof window.onDeepKamalLangChange === 'function') {
          window.onDeepKamalLangChange(getLang());
        }
      });
    });
  }

  // init
  setLang(getLang());

  window.DKI18n = {
    STRINGS,
    t,
    getLang,
    setLang,
    navLabel,
    applyDom,
    bindLangSwitchers,
    updateLangButtons
  };
})();
