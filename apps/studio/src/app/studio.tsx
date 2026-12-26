"use client";
import { useEffect, useState } from "react";
import type { SamplePerson } from "@ics/prototype";
import { App, createServerApi, type StudioApi } from "@ics/studio-ui";
import { SAMPLE_PASSWORD, signIn } from "./sign-in-as.ts";

export function Studio({ people }: { people?: SamplePerson[] }) {
  // The screens read the address after "#", which only the browser knows.
  const [api, setApi] = useState<StudioApi | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setApi(
      createServerApi({
        people,
        become: people && ((id) => signIn(people.find((p) => p.id === id)!.email, SAMPLE_PASSWORD)),
        async signOut() {
          await fetch("/api/auth/sign-out", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
          location.assign("/sign-in");
        },
      }),
    );
  }, [people]);
  return api ? <App api={api} /> : <div className="splash">Opening Content Studio…</div>;
}
