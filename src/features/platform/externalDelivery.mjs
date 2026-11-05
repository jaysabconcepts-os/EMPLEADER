export async function deliveryRequest(supabase, community, method = "GET", request = fetch) {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) throw new Error("Sign in again to manage delivery");
  const response = await request(`/api/delivery${method === "GET" ? `?community=${encodeURIComponent(community)}` : ""}`, {
    method, headers: { Authorization: `Bearer ${data.session.access_token}`, ...(method === "POST" ? { "Content-Type": "application/json" } : {}) },
    ...(method === "POST" ? { body: JSON.stringify({ community }) } : {}),
  });
  if (!response.headers.get("content-type")?.includes("application/json")) throw new Error("External delivery requires the Vercel server and provider setup");
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "External delivery could not be loaded");
  return result;
}
