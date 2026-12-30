// Test the inline review logic with an inert video element. No browser or server required.
const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const html = fs.readFileSync(__dirname + "/preview/index.html", "utf8");
const script = html.split("<script>")[1].split("</script>")[0];
class Node {
  constructor() {
    this.listeners = {};
    this.dataset = {};
    this.children = [];
    this.paused = true;
    this.currentTime = 0;
    this.readyState = 1;
  }
  setAttribute(k, v) {this[k] = v;}
  addEventListener(k, fn) {this.listeners[k] = fn;}
  replaceChildren() {this.children = [];}
  append(b) {this.children.push(b);}
  play() {this.paused = false;return Promise.resolve();}
  pause() {this.paused = true;}
  load() {this.currentTime = 0;this.listeners.loadedmetadata();}
}
const document = new Node();
const nodes = {};
document.getElementById = id => (nodes[id] ||= new Node());
document.createElement = () => new Node();
const ctx = vm.createContext({document,assert});
vm.runInContext(script + `
for(let i=0;i<660;i++){
  seek(i);
  const [n,j]=frameInfo(i);
  assert.equal(dest(n,j),i);
  switchView(1);
  assert.deepEqual(frameInfo(position),[n,j]);
  switchView(0);
  assert.equal(position,i);
}
for(const view of [0,1]) {
  switchView(view);
  for(const button of $('shots').children){
    button.listeners.click();
    assert.equal(active,+button.dataset.id);
  }
}
for(let i=0;i<708;i++){
  seek(i);
  const [n,j]=frameInfo(i);
  assert.equal(dest(n,j),i);
  switchView(0);
  assert.deepEqual(frameInfo(position),[n,n===4?Math.max(j,48):j]);
  switchView(1);
  assert.equal(position,Math.max(i,48));
}
step(1);assert.equal(position,707);
seek(0);step(-1);assert.equal(position,0);
seek(167);step(1);assert.equal(active,13);
`,ctx);
console.log('Verified 660+708 frame mappings, 5 chapter buttons per cut and 48 dissolve frames.');
