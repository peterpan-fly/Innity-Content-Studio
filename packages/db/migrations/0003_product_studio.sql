CREATE TABLE "store_key" (
	"workspace_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"sealed" text NOT NULL,
	"added_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_key_workspace_id_channel_pk" PRIMARY KEY("workspace_id","channel")
);
--> statement-breakpoint
ALTER TABLE "store_key" ADD CONSTRAINT "store_key_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_key" ADD CONSTRAINT "store_key_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE store_key ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The app can add and remove keys but has no right to read the sealed value back.
GRANT SELECT (workspace_id, channel, created_at), INSERT, DELETE ON store_key TO ics_app;
--> statement-breakpoint
GRANT SELECT ON store_key TO ics_worker;
--> statement-breakpoint
CREATE POLICY admin_only ON store_key TO ics_app
  USING (workspace_id = (SELECT app.workspace_id()) AND (SELECT app.is_client_admin(app.workspace_id())))
  WITH CHECK (workspace_id = (SELECT app.workspace_id()) AND (SELECT app.is_client_admin(app.workspace_id())));
--> statement-breakpoint
CREATE POLICY worker_read ON store_key FOR SELECT TO ics_worker USING (workspace_id = (SELECT app.workspace_id()));
--> statement-breakpoint
-- A product feed for whoever holds its full address. Everything else gets the same nothing.
CREATE FUNCTION app.product_feed(ws_slug text, channel text, feed_token text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT r.data FROM public.workspace_record r JOIN public.workspace w ON w.id = r.workspace_id
  WHERE w.slug = ws_slug AND r.kind = 'feed' AND r.id = channel AND r.data->>'token' = feed_token
    AND NOT w.suspended AND (w.closing_at IS NULL OR w.closing_at > now())
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.product_feed(text, text, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.product_feed(text, text, text) TO ics_app;
