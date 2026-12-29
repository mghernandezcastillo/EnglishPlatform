ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS parent_report_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS parent_name text DEFAULT '',
  ADD COLUMN IF NOT EXISTS parent_whatsapp text DEFAULT '';

CREATE TABLE IF NOT EXISTS public.parent_class_recaps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  student_name text NOT NULL,
  class_id text NOT NULL,
  class_title text NOT NULL,
  level_label text DEFAULT '',
  emoji text DEFAULT '✨',
  accent_theme text DEFAULT 'indigo',
  what_we_saw text[] NOT NULL DEFAULT '{}'::text[],
  key_phrases jsonb NOT NULL DEFAULT '[]'::jsonb,
  parent_questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  tutor_badges text[] NOT NULL DEFAULT '{}'::text[],
  tutor_note text DEFAULT '',
  parent_feedback jsonb NOT NULL DEFAULT '{}'::jsonb,
  parent_comment text DEFAULT '',
  viewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_parent_class_recaps_student_created
  ON public.parent_class_recaps(student_id, created_at DESC);

ALTER TABLE public.parent_class_recaps ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'parent_class_recaps' AND policyname = 'parent_recaps_select_public') THEN
    CREATE POLICY parent_recaps_select_public ON public.parent_class_recaps FOR SELECT TO anon, authenticated USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'parent_class_recaps' AND policyname = 'parent_recaps_write_all') THEN
    CREATE POLICY parent_recaps_write_all ON public.parent_class_recaps FOR ALL TO authenticated USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'parent_class_recaps' AND policyname = 'parent_recaps_insert_anon') THEN
    CREATE POLICY parent_recaps_insert_anon ON public.parent_class_recaps FOR INSERT TO anon WITH CHECK (true);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.mark_parent_recap_viewed(p_recap_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE public.parent_class_recaps
  SET viewed_at = COALESCE(viewed_at, now())
  WHERE id = p_recap_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_parent_recap_feedback(
  p_recap_id uuid,
  p_feedback jsonb,
  p_comment text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE public.parent_class_recaps
  SET
    parent_feedback = COALESCE(p_feedback, '{}'::jsonb),
    parent_comment = COALESCE(p_comment, parent_comment),
    viewed_at = COALESCE(viewed_at, now())
  WHERE id = p_recap_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.mark_parent_recap_viewed(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_parent_recap_feedback(uuid, jsonb, text) TO anon, authenticated;
