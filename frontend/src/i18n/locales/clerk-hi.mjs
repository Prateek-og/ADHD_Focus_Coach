/**
 * Formal Hindi for Clerk's sign-in and sign-up forms: Clerk's own hi-IN, plus
 * our text where hi-IN has Latin letters, is missing (Clerk would show English)
 * or is wrong for this app. Register: आप, as everywhere a caregiver is addressed.
 *
 * Only the parts the app shows are covered (<SignIn>, <SignUp> and their
 * errors): tests/clerkHindi.test.mjs fails if an update leaves a gap in them.
 */
import { hiIN } from '@clerk/localizations/hi-IN';
import hi from './hi.mjs';

const protectCheck = {
  loading: 'लोड हो रहा है…',
  retryButton: 'फिर से प्रयास करें',
  subtitle: 'कृपया प्रतीक्षा करें, आपके अनुरोध की पुष्टि की जा रही है।',
  title: 'आपके अनुरोध की पुष्टि हो रही है',
};
const VERIFY_AGAIN = 'सत्यापन पूरा नहीं हुआ। कृपया फिर से प्रयास करें।';
const VERIFY_LOAD = 'सत्यापन लोड नहीं हो सका। कृपया फिर से प्रयास करें या सहायता से संपर्क करें।';
const TOO_MANY = 'बहुत अधिक प्रयास हो गए हैं। कृपया थोड़ी देर बाद फिर से प्रयास करें।';

export const CLERK_HI_OVERRIDES = {
  // Google is the only social sign-in that is turned on. Clerk inserts the
  // provider's name in Latin letters, so the name is written out here.
  socialButtonsBlockButton: 'गूगल के साथ जारी रखें',
  socialButtonsBlockButtonManyInView: 'गूगल',
  lastAuthenticationStrategy: 'पिछली बार उपयोग किया गया',
  footerActionLink__alternativePhoneCodeProvider: 'इसके बजाय एसएमएस से कोड भेजें',
  formFieldInputPlaceholder__signUpPassword: 'पासवर्ड बनाएँ',
  formFieldInput__emailAddress_format: 'कृपया पूरा ईमेल पता दर्ज करें',
  identityPreviewEditButton__emailAddress: 'ईमेल पता बदलें',
  identityPreviewEditButton__identifier: 'खाते की जानकारी बदलें',
  identityPreviewEditButton__phoneNumber: 'फ़ोन नंबर बदलें',
  actionBlocked: {
    subtitle: 'आपकी सुरक्षा के लिए यह अनुरोध पूरा नहीं किया गया।',
    title: 'यह अनुरोध पूरा नहीं हो सका',
    traceIdLabel: 'संदर्भ',
  },
  signIn: {
    alternativeMethods: { blockButton__phoneCode: '{{identifier}} पर एसएमएस कोड भेजें' },
    emailLink: {
      verifiedTransferable: { subtitle: 'जारी रखने के लिए मूल टैब पर वापस जाएँ', title: 'ईमेल सत्यापित हो गया' },
    },
    enterpriseSSO: { formButtonPrimary: 'संस्था के खाते से जारी रखें' },
    passkeyMfa: {
      subtitle: 'पासकी से पुष्टि होती है कि यह आप ही हैं। आपका डिवाइस फ़िंगरप्रिंट, चेहरा या स्क्रीन लॉक माँग सकता है।',
      title: 'अपनी पासकी का उपयोग करें',
    },
    protectCheck,
    ssoBypass: {
      actionLink: 'संस्था के खाते से साइन इन नहीं कर पा रहे?',
      code: {
        resendButton: 'कोड नहीं मिला? फिर से भेजें',
        subtitle: '{{applicationName}} पर जारी रखने के लिए',
        title: 'अपना ईमेल जाँचें',
      },
      notice: 'आपकी संस्था में संस्था के खाते से साइन इन करना आवश्यक है। इसके बिना जारी रखना दर्ज किया जाता है।',
    },
    web3Solana: { title: 'सोलाना के साथ साइन इन करें' },
  },
  signUp: {
    protectCheck,
    web3Solana: { title: 'सोलाना के साथ साइन अप करें' },
  },
  unstable__errors: {
    action_blocked: 'यह कार्य पूरा नहीं हो सका। कृपया बाद में फिर से प्रयास करें या सहायता से संपर्क करें।',
    external_account_not_found: 'खाता नहीं मिला। कृपया खाता बनाएँ या किसी दूसरे खाते से साइन इन करें।',
    form_code_incorrect: 'कोड गलत है। कृपया फिर से प्रयास करें।',
    form_param_type_invalid: 'दर्ज की गई जानकारी मान्य नहीं है। कृपया उसे सही करें।',
    form_param_type_invalid__email_address: 'कृपया मान्य ईमेल पता दर्ज करें।',
    form_param_type_invalid__phone_number: 'कृपया मान्य फ़ोन नंबर दर्ज करें।',
    form_password_compromised__sign_in: 'यह पासवर्ड अब सुरक्षित नहीं है। कृपया अपना पासवर्ड रीसेट करें।',
    // hi-IN says "at least 8"; the real minimum is set in Clerk (now 15).
    form_password_length_too_short: 'आपका पासवर्ड बहुत छोटा है। कृपया लंबा पासवर्ड चुनें।',
    form_password_matches_identifier: 'पासवर्ड आपके ईमेल पते, फ़ोन नंबर या उपयोगकर्ता नाम जैसा नहीं हो सकता। कृपया दूसरा पासवर्ड चुनें।',
    // hi-IN only mentions the email address; children sign in with a username.
    form_password_or_identifier_incorrect: 'उपयोगकर्ता नाम, ईमेल पता या पासवर्ड गलत है। कृपया फिर से प्रयास करें।',
    form_identifier_not_found: 'इस नाम या ईमेल पते से कोई खाता नहीं मिला। कृपया जाँचें और फिर से प्रयास करें।',
    oauth_access_denied: 'आपने अपने खाते के उपयोग की अनुमति नहीं दी।',
    protect_check_aborted: VERIFY_AGAIN,
    protect_check_already_resolved: 'सत्यापन पहले ही पूरा हो चुका है।',
    protect_check_execution_failed: VERIFY_AGAIN,
    protect_check_invalid_script: VERIFY_LOAD,
    protect_check_invalid_sdk_url: 'सत्यापन शुरू नहीं हो सका। कृपया सहायता से संपर्क करें।',
    protect_check_required: 'इस साइन इन के लिए एक और सत्यापन चाहिए, जो यहाँ नहीं दिखाया जा सकता। कृपया फिर से प्रयास करें या किसी दूसरी विधि से साइन इन करें।',
    protect_check_script_load_failed: VERIFY_LOAD,
    protect_check_timed_out: 'सत्यापन समय पर पूरा नहीं हुआ। कृपया फिर से प्रयास करें।',
    protect_check_unsupported_environment: 'यहाँ सत्यापन नहीं हो सकता। कृपया किसी सामान्य ब्राउज़र में जारी रखें।',
    session_exists: 'आप पहले से साइन इन हैं।',
    signup_rate_limit_exceeded: TOO_MANY,
    something_went_wrong: 'कुछ गड़बड़ हो गई। कृपया फिर से प्रयास करें।',
    ticket_expired_code: 'इस लिंक की समय-सीमा समाप्त हो गई है। कृपया फिर से शुरू करें या नया लिंक माँगें।',
    ticket_invalid_code: 'यह लिंक अब मान्य नहीं है या पहले ही उपयोग हो चुका है। कृपया फिर से शुरू करें या नया लिंक माँगें।',
    too_many_requests: TOO_MANY,
    too_many_unverified_identifications: 'इस खाते पर बहुत से सत्यापन बाकी हैं। कृपया कुछ मिनट बाद फिर से प्रयास करें।',
    user_locked: 'सुरक्षा के लिए यह खाता कुछ समय के लिए बंद किया गया है। कृपया बाद में फिर से प्रयास करें।',
    verification_expired: 'कोड की समय-सीमा समाप्त हो गई है। कृपया नया कोड माँगें।',
    verification_failed: 'सत्यापन सफल नहीं हुआ। कृपया फिर से प्रयास करें।',
    web3_missing_identifier: 'वॉलेट एक्सटेंशन नहीं मिला। जारी रखने के लिए कृपया उसे इंस्टॉल करें।',
    passwordComplexity: { sentencePrefix: 'आपके पासवर्ड में ये होने चाहिए:' },
    zxcvbn: {
      suggestions: { l33t: 'अक्षरों की जगह मिलते-जुलते चिह्न लगाने से बचें।' },
      warnings: {
        extendedRepeat: 'बार-बार दोहराए गए अक्षर-समूह का अनुमान लगाना आसान होता है।',
        sequences: 'क्रम में लिखे अक्षरों का अनुमान लगाना आसान होता है।',
        simpleRepeat: 'एक ही अक्षर दोहराने पर अनुमान लगाना आसान होता है।',
      },
    },
  },
};

/** Clerk's Hindi with our text on top, and the app's own name in Devanagari. */
export function buildClerkHindi(base, overrides, appName) {
  if (typeof overrides === 'string') return overrides.replaceAll('{{applicationName}}', appName);
  if (overrides === undefined) {
    if (typeof base === 'string') return base.replaceAll('{{applicationName}}', appName);
    if (!base || typeof base !== 'object') return base;
  }
  const keys = new Set([...Object.keys(base || {}), ...Object.keys(overrides || {})]);
  return Object.fromEntries([...keys].map((k) => [k, buildClerkHindi(base?.[k], overrides?.[k], appName)]));
}

const clerkHindi = buildClerkHindi(hiIN, CLERK_HI_OVERRIDES, hi['app.name']);
export default clerkHindi;
