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
    await login(owner);
    assert.equal(
      await scalar("select count(*) from public.members where id=$1", [m]),
      1,
    );
  } finally {
    await db.close();
  }
});
