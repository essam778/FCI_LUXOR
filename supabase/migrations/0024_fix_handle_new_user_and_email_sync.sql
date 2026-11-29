-- ==========================================================
-- 0024_fix_handle_new_user_and_email_sync.sql
-- إصلاح دالة تسجيل المستخدم الجديد لضمان تسجيل البريد والفرقة ومزامنة الإيميلات المفقودة
-- ==========================================================

-- 1. تحديث دالة تسجيل المستخدم الجديد لتشمل البريد والفرقة دائماً
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name, email, role, level)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'display_name', NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NEW.email,
    'student',
    COALESCE((NEW.raw_user_meta_data->>'level')::smallint, 1)
  )
  ON CONFLICT (id) DO UPDATE
    SET email = COALESCE(EXCLUDED.email, profiles.email),
        display_name = COALESCE(profiles.display_name, EXCLUDED.display_name);
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- 2. مزامنة البريد الإلكتروني لأي حسابات قديمة أو مسجلة بدون بريد في profiles
DO $$
BEGIN
  UPDATE public.profiles p
  SET email = u.email
  FROM auth.users u
  WHERE p.id = u.id AND (p.email IS NULL OR p.email = '');
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;
