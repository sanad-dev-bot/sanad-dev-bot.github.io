// املأ القيم دي من مشروع Supabase المجاني (Settings > API)
// الـ anon key آمن للنشر في المتصفح، الحماية الحقيقية من RLS في قاعدة البيانات.
// ممنوع نهائيًا تحط service_role key أو أي باسورد هنا.
window.SUPABASE_CONFIG={
  url:"PASTE_SUPABASE_URL_HERE",        // مثال: https://xxxx.supabase.co
  anonKey:"PASTE_SUPABASE_ANON_KEY_HERE",
  // اليوزر بيتحول داخليًا لإيميل شكلي عشان Supabase Auth يشتغل باليوزر بس.
  // غيّر الدومين لدومين تملكه لو حبيت.
  usernameDomain:"users.ai-prompts.local"
};
