import test from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

for (const kind of ["community", "profile"]) test(`${kind} settings previews and saves one selected image without duplicating the editor`, async () => {
  const panel = kind === "community" ? ".community-avatar-settings" : ".profile-picture-settings";
  const saveRpc = kind === "community" ? "em_set_community_avatar" : "em_set_profile_picture";
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/" });
  const keys = ["window", "document", "FileReader", "IS_REACT_ACT_ENVIRONMENT"];
  const previous = keys.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]);
  globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  let reader;
  globalThis.FileReader = class { readAsDataURL() { reader = this; } };
  const cacheDir = await mkdtemp(join(tmpdir(), "empleader-logo-test-"));
  const server = await createServer({ cacheDir, server: { middlewareMode:true, hmr:false, ws:false }, appType:"custom", optimizeDeps:{noDiscovery:true, include:[]} });
  let root, client;
  try {
    const { createRoot } = await import("react-dom/client");
    const { supabase } = await server.ssrLoadModule("/src/supabase.js");
    client = supabase;
    const saves = [];
    let apiAvailable = true;
    supabase.rpc = async (name,args) => {
      if(name === saveRpc) { if (!apiAvailable) return {data:null,error:{code:"PGRST202",message:"Missing API"}}; saves.push(args); return {data:null,error:null}; }
      if(name === "em_admin_overview") return {data:{administrators:[],invitations:[]},error:null};
      if(name === "em_registration_link") return {data:{enabled:false},error:null};
      return {data:null,error:null};
    };
    const { default: Settings } = await server.ssrLoadModule(kind === "community" ? "/src/features/platform/CommunitySettings.jsx" : "/src/features/platform/ProfileEditor.jsx");
    const props = kind === "profile" ? {profile:{name:"Account user",email:"account@example.test"},expanded:true,onSaved:()=>{}} : { community:{id:"one",name:"ICGC Church",role:"owner",workspace_id:"w"}, user:{id:"owner"}, onSaved:()=>{} };
    root = createRoot(document.getElementById("root"));
    const render = () => root.render(React.createElement(React.StrictMode,null,React.createElement(Settings,props)));
    await act(async()=>render());
    assert.equal(document.querySelectorAll(panel).length,1);
    assert.equal(document.querySelectorAll('input[type="file"]').length,1);
    const fileInput = document.querySelector('input[type="file"]');
    const file = new dom.window.File(["png"],"logo.png",{type:"image/png"});
    Object.defineProperty(fileInput,"files",{value:[file],configurable:true});
    await act(async()=>fileInput.dispatchEvent(new dom.window.Event("change",{bubbles:true})));
    const save = [...document.querySelectorAll("button")].find(button=>button.textContent===(kind === "community" ? "Save" : "Save picture"));
    assert.equal(save.disabled,true,"cannot save initials while the logo is still reading");
    const image="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
    await act(async()=>{reader.result=image;reader.onload();});
    assert.equal(document.querySelectorAll(".avatar-preview img").length,1);
    assert.equal(document.querySelector(".avatar-preview img").src,image);
    assert.equal(save.disabled,false);
    apiAvailable = false;
    await act(async()=>save.click());
    assert.match(document.querySelector('[role="alert"]').textContent,/(Logo saving|Profile pictures) ha(s|ve) not been enabled/);
    assert.equal(document.querySelector(".avatar-preview img").src,image,"missing API preserves the draft preview");
    assert.equal(saves.length,0);
    apiAvailable = true;
    await act(async()=>save.click());
    assert.equal(saves.length,1);
    assert.deepEqual(saves[0],kind === "community" ? {p_community:"one",p_kind:"image",p_value:image} : {p_image:image});
    await act(async()=>render());
    assert.equal(document.querySelectorAll(panel).length,1);
    assert.equal(document.querySelectorAll(".avatar-preview img").length,1);
    await act(async()=>document.querySelector(".avatar-preview img").dispatchEvent(new dom.window.Event("error")));
    assert.match(document.querySelector('[role="alert"]').textContent,/could not be displayed/);
    assert.equal(save.disabled,true);
  } finally {
    if(root) await act(async()=>root.unmount());
    await client?.auth.initialize();
    await client?.auth.dispose();
    await server.close(); await rm(cacheDir,{recursive:true,force:true}); dom.window.close();
    for(const [key,descriptor] of previous) { if(descriptor) Object.defineProperty(globalThis,key,descriptor); else delete globalThis[key]; }
  }
});
