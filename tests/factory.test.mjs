import assert from "node:assert/strict";import test from "node:test";import { runSpecTests,runTool } from "../src/engine.mjs";import { reportHtml } from "../src/report.mjs";import { validateToolSpec } from "../src/schema.mjs";import { TEMPLATES,generateToolSpec } from "../src/templates.mjs";
test("generates deterministic declarative specifications for supported requests",()=>{const spec=generateToolSpec("Create a three-phase power calculator");assert.equal(spec.id,"balanced-three-phase-real-power");assert.equal(spec.kind,"calculator");assert.deepEqual(spec.inputs.map(field=>field.key),["lineVoltage","lineCurrent","powerFactor"]);assert.equal(spec.expression.op,"divide");assert.equal(generateToolSpec("convert Celsius to Fahrenheit").id,"celsius-to-fahrenheit");});
test("validates every deterministic template and rejects malformed specifications",()=>{for(const spec of Object.values(TEMPLATES))assert.equal(validateToolSpec(spec),spec);const invalid=JSON.parse(JSON.stringify(TEMPLATES.ohmsVoltage));invalid.expression={op:"javascript",source:"alert(1)"};assert.throws(()=>validateToolSpec(invalid),/not allowed/);const unknownInput=JSON.parse(JSON.stringify(TEMPLATES.ohmsVoltage));unknownInput.expression={op:"input",key:"undeclared"};assert.throws(()=>validateToolSpec(unknownInput),/declared input/);});
test("runs only the controlled calculator expression runtime",()=>{const result=runTool(TEMPLATES.threePhasePower,{lineVoltage:400,lineCurrent:10,powerFactor:.8});assert.ok(Math.abs(result.value-5.542562584220407)<1e-10);assert.equal(result.unit,"kW");assert.throws(()=>runTool(TEMPLATES.threePhasePower,{lineVoltage:400,lineCurrent:10,powerFactor:1.1}),/at most/);assert.deepEqual(runSpecTests(TEMPLATES.rectangleArea).map(item=>item.pass),[true]);});
test("renders a browser-local form preview and structured export without code execution primitives",()=>{const html=reportHtml();assert.match(html,/Describe a tool/);assert.match(html,/Run controlled preview/);assert.match(html,/Export JSON/);assert.match(html,/Structured tool specification/);assert.match(html,/no generated code was executed/i);assert.doesNotMatch(html,/\beval\s*\(/);assert.doesNotMatch(html,/new Function/);});

import { Script, runInNewContext } from "node:vm";
import { previewNumber } from "../src/engine.mjs";
import { demoResponse } from "../src/render.mjs";
test("preview input rejects coercion of absent, blank, null, boolean or array values",()=>{
  for(const value of [undefined,null,"","  ",false,[],{},Infinity]) {
    assert.throws(()=>runTool(TEMPLATES.rectangleArea,{length:value,width:2}),/finite number/);
  }
  assert.equal(runTool(TEMPLATES.rectangleArea,{length:"0",width:2}).value,0);
});
test("binary operations reject ignored children and expression tree has total size bound",()=>{
  for(const op of ["divide","power"]){
    const spec=structuredClone(TEMPLATES.rectangleArea);
    spec.expression={op,values:[{op:"constant",value:2},{op:"constant",value:3},{op:"constant",value:4}]};
    assert.throws(()=>validateToolSpec(spec),/exactly two/);
  }
  let expression={op:"constant",value:1};
  for(let i=0;i<3;i++)expression={op:"add",values:Array.from({length:12},()=>expression)};
  const spec=structuredClone(TEMPLATES.rectangleArea);
  spec.expression=expression;
  assert.throws(()=>validateToolSpec(spec),/512-node/);
});
test("generated browser script parses and shares strict number handling",()=>{
  const html=reportHtml();
  const scripts=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
  new Script(scripts[1][1]);
  const browserParse=runInNewContext("("+previewNumber.toString()+")");
  assert.throws(()=>browserParse(" ","Synthetic value"),/finite number/);
  assert.equal(browserParse("0","Synthetic value"),0);
  assert.match(html,/if\(!Number.isFinite\(value\)\)throw Error\('The controlled formula returned a non-finite result.'/);
});
test("hosted demo serves deterministic bundled templates only",()=>{
  const page=demoResponse("GET","/");
  assert.equal(page.status,200);
  assert.equal(page.body,demoResponse("GET","/").body);
  assert.match(page.body,/no generated code was executed/i);
  assert.equal(demoResponse("GET","/private.json").status,404);
  assert.equal(demoResponse("GET","/nested/mini-tool-factory.html").status,404);
  assert.equal(demoResponse("POST","/").status,405);
});
