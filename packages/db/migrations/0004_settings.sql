CREATE TABLE "platform_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "platform_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"actor_user_id" uuid NOT NULL,
	"actor_label" text NOT NULL,
	"what" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "platform_setting" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"sealed" text,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "platform_log" ADD CONSTRAINT "platform_log_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE platform_setting ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE platform_log ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The app has no right to select the sealed column, whoever asks.
GRANT SELECT (key, value, updated_by, updated_at), INSERT, UPDATE, DELETE ON platform_setting TO ics_app;
--> statement-breakpoint
GRANT SELECT ON platform_setting TO ics_worker;
--> statement-breakpoint
GRANT SELECT, INSERT ON platform_log TO ics_app;
--> statement-breakpoint
CREATE POLICY admin_all ON platform_setting TO ics_app USING ((SELECT app.is_platform_admin())) WITH CHECK ((SELECT app.is_platform_admin()));
--> statement-breakpoint
-- Rules that every brand follows. They hold no keys.
CREATE POLICY policy_read ON platform_setting FOR SELECT TO ics_app USING (key IN ('approval', 'clients') AND (SELECT app.user_id()) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY worker_read ON platform_setting FOR SELECT TO ics_worker USING (true);
--> statement-breakpoint
CREATE POLICY admin_read ON platform_log FOR SELECT TO ics_app USING ((SELECT app.is_platform_admin()));
--> statement-breakpoint
CREATE POLICY admin_insert ON platform_log FOR INSERT TO ics_app WITH CHECK ((SELECT app.is_platform_admin()) AND actor_user_id = (SELECT app.user_id()));
--> statement-breakpoint
-- Edits by chat run in the web app for people who aren't platform admins, so it needs the encrypted
-- AI key. Partner keys have no such function: only the worker can read those.
CREATE FUNCTION app.ai_setting() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT s.sealed FROM public.platform_setting s WHERE s.key = 'ai' AND app.user_id() IS NOT NULL
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.ai_setting() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.ai_setting() TO ics_app;
