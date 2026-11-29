-- Keep the published course catalog public while restricting lesson content
-- and learning assets to subscribers, editors, and the free trial course.

DROP POLICY IF EXISTS "topics_read_policy" ON public.topics;
CREATE POLICY "topics_read_policy" ON public.topics FOR SELECT
  USING (
    (SELECT public.is_editor())
    OR (
      status = 'published'
      AND EXISTS (
        SELECT 1
        FROM public.chapters ch
        JOIN public.courses c ON c.id = ch.course_id
        WHERE ch.id = topics.chapter_id
          AND ch.status = 'published'
          AND c.status = 'published'
          AND (
            EXISTS (
              SELECT 1
              FROM public.profiles p
              WHERE p.id = (SELECT auth.uid())
                AND p.subscription_status IN ('active', 'lifetime')
            )
            OR c.slug ILIKE '%elec%'
            OR COALESCE(c.code, '') ILIKE '%elec%'
            OR COALESCE(c.title, '') ILIKE '%electronics%'
            OR COALESCE(c.title, '') ILIKE '%إلكترونيات%'
            OR COALESCE(c.title, '') ILIKE '%الكترونيات%'
          )
      )
    )
  );

DROP POLICY IF EXISTS "questions_read_policy" ON public.questions;
CREATE POLICY "questions_read_policy" ON public.questions FOR SELECT
  USING (
    (SELECT public.is_editor())
    OR (
      status = 'published'
      AND EXISTS (
        SELECT 1
        FROM public.topics t
        JOIN public.chapters ch ON ch.id = t.chapter_id
        JOIN public.courses c ON c.id = ch.course_id
        WHERE t.id = questions.topic_id
          AND t.status = 'published'
          AND ch.status = 'published'
          AND c.status = 'published'
          AND (
            EXISTS (
              SELECT 1
              FROM public.profiles p
              WHERE p.id = (SELECT auth.uid())
                AND p.subscription_status IN ('active', 'lifetime')
            )
            OR c.slug ILIKE '%elec%'
            OR COALESCE(c.code, '') ILIKE '%elec%'
            OR COALESCE(c.title, '') ILIKE '%electronics%'
            OR COALESCE(c.title, '') ILIKE '%إلكترونيات%'
            OR COALESCE(c.title, '') ILIKE '%الكترونيات%'
          )
      )
    )
  );

DROP POLICY IF EXISTS "flashcards_read_policy" ON public.flashcards;
CREATE POLICY "flashcards_read_policy" ON public.flashcards FOR SELECT
  USING (
    (SELECT public.is_editor())
    OR EXISTS (
      SELECT 1
      FROM public.topics t
      JOIN public.chapters ch ON ch.id = t.chapter_id
      JOIN public.courses c ON c.id = ch.course_id
      WHERE t.id = flashcards.topic_id
        AND t.status = 'published'
        AND ch.status = 'published'
        AND c.status = 'published'
        AND (
          EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.subscription_status IN ('active', 'lifetime')
          )
          OR c.slug ILIKE '%elec%'
          OR COALESCE(c.code, '') ILIKE '%elec%'
          OR COALESCE(c.title, '') ILIKE '%electronics%'
          OR COALESCE(c.title, '') ILIKE '%إلكترونيات%'
          OR COALESCE(c.title, '') ILIKE '%الكترونيات%'
        )
    )
  );

DROP POLICY IF EXISTS "study_plans_read_policy" ON public.study_plans;
CREATE POLICY "study_plans_read_policy" ON public.study_plans FOR SELECT
  USING (
    (SELECT public.is_editor())
    OR EXISTS (
      SELECT 1
      FROM public.courses c
      WHERE c.id = study_plans.course_id
        AND c.status = 'published'
        AND (
          EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.subscription_status IN ('active', 'lifetime')
          )
          OR c.slug ILIKE '%elec%'
          OR COALESCE(c.code, '') ILIKE '%elec%'
          OR COALESCE(c.title, '') ILIKE '%electronics%'
          OR COALESCE(c.title, '') ILIKE '%إلكترونيات%'
          OR COALESCE(c.title, '') ILIKE '%الكترونيات%'
        )
    )
  );

DROP POLICY IF EXISTS "resources_read_policy" ON public.resources;
CREATE POLICY "resources_read_policy" ON public.resources FOR SELECT
  USING (
    (SELECT public.is_editor())
    OR EXISTS (
      SELECT 1
      FROM public.topics t
      JOIN public.chapters ch ON ch.id = t.chapter_id
      JOIN public.courses c ON c.id = ch.course_id
      WHERE t.id = resources.topic_id
        AND t.status = 'published'
        AND ch.status = 'published'
        AND c.status = 'published'
        AND (
          EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.subscription_status IN ('active', 'lifetime')
          )
          OR c.slug ILIKE '%elec%'
          OR COALESCE(c.code, '') ILIKE '%elec%'
          OR COALESCE(c.title, '') ILIKE '%electronics%'
          OR COALESCE(c.title, '') ILIKE '%إلكترونيات%'
          OR COALESCE(c.title, '') ILIKE '%الكترونيات%'
        )
    )
  );

-- A user may create a notification only for their own account. Broadcasts and
-- notifications addressed to other users remain an editor-only operation.
DROP POLICY IF EXISTS "notifications_insert_policy" ON public.notifications;
CREATE POLICY "notifications_insert_policy" ON public.notifications FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT public.is_editor())
    OR (
      target_type = 'user'
      AND target_user_id = (SELECT auth.uid())
    )
  );
