import test from "node:test";
import assert from "node:assert/strict";
import { heatmapObservationState } from "../src/lib/heatmap-state";

test("heatmap differentiates observed zero, missing observations, and excluded shift hours", () => {
  const makeCell=(hour:number,observations:number,calls:number)=>({weekday:0,hour,observations,calls,mean:observations?calls/observations:null,firstDate:null,lastDate:null});
  assert.equal(heatmapObservationState(makeCell(11,1,0),"Day"),"observed");
  assert.equal(heatmapObservationState(makeCell(11,0,0),"Day"),"no-observations");
  assert.equal(heatmapObservationState(makeCell(6,0,0),"Day"),"outside-selected-shift");
  assert.equal(heatmapObservationState(makeCell(0,0,0),"Midnight"),"no-observations");
});
