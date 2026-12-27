export async function signIn(email: string, password: string) {
  const res = await fetch("/api/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
  if (res.status === 429) throw new Error("Too many tries. Wait a minute, then try again.");
  if (!res.ok) throw new Error("That email and password don't match an account.");
}
/** The password every sample person has. It opens nothing outside a local demo. */
export const SAMPLE_PASSWORD = "sample-password-2027";
