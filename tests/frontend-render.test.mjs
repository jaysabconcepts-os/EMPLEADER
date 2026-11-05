import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("role-aware screens and recovery form render without contacting Supabase", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => {
    throw new Error("Render checks must never contact the live backend");
  };
  // A second Vite configuration must not invalidate the running dev server's
  // optimized React/Supabase modules and leave browser imports returning 504.
  const cacheDir = await mkdtemp(join(tmpdir(), "empleader-render-test-"));
  let server;
  try {
    server = await createServer({
      cacheDir,
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: "custom",
      optimizeDeps: { noDiscovery: true, include: [] },
    });
    const { AccessContext } = await server.ssrLoadModule(
      "/src/features/access/accessContext.js",
    );
    const { capabilities } = await server.ssrLoadModule(
      "/src/features/access/capabilities.mjs",
    );
    const { default: Auth } = await server.ssrLoadModule("/src/Auth.jsx");
    const registrationForm = renderToStaticMarkup(React.createElement(Auth, { initialMode: "register", collectName: true, invitationKind: "join", invitationToken: "a".repeat(64) }));
    assert.match(registrationForm, /Create your account/);
    assert.match(registrationForm, /aria-label="Full name"/);
    assert.match(registrationForm, /autoComplete="new-password"/i);
    const { default: RegistrationLink } = await server.ssrLoadModule("/src/features/platform/RegistrationLink.jsx");
    const linkControls = renderToStaticMarkup(React.createElement(RegistrationLink, { community: { id: "community-a", name: "Test community" } }));
    assert.match(linkControls, /Community registration portal/);
    assert.match(linkControls, /read community messages by default/);
    const { default: ActivitiesHub } = await server.ssrLoadModule("/src/features/activities/ActivitiesHub.jsx");
    const activityCommunity = {id:"activity-community",name:"Activity community"};
    const adminActivities = renderToStaticMarkup(React.createElement(ActivitiesHub,{community:activityCommunity,manager:true}));
    for (const label of ['Posts','Notifications','Birthdays','Member Engagement','Insights','Follow-ups','Events','Polls']) assert.ok(adminActivities.includes(label));
    const memberActivities = renderToStaticMarkup(React.createElement(ActivitiesHub,{community:activityCommunity,manager:false}));
    assert.ok(!memberActivities.includes('Follow-ups'));
    assert.ok(memberActivities.includes('Events'));
    assert.ok(memberActivities.includes('Posts'));
    const postsOnly=renderToStaticMarkup(React.createElement(ActivitiesHub,{community:activityCommunity,manager:false,memberAccess:{posts:true,events:false}}));
    assert.match(postsOnly,/Dreamers|Activity community posts/);assert.doesNotMatch(postsOnly,/>Events<|>Polls<|Follow-ups/);
    const eventsOnly=renderToStaticMarkup(React.createElement(ActivitiesHub,{community:activityCommunity,manager:false,memberAccess:{posts:false,events:true}}));
    assert.match(eventsOnly,/>Events</);assert.doesNotMatch(eventsOnly,/>Posts</);
    assert.doesNotMatch(adminActivities+memberActivities,/demonstration|synthetic|sample engagement/i);
    const {default: Header} = await server.ssrLoadModule("/src/features/platform/CommunityHeader.jsx");
    assert.ok(!renderToStaticMarkup(React.createElement(Header,{communities:[],community:{...activityCommunity,role:'member'},onNotifications:()=>{}})).includes('aria-label="Notifications'));
    assert.ok(renderToStaticMarkup(React.createElement(Header,{communities:[],community:{...activityCommunity,role:'owner'},onNotifications:()=>{}})).includes('aria-label="Notifications'));
    const workspace = { id: "workspace-a", created_by: "owner" };
    const community = { id: "community-a", name: "Test community" };
    const render = (Component, userId, props = {}) =>
      renderToStaticMarkup(
        React.createElement(
          AccessContext.Provider,
          {
            value: capabilities({
              userId,
              workspace,
              admin: userId === "admin",
              assignments:
                userId === "leader"
                  ? [
                      {
                        user_id: "leader",
                        workspace_id: workspace.id,
                        community_id: community.id,
                        role: "leader",
                      },
                    ]
                  : [],
            }),
          },
          React.createElement(Component, { workspace, community, ...props }),
        ),
      );
    for (const path of ["MemberManager", "GroupManager", "LeadershipManager"]) {
      const { default: Component } = await server.ssrLoadModule(
        `/src/${path}.jsx`,
      );
      const html = render(Component, "leader");
      assert.ok(
        html.includes('disabled=""'),
        `${path} must disable mutation controls for leaders`,
      );
      assert.ok(html.includes("<button"));
    }
    const { default: Messages } = await server.ssrLoadModule(
      "/src/features/messaging/Messages.jsx",
    );
    assert.match(
      render(Messages, "leader", { communities: [] }),
      /managed by workspace owners and administrators/,
    );
    for (const userId of ["owner", "admin"]) {
      assert.match(
        render(Messages, userId, { communities: [] }),
        /Compose a message/,
      );
    }
    const { default: Recovery } = await server.ssrLoadModule(
      "/src/features/access/PasswordRecovery.jsx",
    );
    const html = renderToStaticMarkup(React.createElement(Recovery));
    assert.match(html, /id="new-password"/);
    assert.match(html, /id="confirm-password"/);
    assert.match(html, /autoComplete="new-password"/);
    const { default: MemberDashboard } = await server.ssrLoadModule("/src/features/platform/MemberDashboard.jsx");
    const memberProps = { profile: { name: "Member", email: "member@example.test" }, onOpen: () => {} };
    const emptyHome = renderToStaticMarkup(React.createElement(MemberDashboard, { ...memberProps, home: { data: { messages: [], events: [], polls: [], error: "" }, reload: () => {} } }));
    assert.match(emptyHome, /Your profile/);
    assert.match(emptyHome, /Display name/);
    assert.match(emptyHome, /all caught up/);
    for (const absent of ["Upcoming events", "Messages for you", "Have your say", "Members", "Groups", "Refresh insights", "Recent activities"]) assert.ok(!emptyHome.includes(absent), absent);
    const deliveredHome = renderToStaticMarkup(React.createElement(MemberDashboard, { ...memberProps, home: { data: { messages: [{ id: "one", preview: "Your personal update", community: { id: "c", name: "My community" } }], events: [], polls: [], error: "" }, reload: () => {} } }));
    assert.match(deliveredHome, /Messages for you/);
    assert.match(deliveredHome, /Your personal update/);
    assert.match(deliveredHome, /My community/);
    assert.ok(!deliveredHome.includes("Community team"));
    assert.ok(!deliveredHome.includes("Have your say"));
    const { default: MemberMessages } = await server.ssrLoadModule("/src/features/platform/CommunityMessages.jsx");
    const memberMessages = renderToStaticMarkup(React.createElement(MemberMessages, { community, manager: false }));
    assert.match(memberMessages, /Your messages/);
    assert.match(memberMessages, /Your inbox/);
    assert.ok(!memberMessages.includes("Compose message"));
    assert.ok(!memberMessages.includes("New message"));
    const { default: DashboardStat } = await server.ssrLoadModule("/src/features/platform/DashboardStat.jsx");
    const populatedStat = renderToStaticMarkup(React.createElement(DashboardStat, { label: "Members", value: 3, onOpen: () => {} }));
    assert.match(populatedStat, /<button/);
    assert.match(populatedStat, /View members/);
    for (const value of [0, "—", "…"]) {
      const emptyStat = renderToStaticMarkup(React.createElement(DashboardStat, { label: "Members", value, onOpen: () => {} }));
      assert.ok(!emptyStat.includes("<button"));
    }
    const { default: PollScreen } = await server.ssrLoadModule("/src/features/platform/Activities.jsx");
    const pollView = renderToStaticMarkup(React.createElement(PollScreen, { community, manager: true, initialTab: "polls" }));
    assert.match(pollView, /aria-selected="true">Polls/);
    const { default: AccountSettings } = await server.ssrLoadModule("/src/features/platform/AccountSettings.jsx");
    const accountProps = { profile: { name: "Account user", email: "user@example.test" }, density: "comfortable", onDensityChange: () => {} };
    const memberAccount = renderToStaticMarkup(React.createElement(AccountSettings, { ...accountProps, communities: [{ id: "member-community", name: "Member community", role: "member" }] }));
    assert.match(memberAccount, /Profile &amp; settings/);
    assert.match(memberAccount, /Display name/);
    assert.match(memberAccount, /Layout density/);
    assert.match(memberAccount, /Light mode/);
    assert.match(memberAccount, /Dark mode/);
    const darkAccount = renderToStaticMarkup(React.createElement(AccountSettings, { ...accountProps, communities: [], theme: "dark", onThemeChange: () => {} }));
    assert.match(darkAccount, /value="dark" selected="">Dark mode/);
    assert.match(memberAccount, /Send password reset link/);
    assert.ok(!memberAccount.includes("Open settings"));
    for (const role of ["owner", "administrator"]) {
      const leaderAccount = renderToStaticMarkup(React.createElement(AccountSettings, { ...accountProps, communities: [{ id: "managed", name: "Managed community", role }, { id: "member", name: "Other community", role: "member" }] }));
      assert.match(leaderAccount, /Managed community/);
      assert.match(leaderAccount, /Open settings/);
      assert.ok(!leaderAccount.includes("Other community"));
    }
    const { default: CommunityHeader } = await server.ssrLoadModule("/src/features/platform/CommunityHeader.jsx");
    const mobileHeader = renderToStaticMarkup(React.createElement(CommunityHeader, { page: "Dashboard", community, communities: [community], canCreate: true, creating: false }));
    assert.ok(!mobileHeader.includes("mobile-brand"));
    assert.match(mobileHeader, /aria-label="Create community"/);
    assert.match(mobileHeader, /aria-haspopup="dialog"/);
    assert.match(mobileHeader, /aria-label="Selected community"/);
    const memberHeader = renderToStaticMarkup(React.createElement(CommunityHeader, { page: "Messages", community, communities: [community], canCreate: false }));
    assert.ok(!memberHeader.includes("header-create-community"));
    const { default: MessagesDashboard } = await server.ssrLoadModule("/src/features/platform/MessagesDashboard.jsx");
    for (const manager of [false,true]) {
      const sharedDashboard = renderToStaticMarkup(React.createElement(MessagesDashboard,{ community, manager }));
      assert.match(sharedDashboard,/Message spaces/);
      assert.match(sharedDashboard,/>Community</);
      assert.match(sharedDashboard,/>Groups</);
      assert.match(sharedDashboard,/Private messages/);
      assert.ok(!sharedDashboard.includes("External delivery"));
    }
    const privateDashboard = renderToStaticMarkup(React.createElement(MessagesDashboard,{community,manager:true,initialConversationId:"private-thread"}));
    assert.match(privateDashboard,/aria-current="page">Private messages/);
    assert.match(privateDashboard,/Individual members/);
    assert.ok(!privateDashboard.includes("Entire community"));
    const { default: SharedChannel } = await server.ssrLoadModule("/src/features/platform/SharedChannel.jsx");
    const sharedLoading = renderToStaticMarkup(React.createElement(SharedChannel,{communityId:community.id,communityName:community.name,channelName:community.name}));
    assert.match(sharedLoading,/Loading shared messages/);
    assert.ok(!sharedLoading.includes("Post to channel"));
    const { default: GroupAdminSettings } = await server.ssrLoadModule("/src/features/platform/GroupAdminSettings.jsx");
    const groupAdminControls = renderToStaticMarkup(React.createElement(GroupAdminSettings,{group:{id:"g",name:"Test group"}}));
    assert.match(groupAdminControls,/Group administrators/);
    assert.match(groupAdminControls,/post and reply in Test group only/);
    assert.match(groupAdminControls,/cannot manage other groups or community settings/);
    const screenCases = [
      [
        "/src/features/platform/PlatformShell.jsx",
        { user: { id: "synthetic-user" } },
        /Loading your communities/,
      ],
      [
        "/src/features/platform/Activities.jsx",
        { community, manager: true },
        /Events/,
      ],
      [
        "/src/features/platform/CommunityMessages.jsx",
        { community, manager: true },
        /Compose message/,
      ],
      [
        "/src/features/platform/CommunitySettings.jsx",
        {
          community: { ...community, role: "owner" },
          user: { id: "synthetic-user" },
        },
        /Members &amp; Administrators/,
      ],
      [
        "/src/features/platform/CommunityDashboard.jsx",
        { profile: { name: "Test" }, communities: [], selected: null },
        /Welcome, Test/,
      ],
      [
        "/src/features/platform/MemberImport.jsx",
        { community },
        /Import members/,
      ],

      ["/src/Auth.jsx", {}, /Welcome back/],
      [
        "/src/WorkspaceManager.jsx",
        { user: { id: "owner" } },
        /Loading workspaces/,
      ],
      [
        "/src/DashboardOverview.jsx",
        { workspace, communities: [], canManage: true },
        /Membership growth/,
      ],
      [
        "/src/features/access/Invitation.jsx",
        {
          user: { email: "synthetic@example.invalid" },
          token: "synthetic-token",
        },
        /Community invitation/,
      ],
      [
        "/src/features/access/MemberPortal.jsx",
        { user: { email: "synthetic@example.invalid" } },
        /Your inbox/,
      ],
      [
        "/src/features/access/SessionGate.jsx",
        { user: { id: "member" } },
        /Checking your access/,
      ],
      [
        "/src/features/access/WorkspaceAccess.jsx",
        { user: { id: "owner" }, workspace },
        /Checking workspace permissions/,
      ],
      [
        "/src/features/messaging/ConversationThread.jsx",
        { conversationId: "synthetic-conversation" },
        /Loading messages/,
      ],
    ];
    for (const [path, props, expected] of screenCases) {
      const { default: Screen } = await server.ssrLoadModule(path);
      let markup;
      try { markup = renderToStaticMarkup(React.createElement(Screen, props)); }
      catch (error) { throw new Error(`Unable to render ${path}: ${error.message}`, { cause: error }); }
      assert.match(markup, expected, path);
      if (path.endsWith("/CommunityMessages.jsx")) {
        assert.ok(!markup.includes("Inbox delivery requires"));
        assert.ok(!markup.includes("WhatsApp"));
        assert.ok(!markup.includes("Delivery channels"));
        assert.ok(!markup.includes("Email setup"));
        assert.ok(!markup.includes("Email delivery"));
        assert.match(markup, /Send message/);
      }
    }
    const dashboard = await server.ssrLoadModule("/src/DashboardOverview.jsx");
    assert.match(
      renderToStaticMarkup(
        React.createElement(dashboard.MemberDirectory, {
          workspace,
          communities: [],
          canManage: true,
        }),
      ),
      /Search members/,
    );
    const access = await server.ssrLoadModule(
      "/src/features/access/MemberAccess.jsx",
    );
    assert.match(
      renderToStaticMarkup(
        React.createElement(access.CommunityAccessSettings, {
          workspace,
          community,
        }),
      ),
      /Member access settings/,
    );
    assert.match(
      renderToStaticMarkup(
        React.createElement(access.default, {
          workspace,
          community,
          member: { id: "synthetic-member" },
        }),
      ),
      /Checking access/,
    );
  } finally {
    await server?.close();
    await rm(cacheDir, { recursive: true, force: true });
    globalThis.fetch = originalFetch;
  }
});
