-- Roles, access functions and row-level security (INV-7, ACC-03, NFR-04).
-- The app, worker and sign-in each connect as their own role. None of them owns a table, so none can
-- skip a policy. Functions marked SECURITY DEFINER run as the table owner and are the only way round.
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['ics_app','ics_worker','ics_auth'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('CREATE ROLE %I LOGIN NOINHERIT', r);
    END IF;
  END LOOP;
END $$;
--> statement-breakpoint
CREATE SCHEMA app;
--> statement-breakpoint
GRANT USAGE ON SCHEMA app TO ics_app, ics_worker;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA app REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
--> statement-breakpoint
CREATE FUNCTION app.user_id() RETURNS uuid LANGUAGE sql STABLE SET search_path = '' AS
$$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE FUNCTION app.workspace_id() RETURNS uuid LANGUAGE sql STABLE SET search_path = '' AS
$$ SELECT nullif(current_setting('app.workspace_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE FUNCTION app.is_platform_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS
$$ SELECT EXISTS (SELECT 1 FROM public.platform_staff WHERE user_id = app.user_id() AND role = 'platform_admin') $$;
--> statement-breakpoint
-- The one definition of who may open a workspace. Being a platform admin is deliberately not enough.
CREATE FUNCTION app.access(ws uuid) RETURNS TABLE (via text, role text, expires_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT a.via, a.role, a.expires_at FROM (
    SELECT 1 AS rank, 'owner' AS via, 'owner' AS role, NULL::timestamptz AS expires_at
      FROM public.organization_owner o JOIN public.workspace w ON w.organization_id = o.organization_id
      WHERE w.id = ws AND o.user_id = app.user_id()
    UNION ALL
    SELECT 2, 'member', m.role, NULL FROM public.workspace_membership m
      WHERE m.workspace_id = ws AND m.user_id = app.user_id()
    UNION ALL
    -- An assignment opens managed workspaces only (ACC-03).
    SELECT 3, 'assignment', CASE WHEN s.can_approve THEN 'operator_delegate' ELSE 'operator' END, NULL
      FROM public.staff_assignment s
      JOIN public.workspace w ON w.id = s.workspace_id AND w.service_mode = 'managed'
      WHERE s.workspace_id = ws AND s.user_id = app.user_id()
    UNION ALL
    SELECT 4, 'grant', CASE g.level WHEN 'edit' THEN 'support_edit' ELSE 'support_view' END, g.expires_at
      FROM public.access_grant g
      WHERE g.workspace_id = ws AND g.staff_user_id = app.user_id()
        AND g.revoked_at IS NULL AND g.expires_at > now()
  ) a ORDER BY a.rank, a.role LIMIT 1
$$;
--> statement-breakpoint
CREATE FUNCTION app.has_access(ws uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS
$$ SELECT EXISTS (SELECT 1 FROM app.access(ws)) $$;
--> statement-breakpoint
CREATE FUNCTION app.can_write(ws uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS
$$ SELECT EXISTS (SELECT 1 FROM app.access(ws) a WHERE a.role <> 'support_view') $$;
--> statement-breakpoint
CREATE FUNCTION app.is_client_admin(ws uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS
$$ SELECT EXISTS (SELECT 1 FROM app.access(ws) a WHERE a.role IN ('owner', 'workspace_admin')) $$;
--> statement-breakpoint
CREATE FUNCTION app.sees_person(person uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT person = app.user_id()
    OR (app.is_platform_admin() AND EXISTS (SELECT 1 FROM public.platform_staff s WHERE s.user_id = person))
    OR EXISTS (SELECT 1 FROM public.workspace w
        JOIN public.organization_owner o ON o.organization_id = w.organization_id
        WHERE o.user_id = person AND w.id = app.workspace_id() AND app.has_access(w.id))
    OR EXISTS (SELECT 1 FROM public.workspace_membership m
        WHERE m.user_id = person AND m.workspace_id = app.workspace_id() AND app.has_access(m.workspace_id))
    OR EXISTS (SELECT 1 FROM public.staff_assignment s
        WHERE s.user_id = person AND s.workspace_id = app.workspace_id() AND app.has_access(s.workspace_id))
    OR EXISTS (SELECT 1 FROM public.access_grant g
        WHERE g.staff_user_id = person AND g.workspace_id = app.workspace_id() AND app.has_access(g.workspace_id))
$$;
--> statement-breakpoint
-- Lets a client grant support access by staff email without being able to list Innity's staff.
CREATE FUNCTION app.find_staff(staff_email text) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT s.user_id FROM public.platform_staff s JOIN public."user" u ON u.id = s.user_id
  WHERE lower(u.email) = lower(staff_email) AND app.is_client_admin(app.workspace_id())
$$;
--> statement-breakpoint
CREATE FUNCTION app.invitation_preview(invite uuid) RETURNS TABLE (email text, role text, workspace text, has_account boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT i.email, i.role, w.name, EXISTS (SELECT 1 FROM public."user" u WHERE lower(u.email) = lower(i.email))
  FROM public.invitation i JOIN public.workspace w ON w.id = i.workspace_id
  WHERE i.id = invite AND i.status = 'pending' AND i.expires_at > now()
$$;
--> statement-breakpoint
CREATE FUNCTION app.accept_invitation(invite uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE i public.invitation; person public."user";
BEGIN
  SELECT * INTO person FROM public."user" WHERE id = app.user_id();
  SELECT * INTO i FROM public.invitation
    WHERE id = invite AND status = 'pending' AND expires_at > now() FOR UPDATE;
  IF i.id IS NULL OR person.id IS NULL OR lower(i.email) <> lower(person.email) THEN RETURN NULL; END IF;
  IF i.role = 'owner' THEN
    INSERT INTO public.organization_owner (organization_id, user_id)
      SELECT w.organization_id, person.id FROM public.workspace w WHERE w.id = i.workspace_id
      ON CONFLICT DO NOTHING;
  ELSE
    INSERT INTO public.workspace_membership (workspace_id, user_id, role) VALUES (i.workspace_id, person.id, i.role)
      ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = excluded.role;
  END IF;
  UPDATE public.invitation SET status = 'accepted' WHERE id = i.id;
  INSERT INTO public.audit_log (workspace_id, actor_user_id, actor_label, action, detail)
    VALUES (i.workspace_id, person.id, person.name, 'invite.accepted', i.role);
  RETURN i.workspace_id;
END $$;
--> statement-breakpoint
-- Takes the next ready job from any workspace. The worker then enters that one workspace to run it.
CREATE FUNCTION app.claim_job(lease_seconds integer) RETURNS SETOF public.job
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.job SET status = 'failed', error = 'Stopped after too many attempts', finished_at = now(), lock_token = NULL
    WHERE status = 'running' AND lease_until < now() AND attempts >= max_attempts;
  RETURN QUERY
    UPDATE public.job j SET status = 'running', attempts = j.attempts + 1, lock_token = gen_random_uuid(),
        lease_until = now() + make_interval(secs => lease_seconds)
      WHERE j.id = (
        SELECT c.id FROM public.job c
        WHERE (c.status = 'queued' AND c.run_at <= now()) OR (c.status = 'running' AND c.lease_until < now())
        ORDER BY c.run_at FOR UPDATE SKIP LOCKED LIMIT 1)
      RETURNING j.*;
END $$;
--> statement-breakpoint
-- What a visitor may read: the published copy of one page and nothing else.
CREATE FUNCTION app.published_page(ws_slug text, page_slug text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT r.data FROM public.workspace_record r JOIN public.workspace w ON w.id = r.workspace_id
  WHERE w.slug = ws_slug AND r.kind = 'published' AND r.id = page_slug
    AND NOT w.suspended AND (w.closing_at IS NULL OR w.closing_at > now())
$$;
--> statement-breakpoint
CREATE FUNCTION app.guard_workspace() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF app.user_id() IS NULL THEN RETURN new; END IF;
  IF new.suspended IS DISTINCT FROM old.suspended AND NOT app.is_platform_admin() THEN
    RAISE EXCEPTION 'Only a platform admin can suspend a workspace' USING ERRCODE = '42501';
  END IF;
  IF (new.service_mode, new.closing_at) IS DISTINCT FROM (old.service_mode, old.closing_at)
     AND NOT app.is_client_admin(old.id) THEN
    RAISE EXCEPTION 'Only the client can change this' USING ERRCODE = '42501';
  END IF;
  RETURN new;
END $$;
--> statement-breakpoint
CREATE TRIGGER guard_workspace BEFORE UPDATE ON workspace FOR EACH ROW EXECUTE FUNCTION app.guard_workspace();
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.user_id(), app.workspace_id() TO ics_app, ics_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.is_platform_admin(), app.access(uuid), app.has_access(uuid), app.can_write(uuid),
  app.is_client_admin(uuid), app.sees_person(uuid), app.find_staff(text), app.invitation_preview(uuid),
  app.accept_invitation(uuid), app.published_page(text, text), app.guard_workspace() TO ics_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.claim_job(integer) TO ics_worker;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO ics_app, ics_worker, ics_auth;
--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;
--> statement-breakpoint
-- Sign-in tables
GRANT SELECT, INSERT, UPDATE, DELETE ON "user", session, account, verification, rate_limit TO ics_auth;
--> statement-breakpoint
CREATE POLICY auth_all ON "user" TO ics_auth USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY auth_all ON session TO ics_auth USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY auth_all ON account TO ics_auth USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY auth_all ON verification TO ics_auth USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY auth_all ON rate_limit TO ics_auth USING (true) WITH CHECK (true);
--> statement-breakpoint
GRANT SELECT (id, name, email) ON "user" TO ics_app;
--> statement-breakpoint
CREATE POLICY app_read ON "user" FOR SELECT TO ics_app USING (app.sees_person(id));
--> statement-breakpoint
GRANT SELECT ON platform_staff TO ics_app;
--> statement-breakpoint
CREATE POLICY app_read ON platform_staff FOR SELECT TO ics_app USING (app.sees_person(user_id));
--> statement-breakpoint
-- Organisations and workspaces
GRANT SELECT, INSERT ON organization TO ics_app;
--> statement-breakpoint
CREATE POLICY app_read ON organization FOR SELECT TO ics_app USING (
  (SELECT app.is_platform_admin()) OR EXISTS (SELECT 1 FROM workspace w WHERE w.organization_id = organization.id AND app.has_access(w.id)));
--> statement-breakpoint
CREATE POLICY app_insert ON organization FOR INSERT TO ics_app WITH CHECK (app.is_platform_admin());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE (service_mode, suspended, plan, monthly_credits, closing_at) ON workspace TO ics_app;
--> statement-breakpoint
CREATE POLICY app_read ON workspace FOR SELECT TO ics_app USING ((SELECT app.is_platform_admin()) OR app.has_access(id));
--> statement-breakpoint
CREATE POLICY app_insert ON workspace FOR INSERT TO ics_app WITH CHECK (app.is_platform_admin());
--> statement-breakpoint
CREATE POLICY app_update ON workspace FOR UPDATE TO ics_app USING (app.is_platform_admin() OR app.is_client_admin(id));
--> statement-breakpoint
GRANT SELECT ON organization_owner TO ics_app;
--> statement-breakpoint
CREATE POLICY app_read ON organization_owner FOR SELECT TO ics_app USING (user_id = app.user_id()
  OR EXISTS (SELECT 1 FROM workspace w WHERE w.organization_id = organization_owner.organization_id
    AND w.id = app.workspace_id() AND app.has_access(w.id)));
--> statement-breakpoint
-- People in a workspace
GRANT SELECT, UPDATE (role), DELETE ON workspace_membership TO ics_app;
--> statement-breakpoint
CREATE POLICY app_read ON workspace_membership FOR SELECT TO ics_app
  USING (workspace_id = (SELECT app.workspace_id()) AND (SELECT app.has_access(app.workspace_id())));
--> statement-breakpoint
CREATE POLICY app_update ON workspace_membership FOR UPDATE TO ics_app
  USING (workspace_id = (SELECT app.workspace_id()) AND (SELECT app.is_client_admin(app.workspace_id())));
--> statement-breakpoint
CREATE POLICY app_delete ON workspace_membership FOR DELETE TO ics_app
  USING (workspace_id = (SELECT app.workspace_id()) AND (SELECT app.is_client_admin(app.workspace_id())));
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE, UPDATE (can_approve, delegated_by) ON staff_assignment TO ics_app;
--> statement-breakpoint
CREATE POLICY app_read ON staff_assignment FOR SELECT TO ics_app USING ((SELECT app.is_platform_admin())
  OR (workspace_id = (SELECT app.workspace_id()) AND (SELECT app.has_access(app.workspace_id()))));
--> statement-breakpoint
CREATE POLICY app_insert ON staff_assignment FOR INSERT TO ics_app WITH CHECK (app.is_platform_admin() AND NOT can_approve);
--> statement-breakpoint
CREATE POLICY app_delete ON staff_assignment FOR DELETE TO ics_app
  USING (app.is_platform_admin() OR (workspace_id = app.workspace_id() AND app.is_client_admin(workspace_id)));
--> statement-breakpoint
CREATE POLICY app_update ON staff_assignment FOR UPDATE TO ics_app
  USING (workspace_id = app.workspace_id() AND app.is_client_admin(workspace_id));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE (revoked_at) ON access_grant TO ics_app;
--> statement-breakpoint
CREATE POLICY app_read ON access_grant FOR SELECT TO ics_app
  USING (workspace_id = (SELECT app.workspace_id()) AND (SELECT app.has_access(app.workspace_id())));
--> statement-breakpoint
CREATE POLICY app_insert ON access_grant FOR INSERT TO ics_app
  WITH CHECK (workspace_id = app.workspace_id() AND granted_by = app.user_id() AND app.is_client_admin(workspace_id));
--> statement-breakpoint
CREATE POLICY app_update ON access_grant FOR UPDATE TO ics_app
  USING (workspace_id = app.workspace_id() AND app.is_client_admin(workspace_id));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE (status) ON invitation TO ics_app;
--> statement-breakpoint
CREATE POLICY app_read ON invitation FOR SELECT TO ics_app
  USING (workspace_id = app.workspace_id() AND (app.is_client_admin(workspace_id) OR (app.is_platform_admin() AND invited_by = app.user_id())));
--> statement-breakpoint
CREATE POLICY app_insert ON invitation FOR INSERT TO ics_app WITH CHECK (workspace_id = app.workspace_id()
  AND invited_by = app.user_id() AND status = 'pending'
  AND ((app.is_client_admin(workspace_id) AND role <> 'owner') OR (app.is_platform_admin() AND role = 'owner')));
--> statement-breakpoint
CREATE POLICY app_update ON invitation FOR UPDATE TO ics_app
  USING (workspace_id = app.workspace_id() AND app.is_client_admin(workspace_id));
--> statement-breakpoint
-- Audit log: append and read only, for every role.
GRANT SELECT, INSERT ON audit_log TO ics_app;
--> statement-breakpoint
GRANT INSERT ON audit_log TO ics_worker;
--> statement-breakpoint
CREATE POLICY app_read ON audit_log FOR SELECT TO ics_app
  USING (workspace_id = (SELECT app.workspace_id()) AND (SELECT app.has_access(app.workspace_id())));
--> statement-breakpoint
CREATE POLICY app_insert ON audit_log FOR INSERT TO ics_app
  WITH CHECK (actor_user_id = app.user_id() AND workspace_id = app.workspace_id()
    AND (app.has_access(workspace_id) OR app.is_platform_admin()));
--> statement-breakpoint
CREATE POLICY worker_insert ON audit_log FOR INSERT TO ics_worker
  WITH CHECK (workspace_id = app.workspace_id() AND actor_user_id IS NULL);
--> statement-breakpoint
-- Workspace content, with the same two policies on each table.
GRANT SELECT, INSERT, UPDATE ON job, job_step TO ics_app, ics_worker;
--> statement-breakpoint
GRANT SELECT, INSERT ON usage_event TO ics_app, ics_worker;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON workspace_record TO ics_app, ics_worker;
--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['job','job_step','usage_event','workspace_record'] LOOP
    EXECUTE format('CREATE POLICY app_read ON public.%I FOR SELECT TO ics_app USING (workspace_id = (SELECT app.workspace_id()) AND (SELECT app.has_access(app.workspace_id())))', t);
    EXECUTE format('CREATE POLICY app_insert ON public.%I FOR INSERT TO ics_app WITH CHECK (workspace_id = (SELECT app.workspace_id()) AND (SELECT app.can_write(app.workspace_id())))', t);
    EXECUTE format('CREATE POLICY app_update ON public.%I FOR UPDATE TO ics_app USING (workspace_id = (SELECT app.workspace_id()) AND (SELECT app.can_write(app.workspace_id())))', t);
    EXECUTE format('CREATE POLICY app_delete ON public.%I FOR DELETE TO ics_app USING (workspace_id = (SELECT app.workspace_id()) AND (SELECT app.can_write(app.workspace_id())))', t);
    EXECUTE format('CREATE POLICY worker_all ON public.%I TO ics_worker USING (workspace_id = (SELECT app.workspace_id())) WITH CHECK (workspace_id = (SELECT app.workspace_id()))', t);
  END LOOP;
END $$;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE (response) ON idempotency_record TO ics_app;
--> statement-breakpoint
CREATE POLICY own_rows ON idempotency_record TO ics_app USING (user_id = app.user_id()) WITH CHECK (user_id = app.user_id());
