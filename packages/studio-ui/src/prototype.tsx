import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app.tsx";
import { createBrowserApi } from "./browser-api.ts";

/** Entry point for the clickable prototype: the studio without a server. */
function Prototype() {
  const [version, setVersion] = useState(0);
  const api = useMemo(() => createBrowserApi(() => setVersion((v) => v + 1)), []);
  return <App api={api} version={version} />;
}
createRoot(document.getElementById("root")!).render(<Prototype />);
