import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

// Schema metadata only, no production records or credentials. Runs in memory.
const audit = JSON.parse(
  fs.readFileSync(
    new URL("./fixtures/platform-baseline.json", import.meta.url),
  ),
);
const migration = fs.readFileSync(
  new URL("../supabase/review/020_community_platform.sql", import.meta.url),
  "utf8",
);
const ident = (value) => '"' + value.replaceAll('"', '""') + '"';
async function baseline(db) {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth;create schema extensions;create schema em_private;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}');
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth,em_private to authenticated; grant execute on function auth.uid() to authenticated;
 create extension pgcrypto with schema extensions;`);
  for (const t of audit.tables) {
    const cols = audit.columns
      .filter((c) => c.table_name === t.name)
      .sort((a, b) => a.ordinal_position - b.ordinal_position)
      .map(
        (c) =>
          `${ident(c.column_name)} ${c.udt_name.startsWith("_") ? c.udt_name.slice(1) + "[]" : c.udt_name}${c.column_default ? " default " + c.column_default : ""}${c.is_nullable === "NO" ? " not null" : ""}`,
      );
    await db.exec(`create table public.${ident(t.name)}(${cols.join(",")})`);
  }
  for (const c of [...audit.constraints].sort(
    (a, b) => (a.type === "f") - (b.type === "f"),
  ))
    await db.exec(
      `alter table public.${ident(c.table)} add constraint ${ident(c.name)} ${c.definition}`,
    );
  const rank = (f) =>
    ({
      "public.em_is_workspace_owner": 0,
      "public.em_is_workspace_admin": 1,
      "em_private.admin": 2,
      "em_private.manager": 3,
      "em_private.allowed": 4,
    })[f.schema + "." + f.name] ?? (f.schema === "em_private" ? 5 : 6);
  for (const f of [...audit.functions].sort((a, b) => rank(a) - rank(b)))
    await db.exec(f.definition);
  for (const f of audit.functions) {
    const signature = `${ident(f.schema)}.${ident(f.name)}(${f.args})`;
    await db.exec(
      `revoke all on function ${signature} from public,anon,authenticated,service_role`,
    );
    for (const acl of f.acl || ["=X/postgres"]) {
      const [role, permissions] = acl.split("=");
      if (permissions.includes("X") && role !== "postgres")
        await db.exec(
          `grant execute on function ${signature} to ${role ? ident(role) : "public"}`,
        );
    }
  }
  await db.exec(
    "revoke create on schema public from public; grant usage on schema public to anon,authenticated,service_role",
  );
  for (const t of audit.triggers) await db.exec(t.definition);
  const privileges = {
    a: "INSERT",
    r: "SELECT",
    w: "UPDATE",
    d: "DELETE",
    D: "TRUNCATE",
    x: "REFERENCES",
    t: "TRIGGER",
  };
  for (const t of audit.tables) {
    await db.exec(
      `alter table public.${ident(t.name)} enable row level security`,
    );
    for (const acl of t.acl || []) {
      const [role, permissions] = acl.split("=");
      if (role === "postgres") continue;
      const grants = [...permissions.split("/")[0]]
        .filter((letter) => privileges[letter])
        .map((letter) => privileges[letter]);
      if (grants.length)
        await db.exec(
          `grant ${grants.join(",")} on public.${ident(t.name)} to ${role ? ident(role) : "public"}`,
        );
    }
  }
  for (const p of audit.policies)
    await db.exec(
      `create policy ${ident(p.policyname)} on public.${ident(p.tablename)} as ${p.permissive} for ${p.cmd} to ${p.roles.join(",")}${p.qual ? " using (" + p.qual + ")" : ""}${p.with_check ? " with check (" + p.with_check + ")" : ""}`,
    );
  for (const idx of audit.indexes)
    if (!audit.constraints.some((c) => c.name === idx.indexname))
      await db.exec(idx.indexdef);
}

test("community upgrade: migrations, scoped authority, invitations, inboxes, events and polls", async (t) => {
  const db = new PGlite({ extensions: { pgcrypto } });
  const scalar = async (sql, args = []) =>
    Object.values((await db.query(sql, args)).rows[0])[0];
  const rpc = (name, args = []) =>
    scalar(
      `select public.${name}(${args.map((_, i) => "$" + (i + 1)).join(",")})`,
      args,
    );
  const login = async (id) => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
    await db.exec("set role authenticated");
  };
  const [owner, admin, member, outsider] = Array.from({ length: 4 }, () =>
    randomUUID(),
  );
  try {
    await baseline(db);
    for (const [id, email] of [
      [owner, "owner@example.test"],
      [admin, "admin@example.test"],
      [member, "member@example.test"],
      [outsider, "outsider@example.test"],
    ])
      await db.query(
        "insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",
        [id, email],
      );
    const legacyW = randomUUID(),
      legacyC = randomUUID(),
      legacyM = randomUUID(),
      legacyG = randomUUID();
    await db.query(
      "insert into public.workspaces(id,name,created_by) values($1,$2,$3)",
      [legacyW, "Legacy account", owner],
    );
    await db.query(
      "insert into public.workspace_members(workspace_id,user_id,role) values($1,$2,$3)",
      [legacyW, admin, "admin"],
    );
    await db.query(
      "insert into public.communities(id,workspace_id,owner_id,name) values($1,$2,$3,$4)",
      [legacyC, legacyW, owner, "Legacy community"],
    );
    await db.query(
      "insert into public.members(id,workspace_id,community_id,full_name) values($1,$2,$3,$4)",
      [legacyM, legacyW, legacyC, "Legacy record"],
    );
    await db.query(
      "insert into public.groups(id,workspace_id,community_id,name) values($1,$2,$3,$4)",
      [legacyG, legacyW, legacyC, "Legacy group"],
    );
    await db.query(
      "insert into public.leadership_roles(workspace_id,name,scope) values($1,'Group Leader','group')",
      [legacyW],
    );
    await db.query(
      "insert into public.group_members(workspace_id,group_id,member_id) values($1,$2,$3)",
      [legacyW, legacyG, legacyM],
    );
    const legacyDraft = randomUUID();
    await db.query(
      "insert into public.em_messages(id,workspace_id,created_by,subject,body,channels,recipient_type,recipient_ids,status) values($1,$2,$3,'Legacy draft','Keep this draft',array['in_app'],'individual',array[$4::uuid],'draft')",
      [legacyDraft, legacyW, owner, legacyM],
    );
    await db.exec(migration);
    await t.test(
      "existing community, member and group relationships survive backfill",
      async () => {
        assert.equal(
          await scalar(
            "select count(*) from public.group_members where group_id=$1 and member_id=$2",
            [legacyG, legacyM],
          ),
          1,
        );
        assert.equal(
          await scalar(
            "select member_portal_enabled from public.communities where id=$1",
            [legacyC],
          ),
          false,
        );
        assert.equal(
          await scalar(
            "select role from public.em_community_memberships where community_id=$1 and user_id=$2",
            [legacyC, admin],
          ),
          "administrator",
        );
      },
    );
    await t.test(
      "legacy individual drafts are safely mapped to their original community",
      async () => {
        assert.equal(
          await scalar(
            "select community_id from public.em_messages where id=$1",
            [legacyDraft],
          ),
          legacyC,
        );
        assert.equal(
          await scalar("select body from public.em_messages where id=$1", [
            legacyDraft,
          ]),
          "Keep this draft",
        );
      },
    );
    await db.exec("reset role; set role anon");
    await t.test(
      "anonymous clients cannot execute platform RPCs or read activity tables",
      async () => {
        await assert.rejects(rpc("em_account_context"), /permission denied/);
        await assert.rejects(
          db.query("select * from public.em_events"),
          /permission denied/,
        );
      },
    );
    await login(admin);
    await t.test(
      "migrated administrators retain authority only while authorized for every legacy community",
      async () => {
        assert.equal(await rpc("em_is_workspace_admin", [legacyW]), true);
      },
    );
    await login(owner);
    await rpc("em_save_profile", ["Community Owner"]);
    assert.equal(
      (await rpc("em_account_context")).profile.name,
      "Community Owner",
    );
    const c = await rpc("em_create_community", [
      "Community A",
      "Preserved community",
      true,
    ]);
    const second = await rpc("em_create_community", [
      "Community B",
      "Separate scope",
      true,
    ]);
    const context = await rpc("em_account_context");
    const w = context.communities.find((x) => x.id === c).workspace_id;
    const m = randomUUID();
    const otherMember = randomUUID();
    const group = randomUUID();
    await db.query(
      "insert into public.members(id,workspace_id,community_id,full_name,email) values($1,$2,$3,$4,$5)",
      [m, w, c, "Member", "member@example.test"],
    );
    await db.query(
      "insert into public.members(id,workspace_id,community_id,full_name,email) values($1,$2,$3,$4,$5)",
      [otherMember, w, second, "Other", "other@example.test"],
    );
    await db.query(
      "insert into public.groups(id,workspace_id,community_id,name) values($1,$2,$3,$4)",
      [group, w, c, "Group A"],
    );
    await db.query(
      "insert into public.group_members(workspace_id,group_id,member_id) values($1,$2,$3)",
      [w, group, m],
    );
    await t.test(
      "RLS remains enabled and group/member scope is enforced",
      async () => {
        assert.equal(
          await scalar(
            "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity",
          ),
          0,
        );
        await assert.rejects(
          db.query(
            "insert into public.group_members(workspace_id,group_id,member_id) values($1,$2,$3)",
            [w, group, otherMember],
          ),
          /same community/,
        );
      },
    );
    await t.test(
      "member and group history cannot be reassigned across communities",
      async () => {
        await assert.rejects(
          db.query("update public.members set community_id=$1 where id=$2", [
            second,
            m,
          ]),
          /cannot be reassigned/,
        );
        await assert.rejects(
          db.query("update public.groups set community_id=$1 where id=$2", [
            second,
            group,
          ]),
          /cannot be reassigned/,
        );
      },
    );
    const token = await rpc("em_admin_invite", [c, "admin@example.test"]);
    await login(outsider);
    await t.test(
      "administrator invitation is bound to verified email",
      async () => {
        await assert.rejects(
          rpc("em_accept_admin_invitation", [token]),
          /verified email/,
        );
      },
    );
    await login(admin);
    await rpc("em_accept_admin_invitation", [token]);
    await assert.rejects(
      rpc("em_accept_admin_invitation", [token]),
      /expired|verified email/,
    );
    await t.test(
      "new administrator can manage only the invited community",
      async () => {
        await rpc("em_update_community", [c, "Updated A", "Admin edit", true]);
        await assert.rejects(
          rpc("em_update_community", [second, "Attack", "", true]),
          /Not authorized/,
        );
        await assert.rejects(
          rpc("em_admin_invite", [c, "outsider@example.test"]),
          /Owner/,
        );
        assert.equal(
          await scalar(
            "select count(*) from public.members where community_id=$1",
            [second],
          ),
          0,
        );
      },
    );
    await t.test(
      "import is atomic and preserves duplicate-email records",
      async () => {
        const result = await rpc("em_import_members", [
          c,
          [
            { full_name: "Duplicate", email: "member@example.test" },
            { full_name: "Imported", email: "imported@example.test" },
          ],
        ]);
        assert.deepEqual(result, { inserted: 1, skipped: 1 });
        const before = await scalar(
          "select count(*) from public.members where community_id=$1",
          [c],
        );
        await assert.rejects(
          rpc("em_import_members", [
            c,
            [{ full_name: "Will roll back" }, { full_name: "" }],
          ]),
          /needs a name/,
        );
        assert.equal(
          await scalar(
            "select count(*) from public.members where community_id=$1",
            [c],
          ),
          before,
        );
      },
    );
    await login(owner);
    await rpc("em_set_community_settings", [
      w,
      c,
      {
        mode: "invitation",
        view_info: true,
        view_announcements: true,
        view_activities: true,
        can_reply: true,
      },
    ]);
    await login(admin);
    const invite = await rpc("em_change_member_access", [
      m,
      "invite",
      {
        view_info: true,
        view_announcements: true,
        view_activities: true,
        can_reply: true,
      },
    ]);
    await login(member);
    await rpc("em_accept_invitation", [invite.token]);
    await login(admin);
    const future = new Date(Date.now() + 86400000).toISOString();
    const e = await rpc("em_save_event", [
      c,
      null,
      {
        title: "Meeting",
        description: "Together",
        starts_at: future,
        ends_at: "",
        location: "Hall",
        location_type: "physical",
        audience: "groups",
        audience_ids: [group],
        status: "published",
      },
    ]);
    const p = await rpc("em_save_poll", [
      c,
      null,
      {
        question: "Preferred day?",
        options: ["Monday", "Tuesday"],
        audience: "groups",
        audience_ids: [group],
        status: "published",
        anonymous: true,
        closes_at: future,
      },
    ]);
    await t.test(
      "scheduled messages remain explicitly inactive until a worker exists",
      async () => {
        const result = await rpc("em_community_message", [
          c,
          "Later",
          "Stored only",
          "community",
          [],
          "schedule",
          null,
          future,
        ]);
        assert.match(result.notice, /will not send automatically/);
        const overview = await rpc("em_community_inbox", [c]);
        assert.equal(
          overview.messages.find((message) => message.id === result.id).status,
          "scheduled",
        );
        assert.equal(overview.conversations.length, 0);
      },
    );
    await t.test(
      "group messages publish only to eligible selected inboxes",
      async () => {
        const sent = await rpc("em_community_message", [
          c,
          "Group update",
          "Hello group",
          "groups",
          [group],
          "send",
        ]);
        assert.match(sent.notice, /1 of 1/);
        await assert.rejects(
          rpc("em_community_message", [
            c,
            "Invalid",
            "Wrong scope",
            "members",
            [otherMember],
            "send",
          ]),
          /Invalid message/,
        );
        await rpc("em_announce_activity", ["event", e]);
        await rpc("em_announce_activity", ["poll", p]);
      },
    );
    await login(member);
    await t.test("members read their inbox and reply", async () => {
      const inbox = await rpc("em_community_inbox", [c]);
      assert.equal(inbox.conversations.length, 1);
      await rpc("em_reply", [inbox.conversations[0].id, "Thank you"]);
      assert.equal(inbox.messages.length, 0);
    });
    const activities = await rpc("em_activities", [c]);
    const option = activities.polls[0].options[0].id;
    await t.test(
      "RSVP updates one response and poll votes cannot duplicate",
      async () => {
        await rpc("em_rsvp", [e, "going"]);
        await rpc("em_rsvp", [e, "maybe"]);
        await assert.rejects(rpc("em_vote", [p, randomUUID()]), /foreign key/);
        await rpc("em_vote", [p, option]);
        await assert.rejects(rpc("em_vote", [p, option]), /already voted/);
        const result = await rpc("em_activities", [c]);
        assert.equal(result.events[0].rsvps.maybe, 1);
        assert.equal(result.events[0].rsvps.going, 0);
        assert.equal(result.polls[0].options[0].votes, 1);
        assert.equal("voters" in result.polls[0], false);
        assert.equal(JSON.stringify(result).includes(member), false);
        await assert.rejects(
          db.query("select * from public.em_poll_votes"),
          /permission denied/,
        );
      },
    );
    await login(outsider);
    await t.test(
      "unrelated accounts cannot read activities, vote or RSVP",
      async () => {
        assert.equal(
          await scalar(
            "select count(*) from public.em_events where community_id=$1",
            [c],
          ),
          0,
        );
        assert.equal(
          await scalar(
            "select count(*) from public.em_poll_options where poll_id=$1",
            [p],
          ),
          0,
        );
        await assert.rejects(rpc("em_activities", [c]), /Not authorized/);
        await assert.rejects(rpc("em_rsvp", [e, "going"]), /unavailable/);
        await assert.rejects(rpc("em_vote", [p, option]), /unavailable/);
      },
    );
    await login(owner);
    await rpc("em_update_community", [c, "Community A", "", false]);
    await login(member);
    await t.test(
      "disabled portals deny activities, inboxes and participation without deleting members",
      async () => {
        await assert.rejects(rpc("em_activities", [c]), /Not authorized/);
        await assert.rejects(rpc("em_community_inbox", [c]), /Not authorized/);
        await assert.rejects(rpc("em_rsvp", [e, "going"]), /unavailable/);
      },
    );
    await login(owner);
    await t.test(
      "closing polls and cancelling events preserve responses and stop participation",
      async () => {
        await rpc("em_save_poll", [
          c,
          p,
          { ...activities.polls[0], status: "closed" },
        ]);
        await rpc("em_save_event", [
          c,
          e,
          { ...activities.events[0], status: "cancelled" },
        ]);
        await rpc("em_update_community", [c, "Community A", "", true]);
        await login(member);
        await assert.rejects(rpc("em_vote", [p, option]), /unavailable/);
        await assert.rejects(rpc("em_rsvp", [e, "going"]), /unavailable/);
        await login(owner);
        assert.equal(
          (await rpc("em_activities", [c])).events.find((item) => item.id === e)
            .rsvps.maybe,
          1,
        );
      },
    );
    await t.test(
      "archiving preserves membership and message history while removing portal access",
      async () => {
        await rpc("em_archive_member", [m]);
        await rpc("em_archive_group", [group]);
        assert.equal(
          await scalar(
            "select count(*) from public.group_members where group_id=$1 and member_id=$2",
            [group, m],
          ),
          1,
        );
        assert.ok(
          await scalar("select archived_at from public.members where id=$1", [
            m,
          ]),
        );
        await login(member);
        assert.equal((await rpc("em_account_context")).communities.length, 0);
        await assert.rejects(rpc("em_community_inbox", [c]), /Not authorized/);
        await login(owner);
      },
    );
    await login(owner);
    await rpc("em_revoke_administrator", [c, admin, null]);
    await login(admin);
    await t.test(
      "administrator revocation removes scoped authority",
      async () => {
        await assert.rejects(
          rpc("em_update_community", [c, "Attack", "", true]),
          /Not authorized/,
        );
        assert.equal(
          await scalar(
            "select count(*) from public.members where community_id=$1",
            [c],
          ),
          0,
        );
        assert.equal(await rpc("em_is_workspace_admin", [w]), false);
      },
    );
    await db.exec("reset role");
    await db.exec(fs.readFileSync(new URL("../supabase/review/030_community_registration.sql", import.meta.url), "utf8"));
    await login(owner);
    const registrationCommunity = await rpc("em_create_community", ["Registration community", "", true]);
    let registrationToken, registrationMember;
    await t.test("registration links expose only the community name and deny raw table access", async () => {
      registrationToken = (await rpc("em_registration_link", [registrationCommunity, "rotate"])).token;
      assert.match(registrationToken, /^[a-f0-9]{64}$/);
      await db.exec("set role anon");
      assert.deepEqual(await rpc("em_registration_preview", [registrationToken]), { name: "Registration community" });
      await assert.rejects(rpc("em_register_member", [registrationToken, "Anonymous"]), /permission denied/);
      await assert.rejects(db.query("select * from public.em_registration_links"), /permission denied/);
      await login(outsider);
      await assert.rejects(rpc("em_registration_link", [registrationCommunity, "rotate"]), /Not authorized/);
    });
    await t.test("verified registration is idempotent and grants no content permissions", async () => {
      await login(outsider);
      await rpc("em_register_member", [registrationToken, "Registered member"]);
      await rpc("em_register_member", [registrationToken, "Changed name"]);
      await db.exec("reset role");
      const rows = (await db.query("select m.id,m.full_name,a.* from public.members m join public.em_member_access a on a.member_id=m.id where m.community_id=$1", [registrationCommunity])).rows;
      assert.equal(rows.length, 1);
      registrationMember = rows[0].id;
      assert.equal(rows[0].full_name, "Registered member");
      for (const key of ["view_info", "view_announcements", "view_activities", "can_reply"]) assert.equal(rows[0][key], false);
      await login(outsider);
      assert.equal((await rpc("em_account_context")).communities.some((c) => c.id === registrationCommunity), false);
      await login(owner);
      await rpc("em_change_member_access", [registrationMember, "permissions", { view_info: true }]);
      await login(outsider);
      await rpc("em_register_member", [registrationToken, "Repeat"]);
      assert.equal((await rpc("em_account_context")).communities.some((c) => c.id === registrationCommunity), true);
    });
    await t.test("registration rejects unverified identities, revoked access and disabled or rotated links", async () => {
      await login(owner);
      await rpc("em_change_member_access", [registrationMember, "revoke", {}]);
      await login(outsider);
      await assert.rejects(rpc("em_register_member", [registrationToken, "Repeat"]), /restore your access/);
      await db.exec("reset role");
      const unverified = randomUUID();
      await db.query("insert into auth.users(id,email) values($1,'unverified@example.test')", [unverified]);
      await login(unverified);
      await assert.rejects(rpc("em_register_member", [registrationToken, "Unverified"]), /Verify your email/);
      await login(owner);
      const replacement = (await rpc("em_registration_link", [registrationCommunity, "rotate"])).token;
      assert.equal(await rpc("em_registration_preview", [registrationToken]), null);
      await rpc("em_registration_link", [registrationCommunity, "disable"]);
      assert.equal(await rpc("em_registration_preview", [replacement]), null);
      await assert.rejects(rpc("em_register_member", [replacement, "Owner"]), /unavailable/);
    });
    await t.test("registration reuses an existing email record without inheriting default access", async () => {
      await login(owner);
      registrationToken = (await rpc("em_registration_link", [registrationCommunity, "rotate"])).token;
      const verified = randomUUID();
      await db.exec("reset role");
      await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,'existing@example.test',now())", [verified]);
      const existing = (await db.query("insert into public.members(workspace_id,community_id,full_name,email) select workspace_id,id,'Existing record','existing@example.test' from public.communities where id=$1 returning id", [registrationCommunity])).rows[0].id;
      await login(verified);
      await rpc("em_register_member", [registrationToken, "New name"]);
      await db.exec("reset role");
      assert.equal(await scalar("select count(*) from public.members where community_id=$1 and email='existing@example.test'", [registrationCommunity]), 1);
      assert.equal(await scalar("select view_info from public.em_member_access where member_id=$1", [existing]), false);
      await db.query("update public.members set archived_at=now() where id=$1", [existing]);
      await login(verified);
      await assert.rejects(rpc("em_register_member", [registrationToken, "Archived"]), /restore your membership/);
    });
    await t.test("ambiguous email matches do not attach an account or insert another member", async () => {
      await db.exec("reset role");
      const duplicate = randomUUID();
      await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,'duplicate@example.test',now())", [duplicate]);
      await db.query("insert into public.members(workspace_id,community_id,full_name,email) select workspace_id,id,n,'duplicate@example.test' from public.communities cross join unnest(array['One','Two']) n where id=$1", [registrationCommunity]);
      await login(duplicate);
      await assert.rejects(rpc("em_register_member", [registrationToken, "Duplicate"]), /More than one/);
    });
    await db.exec("reset role");
    await db.exec(fs.readFileSync(new URL("../supabase/review/040_external_delivery.sql", import.meta.url), "utf8"));
    const deliveryMember = (await db.query("insert into public.members(workspace_id,community_id,full_name,email,phone) select workspace_id,id,'Delivery member','delivery@example.test','+233200000001' from public.communities where id=$1 returning id", [registrationCommunity])).rows[0].id;
    let externalMessage;
    await t.test("email uses saved addresses while WhatsApp requires explicit consent and scope checks", async () => {
      await login(outsider);
      await assert.rejects(rpc("em_external_consent", [deliveryMember, "email", true, "Written permission"]), /Not authorized/);
      await login(owner);
      // Email updates use the saved member address without a separate opt-in action.
      const result = await rpc("em_send_community_channels", [registrationCommunity, "Update", "Community update", "members", [deliveryMember], ["in_app", "email", "whatsapp"], "send", null, null]);
      externalMessage = result.id;
      assert.equal(result.queued, 1);
      const history = await rpc("em_external_history", [registrationCommunity]);
      assert.equal(history.pending, 1);
      assert.ok(history.jobs.some((j) => j.channel === "whatsapp" && j.status === "skipped"));
      await assert.rejects(rpc("em_claim_external_jobs", [registrationCommunity, ["email"]]), /permission denied/);
    });
    await t.test("service worker claims each consented job once and records acceptance separately from delivery", async () => {
      await db.exec("reset role;set role service_role");
      const jobs = await rpc("em_claim_external_jobs", [registrationCommunity, ["email"]]);
      assert.equal(jobs.length, 1);
      assert.equal(jobs[0].destination, "delivery@example.test");
      assert.deepEqual(await rpc("em_claim_external_jobs", [registrationCommunity, ["email"]]), []);
      await rpc("em_finish_external_job", [jobs[0].id, "accepted", "synthetic-provider-id", null]);
      await login(owner);
      assert.ok((await rpc("em_external_history", [registrationCommunity])).jobs.some((j) => j.status === "accepted"));
      await db.exec("reset role");
      assert.equal(await scalar("select count(*) from public.em_external_jobs where message_id=$1", [externalMessage]), 2);
    });
    await t.test("consent withdrawal after queuing prevents provider dispatch", async () => {
      await login(owner);
      await rpc("em_send_community_channels", [registrationCommunity, "Update", "Queued before opt-out", "members", [deliveryMember], ["in_app", "email"], "send", null, null]);
      await rpc("em_external_consent", [deliveryMember, "email", false, "Member withdrew permission today"]);
      await db.exec("reset role;set role service_role");
      assert.deepEqual(await rpc("em_claim_external_jobs", [registrationCommunity, ["email"]]), []);
      await db.exec("reset role;set role anon");
      await assert.rejects(db.query("select * from public.em_external_jobs"), /permission denied/);
      await assert.rejects(rpc("em_external_history", [registrationCommunity]), /permission denied/);
    });
    await db.exec("reset role");
    await db.exec(fs.readFileSync(new URL("../supabase/review/050_member_message_defaults.sql", import.meta.url), "utf8"));
    await t.test("new registrations receive inbox messages by default but cannot reply", async () => {
      const reader = randomUUID();
      await db.exec("reset role");
      await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,'reader@example.test',now())", [reader]);
      await login(owner);
      const token = (await rpc("em_registration_link", [registrationCommunity, "rotate"])).token;
      await login(reader);
      await rpc("em_register_member", [token, "New reader"]);
      const ctx = await rpc("em_account_context");
      assert.ok(ctx.communities.some((community) => community.id === registrationCommunity));
      await db.exec("reset role");
      const access = (await db.query("select * from public.em_member_access where user_id=$1", [reader])).rows[0];
      assert.equal(access.view_announcements, true);
      assert.equal(access.view_info, true);
      assert.equal(access.can_reply, false);
      assert.equal(access.view_activities, false);
      await login(owner);
      await rpc("em_community_message", [registrationCommunity, "Welcome", "Delivered by default", "members", [access.member_id], "send", null, null]);
      await login(reader);
      const inbox = await rpc("em_community_inbox", [registrationCommunity]);
      assert.equal(inbox.conversations.length, 1);
      assert.equal(inbox.conversations[0].preview, "Delivered by default");
      assert.equal(inbox.conversations[0].can_reply, false);
      await assert.rejects(rpc("em_reply", [inbox.conversations[0].id, "Not allowed yet"]), /Replies are not permitted/);
      const anotherReader = randomUUID();
      await db.exec("reset role");
      await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,'second-reader@example.test',now())", [anotherReader]);
      await login(anotherReader);
      await rpc("em_register_member", [token, "Another reader"]);
      await db.exec("reset role");
      const otherMember = await scalar("select member_id from public.em_member_access where user_id=$1", [anotherReader]);
      await login(owner);
      await rpc("em_community_message", [registrationCommunity, "Private", "Only for the other reader", "members", [otherMember], "send", null, null]);
      await login(reader);
      assert.ok(!JSON.stringify(await rpc("em_community_inbox", [registrationCommunity])).includes("Only for the other reader"));
      await login(owner);
      await rpc("em_community_message", [registrationCommunity, "Announcement", "For the community", "community", [], "send", null, null]);
      await login(reader);
      assert.equal((await rpc("em_community_inbox", [registrationCommunity])).conversations[0].preview, "For the community");
      await login(owner);
      const settings = await rpc("em_get_community_settings", [registrationCommunity]);
      await db.exec("reset role");
      const workspace = await scalar("select workspace_id from public.communities where id=$1", [registrationCommunity]);
      await login(owner);
      await rpc("em_set_community_settings", [workspace, registrationCommunity, { ...settings, can_reply: true }]);
      await rpc("em_change_member_access", [access.member_id, "permissions", { view_announcements: true, can_reply: true }]);
      await login(reader);
      assert.equal((await rpc("em_community_inbox", [registrationCommunity])).conversations[0].can_reply, true);
      await rpc("em_reply", [inbox.conversations[0].id, "Allowed after leader permission"]);
    });
    await t.test("message default migration preserves previously revoked or archived identities", async () => {
      await db.exec("reset role");
      assert.equal(await scalar("select status from public.em_member_access where member_id=$1", [registrationMember]), "revoked");
    });
    await db.exec("reset role");
    await db.exec(fs.readFileSync(new URL("../supabase/review/060_member_phone_validation.sql", import.meta.url), "utf8"));
    await t.test("database rejects alphabetic phones on direct writes and imports", async () => {
      await login(owner);
      await assert.rejects(rpc("em_import_members", [registrationCommunity, [{ full_name: "Invalid phone", phone: "form" }]]), /em_members_phone_digits/);
      await rpc("em_import_members", [registrationCommunity, [{ full_name: "Valid phone", phone: "0201234567" }]]);
      await db.exec("reset role");
      await assert.rejects(db.query("update public.members set phone='abc' where id=$1", [m]), /em_members_phone_digits/);
      assert.equal(await scalar("select phone from public.members where community_id=$1 and full_name='Valid phone'", [registrationCommunity]), "0201234567");
    });
    await login(owner);
    const sharedCommunity = await rpc("em_create_community", ["Shared community", "", true]);
    const sharedToken = (await rpc("em_registration_link", [sharedCommunity, "rotate"])).token;
    await db.exec("reset role");
    const sharedWorkspace = await scalar("select workspace_id from public.communities where id=$1", [sharedCommunity]);
    const sharedGroup = (await db.query("insert into public.groups(workspace_id,community_id,name) values($1,$2,'Shared group') returning id", [sharedWorkspace, sharedCommunity])).rows[0].id;
    const legacyShared = randomUUID(), legacyPrivate = randomUUID(), legacyGroupPost = randomUUID();
    for (const [id, audience, ids] of [[legacyShared, "community", []], [legacyPrivate, "members", []], [legacyGroupPost,"groups",[sharedGroup]]]) {
      await db.query("insert into public.em_messages(id,workspace_id,community_id,created_by,subject,body,channels,recipient_type,recipient_ids,audience_type,audience_ids,status) values($1,$2,$3,$4,'Old subject',$5,array['in_app'],'community',array[$3::uuid],$6,$7,'published')", [id,sharedWorkspace,sharedCommunity,owner,audience === "community" ? "Old shared announcement" : audience === "groups" ? "Old group announcement" : "Old private message",audience,ids]);
    }
    await db.exec(fs.readFileSync(new URL("../supabase/review/070_shared_communication.sql", import.meta.url), "utf8"));
    const earlyReader = randomUUID(), lateReader = randomUUID();
    for (const [id,email] of [[earlyReader,"early-shared@example.test"],[lateReader,"late-shared@example.test"]]) await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",[id,email]);
    let sharedRoot, groupRoot, earlyMember, lateMember;
    await t.test("shared migration imports published community broadcasts but never private audiences", async () => {
      assert.equal(await scalar("select count(*) from public.em_shared_messages where legacy_message_id=$1",[legacyShared]),1);
      assert.equal(await scalar("select count(*) from public.em_shared_messages where legacy_message_id=$1",[legacyPrivate]),0);
      assert.equal(await scalar("select count(*) from public.em_shared_messages where legacy_message_id=$1 and group_id=$2",[legacyGroupPost,sharedGroup]),1);
      await db.exec("set role anon");
      await assert.rejects(rpc("em_shared_channels",[sharedCommunity]),/permission denied/);
      await login(owner);
      sharedRoot = await rpc("em_shared_post",[sharedCommunity,null,"Announcement","Persistent community history",null]);
      groupRoot = await rpc("em_shared_post",[sharedCommunity,sharedGroup,"Group update","Persistent group history",null]);
    });
    await t.test("new community members see history posted before they registered", async () => {
      await login(earlyReader);
      await rpc("em_register_member",[sharedToken,"Early reader"]);
      const history = await rpc("em_shared_thread",[sharedCommunity,null,null,null]);
      assert.ok(history.items.some((item)=>item.id===sharedRoot));
      assert.ok(history.items.some((item)=>item.body==="Old shared announcement"));
      assert.ok(!JSON.stringify(history).includes("Old private message"));
      assert.equal(history.can_reply,false);
      await assert.rejects(rpc("em_shared_post",[sharedCommunity,null,"","Unauthorized new post",null]),/Not authorized/);
      await assert.rejects(rpc("em_shared_post",[sharedCommunity,null,"","Unauthorized reply",sharedRoot]),/Not authorized/);
      await db.exec("reset role");
      earlyMember=await scalar("select member_id from public.em_member_access where user_id=$1",[earlyReader]);
    });
    await t.test("group history follows current membership, including members added later", async () => {
      await login(earlyReader);
      assert.deepEqual((await rpc("em_shared_channels",[sharedCommunity])).groups,[]);
      await assert.rejects(rpc("em_shared_thread",[sharedCommunity,sharedGroup,null,null]),/Not authorized/);
      await db.exec("reset role");
      await db.query("insert into public.group_members(workspace_id,group_id,member_id) values($1,$2,$3)",[sharedWorkspace,sharedGroup,earlyMember]);
      await login(earlyReader);
      assert.ok((await rpc("em_shared_thread",[sharedCommunity,sharedGroup,null,null])).items.some((item)=>item.id===groupRoot));
      await login(lateReader);
      await rpc("em_register_member",[sharedToken,"Late reader"]);
      assert.ok((await rpc("em_shared_thread",[sharedCommunity,null,null,null])).items.some((item)=>item.id===sharedRoot));
      assert.deepEqual((await rpc("em_shared_channels",[sharedCommunity])).groups,[]);
      await db.exec("reset role");
      lateMember=await scalar("select member_id from public.em_member_access where user_id=$1",[lateReader]);
    });
    await t.test("leaders grant shared replies while cross-channel and cross-community posts remain denied", async () => {
      await login(owner);
      const settings=await rpc("em_get_community_settings",[sharedCommunity]);
      await rpc("em_set_community_settings",[sharedWorkspace,sharedCommunity,{...settings,can_reply:true}]);
      await rpc("em_change_member_access",[earlyMember,"permissions",{view_info:true,view_announcements:true,can_reply:true}]);
      await login(earlyReader);
      await rpc("em_shared_post",[sharedCommunity,null,"","Shared reply",sharedRoot]);
      await rpc("em_shared_post",[sharedCommunity,sharedGroup,"","Group reply",groupRoot]);
      await assert.rejects(rpc("em_shared_post",[sharedCommunity,sharedGroup,"","Wrong channel",sharedRoot]),/Reply must belong/);
      await assert.rejects(rpc("em_shared_thread",[registrationCommunity,null,null,null]),/Not authorized/);
      await login(lateReader);
      assert.ok((await rpc("em_shared_thread",[sharedCommunity,null,null,null])).items.some((item)=>item.body==="Shared reply"));
      await assert.rejects(rpc("em_shared_thread",[sharedCommunity,sharedGroup,null,null]),/Not authorized/);
    });
    await t.test("activity announcements use shared community/group channels while individual audiences stay private", async () => {
      await login(owner);
      const communityPoll = await rpc("em_save_poll",[sharedCommunity,null,{question:"Community shared poll",options:["Yes","No"],status:"published",audience:"community",audience_ids:[]}]);
      await rpc("em_announce_activity",["poll",communityPoll]);
      const groupPoll = await rpc("em_save_poll",[sharedCommunity,null,{question:"Group shared poll",options:["Yes","No"],status:"published",audience:"groups",audience_ids:[sharedGroup]}]);
      await rpc("em_announce_activity",["poll",groupPoll]);
      const privatePoll = await rpc("em_save_poll",[sharedCommunity,null,{question:"Private selected poll",options:["Yes","No"],status:"published",audience:"members",audience_ids:[lateMember]}]);
      await rpc("em_announce_activity",["poll",privatePoll]);
      await login(earlyReader);
      assert.ok((await rpc("em_shared_thread",[sharedCommunity,null,null,null])).items.some((item)=>item.subject==="Community shared poll"));
      assert.ok((await rpc("em_shared_thread",[sharedCommunity,sharedGroup,null,null])).items.some((item)=>item.subject==="Group shared poll"));
      await login(lateReader);
      assert.ok(!(await rpc("em_shared_thread",[sharedCommunity,null,null,null])).items.some((item)=>item.subject==="Group shared poll"));
      await db.exec("reset role");
      assert.equal(await scalar("select count(*) from public.em_shared_messages where subject='Private selected poll'"),0);
    });
    await t.test("shared unread counts are account-scoped and raw tables remain hidden", async () => {
      await login(lateReader);
      const before=await rpc("em_shared_channels",[sharedCommunity]);
      assert.ok(before.community.unread>0);
      const thread=await rpc("em_shared_thread",[sharedCommunity,null,null,null]);
      await rpc("em_shared_mark_read",[sharedCommunity,null,thread.as_of]);
      assert.equal((await rpc("em_shared_channels",[sharedCommunity])).community.unread,0);
      await login(earlyReader);
      assert.ok((await rpc("em_shared_channels",[sharedCommunity])).community.unread>0);
      await assert.rejects(db.query("select * from public.em_shared_messages"),/permission denied/);
      await assert.rejects(db.query("select * from public.em_shared_reads"),/permission denied/);
    });
    await t.test("shared history pagination has no duplicates and access removal blocks subsequent reads", async () => {
      await login(owner);
      for(let n=0;n<43;n++) await rpc("em_shared_post",[sharedCommunity,null,"","History "+n,null]);
      await login(lateReader);
      const first=await rpc("em_shared_thread",[sharedCommunity,null,null,null]);
      assert.equal(first.items.length,40);assert.equal(first.has_more,true);
      const older=await rpc("em_shared_thread",[sharedCommunity,null,first.cursor.created_at,first.cursor.id]);
      assert.ok(older.items.length>0);
      assert.ok(!older.items.some((item)=>first.items.some((x)=>x.id===item.id)));
      await db.exec("reset role");
      await db.query("delete from public.group_members where member_id=$1 and group_id=$2",[earlyMember,sharedGroup]);
      await login(earlyReader);
      await assert.rejects(rpc("em_shared_thread",[sharedCommunity,sharedGroup,null,null]),/Not authorized/);
      await login(owner);await rpc("em_change_member_access",[lateMember,"revoke",{}]);
      await login(lateReader);await assert.rejects(rpc("em_shared_thread",[sharedCommunity,null,null,null]),/Not authorized/);
    });
    await t.test("shared channels reject unverified identities even with a linked access row", async () => {
      const unverifiedShared = randomUUID();
      await db.exec("reset role");
      await db.query("insert into auth.users(id,email) values($1,'unverified-shared@example.test')",[unverifiedShared]);
      const unverifiedMember = (await db.query("insert into public.members(workspace_id,community_id,full_name) values($1,$2,'Unverified shared') returning id",[sharedWorkspace,sharedCommunity])).rows[0].id;
      await db.query("insert into public.em_member_access(member_id,workspace_id,community_id,user_id,status,view_announcements) values($1,$2,$3,$4,'granted',true)",[unverifiedMember,sharedWorkspace,sharedCommunity,unverifiedShared]);
      await login(unverifiedShared);await assert.rejects(rpc("em_shared_channels",[sharedCommunity]),/Not authorized/);
    });
    await t.test("disabled portals and archived groups remain inaccessible to members", async () => {
      await db.exec("reset role");
      await db.query("insert into public.group_members(workspace_id,group_id,member_id) values($1,$2,$3)",[sharedWorkspace,sharedGroup,earlyMember]);
      await login(owner);await rpc("em_archive_group",[sharedGroup]);
      await login(earlyReader);await assert.rejects(rpc("em_shared_thread",[sharedCommunity,sharedGroup,null,null]),/Not authorized/);
      await login(owner);await rpc("em_update_community",[sharedCommunity,"Shared community","",false]);
      await login(earlyReader);await assert.rejects(rpc("em_shared_thread",[sharedCommunity,null,null,null]),/Not authorized/);
    });
    await db.exec("reset role");
    await db.exec(fs.readFileSync(new URL("../supabase/review/080_group_administrators.sql", import.meta.url),"utf8"));
    await login(owner);
    const groupAdminCommunity = await rpc("em_create_community",["Group admin community","",true]);
    const groupAdminToken = (await rpc("em_registration_link",[groupAdminCommunity,"rotate"])).token;
    const groupAdminUser = randomUUID();
    await db.exec("reset role");
    await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,'group-admin@example.test',now())",[groupAdminUser]);
    const groupAdminWorkspace = await scalar("select workspace_id from public.communities where id=$1",[groupAdminCommunity]);
    const groupA = (await db.query("insert into public.groups(workspace_id,community_id,name) values($1,$2,'Group A') returning id",[groupAdminWorkspace,groupAdminCommunity])).rows[0].id;
    const groupB = (await db.query("insert into public.groups(workspace_id,community_id,name) values($1,$2,'Group B') returning id",[groupAdminWorkspace,groupAdminCommunity])).rows[0].id;
    await login(groupAdminUser);await rpc("em_register_member",[groupAdminToken,"Group administrator"]);
    await db.exec("reset role");
    const groupAdminMember=await scalar("select member_id from public.em_member_access where user_id=$1",[groupAdminUser]);
    await db.query("insert into public.group_members(workspace_id,group_id,member_id,is_leader) values($1,$2,$3,true),($1,$4,$3,true)",[groupAdminWorkspace,groupA,groupAdminMember,groupB]);
    let groupAdminRoot;
    await t.test("legacy group-leader labels do not silently grant group administrator powers",async()=>{
      await login(groupAdminUser);
      const channels=await rpc("em_shared_channels",[groupAdminCommunity]);
      assert.ok(channels.groups.every((group)=>!group.can_post && !group.can_reply));
      await assert.rejects(rpc("em_shared_post",[groupAdminCommunity,groupA,"","No role yet",null]),/Not authorized/);
      await login(owner);
      assert.ok((await rpc("em_group_admins",[groupA])).some((member)=>member.member_id===groupAdminMember && member.can_assign && !member.assigned));
    });
    await t.test("assigned group administrators can post and reply only in their assigned group",async()=>{
      await login(owner);await rpc("em_set_group_admin",[groupA,groupAdminMember,true]);
      await login(groupAdminUser);
      const channels=await rpc("em_shared_channels",[groupAdminCommunity]);
      assert.equal(channels.groups.find((group)=>group.id===groupA).can_post,true);
      assert.equal(channels.groups.find((group)=>group.id===groupA).can_reply,true);
      assert.equal(channels.groups.find((group)=>group.id===groupA).group_admin,true);
      assert.equal(channels.groups.find((group)=>group.id===groupB).can_post,false);
      assert.equal(channels.community.can_post,false);
      assert.equal(channels.community.can_reply,false);
      groupAdminRoot=await rpc("em_shared_post",[groupAdminCommunity,groupA,"Group admin update","Hello group A",null]);
      await rpc("em_shared_post",[groupAdminCommunity,groupA,"","Group admin reply",groupAdminRoot]);
      assert.equal((await rpc("em_shared_thread",[groupAdminCommunity,groupA,null,null])).can_post,true);
      await assert.rejects(rpc("em_shared_post",[groupAdminCommunity,groupB,"","Not my group",null]),/Not authorized/);
      await assert.rejects(rpc("em_shared_post",[groupAdminCommunity,null,"","Not a community admin",null]),/Not authorized/);
      await assert.rejects(rpc("em_shared_post",[registrationCommunity,null,"","Not another community",null]),/Not authorized/);
    });
    await t.test("group administrators cannot promote themselves or manage community settings",async()=>{
      await login(groupAdminUser);
      await assert.rejects(rpc("em_set_group_admin",[groupB,groupAdminMember,true]),/Not authorized/);
      await assert.rejects(rpc("em_group_admins",[groupA]),/Not authorized/);
      await assert.rejects(rpc("em_update_community",[groupAdminCommunity,"Unauthorized","",true]),/Not authorized/);
      assert.equal(await rpc("em_is_workspace_admin",[groupAdminWorkspace]),false);
      await assert.rejects(db.query("select * from public.em_group_administrators"),/permission denied/);
    });
    await t.test("group administrator revocation removes posting and reply authority without deleting history",async()=>{
      await login(owner);await rpc("em_set_group_admin",[groupA,groupAdminMember,false]);
      await login(groupAdminUser);
      const thread=await rpc("em_shared_thread",[groupAdminCommunity,groupA,null,null]);
      assert.equal(thread.can_post,false);assert.equal(thread.can_reply,false);
      assert.ok(thread.items.some((item)=>item.id===groupAdminRoot));
      await assert.rejects(rpc("em_shared_post",[groupAdminCommunity,groupA,"","Revoked reply",groupAdminRoot]),/Not authorized/);
    });
    await t.test("group removal revokes administrator assignment permanently even if membership is re-added",async()=>{
      await login(owner);await rpc("em_set_group_admin",[groupA,groupAdminMember,true]);
      await db.exec("reset role");await db.query("delete from public.group_members where group_id=$1 and member_id=$2",[groupA,groupAdminMember]);
      assert.equal(await scalar("select count(*) from public.em_group_administrators"),0);
      await db.query("insert into public.group_members(workspace_id,group_id,member_id) values($1,$2,$3)",[groupAdminWorkspace,groupA,groupAdminMember]);
      await login(groupAdminUser);assert.equal((await rpc("em_shared_thread",[groupAdminCommunity,groupA,null,null])).can_post,false);
    });
    await t.test("group roles still respect portal disabling, message restrictions, and revoked member access",async()=>{
      await login(owner);await rpc("em_set_group_admin",[groupA,groupAdminMember,true]);
      await rpc("em_update_community",[groupAdminCommunity,"Group admin community","",false]);
      await login(groupAdminUser);await assert.rejects(rpc("em_shared_thread",[groupAdminCommunity,groupA,null,null]),/Not authorized/);
      await login(owner);await rpc("em_update_community",[groupAdminCommunity,"Group admin community","",true]);
      await rpc("em_change_member_access",[groupAdminMember,"permissions",{view_info:true,view_announcements:false}]);
      await login(groupAdminUser);await assert.rejects(rpc("em_shared_post",[groupAdminCommunity,groupA,"","Blocked by message access",null]),/Not authorized/);
      await login(owner);await rpc("em_change_member_access",[groupAdminMember,"permissions",{view_info:true,view_announcements:true}]);
      await rpc("em_change_member_access",[groupAdminMember,"revoke",{}]);
      await login(groupAdminUser);await assert.rejects(rpc("em_shared_post",[groupAdminCommunity,groupA,"","Revoked member",null]),/Not authorized/);
    });
    await t.test("group admin assignment rejects unverified accounts and members outside the group",async()=>{
      const unverifiedGroupUser=randomUUID();
      await db.exec("reset role");await db.query("insert into auth.users(id,email) values($1,'unverified-group@example.test')",[unverifiedGroupUser]);
      const unverifiedGroupMember=(await db.query("insert into public.members(workspace_id,community_id,full_name) values($1,$2,'Unverified group member') returning id",[groupAdminWorkspace,groupAdminCommunity])).rows[0].id;
      await db.query("insert into public.em_member_access(member_id,workspace_id,community_id,user_id,status,view_announcements) values($1,$2,$3,$4,'granted',true)",[unverifiedGroupMember,groupAdminWorkspace,groupAdminCommunity,unverifiedGroupUser]);
      await db.query("insert into public.group_members(workspace_id,group_id,member_id) values($1,$2,$3)",[groupAdminWorkspace,groupA,unverifiedGroupMember]);
      await login(owner);await assert.rejects(rpc("em_set_group_admin",[groupA,unverifiedGroupMember,true]),/verified linked account/);
      await assert.rejects(rpc("em_set_group_admin",[groupA,m,true]),/current member/);
      await db.exec("reset role;set role anon");await assert.rejects(rpc("em_set_group_admin",[groupA,groupAdminMember,true]),/permission denied/);
    });
    await db.exec("reset role");
    await db.exec(fs.readFileSync(new URL("../supabase/review/090_community_avatars.sql", import.meta.url), "utf8"));
    await t.test("community avatars persist with scoped access and default initials", async () => {
      await login(owner);
      const branded = await rpc("em_create_community", ["Logo community", "", true]);
      await rpc("em_set_community_avatar", [branded, "image", "data:image/png;base64,aGVsbG8="]);
      assert.deepEqual((await rpc("em_community_avatars"))[branded], {kind:"image", value:"data:image/png;base64,aGVsbG8="});
      await assert.rejects(rpc("em_set_community_avatar", [branded, "image", "https://example.test/logo.svg"]), /check constraint/);
      await assert.rejects(rpc("em_set_community_avatar", [branded, "icon", "Church"]), /check constraint/);
      const maxLogo = "data:image/png;base64," + Buffer.alloc(1572864).toString("base64");
      await rpc("em_set_community_avatar", [branded, "image", maxLogo]);
      const oversizedLogo = "data:image/png;base64," + Buffer.alloc(1572865).toString("base64");
      await assert.rejects(rpc("em_set_community_avatar", [branded, "image", oversizedLogo]), /check constraint/);
      await assert.rejects(scalar("select * from public.em_community_avatars"), /permission denied/);
      await login(outsider);
      assert.equal((await rpc("em_community_avatars"))[branded], undefined);
      await assert.rejects(rpc("em_set_community_avatar", [branded, "icon", "Groups"]), /Not authorized/);
      await login(owner);
      await rpc("em_set_community_avatar", [branded, "image", "data:image/png;base64,aGVsbG8="]);
      assert.equal((await rpc("em_community_avatars"))[branded].kind, "image");
      await rpc("em_set_community_avatar", [branded, "initials", ""]);
      assert.equal((await rpc("em_community_avatars"))[branded], undefined);
      await db.exec("reset role;set role anon");
      await assert.rejects(rpc("em_community_avatars"), /permission denied/);
      await assert.rejects(rpc("em_set_community_avatar", [branded, "icon", "Church"]), /permission denied/);
    });
    await db.exec("reset role");
    await db.exec(fs.readFileSync(new URL("../supabase/review/100_profile_pictures.sql", import.meta.url), "utf8"));
    await t.test("profile pictures are self-owned and visible only inside authorized messaging", async () => {
      const image = "data:image/png;base64,aGVsbG8=";
      await login(owner);
      await rpc("em_set_profile_picture", [image]);
      assert.equal((await rpc("em_account_context")).profile.image,image);
      await assert.rejects(scalar("select * from public.em_profile_pictures"), /permission denied/);
      await assert.rejects(rpc("em_set_profile_picture", ["https://example.test/avatar.svg"]), /check constraint/);
      const root = await rpc("em_shared_post", [groupAdminCommunity,null,"Picture test","Authorized message",null]);
      const thread = await rpc("em_shared_thread", [groupAdminCommunity,null,null,null]);
      assert.equal(thread.items.find(item=>item.id===root).sender_image,image);
      const inbox = await rpc("em_community_inbox", [registrationCommunity]);
      assert.ok(inbox.conversations.length);
      const conversation = inbox.conversations[0].id;
      const privateThread = await rpc("em_conversation_thread", [conversation,null,null]);
      assert.ok(privateThread.items.some(item=>item.sender_image===image));
      await login(outsider);
      assert.equal((await rpc("em_account_context")).profile.image,null);
      await assert.rejects(rpc("em_shared_thread", [groupAdminCommunity,null,null,null]), /Not authorized/);
      await assert.rejects(rpc("em_conversation_thread", [conversation,null,null]), /Not authorized/);
      await rpc("em_set_profile_picture", ["data:image/png;base64,d29ybGQ="]);
      await login(owner);
      assert.equal((await rpc("em_account_context")).profile.image,image);
      await rpc("em_set_profile_picture", [null]);
      assert.equal((await rpc("em_account_context")).profile.image,null);
      assert.equal((await rpc("em_shared_thread", [groupAdminCommunity,null,null,null])).items.find(item=>item.id===root).sender_image,null);
      await db.exec("reset role;set role anon");
      await assert.rejects(rpc("em_set_profile_picture", [image]), /permission denied/);
    });
    await db.exec("reset role");
    const preflightResult = await db.query(fs.readFileSync(new URL("../supabase/review/109_activities_preflight.sql", import.meta.url), "utf8"));
    const preflight = Object.values(preflightResult.rows[0])[0];
    assert.ok(preflight.prerequisite_tables.every(item => item.present));
    assert.ok(preflight.prerequisite_functions.every(item => item.present));
    assert.ok(preflight.required_columns.every(item => item.present));
    await db.exec(fs.readFileSync(new URL("../supabase/review/110_unified_activities.sql", import.meta.url), "utf8"));
    const verificationResult = await db.query(fs.readFileSync(new URL("../supabase/review/112_activities_verification.sql", import.meta.url), "utf8"));
    const verification = Object.values(verificationResult.rows[0])[0];
    assert.equal(verification.tables.length,7);
    assert.ok(verification.tables.every(item => item.present && item.rls && !item.anon_select && !item.authenticated_select));
    assert.equal(verification.public_rpc_security.length,9);
    assert.ok(verification.public_rpc_security.every(item => !item.anon_execute && item.security_definer));
    assert.deepEqual(verification.private_client_execution,[]);
    assert.equal(verification.automatic_greetings_enabled,0);

    await t.test("unified activities enforce scope, consent, atomic birthday delivery and private records", async () => {
      await login(owner);
      const c = await rpc('em_create_community',['Activities tests','',true]);
      const today = await scalar("select (now() at time zone 'Africa/Accra')::date::text");
      const month=Number(today.slice(5,7)),day=Number(today.slice(8,10));
      const person = await rpc('em_save_activity_member',[c,null,{full_name:'Birthday Member',birthday:{month,day,opted_in:true}}]);
      assert.equal((await rpc('em_get_member_birthday',[c,person.id])).opted_in,true);
      await assert.rejects(rpc('em_save_activity_member',[c,null,{full_name:'Invalid atomic record',birthday:{month:2,day:30}}]), /check constraint/);
      assert.equal(await scalar("select count(*) from public.members where full_name='Invalid atomic record'"),0);
      const start=new Date(Date.now()-30*86400000).toISOString(),end=new Date(Date.now()+1000).toISOString();
      assert.equal((await rpc('em_activity_members',[c,start,end,null]))[0].classification,'untracked');
      await rpc('em_activity_update',[c,'settings',{enabled:true,timezone:'Africa/Accra',send_time:'00:00',leap_policy:'feb28',template:'Happy Birthday {first_name} from {community_name}'}]);
      await assert.rejects(rpc('em_activity_update',[c,'settings',{enabled:true,timezone:'Invalid/Zone',send_time:'00:00',leap_policy:'feb28',template:'Hello'}]), /timezone/);
      await assert.rejects(rpc('em_run_activity_jobs'),/permission denied/);
      await db.exec('reset role');
      await rpc('em_run_activity_jobs');
      let history=(await rpc('em_activity_hub',[c])).history;
      assert.equal(history[0].status,'unavailable');
      assert.equal(history[0].message_id,null);
      await db.query("insert into public.em_member_access(member_id,workspace_id,community_id,user_id,status,view_announcements) values($1,$2,$3,$4,'granted',true)",[person.id,person.workspace_id,c,outsider]);
      await db.query("update public.em_birthday_deliveries set updated_at=now()-interval '2 hours' where member_id=$1",[person.id]);
      await rpc('em_run_activity_jobs');
      history=(await rpc('em_activity_hub',[c])).history;
      assert.equal(history[0].status,'inbox_available');
      const messageId=history[0].message_id;
      await rpc('em_run_activity_jobs');
      assert.equal((await rpc('em_activity_hub',[c])).history[0].message_id,messageId);
      assert.equal(await scalar('select count(*) from public.em_birthday_deliveries where member_id=$1',[person.id]),1);
      assert.equal(await scalar('select count(*) from public.em_deliveries where message_id=$1 and status=\'inbox_available\'',[messageId]),1);
      assert.equal(await scalar("select em_private.birthday_date(2025,2,29,'feb28')::text"),'2025-02-28');
      assert.equal(await scalar("select em_private.birthday_date(2025,2,29,'mar1')::text"),'2025-03-01');
      assert.equal(await scalar("select em_private.birthday_date(2025,2,29,'leap_only')"),null);
      assert.equal(await scalar("select em_private.birthday_date(2028,2,29,'feb28')::text"),'2028-02-29');
      const off=await rpc('em_save_activity_member',[c,null,{full_name:'Opted Out',birthday:{month,day,opted_in:false}}]);
      await rpc('em_run_activity_jobs');
      assert.equal(await scalar('select count(*) from public.em_birthday_deliveries where member_id=$1',[off.id]),0);
      await db.query("select em_private.activity_alert($1,'engagement','same-condition','Review activity','','engagement')",[c]);
      await db.query("select em_private.activity_alert($1,'engagement','same-condition','Review activity','','engagement')",[c]);
      assert.equal(await scalar("select count(*) from public.em_activity_notifications where community_id=$1 and dedupe_key='same-condition'",[c]),1);
      await login(owner);
      let hub=await rpc('em_activity_hub',[c]);
      assert.ok(hub.unread_count>0);
      await rpc('em_activity_update',[c,'read',{}]);
      assert.equal((await rpc('em_activity_hub',[c])).unread_count,0);
      await rpc('em_activity_update',[c,'preferences',{disabled:['birthdays']}]);
      assert.equal((await rpc('em_activity_hub',[c])).notifications.some(n=>n.category==='birthdays'),false);
      await rpc('em_activity_update',[c,'followup',{member_id:person.id,status:'completed',note:'Private check-in completed'}]);
      assert.equal((await rpc('em_activity_hub',[c])).followups[0].note,'Private check-in completed');
      await assert.rejects(rpc('em_activity_members',[c,end,start,null]), /valid period/);
      await login(outsider);
      await assert.rejects(rpc('em_activity_hub',[c]), /Not authorized/);
      await assert.rejects(rpc('em_activity_members',[c,start,end,null]), /Not authorized/);
      await assert.rejects(rpc('em_activity_update',[c,'read',{}]), /Not authorized/);
      await assert.rejects(rpc('em_get_member_birthday',[c,person.id]), /Not authorized/);
      await assert.rejects(scalar('select * from public.em_followups'), /permission denied/);
      await login(owner);
      const imported=await rpc('em_import_members',[c,[{full_name:'Month Day Import',birthday_month:'2',birthday_day:'29',birthday_opted_in:'true'}]]);
      assert.equal(imported.inserted,1);
      const importedId=await scalar("select id from public.members where community_id=$1 and full_name='Month Day Import'",[c]);
      assert.equal((await rpc('em_get_member_birthday',[c,importedId])).day,29);
      await assert.rejects(rpc('em_import_members',[c,[{full_name:'Bad Import',birthday_month:'4',birthday_day:'31'}]]),/check constraint/);
      assert.equal(await scalar("select count(*) from public.members where community_id=$1 and full_name='Bad Import'",[c]),0);
      const second=await rpc('em_create_community',['Second activities community','',true]);
      const secondPerson=await rpc('em_save_activity_member',[second,null,{full_name:'Same account in another community'}]);
      await db.exec('reset role');
      await db.query("insert into public.em_member_access(member_id,workspace_id,community_id,user_id,status,view_announcements) values($1,$2,$3,$4,'granted',true)",[secondPerson.id,secondPerson.workspace_id,second,outsider]);
      await db.query("update public.em_birthday_settings set tracked_since=now()-interval '120 days' where community_id in ($1,$2)",[c,second]);
      await db.query("update public.em_member_access set updated_at=now()-interval '120 days' where member_id in ($1,$2)",[person.id,secondPerson.id]);
      await db.query("insert into public.em_shared_messages(community_id,sender_id,is_leader,body,created_at) select $1,$2,false,'Verified participation',now()-make_interval(days=>x) from generate_series(1,10) x",[c,outsider]);
      await login(owner);
      const members=await rpc('em_activity_members',[c,start,end,null]);
      assert.equal(members.find(m=>m.id===person.id).classification,'very_active');
      assert.equal(members.find(m=>m.id===person.id).total,10);
      const short=await rpc('em_activity_members',[c,new Date(Date.now()-4.5*86400000).toISOString(),end,null]);
      assert.equal(short.find(m=>m.id===person.id).classification,'active');
      const brief=await rpc('em_activity_members',[c,new Date(Date.now()-1.5*86400000).toISOString(),end,null]);
      assert.equal(brief.find(m=>m.id===person.id).classification,'less_active');
      assert.equal((await rpc('em_activity_members',[second,start,end,null]))[0].classification,'inactive');
      const timezone='Pacific/Auckland';
      const localDate=await scalar("select (now() at time zone 'Pacific/Auckland')::date::text");
      const zoned=await rpc('em_save_activity_member',[second,null,{full_name:'Timezone Birthday',birthday:{month:Number(localDate.slice(5,7)),day:Number(localDate.slice(8,10)),opted_in:true}}]);
      await rpc('em_activity_update',[second,'settings',{enabled:true,timezone,send_time:'23:59:59.999999',leap_policy:'feb28',template:'Hello {first_name}'}]);
      await db.exec('reset role');
      await db.query("insert into public.em_member_access(member_id,workspace_id,community_id,user_id,status,view_announcements) values($1,$2,$3,$4,'granted',true)",[zoned.id,zoned.workspace_id,second,member]);
      await rpc('em_run_activity_jobs');
      assert.equal(await scalar('select count(*) from public.em_birthday_deliveries where member_id=$1',[zoned.id]),0);
      await login(owner);
      await rpc('em_activity_update',[second,'settings',{enabled:true,timezone,send_time:'00:00',leap_policy:'feb28',template:'Hello {first_name}'}]);
      await db.exec('reset role');
      await rpc('em_run_activity_jobs');
      assert.equal(await scalar("select status from public.em_birthday_deliveries where member_id=$1",[zoned.id]),'inbox_available');
      await login(outsider);
      await rpc('em_my_birthday_preferences',[person.id,false]);
      assert.equal((await rpc('em_my_birthday_preferences')).find(p=>p.member_id===person.id).opted_in,false);
      await assert.rejects(rpc('em_my_birthday_preferences',[zoned.id,false]),/Not authorized/);
      await login(owner);
      await assert.rejects(rpc('em_activity_update',[c,'test',{member_id:person.id,body:'Test'}]),/explicit greeting consent/);
      await rpc('em_activity_update',[c,'birthday',{member_id:person.id,month,day,opted_in:true}]);
      await rpc('em_activity_update',[c,'test',{member_id:person.id,body:'Explicit manual test greeting'}]);
      assert.equal((await rpc('em_activity_hub',[c])).history.find(h=>h.member_id===person.id).message_id,messageId);
      const insights=await rpc('em_activity_insights',[c]);
      assert.equal(insights.periods.length,2);
      assert.equal(insights.weeks.length,8);
      assert.equal(insights.periods.find(p=>p.days===30).participants,1);
      const conv=await rpc('em_followup_conversation',[c,person.id]);
      assert.equal(await rpc('em_followup_conversation',[c,person.id]),conv);
      await assert.rejects(rpc('em_followup_conversation',[c,zoned.id]),/no rows/);
      await db.exec('reset role');
      const dayAfter=await scalar("select ((now() at time zone 'Africa/Accra')::date+1)::text");
      const failing=await rpc('em_save_activity_member',[c,null,{full_name:'Authority Failure',birthday:{month,day,opted_in:true}}]);
      await db.query("update public.em_birthday_settings set configured_by=$1 where community_id=$2",[member,c]);
      await db.query("insert into public.em_member_access(member_id,workspace_id,community_id,user_id,status,view_announcements) values($1,$2,$3,$4,'granted',true)",[failing.id,failing.workspace_id,c,member]);
      await rpc('em_run_activity_jobs');
      assert.equal(await scalar('select status from public.em_birthday_deliveries where member_id=$1',[failing.id]),'failed');
      assert.equal(await scalar('select message_id from public.em_birthday_deliveries where member_id=$1',[failing.id]),null);
      await db.query("update public.em_birthday_deliveries set attempts=3,updated_at=now()-interval '2 hours' where member_id=$1",[failing.id]);
      await rpc('em_run_activity_jobs');
      assert.equal(await scalar('select attempts from public.em_birthday_deliveries where member_id=$1',[failing.id]),3);
      await login(owner);
      await rpc('em_activity_update',[c,'followup',{member_id:person.id,status:'dismissed',note:'Dismissed',snoozed_until:dayAfter}]);
      assert.equal((await rpc('em_activity_hub',[c])).followups[0].status,'dismissed');
      await login(outsider);
      await assert.rejects(rpc('em_activity_insights',[c]),/Not authorized/);
      await assert.rejects(rpc('em_followup_conversation',[c,person.id]),/Not authorized/);
      await db.exec('reset role;set role anon');
      await assert.rejects(rpc('em_activity_hub',[c]), /permission denied/);
    });
    await db.exec('reset role');
    await db.exec(fs.readFileSync(new URL('../supabase/review/120_demonstration_support.sql',import.meta.url),'utf8'));
    await db.exec(fs.readFileSync(new URL('../supabase/review/121_demonstration_seed_api.sql',import.meta.url),'utf8'));
    await t.test('demonstration seed preserves genuine records and tests actual participation APIs with explicit provenance',async()=>{
      await login(owner);
      const demoCommunity=await rpc('em_create_community',['ICGC New Breed','Controlled demonstration tests',true]);
      const context=(await rpc('em_account_context')).communities.find(c=>c.id===demoCommunity);
      await db.query("insert into public.members(workspace_id,community_id,full_name,phone) select $1,$2,'Genuine existing '||x,'020000'||lpad(x::text,4,'0') from generate_series(1,16) x",[context.workspace_id,demoCommunity]);
      const manifest=JSON.parse(fs.readFileSync(new URL('../scripts/demo/members.json',import.meta.url),'utf8'));
      assert.equal(manifest.members.length,14);
      await assert.rejects(rpc('em_prepare_new_breed_demo',[demoCommunity,manifest.members]),/permission denied/);
      await db.exec('reset role');
      const seeded=await rpc('em_prepare_new_breed_demo',[demoCommunity,manifest.members]);
      assert.equal(seeded.added,14);assert.equal(seeded.total,30);
      assert.equal((await rpc('em_prepare_new_breed_demo',[demoCommunity,manifest.members])).added,0);
      assert.equal(await scalar("select count(*) from public.members where community_id=$1 and full_name like 'Genuine existing %' and date_of_birth is null",[demoCommunity]),16);
      assert.equal(await scalar('select count(*) from public.groups where community_id=$1',[demoCommunity]),6);
      assert.equal(await scalar("select count(*) from public.members m join public.em_demo_members d on d.member_id=m.id where d.community_id=$1 and (m.phone!~'^(055|024|053)[0-9]{7}$' or extract(year from age(date '2026-11-05',date_of_birth)) not between 19 and 25)",[demoCommunity]),0);
      await login(owner);
      let overview=await rpc('em_demo_overview',[demoCommunity]);
      assert.equal(overview.members.filter(m=>m.classification==='Highly active').length,5);
      assert.equal(overview.members.filter(m=>m.classification==='Moderately active').length,5);
      assert.equal(overview.members.filter(m=>m.classification==='Inactive').length,4);
      assert.equal(overview.members.filter(m=>m.gender==='female').length,7);
      assert.equal((await rpc('em_community_health',[demoCommunity])).members,30);
      const run=randomUUID();
      const verified=await rpc('em_demo_verify',[demoCommunity,run]);
      assert.equal(verified.duplicate_vote_blocked,'pass');assert.equal(verified.direct_inbox_publication,'pass');assert.equal(verified.external_messages_sent,0);
      assert.deepEqual(await rpc('em_demo_verify',[demoCommunity,run]),verified);
      overview=await rpc('em_demo_overview',[demoCommunity]);
      assert.equal(overview.test_runs.length,1);
      assert.equal(overview.members.find(m=>m.id===verified.test_member_id).test_interactions,2);
      const actual=await rpc('em_activity_members',[demoCommunity,new Date(Date.now()-86400000).toISOString(),new Date(Date.now()+1000).toISOString(),null]);
      assert.equal(actual.reduce((n,m)=>n+m.total,0),0,'Demonstration sources must not inflate genuine engagement');
      const reply=await rpc('em_demo_interact',[demoCommunity,verified.test_member_id,'reply',null,null,null,'controlled-reply']);
      assert.match(reply.notice,/Simulation recorded now/);
      await assert.rejects(rpc('em_demo_interact',[demoCommunity,verified.test_member_id,'reply',null,null,null,'controlled-reply']),/already recorded/);
      const poll=overview.objects.find(o=>o.kind==='poll'&&o.record_id===verified.poll_id);
      await assert.rejects(rpc('em_demo_interact',[demoCommunity,verified.test_member_id,'poll',poll.id,poll.options[0].id,null,null]),/already recorded/);
      await login(outsider);
      await assert.rejects(rpc('em_demo_overview',[demoCommunity]),/Not authorized/);
      await assert.rejects(rpc('em_demo_verify',[demoCommunity,randomUUID()]),/Not authorized/);
      await assert.rejects(rpc('em_demo_interact',[demoCommunity,verified.test_member_id,'message',null,null,null,'forbidden']),/Not authorized/);
      await assert.rejects(scalar('select * from public.em_demo_test_runs'),/permission denied/);
      await db.exec('reset role');
      const messageId=await scalar("select record_id from public.em_demo_objects where community_id=$1 and kind='direct_message' limit 1",[demoCommunity]);
      await db.query("insert into public.em_external_jobs(message_id,member_id,community_id,channel,destination,status) values($1,$2,$3,'email','demo@example.com','pending')",[messageId,verified.test_member_id,demoCommunity]);
      assert.equal(await scalar("select status from public.em_external_jobs where message_id=$1",[messageId]),'skipped');
      await db.exec('set role anon');
      await assert.rejects(rpc('em_demo_overview',[demoCommunity]),/permission denied/);
    });
    await t.test("live posts and genuine engagement preserve permissions and audit history", async () => {
      await db.exec('reset role');
      await db.exec(fs.readFileSync(new URL('../supabase/review/130_live_activity_support.sql',import.meta.url),'utf8'));
      await login(owner);
      const live=await rpc('em_create_community',['Live participation','',true]);
      const workspace=(await rpc('em_account_context')).communities.find(x=>x.id===live).workspace_id;
      const person=randomUUID();
      await db.exec('reset role');
      await db.query('insert into public.members(id,community_id,workspace_id,full_name,email) values($1,$2,$3,$4,$5)',[person,live,workspace,'Registered member','member@example.test']);
      await db.query("insert into public.em_member_access(member_id,workspace_id,community_id,user_id,status,view_announcements,can_reply,view_activities) values($1,$2,$3,$4,'granted',true,true,true)",[person,workspace,live,member]);
      await login(owner);
      await rpc('em_set_community_settings',[workspace,live,{mode:'invitation',view_info:true,view_announcements:true,can_reply:true,view_activities:true}]);
      const post=await rpc('em_publish_post',[live,null,'Community update','A real administrator post.',null]);
      let feed=await rpc('em_post_feed',[live,null,null,null]);
      assert.ok(feed.items.some(x=>x.id===post&&x.can_edit));
      await rpc('em_edit_post',[post,'Updated community update','Updated administrator post.']);
      feed=await rpc('em_post_feed',[live,null,null,null]);
      assert.equal(feed.items.find(x=>x.id===post).body,'Updated administrator post.');
      await login(member);
      const ownPost=await rpc('em_publish_post',[live,null,'Member contribution','Written by this member.',null]);
      await rpc('em_publish_post',[live,null,'','A member comment.',post]);
      await assert.rejects(rpc('em_edit_post',[post,'Forbidden','Forbidden']),/Not authorized/);
      await rpc('em_edit_post',[ownPost,'Member contribution','Edited by the author.']);
      await login(outsider);
      await assert.rejects(rpc('em_edit_post',[post,'Forbidden','Forbidden']),/Not authorized/);
      await assert.rejects(rpc('em_post_feed',[live,null,null,null]),/Not authorized/);
      await login(owner);
      const start=new Date(Date.now()-86400000).toISOString(),end=new Date(Date.now()+60000).toISOString();
      let engagement=await rpc('em_member_engagement',[live,start,end,null,person,null]);
      assert.equal(engagement[0].posts,1);assert.equal(engagement[0].replies,1);assert.equal(engagement[0].total,2);
      assert.equal(engagement[0].classification,'less_active');
      assert.deepEqual(await rpc('em_activity_totals',[live,start,end,null,null,null]),{posts:2,replies:1,polls:0,rsvps:0});
      const filtered=await rpc('em_member_engagement',[live,start,end,null,person,'post']);assert.equal(filtered[0].total,1);
      const history=await rpc('em_member_activity_history',[live,person,start,end,null,null,null]);assert.equal(history.items.length,2);
      await assert.rejects(rpc('em_member_activity_history',[c,person,start,end,null,null,null]),/Invalid member/);
      await rpc('em_archive_post',[post]);
      feed=await rpc('em_post_feed',[live,null,null,null]);
      assert.ok(!feed.items.some(x=>x.id===post||x.parent_id===post));
      engagement=await rpc('em_member_engagement',[live,start,end,null,person,null]);assert.equal(engagement[0].replies,0);
      await rpc('em_change_member_access',[person,'permissions',{view_announcements:true,can_reply:false,view_activities:true}]);
      await login(member);
      await assert.rejects(rpc('em_publish_post',[live,null,'No access','Not permitted.',null]),/Not authorized/);
      await assert.rejects(rpc('em_edit_post',[ownPost,'No access','Not permitted.']),/Not authorized/);
      await assert.rejects(rpc('em_member_activity_history',[live,person,start,end,null,null,null]),/Not authorized/);
      await login(owner);
      await db.exec('reset role');
      await db.query("insert into public.em_shared_messages(community_id,sender_id,is_leader,body) select $1,$2,false,'Recorded comment '||x from generate_series(1,105) x",[live,member]);
      await login(owner);
      const page=await rpc('em_member_activity_history',[live,person,start,end,null,null,null]);assert.equal(page.items.length,100);assert.equal(page.has_more,true);
      const next=await rpc('em_member_activity_history',[live,person,start,end,null,page.cursor.time,page.cursor.key]);assert.equal(next.items.length,6);assert.equal(next.has_more,false);assert.ok(next.items.every(x=>!page.items.some(y=>x.key===y.key)));
      await rpc('em_community_health',[live]); await rpc('em_activity_insights',[live]); await rpc('em_activity_hub',[live]);
      await db.exec('reset role');
      assert.equal(await scalar('select count(*) from public.em_post_revisions where post_id=$1',[post]),2);
      await db.exec('set role anon');
      await assert.rejects(rpc('em_post_feed',[c,null,null,null]),/permission denied/);
    });
    await t.test('reviewed fixture cleanup is scoped, reversible, and refuses changed records',async()=>{
      await db.exec('reset role');
      await db.exec(fs.readFileSync(new URL('../supabase/review/131_reviewed_fixture_archival.sql',import.meta.url),'utf8'));
      const community=await scalar("select community_id from public.em_demo_members limit 1");
      const records=[];
      for(const row of (await db.query('select to_jsonb(m) as record from public.members m join public.em_demo_members d on d.member_id=m.id where d.community_id=$1',[community])).rows)records.push({kind:'member',record:row.record});
      for(const obj of (await db.query('select * from public.em_demo_objects where community_id=$1',[community])).rows){
        const table={event:'em_events',poll:'em_polls',announcement:'em_shared_messages',direct_message:'em_messages'}[obj.kind];
        records.push({kind:obj.kind,record:await scalar(`select to_jsonb(t) from public.${table} t where id=$1`,[obj.record_id])});
      }
      for(const row of (await db.query('select to_jsonb(f) as record from public.em_followups f join public.em_demo_members d on d.member_id=f.member_id where d.community_id=$1',[community])).rows)records.push({kind:'followup',record:row.record});
      for(const row of (await db.query("select to_jsonb(n) as record from public.em_activity_notifications n where community_id=$1 and (dedupe_key like 'demo-%' or dedupe_key like 'demo:%' or dedupe_key like 'rsvp:%')",[community])).rows)records.push({kind:'notification',record:row.record});
      for(const row of (await db.query("select to_jsonb(g) as record from public.groups g where community_id=$1 and description='Community group prepared for the final-year demonstration.'",[community])).rows)records.push({kind:'group_description',record:row.record});
      const genuineBefore=await scalar('select jsonb_agg(to_jsonb(m) order by m.id) from public.members m where community_id=$1 and not exists(select 1 from public.em_demo_members d where d.member_id=m.id)',[community]);
      const changed=structuredClone(records);changed[1].record.full_name='Changed identity';
      await assert.rejects(rpc('em_archive_reviewed_fixtures',[community,changed]),/changed since review/);
      assert.equal(await scalar('select count(*) from public.members where community_id=$1 and archived_at is null',[community]),30);
      const result=await rpc('em_archive_reviewed_fixtures',[community,records]);assert.equal(result.archived,records.length);assert.equal(result.hard_deleted,0);
      assert.equal(await scalar('select count(*) from public.members where community_id=$1',[community]),30);
      assert.equal(await scalar('select count(*) from public.members where community_id=$1 and archived_at is null',[community]),16);
      assert.deepEqual(await scalar('select jsonb_agg(to_jsonb(m) order by m.id) from public.members m where community_id=$1 and not exists(select 1 from public.em_demo_members d where d.member_id=m.id)',[community]),genuineBefore);
      assert.equal(await scalar('select count(*) from public.em_fixture_archive_audit where batch_id=$1',[result.batch_id]),records.length);
      assert.equal((await rpc('em_archive_reviewed_fixtures',[community,records.filter(x=>x.kind!=='group_description')])).archived,0);
      await login(owner);
      assert.equal((await rpc('em_community_health',[community])).members,16);
      assert.equal((await rpc('em_activities',[community])).events.length,0);
      assert.equal((await rpc('em_activities',[community])).polls.length,0);
      assert.equal((await rpc('em_shared_thread',[community,null,null,null])).items.length,0);
      assert.equal((await rpc('em_community_inbox',[community])).conversations.length,0);
      const hub=await rpc('em_activity_hub',[community]);assert.equal(hub.followups.length,0);assert.ok(hub.notifications.every(n=>!n.dedupe_key.startsWith('demo')));
      await assert.rejects(rpc('em_archive_reviewed_fixtures',[community,records]),/permission denied/);
      await assert.rejects(rpc('em_demo_overview',[community]),/permission denied/);
      await assert.rejects(scalar('select * from public.em_fixture_archive_audit'),/permission denied/);
    });
    await login(owner);
    assert.equal(
      await scalar("select count(*) from public.members where id=$1", [m]),
      1,
    );
  } finally {
    await db.close();
  }
});
