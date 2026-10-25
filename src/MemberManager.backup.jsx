import { useMemo, useState } from "react";

const STORAGE_KEY = "empleader_members";

function readMembers() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function today() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function emptyForm() {
  return { fullName: "", email: "", phone: "", dateOfBirth: "", dateJoined: today(), group: "", assignedRole: "" };
}

function formatDate(value) {
  if (!value) return "Not provided";
  const [year, month, day] = value.split("-");
  return year && month && day ? `${day}/${month}/${year}` : value;
}

function initials(name) {
  return String(name || "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || "")
    .join("")
    .toUpperCase();
}

export default function MemberManager({ community, onMembersChanged }) {
  const [members, setMembers] = useState(readMembers);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState("");

  const communityMembers = useMemo(
    () => members.filter((member) => String(member.communityId) === String(community.id)),
    [members, community.id]
  );

  const visibleMembers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return communityMembers
      .filter((member) =>
        [member.fullName, member.group, member.assignedRole, member.email, member.phone]
          .some((value) => String(value || "").toLowerCase().includes(query))
      )
      .sort((a, b) => String(a.fullName).localeCompare(String(b.fullName)));
  }, [communityMembers, search]);

  const selectedMember = communityMembers.find((member) => member.id === selectedId);

  function persist(updated) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      setMembers(updated);
      onMembersChanged?.(updated);
      return true;
    } catch {
      setError("Could not save changes. Please check browser storage.");
      return false;
    }
  }

  function startAdd() {
    setEditingId(null);
    setForm(emptyForm());
    setError("");
    setShowForm(true);
  }

  function startEdit(member) {
    setEditingId(member.id);
    setForm({
      fullName: member.fullName || "",
      email: member.email || "",
      phone: member.phone || "",
      dateOfBirth: member.dateOfBirth || "",
      dateJoined: member.dateJoined || today(),
      group: member.group || "",
      assignedRole: member.assignedRole || "",
    });
    setError("");
    setShowForm(true);
  }

  function save(event) {
    event.preventDefault();
    if (!form.fullName.trim()) {
      setError("Enter a full name.");
      return;
    }
    if (form.dateOfBirth && form.dateOfBirth > today()) {
      setError("Date of birth cannot be in the future.");
      return;
    }
    const values = Object.fromEntries(
      Object.entries(form).map(([key, value]) => [key, value.trim()])
    );
    const updated = editingId
      ? members.map((member) => member.id === editingId ? { ...member, ...values } : member)
      : [...members, {
          id: `member-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
          communityId: community.id,
          ...values,
        }];
    if (persist(updated)) {
      setShowForm(false);
      if (!editingId) setSelectedId(updated[updated.length - 1].id);
    }
  }

  function remove(member) {
    if (!window.confirm(`Remove ${member.fullName} from ${community.name}?`)) return;
    if (persist(members.filter((item) => item.id !== member.id))) {
      if (selectedId === member.id) setSelectedId(null);
    }
  }

  const fields = [
    ["Full name", "fullName", "text", true],
    ["Email address", "email", "email", false],
    ["Phone number", "phone", "tel", false],
    ["Group (optional)", "group", "text", false],
    ["Assigned role (optional)", "assignedRole", "text", false],
    ["Date of birth", "dateOfBirth", "date", false],
    ["Date joined", "dateJoined", "date", true],
  ];

  return (
    <div className="em-directory">
      <style>{`
        .em-directory { width:100%; min-width:0; color:#1d1d1f; }
        .em-directory * { box-sizing:border-box; }
        .em-directory-head { display:flex; align-items:center; justify-content:space-between; gap:16px; flex-wrap:wrap; margin-bottom:20px; }
        .em-directory-head h2 { margin:0 0 5px; font-size:21px; }
        .em-directory-sub { font-size:13px; color:#86868b; }
        .em-directory-primary { border:0; border-radius:11px; background:#007aff; color:white; padding:12px 17px; font:inherit; font-size:13px; font-weight:600; cursor:pointer; }
        .em-directory-search { display:block; width:100%; padding:13px 15px; border:1px solid #e5e5ea; border-radius:12px; background:#f9f9fb; font:inherit; font-size:14px; margin-bottom:16px; outline:none; }
        .em-directory-search:focus { border-color:#007aff; }
        .em-directory-columns { display:grid; grid-template-columns:minmax(0, 1.5fr) minmax(0, 1fr) minmax(0, 1fr) 22px; gap:14px; padding:0 15px 10px; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:1px; color:#86868b; }
        .em-directory-list { border:1px solid #e5e5ea; border-radius:15px; overflow:hidden; }
        .em-directory-row { width:100%; display:grid; grid-template-columns:minmax(0, 1.5fr) minmax(0, 1fr) minmax(0, 1fr) 22px; align-items:center; gap:14px; padding:15px; background:white; border:0; border-bottom:1px solid #f0f0f2; text-align:left; cursor:pointer; font:inherit; }
        .em-directory-row:last-child { border-bottom:0; }
        .em-directory-row:hover, .em-directory-row:focus-visible { background:#f7faff; outline:none; }
        .em-directory-person { display:flex; align-items:center; gap:12px; min-width:0; }
        .em-directory-avatar { width:39px; height:39px; flex:none; border-radius:12px; display:grid; place-items:center; background:#e8f1ff; color:#007aff; font-weight:700; font-size:13px; }
        .em-directory-name { font-weight:600; font-size:14px; overflow-wrap:anywhere; }
        .em-directory-group { color:#6e6e73; font-size:13px; overflow-wrap:anywhere; }
        .em-directory-arrow { color:#8e8e93; font-size:22px; text-align:right; }
        .em-directory-empty { padding:38px 15px; text-align:center; font-size:14px; color:#86868b; }
        .em-directory-overlay { position:fixed; inset:0; z-index:10000; padding:18px; background:rgba(15,23,42,.4); backdrop-filter:blur(9px); display:flex; align-items:center; justify-content:center; }
        .em-directory-dialog { background:white; border-radius:23px; width:100%; max-width:510px; max-height:90dvh; overflow-y:auto; padding:27px; box-shadow:0 24px 80px rgba(0,0,0,.16); }
        .em-directory-dialog-head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; margin-bottom:22px; }
        .em-directory-dialog-head h2 { margin:0 0 6px; font-size:23px; }
        .em-directory-close { border:0; border-radius:50%; width:32px; height:32px; background:#f2f2f7; cursor:pointer; font-size:19px; flex:none; }
        .em-directory-profile { display:flex; align-items:center; gap:13px; margin-bottom:22px; }
        .em-directory-profile .em-directory-avatar { width:54px; height:54px; font-size:17px; }
        .em-directory-profile strong { font-size:17px; }
        .em-directory-profile small { display:block; color:#86868b; margin-top:5px; }
        .em-directory-details { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
        .em-directory-detail { padding:14px; border:1px solid #eeeef1; border-radius:12px; min-width:0; }
        .em-directory-detail span { display:block; color:#86868b; font-size:12px; margin-bottom:7px; }
        .em-directory-detail strong { display:block; font-size:13px; font-weight:600; overflow-wrap:anywhere; }
        .em-directory-actions { display:flex; justify-content:flex-end; gap:10px; margin-top:24px; }
        .em-directory-secondary, .em-directory-danger { border:0; padding:11px 16px; border-radius:10px; font:inherit; font-size:13px; cursor:pointer; }
        .em-directory-secondary { background:#f2f2f7; color:#1d1d1f; }
        .em-directory-danger { background:#fff0ef; color:#d92d20; }
        .em-directory-form { display:grid; grid-template-columns:1fr 1fr; gap:14px; }
        .em-directory-field { display:flex; flex-direction:column; gap:7px; min-width:0; }
        .em-directory-field label { font-size:12px; font-weight:600; }
        .em-directory-field input { width:100%; border:1px solid #e5e5ea; border-radius:11px; padding:12px; background:#f9f9fb; font:inherit; font-size:14px; }
        .em-directory-error { grid-column:1/-1; color:#d92d20; font-size:13px; }
        .em-directory-form-actions { grid-column:1/-1; display:flex; justify-content:flex-end; gap:10px; margin-top:10px; }
        @media(max-width:600px) { .em-directory-columns, .em-directory-row { grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) minmax(0,1fr) 14px; gap:7px; } .em-directory-row { padding:12px 9px; } .em-directory-columns { padding:0 9px 10px; } .em-directory-avatar { width:34px; height:34px; } .em-directory-person { gap:8px; } .em-directory-name,.em-directory-group { font-size:12px; } .em-directory-dialog { padding:20px; } .em-directory-details,.em-directory-form { grid-template-columns:1fr; } }
      `}</style>

      <div className="em-directory-head">
        <div><h2>Members</h2><div className="em-directory-sub">{communityMembers.length} {communityMembers.length === 1 ? "member" : "members"} in {community.name}</div></div>
        <button type="button" className="em-directory-primary" onClick={startAdd}>+ Add member</button>
      </div>
      <input className="em-directory-search" type="search" aria-label="Search members" placeholder="Search by name, group, role, email or phone..." value={search} onChange={(event) => setSearch(event.target.value)} />
      <div className="em-directory-columns"><span>Name</span><span>Group</span><span>Assigned role</span><span /></div>
      <div className="em-directory-list">
        {visibleMembers.length ? visibleMembers.map((member) => (
          <button className="em-directory-row" type="button" key={member.id} onClick={() => setSelectedId(member.id)}>
            <span className="em-directory-person"><span className="em-directory-avatar">{initials(member.fullName)}</span><span className="em-directory-name">{member.fullName}</span></span>
            <span className="em-directory-group">{member.group || "No group"}</span>
            <span className="em-directory-group">{member.assignedRole || "No role"}</span>
            <span className="em-directory-arrow" aria-hidden="true">›</span>
          </button>
        )) : <div className="em-directory-empty">{search ? "No members match your search." : "No members yet. Add your first member."}</div>}
      </div>

      {selectedMember && !showForm && (
        <div className="em-directory-overlay" onClick={() => setSelectedId(null)}>
          <div className="em-directory-dialog" role="dialog" aria-modal="true" aria-label="Member profile" onClick={(event) => event.stopPropagation()}>
            <div className="em-directory-dialog-head"><h2>Member profile</h2><button className="em-directory-close" type="button" aria-label="Close profile" onClick={() => setSelectedId(null)}>×</button></div>
            <div className="em-directory-profile"><span className="em-directory-avatar">{initials(selectedMember.fullName)}</span><div><strong>{selectedMember.fullName}</strong><small>{selectedMember.group || "No group assigned"} · {selectedMember.assignedRole || "No role assigned"}</small></div></div>
            <div className="em-directory-details">
              {[["Full name", selectedMember.fullName], ["Community", community.name], ["Group", selectedMember.group || "No group"], ["Assigned role", selectedMember.assignedRole || "No role"], ["Email address", selectedMember.email || "Not provided"], ["Phone number", selectedMember.phone || "Not provided"], ["Date of birth", formatDate(selectedMember.dateOfBirth)], ["Date joined", formatDate(selectedMember.dateJoined)]].map(([label, value]) => (
                <div className="em-directory-detail" key={label}><span>{label}</span><strong>{value}</strong></div>
              ))}
            </div>
            <div className="em-directory-actions"><button className="em-directory-danger" type="button" onClick={() => remove(selectedMember)}>Remove</button><button className="em-directory-primary" type="button" onClick={() => startEdit(selectedMember)}>Edit member</button></div>
          </div>
        </div>
      )}

      {showForm && (
        <div className="em-directory-overlay" onClick={() => setShowForm(false)}>
          <div className="em-directory-dialog" role="dialog" aria-modal="true" aria-label={editingId ? "Edit member" : "Add member"} onClick={(event) => event.stopPropagation()}>
            <div className="em-directory-dialog-head"><div><h2>{editingId ? "Edit member" : "Add member"}</h2><div className="em-directory-sub">{community.name}</div></div><button className="em-directory-close" type="button" aria-label="Close form" onClick={() => setShowForm(false)}>×</button></div>
            <form className="em-directory-form" onSubmit={save}>
              {error && <div className="em-directory-error" role="alert">{error}</div>}
              {fields.map(([label, key, type, required]) => (
                <div className="em-directory-field" key={key}>
                  <label htmlFor={`em-${key}`}>{label}{required ? " *" : ""}</label>
                  <input id={`em-${key}`} type={type} name={key} value={form[key]} required={required} max={key === "dateOfBirth" ? today() : undefined} onChange={(event) => setForm((previous) => ({ ...previous, [key]: event.target.value }))} />
                </div>
              ))}
              <div className="em-directory-form-actions"><button className="em-directory-secondary" type="button" onClick={() => setShowForm(false)}>Cancel</button><button className="em-directory-primary" type="submit">{editingId ? "Save changes" : "Add member"}</button></div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
