CREATE TABLE "picture" (
	"workspace_id" uuid NOT NULL,
	"id" text NOT NULL,
	"mime" text NOT NULL,
	"bytes" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "picture_workspace_id_id_pk" PRIMARY KEY("workspace_id","id"),
	CONSTRAINT "picture_mime" CHECK ("picture"."mime" in ('image/png', 'image/jpeg', 'image/webp'))
);
--> statement-breakpoint
ALTER TABLE "picture" ADD CONSTRAINT "picture_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE picture ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Only the worker makes pictures. People in the workspace can look at them.
GRANT SELECT ON picture TO ics_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON picture TO ics_worker;
--> statement-breakpoint
CREATE POLICY app_read ON picture FOR SELECT TO ics_app USING (workspace_id = (SELECT app.workspace_id()) AND (SELECT app.has_access(app.workspace_id())));
--> statement-breakpoint
CREATE POLICY worker_all ON picture TO ics_worker USING (workspace_id = (SELECT app.workspace_id())) WITH CHECK (workspace_id = (SELECT app.workspace_id()));
--> statement-breakpoint
-- A visitor gets a picture only through the live page that shows it. Drafts look like they don't exist.
CREATE FUNCTION app.published_picture(ws_slug text, page_slug text, picture_id text) RETURNS TABLE (mime text, bytes bytea)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.mime, p.bytes FROM public.workspace w
  JOIN public.workspace_record r ON r.workspace_id = w.id AND r.kind = 'published' AND r.id = page_slug
  JOIN public.picture p ON p.workspace_id = w.id AND p.id = picture_id
  WHERE w.slug = ws_slug AND NOT w.suspended AND (w.closing_at IS NULL OR w.closing_at > now())
    AND EXISTS (SELECT 1 FROM jsonb_array_elements(r.data->'blocks') b WHERE b->'data'->'image'->>'id' = picture_id)
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.published_picture(text, text, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.published_picture(text, text, text) TO ics_app;
--> statement-breakpoint
-- Whether pictures are on: null when nothing is saved, 'off' when somebody turned them off, and
-- otherwise 'on'. The key itself stays with the worker, because nobody draws from the web app.
CREATE FUNCTION app.image_setting() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN s.sealed IS NULL THEN 'off' ELSE 'on' END FROM public.platform_setting s WHERE s.key = 'image' AND app.user_id() IS NOT NULL
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.image_setting() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.image_setting() TO ics_app;
--> statement-breakpoint
-- The Settings screen tests and changes the saved picture service, so a platform admin's request needs the encrypted key.
CREATE FUNCTION app.image_key() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT s.sealed FROM public.platform_setting s WHERE s.key = 'image' AND app.is_platform_admin()
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.image_key() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.image_key() TO ics_app;
--> statement-breakpoint
-- Where the worker can start something by itself: a real client's website that nobody has read yet, or
-- an accepted plan that is waiting. A client that turned this off is left alone.
CREATE FUNCTION app.waiting_workspaces() RETURNS TABLE (id uuid, slug text, name text, website text, demo boolean, monthly_credits integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT w.id, w.slug, w.name, w.website, w.demo, w.monthly_credits FROM public.workspace w
  WHERE NOT w.suspended AND w.closing_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.workspace_record r WHERE r.workspace_id = w.id AND r.kind = 'workflow' AND r.data->>'auto' = 'false')
    AND (EXISTS (SELECT 1 FROM public.workspace_record r WHERE r.workspace_id = w.id AND r.kind = 'campaign' AND r.data->'plan' ? 'waiting')
      OR (NOT w.demo
        AND NOT EXISTS (SELECT 1 FROM public.workspace_record r WHERE r.workspace_id = w.id AND r.kind = 'crawl')
        AND NOT EXISTS (SELECT 1 FROM public.workspace_record r WHERE r.workspace_id = w.id AND r.kind = 'brand' AND r.data->>'crawledAt' <> '')))
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.waiting_workspaces() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.waiting_workspaces() TO ics_worker;
