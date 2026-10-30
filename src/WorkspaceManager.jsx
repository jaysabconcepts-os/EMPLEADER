import { readAll } from "./data/readAll.mjs";
import { useEffect, useState } from "react";
import { supabase } from "./supabase";

export default function WorkspaceManager({ user, onSelectWorkspace }) {
  const [workspaces, setWorkspaces] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadWorkspaces() {
      setLoading(true);

      const { data, error } = await readAll(supabase
  .from("workspaces")
  .select("*")
  .order("created_at", { ascending: false }));
      if (!active) return;

      if (error) {
        setError(error.message);
      } else {
        setWorkspaces(data || []);
      }

      setLoading(false);
    }

    loadWorkspaces();

    return () => {
      active = false;
    };
  }, [user.id]);

  async function createWorkspace(event) {
    event.preventDefault();

    if (!name.trim()) return;

    setCreating(true);
    setError("");

    const { data, error } = await supabase
      .from("workspaces")
      .insert({
        name: name.trim(),
        description: description.trim(),
        created_by: user.id,
      })
      .select()
      .single();

    if (error) {
      setError(error.message);
      setCreating(false);
      return;
    }

    setWorkspaces((previous) => [data, ...previous]);
    setName("");
    setDescription("");
    setCreating(false);

    onSelectWorkspace(data);
  }

  if (loading) {
    return <div style={styles.center}>Loading workspaces...</div>;
  }

  return (
    <div style={styles.page}>
      <div style={styles.container}>
        <div style={styles.header}>
          <div style={styles.logo}>E</div>
          <h1 style={styles.title}>Your workspaces</h1>
          <p style={styles.subtitle}>
            Create an organization or continue where you left off.
          </p>
        </div>

        {error && (
          <div role="alert" style={styles.error}>
            {error}
          </div>
        )}

        {workspaces.length > 0 && (
          <div style={styles.section}>
            <h2 style={styles.sectionTitle}>Your organizations</h2>

            {workspaces.map((workspace) => (
              <button
                key={workspace.id}
                type="button"
                style={styles.workspaceCard}
                onClick={() => onSelectWorkspace(workspace)}
              >
                <div style={styles.workspaceIcon}>
                  {workspace.name.charAt(0).toUpperCase()}
                </div>

                <div style={styles.workspaceInfo}>
                  <strong>{workspace.name}</strong>
                  <span>
                    {workspace.description || "Leadership workspace"}
                  </span>
                </div>

                <span style={styles.arrow}>→</span>
              </button>
            ))}
          </div>
        )}

        <div style={styles.section}>
          <h2 style={styles.sectionTitle}>Create a workspace</h2>

          <form onSubmit={createWorkspace} style={styles.form}>
            <label htmlFor="workspace-name">Organization name</label>
            <input
              id="workspace-name"
              style={styles.input}
              placeholder="e.g. Music Quarters"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={100}
              required
            />

            <label htmlFor="workspace-description">Description</label>
            <textarea
              id="workspace-description"
              style={styles.input}
              placeholder="Tell us about your organization"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={500}
              rows={3}
            />

            <button
              type="submit"
              style={styles.primaryButton}
              disabled={creating}
            >
              {creating ? "Creating..." : "Create workspace"}
            </button>
          </form>
        </div>

        <button
          type="button"
          style={styles.signOut}
          onClick={async () => { const { error } = await supabase.auth.signOut(); if (error) setError(error.message); }}
        >
          Sign out
        </button>
      </div>
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    background: "#f5f5f7",
    padding: "64px 20px",
    fontFamily: "-apple-system, BlinkMacSystemFont, sans-serif",
  },
  center: {
    minHeight: "100vh",
    display: "grid",
    placeItems: "center",
  },
  container: {
    maxWidth: 640,
    margin: "0 auto",
  },
  header: {
    textAlign: "center",
    marginBottom: 44,
  },
  logo: {
    width: 58,
    height: 58,
    margin: "0 auto 20px",
    background: "#111827",
    color: "white",
    borderRadius: 18,
    display: "grid",
    placeItems: "center",
    fontSize: 28,
    fontWeight: 700,
  },
  title: {
    fontSize: 34,
    letterSpacing: -1.3,
    marginBottom: 8,
  },
  subtitle: {
    color: "#86868b",
    fontSize: 15,
  },
  section: {
    background: "white",
    border: "1px solid #e5e5ea",
    borderRadius: 22,
    padding: 28,
    marginBottom: 22,
  },
  sectionTitle: {
    fontSize: 19,
    marginBottom: 20,
  },
  workspaceCard: {
    display: "flex",
    alignItems: "center",
    gap: 16,
    width: "100%",
    padding: 16,
    marginBottom: 10,
    background: "#f9f9fb",
    border: "1px solid #e5e5ea",
    borderRadius: 14,
    textAlign: "left",
    cursor: "pointer",
  },
  workspaceIcon: {
    width: 46,
    height: 46,
    borderRadius: 12,
    background: "#e8f1ff",
    color: "#2874d0",
    display: "grid",
    placeItems: "center",
    fontWeight: 700,
    fontSize: 20,
    flexShrink: 0,
  },
  workspaceInfo: {
    display: "flex",
    flexDirection: "column",
    gap: 5,
    flex: 1,
  },
  arrow: {
    fontSize: 22,
    color: "#86868b",
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  input: {
    padding: 14,
    border: "1px solid #d2d2d7",
    borderRadius: 12,
    fontSize: 15,
    fontFamily: "inherit",
  },
  primaryButton: {
    padding: 15,
    marginTop: 12,
    background: "#111827",
    color: "white",
    border: "none",
    borderRadius: 12,
    fontWeight: 600,
    cursor: "pointer",
  },
  error: {
    background: "#fff0f0",
    color: "#b42318",
    padding: 14,
    borderRadius: 12,
    marginBottom: 20,
  },
  signOut: {
    display: "block",
    margin: "20px auto",
    border: "none",
    background: "transparent",
    color: "#86868b",
    cursor: "pointer",
  },
};