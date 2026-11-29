const assert=require("node:assert/strict");
const {harness}=require("./spotdeck.test.cjs");

const deck=harness();
const profile=(offset,duration=.6)=>({
  duration,
  values:Array.from({length:336},(_,i)=>.1*Math.sin(i/25)+offset)
});
const candidate=profile(0);
function matches(examples){
  deck.context.wakeCandidate=candidate;
  deck.context.wakeExamples=examples;
  return deck.run("JarvisWakeTemplates.matches(wakeCandidate,wakeExamples)");
}

assert.equal(matches([profile(.16),profile(.68),profile(-.71)]),true,
  "One close match recognizes a pronunciation absent from the other two examples");
assert.equal(matches([profile(.38),profile(-.38),profile(.68)]),true,
  "Two moderately similar examples retain the consensus path");
assert.equal(matches([profile(.38),profile(.68),profile(-.71)]),false,
  "One moderately similar example is insufficient");
assert.equal(matches([profile(.4),profile(-.4),profile(.68)]),false,
  "Two barely similar examples do not reinforce an ambiguous match");
assert.equal(matches([profile(0,1.3),profile(0,1.4),profile(0,1.5)]),false,
  "An utterance with mismatched duration is not a wake word");
assert.equal(matches([profile(0)]),false,"Calibration needs three usable examples");
assert.equal(matches([profile(0),profile(.38),{duration:.6,values:[0]}]),false,
  "Malformed stored data cannot activate the microphone");
assert.equal(deck.run("JarvisWakeTemplates.extract(new Float32Array(8000))"),null,
  "Silence is not a usable calibration example");

console.log("PASS tolerant Jarvis pronunciation matching, bounded consensus and calibration quality checks.");
