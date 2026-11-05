import test from "node:test";
import assert from "node:assert/strict";
import React, { act, useState } from "react";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
test("private audience search preserves recipients across queries and never selects hidden matches", async()=>{
  const dom=new JSDOM('<div id="root"></div>');
  const keys=["window","document","IS_REACT_ACT_ENVIRONMENT"];
  const previous=keys.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]);
  globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  const cacheDir=await mkdtemp(join(tmpdir(),"empleader-audience-"));
  const server=await createServer({cacheDir,server:{middlewareMode:true,hmr:false,ws:false},appType:"custom",optimizeDeps:{noDiscovery:true,include:[]}});
  let root;
  try {
    const {createRoot}=await import("react-dom/client");
    const {default:Picker}=await server.ssrLoadModule("/src/features/platform/AudiencePicker.jsx");
    let recipients=[];
    function Harness(){const [ids,setIds]=useState([]);return React.createElement(Picker,{privateOnly:true,value:"members",ids,members:[{id:"one",full_name:"Alice Mensah"},{id:"two",full_name:"Bob Owusu"}],onChange:(_,next)=>{recipients=next;setIds(next);}});}
    root=createRoot(document.getElementById("root"));await act(async()=>root.render(React.createElement(Harness)));
    assert.equal(document.querySelectorAll('select option').length,1);
    const search=document.querySelector('input[type="search"]');
    const setQuery=async value=>act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,"value").set.call(search,value);search.dispatchEvent(new dom.window.Event("input",{bubbles:true}));});
    await setQuery("  ALICE  ");assert.equal(document.querySelectorAll('input[type="checkbox"]').length,1);
    await act(async()=>document.querySelector('input[type="checkbox"]').click());assert.deepEqual(recipients,["one"]);
    await setQuery("Bob");assert.deepEqual(recipients,["one"]);assert.equal(document.querySelector('input[type="checkbox"]').checked,false);
    await act(async()=>document.querySelector('input[type="checkbox"]').click());assert.deepEqual(recipients,["one","two"]);
    await setQuery("nobody");assert.match(document.body.textContent,/No matching members/);assert.deepEqual(recipients,["one","two"]);
    await act(async()=>document.querySelector('[aria-label="Remove Alice Mensah"]').click());assert.deepEqual(recipients,["two"]);
    await setQuery("");assert.equal(document.querySelectorAll('input[type="checkbox"]').length,2);assert.equal(document.querySelectorAll('input:checked').length,1);
  } finally {if(root)await act(async()=>root.unmount());await server.close();await rm(cacheDir,{recursive:true,force:true});dom.window.close();for(const [key,descriptor]of previous){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}}
});
