const {test} = require('node:test');
const assert = require('node:assert/strict');
const {harness} = require('./spotdeck.test.cjs');

const words = ['Unter','den','Sternen','wird','es','wieder','hell'];
function fixture(reduced = false) {
  const h = harness({preferences:{season:'edge', motion:reduced?'reduced':'normal', edge:{view:'trail'}}});
  const get = id => h.nodes.get(id);
  get('edgeWordStage').clientWidth = 740;
  get('edgeWordStage').clientHeight = 250;
  h.context.source = {time:1000, end:8000, text:words.join(' '),
    words:words.map((word, i) => ({word, start:1000 + i*900, end:1700 + i*900}))};
  h.run('playback={item:{id:"fixture",name:"Nacht",duration_ms:15000},is_playing:true}; syncedLyrics=[source]');
  return {h, get, render:time=>h.run('edgeWordTrail.render('+time+')')};
}

test('Wortspur reveals and connects successive words, follows seeks, and clears on song and theme changes', () => {
  const {h,get,render} = fixture();
  const labels = () => get('edgeWordTokens').children;
  const lines = () => get('edgeWordLines').children;
  render(500);
  assert.equal(labels().length, 0);
  render(1050);
  assert.equal(labels().length, 4);
  assert.equal(labels()[0].textContent, 'Unter');
  assert.equal(labels()[1].style.opacity, '0');
  assert.equal(lines()[0].style.opacity, '0');
  assert.equal(get('edgeWordStage').dataset.timing, 'word');
  render(1950);
  assert(labels()[1].classList.contains('is-current'));
  const fraction = Number(lines()[0].getAttribute('stroke-dashoffset'));
  assert(fraction > 0 && fraction < 1);
  assert.equal(lines()[1].style.opacity, '0');
  const positions = labels().map(x=>[x.style.left,x.style.top]);
  render(2250);
  assert.equal(lines()[0].getAttribute('stroke-dashoffset'), '0');
  render(4800);
  assert.equal(labels()[0].textContent, 'wird');
  assert(labels()[1].classList.contains('is-current'));
  assert.equal(labels()[1].textContent, 'es');
  render(1950);
  assert.deepEqual(labels().map(x=>[x.style.left,x.style.top]), positions);
  assert.equal(Number(lines()[0].getAttribute('stroke-dashoffset')), fraction);
  render(8700);
  assert.equal(get('edgeWordTokens').hidden, true);
  h.run('syncedLyrics=[];playback={item:{id:"other",name:"Instrumental"}}');render(0);
  assert.equal(labels().length, 0);
  assert.match(get('edgeWordFallback').textContent, /keine synchronisierten Lyrics/);
  h.event(get('edgeViewLyrics'),'click');
  assert.equal(lines().length, 0);
  assert.equal(get('app').dataset.edgeView,'lyrics');
});

test('Line-only timing and reduced motion reveal legible words without animated transitions', () => {
  const {h,get,render} = fixture(true);
  h.run('syncedLyrics=[{time:1000,end:5000,text:"Ein langer Abend beginnt"}]');
  get('edgeWordStage').clientWidth=280;get('edgeWordStage').clientHeight=400;
  render(3300);
  assert.equal(get('edgeWordStage').dataset.timing,'line');
  const boxes = get('edgeWordTokens').children;
  assert.equal(boxes.length,4);
  assert.equal(new Set(boxes.map(n=>n.style.top)).size,4);
  assert.equal(boxes.find(n=>n.classList.contains('is-current')).style.opacity,'1');
  for(const node of boxes) {
    assert(parseFloat(node.style.left)>0 && parseFloat(node.style.left)<280);
    assert(parseFloat(node.style.top)>0 && parseFloat(node.style.top)<400);
  }
  h.run('playback=null; syncedLyrics=[]');render(0);
  assert.equal(get('edgeWordFallback').hidden,false);
  assert.match(get('edgeWordFallback').textContent,/Starte einen Song/);
});

test('Short successive lines share a connector and an instrumental break starts a fresh trail', () => {
  const {h,get,render} = fixture(true);
  h.run('syncedLyrics=[{time:1000,end:1600,text:"Hier"},{time:1800,end:3000,text:"dort"},{time:7300,end:8000,text:"wieder"}]');
  render(1900);
  assert.deepEqual(get('edgeWordTokens').children.map(n=>n.textContent),['Hier','dort']);
  assert.equal(get('edgeWordLines').children[0].getAttribute('stroke-dashoffset'),'0');
  render(7500);
  assert.deepEqual(get('edgeWordTokens').children.map(n=>n.textContent),['wieder']);
  assert.equal(get('edgeWordLines').children.length,0);
});
